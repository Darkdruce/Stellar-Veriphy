/**
 * Contract / verification load test suite (k6).
 *
 * Profiles (select with LOAD_PROFILE):
 *   - "oracle" (default): steady oracle workload (constant-vus).
 *   - "burst": sudden verification demand (ramping-arrival-rate).
 *   - "all": both scenarios.
 *
 * Burst scenario parameters (all configurable via __ENV):
 *   BURST_SIZE                 Number of verification requests per burst iteration. Default: 1
 *   BURST_RAMP_SECONDS         Seconds to ramp arrival rate up to peak. Default: 10
 *   BURST_DURATION_SECONDS     Total duration of the burst scenario in seconds. Default: 60
 *   BURST_CONCURRENCY          Max concurrent VUs (preAllocatedVUs) for the burst. Default: 50
 *   BURST_RATE                 Peak arrival rate (iterations/second) at the top of the ramp. Default: 100
 *   PROVIDER_MIX               Comma-separated provider weights, e.g. "ipfs:70,arweave:30". Default: "ipfs:70,arweave:30"
 *   BURST_METRICS_ENDPOINT     Optional endpoint returning {queueDepth, providerSaturation}. Default: "/api/verification/metrics"
 *
 * Safety guard (test traffic must never affect real provenance state):
 *   - The suite refuses to run unless ALLOW_LOAD_TEST=1 is set AND BASE_URL does not point at production.
 *   - All identifiers are prefixed with "loadtest-burst-<runId>-<vu>-<iter>" so they are trivially
 *     distinguishable from real provenance records and can be purged by the test environment.
 */
import http from "k6/http";
import { check, sleep } from "k6";
import { Trend, Gauge, Rate } from "k6/metrics";

const LOAD_PROFILE = (__ENV.LOAD_PROFILE || "oracle").toLowerCase();

const BURST_SIZE = parseInt(__ENV.BURST_SIZE || "1", 10);
const BURST_RAMP_SECONDS = parseInt(__ENV.BURST_RAMP_SECONDS || "10", 10);
const BURST_DURATION_SECONDS = parseInt(__ENV.BURST_DURATION_SECONDS || "60", 10);
const BURST_CONCURRENCY = parseInt(__ENV.BURST_CONCURRENCY || "50", 10);
const BURST_RATE = parseInt(__ENV.BURST_RATE || "100", 10);
const PROVIDER_MIX = __ENV.PROVIDER_MIX || "ipfs:70,arweave:30";
const BURST_METRICS_ENDPOINT = __ENV.BURST_METRICS_ENDPOINT || "/api/verification/metrics";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";

const PRODUCTION_HOST_PATTERNS = [
  /(^|\.)prod(uction)?\./i,
  /(^|\.)mainnet\./i,
  /provenance\.(io|com|org)$/i,
];

function isProductionUrl(url) {
  try {
    const host = new URL(url).hostname;
    return PRODUCTION_HOST_PATTERNS.some((re) => re.test(host));
  } catch (e) {
    return true;
  }
}

function parseProviderMix(mix) {
  const entries = mix
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, weight] = part.split(":");
      return { name: name.trim(), weight: parseFloat(weight || "1") };
    });
  const total = entries.reduce((sum, e) => sum + e.weight, 0) || 1;
  return entries.map((e) => ({ name: e.name, weight: e.weight / total }));
}

function pickProvider(mix) {
  const r = Math.random();
  let acc = 0;
  for (const entry of mix) {
    acc += entry.weight;
    if (r <= acc) return entry.name;
  }
  return mix[mix.length - 1].name;
}

const burstQueueDepth = new Trend("burst_queue_depth", true);
const burstProviderSaturation = new Gauge("burst_provider_saturation");
const burstVerificationLatency = new Trend("burst_verification_latency", true);
const burstVerificationErrors = new Rate("burst_verification_errors");

const burstScenario = {
  executor: "ramping-arrival-rate",
  startRate: Math.max(1, Math.floor(BURST_RATE / 10)),
  timeUnit: "1s",
  preAllocatedVUs: BURST_CONCURRENCY,
  maxVUs: BURST_CONCURRENCY * 2,
  stages: [
    { target: BURST_RATE, duration: `${BURST_RAMP_SECONDS}s` },
    { target: BURST_RATE, duration: `${Math.max(1, BURST_DURATION_SECONDS - BURST_RAMP_SECONDS)}s` },
    { target: 0, duration: "5s" },
  ],
  exec: "burstVerification",
  tags: { scenario: "verification_burst" },
};

const scenarios = {};
if (LOAD_PROFILE === "oracle" || LOAD_PROFILE === "all") {
  scenarios.oracle_workload = {
    executor: "constant-vus",
    vus: 100,
    duration: "90s",
  };
}
if (LOAD_PROFILE === "burst" || LOAD_PROFILE === "all") {
  scenarios.verification_burst = burstScenario;
}

