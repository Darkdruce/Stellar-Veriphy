import { createHash } from "node:crypto";
import {
  abuseDetectionAlerts,
  abuseDetectionLookups,
  abuseDetectionSignals,
  abuseDetectionTrackedIdentities,
} from "./metrics.js";

export type AbusePattern = "distinct_targets" | "repeated_target" | "high_volume";

export interface AbuseDetectionConfig {
  enabled: boolean;
  windowMs: number;
  distinctTargetsThreshold: number;
  repeatTargetThreshold: number;
  windowRequestThreshold: number;
  throttleMs: number;
  alertCooldownMs: number;
  maxTrackedIdentities: number;
}

export interface PublicLookupObservation {
  /** Opaque caller identity (already derived from IP or token hash by the server). */
  identity: string;
  tier: "anonymous" | "authenticated" | "trusted";
  routeClass: string;
  /** Logical record being looked up; hashed before storage. */
  target: string;
  now?: number;
}

export interface AbuseDetectionResult {
  patterns: AbusePattern[];
  /** Patterns newly emitted as alerts after the per-pattern cooldown. */
  alerted: AbusePattern[];
  throttled: boolean;
  retryAfterSeconds: number;
  /** Short pseudonymous prefix for logs; never the raw identity or target. */
  identityHash: string;
}

interface IdentityState {
  windowStart: number;
  count: number;
  targets: Map<string, number>;
  throttledUntil: number;
  lastAlertAt: Partial<Record<AbusePattern, number>>;
}

const MAX_TARGETS_PER_IDENTITY = 256;

function hashKey(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Tracks public lookup behavior per hashed client identity and flags patterns
 * consistent with automated scraping (many distinct records, repeated polling of
 * one record, or sustained high volume) while normal single-record verification
 * checks stay below the configured thresholds.
 */
export class AbuseDetector {
  private readonly states = new Map<string, IdentityState>();

  constructor(private readonly settings: AbuseDetectionConfig) {}

  observe(input: PublicLookupObservation): AbuseDetectionResult {
    const now = input.now ?? Date.now();
    const identityHash = hashKey(input.identity);

    if (!this.settings.enabled) {
      return { patterns: [], alerted: [], throttled: false, retryAfterSeconds: 0, identityHash };
    }

    const bucketStart = Math.floor(now / this.settings.windowMs) * this.settings.windowMs;
    let state = this.states.get(identityHash);
    if (!state) {
      if (this.states.size >= this.settings.maxTrackedIdentities) this.prune(now);
      state = { windowStart: bucketStart, count: 0, targets: new Map(), throttledUntil: 0, lastAlertAt: {} };
      this.states.set(identityHash, state);
      abuseDetectionTrackedIdentities.set(this.states.size);
    } else if (state.windowStart !== bucketStart) {
      state.windowStart = bucketStart;
      state.count = 0;
      state.targets.clear();
    }

    if (state.throttledUntil > now) {
      abuseDetectionLookups.inc({ tier: input.tier, route_class: input.routeClass, outcome: "throttled" });
      return {
        patterns: [],
        alerted: [],
        throttled: true,
        retryAfterSeconds: Math.max(1, Math.ceil((state.throttledUntil - now) / 1000)),
        identityHash,
      };
    }
    state.throttledUntil = 0;

    state.count += 1;
    const targetHash = hashKey(input.target);
    const targetCount = (state.targets.get(targetHash) ?? 0) + 1;
    if (state.targets.size < MAX_TARGETS_PER_IDENTITY || state.targets.has(targetHash)) {
      state.targets.set(targetHash, targetCount);
    }

    const patterns: AbusePattern[] = [];
    if (state.targets.size >= this.settings.distinctTargetsThreshold) patterns.push("distinct_targets");
    if (targetCount >= this.settings.repeatTargetThreshold) patterns.push("repeated_target");
    if (state.count >= this.settings.windowRequestThreshold) patterns.push("high_volume");

    const alerted: AbusePattern[] = [];
    for (const pattern of patterns) {
      abuseDetectionSignals.inc({ pattern, tier: input.tier });
      const last = state.lastAlertAt[pattern] ?? -Infinity;
      if (now - last >= this.settings.alertCooldownMs) {
        state.lastAlertAt[pattern] = now;
        alerted.push(pattern);
        abuseDetectionAlerts.inc({ pattern });
      }
    }

    let throttled = false;
    let retryAfterSeconds = 0;
    if (patterns.length > 0 && this.settings.throttleMs > 0) {
      state.throttledUntil = now + this.settings.throttleMs;
      throttled = true;
      retryAfterSeconds = Math.max(1, Math.ceil(this.settings.throttleMs / 1000));
    }

    abuseDetectionLookups.inc({
      tier: input.tier,
      route_class: input.routeClass,
      outcome: throttled ? "throttled" : "allowed",
    });

    return { patterns, alerted, throttled, retryAfterSeconds, identityHash };
  }

  private prune(now: number): void {
    for (const [key, state] of this.states) {
      const windowExpired = state.windowStart + this.settings.windowMs <= now;
      const throttleExpired = state.throttledUntil <= now;
      if (windowExpired && throttleExpired) this.states.delete(key);
    }
    while (this.states.size >= this.settings.maxTrackedIdentities) {
      const oldest = this.states.keys().next().value as string | undefined;
      if (!oldest) break;
      this.states.delete(oldest);
    }
    abuseDetectionTrackedIdentities.set(this.states.size);
  }
}
