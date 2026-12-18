# Public Lookup Abuse Detection

Automated scraping of public verification and certificate lookups is detected by
`backend/src/lib/abuse-detection.ts` and surfaced through bounded Prometheus
metrics and alerts. Detection runs only on public lookup reads:

- `GET /api/verifications/:jobId`
- `GET /api/verifications?contentHash=…` or `?creator=…`
- `GET /api/certificates/:certId`

Progress polling (`GET /api/verifications/:jobId/progress`), health/metrics,
and admin routes are excluded so legitimate verification clients polling an
in-flight job or authorized operators are not flagged.

## Detection patterns

| Pattern | Meaning | Default threshold |
|---|---|---|
| `distinct_targets` | Many different verification/certificate IDs looked up in one window (enumeration/scraping) | 40 distinct targets per 60 s |
| `repeated_target` | Same record looked up repeatedly in one window (automated polling) | 60 lookups of one record per 60 s |
| `high_volume` | Total public lookups in one window (sustained burst) | 100 lookups per 60 s |

The existing tiered public-read rate limit still applies first (default 120/min
anonymous, 300/min authenticated, 1,200/min trusted). When a pattern is
detected, the identity is temporarily throttled for `ABUSE_DETECTION_THROTTLE_MS`
(default 5 minutes) with a normal `429 RATE_LIMITED` response including
`Retry-After` and `rateLimit` fields. The response never says which pattern fired.

## Configuration

All thresholds are environment-configurable and validated at startup:

| Environment variable | Default | Purpose |
|---|---|---|
| `ABUSE_DETECTION_ENABLED` | `true` | Enable/disable detection and throttling |
| `ABUSE_DETECTION_WINDOW_MS` | `60000` | Detection bucket window (minimum 1000) |
| `ABUSE_DETECTION_DISTINCT_TARGETS_THRESHOLD` | `40` | Distinct records per window before `distinct_targets` |
| `ABUSE_DETECTION_REPEAT_TARGET_THRESHOLD` | `60` | Same-record lookups per window before `repeated_target` |
| `ABUSE_DETECTION_WINDOW_REQUESTS_THRESHOLD` | `100` | Total lookups per window before `high_volume` |
| `ABUSE_DETECTION_THROTTLE_MS` | `300000` | Temporary throttle duration after a signal; `0` keeps alerting only |
| `ABUSE_DETECTION_ALERT_COOLDOWN_MS` | `60000` | Minimum gap between alert logs/metrics for one identity + pattern |
| `ABUSE_DETECTION_MAX_TRACKED_IDENTITIES` | `10000` | Upper bound on tracked hashed identities |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Shared rate-limit window (minimum 1000) |
| `RATE_LIMIT_PUBLIC_READ_ANONYMOUS` | `120` | Public-read limit per window, anonymous |
| `RATE_LIMIT_PUBLIC_READ_AUTHENTICATED` | `300` | Public-read limit per window, authenticated |
| `RATE_LIMIT_PUBLIC_READ_TRUSTED` | `1200` | Public-read limit per window, trusted |

Trusted integrations that legitimately need higher lookup volume should be
issued `RATE_LIMIT_TRUSTED_TOKENS` and have limits tuned with the
`RATE_LIMIT_PUBLIC_READ_*` and `ABUSE_DETECTION_*` variables rather than
disabling detection globally.

## Metrics and privacy

Metrics are exposed at `GET /metrics`. Labels are bounded and contain no
client identity, IP address, token, target ID, content hash, or URL:

| Metric | Labels | Meaning |
|---|---|---|
| `sv_abuse_detection_lookups_total` | `tier`, `route_class`, `outcome` (`allowed`, `throttled`) | Public lookups evaluated by the detector |
| `sv_abuse_detection_signals_total` | `pattern`, `tier` | Detection patterns observed (per request) |
| `sv_abuse_detection_alerts_total` | `pattern` | Alert events emitted after per-identity cooldown |
| `sv_abuse_detection_tracked_identities` | — | Hashed identities currently tracked in memory |

Identities and lookup targets are SHA-256 hashed before in-memory storage.
Warning logs include only `pattern`, `tier`, `routeClass`, and the first 12
hex characters of the hashed identity; they never include raw IPs, tokens,
job/certificate IDs, content hashes, or query strings. The 429 response body
and headers match normal rate-limit responses, so it does not disclose
detection state or identity details.

## Alerts and response

Prometheus rules in `infra/prometheus/alerts.yml` (`abuse-detection` group):

- **PublicLookupScrapingSuspect**: more than 5 detection signals for a pattern
  and tier in 5 minutes. Review whether the source is an unapproved scraper or
  a legitimate partner missing trusted credentials.
- **PublicLookupAbuseThrottling**: more than 20 throttled public lookups for a
  tier in 5 minutes. Confirm the throttling is limited to the offending identity
  and not a broad outage. Check `sv_abuse_detection_tracked_identities` and
  memory usage if the gauge is near `ABUSE_DETECTION_MAX_TRACKED_IDENTITIES`.

Operational checks:

1. Query `sv_abuse_detection_signals_total` by `pattern` and `tier` to see
   whether scraping is broad (`distinct_targets`), polling one record
   (`repeated_target`), or a burst (`high_volume`).
2. Search backend logs for `public lookup abuse pattern detected`; only the
   hashed identity prefix is logged.
3. If a legitimate integration is flagged, issue a trusted token and raise the
   configured public-read/abuse thresholds for the deployment as needed. Do not
   disable detection unless the detector itself is misbehaving.
4. If scraping persists from many rotating identities, rely on edge/network
   rate limiting and the observability in this runbook to tune thresholds;
   do not add raw-IP labels to metrics.