export const options = {
  scenarios,
  thresholds: {
    http_req_duration: ["p(95)<1200", "p(99)<2000"],
    http_req_failed: ["rate<0.1"],
    checks: ["rate>0.9"],
    burst_verification_latency: ["p(50)<500", "p(95)<1200", "p(99)<2000"],
    burst_verification_errors: ["rate<0.05"],
    burst_provider_saturation: ["value<0.9"],
  },
};

export function setup() {
  if (__ENV.ALLOW_LOAD_TEST !== "1") {
    throw new Error(
      "Refusing to run load tests: set ALLOW_LOAD_TEST=1 and point BASE_URL at an isolated test environment."
    );
  }
  if (isProductionUrl(BASE_URL)) {
    throw new Error(
      `Refusing to run load tests against production-like BASE_URL (${BASE_URL}). Use an isolated test environment.`
    );
  }
  const runId = `run-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  return { runId, providerMix: parseProviderMix(PROVIDER_MIX) };
}

export function teardown(data) {
  // Guard: ensure teardown only runs against the same isolated environment.
  if (isProductionUrl(BASE_URL)) {
    throw new Error(`Refusing to tear down against production-like BASE_URL (${BASE_URL}).`);
  }
  console.log(`Load test run ${data && data.runId} completed against ${BASE_URL}`);
}

export function burstVerification(data) {
  const runId = (data && data.runId) || "run-unknown";
  const providerMix = (data && data.providerMix) || parseProviderMix(PROVIDER_MIX);

  for (let i = 0; i < BURST_SIZE; i++) {
    const provider = pickProvider(providerMix);
    const id = `loadtest-burst-${runId}-${__VU}-${__ITER}-${i}`;
    const payload = {
      address: `G${id}`,
      contentHash: `loadtest-burst-content-${runId}-${__VU}-${__ITER}-${i}`,
      manifestHash: `loadtest-burst-manifest-${runId}-${__VU}-${__ITER}-${i}`,
      storageRef: `${provider}://loadtest-burst/${runId}/${__VU}/${__ITER}/${i}`,
      confidence: 0.9,
      provider,
      loadTest: true,
    };

    const start = Date.now();
    const response = http.post(`${BASE_URL}/api/verification`, JSON.stringify(payload), {
      headers: {
        "Content-Type": "application/json",
        "X-Load-Test": "1",
        "X-Load-Test-Run": runId,
      },
      tags: { scenario: "verification_burst", provider },
    });
    const latency = Date.now() - start;

    burstVerificationLatency.add(latency);
    burstVerificationErrors.add(response.status < 200 || response.status >= 300);

    check(response, {
      "burst verification status is 2xx": (r) => r.status >= 200 && r.status < 300,
    });

    let body = null;
    try {
      body = response.json();
    } catch (e) {
      body = null;
    }
    if (body && typeof body.queueDepth === "number") {
      burstQueueDepth.add(body.queueDepth);
    }
    if (body && typeof body.providerSaturation === "number") {
      burstProviderSaturation.add(body.providerSaturation);
    }
  }

  // Sample metrics endpoint for queue depth / provider saturation.
  const metricsRes = http.get(`${BASE_URL}${BURST_METRICS_ENDPOINT}`, {
    headers: { "X-Load-Test": "1", "X-Load-Test-Run": runId },
    tags: { scenario: "verification_burst", kind: "metrics" },
  });
  if (metricsRes.status === 200) {
    let m = null;
    try {
      m = metricsRes.json();
    } catch (e) {
      m = null;
    }
    if (m) {
      if (typeof m.queueDepth === "number") burstQueueDepth.add(m.queueDepth);
      if (typeof m.providerSaturation === "number") burstProviderSaturation.add(m.providerSaturation);
    }
  }
}

export default function () {
  if (LOAD_PROFILE === "burst") {
    return;
  }
  const workflow = Math.floor(Math.random() * 3);

  const payloads = [
    {
      endpoint: "/api/verification",
      body: {
        address: `G${__VU}CONTRACT${Math.random().toString(36).slice(2, 12)}`,
        contentHash: "content-" + __VU,
        manifestHash: "manifest-" + __VU,
        storageRef: "ipfs://demo/" + __VU,
        confidence: 0.91,
      },
    },
    {
      endpoint: "/api/health",
      body: null,
    },
    {
      endpoint: "/api/verification",
      body: {
        address: `G${__VU}CHECK${Math.random().toString(36).slice(2, 12)}`,
        contentHash: "checksum-" + __VU,
        manifestHash: "manifest-check-" + __VU,
        storageRef: "arweave://demo/" + __VU,
        confidence: 0.88,
      },
    },
  ];

  const target = payloads[workflow];
  let response;

  if (target.body === null) {
    response = http.get(`${BASE_URL}${target.endpoint}`);
  } else {
    response = http.post(`${BASE_URL}${target.endpoint}`, JSON.stringify(target.body), {
      headers: { "Content-Type": "application/json" },
    });
  }

  check(response, {
    "response is within expected status range": (r) => r.status >= 200 && r.status < 500,
  });

  sleep(0.5 + Math.random() * 0.7);
}
