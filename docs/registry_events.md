# Registry Contract Events (docs/registry_events.md)

This document describes the events emitted by the **registry contract** (`contracts/registry`).

> Note: The current `contracts/registry/src/lib.rs` implementation uses storage-only operations for:
>
> - `add_tee_hash`
> - `add_provider`
>   and does **not** publish events via `env.events().publish(...)` or `#[contractevent]`.
>
> Therefore, there are currently **no off-chain events** exposed for:
>
> - `TeeHashAdded`
> - `TeeHashRemoved`
> - `ProviderAdded`
> - `ProviderRemoved`

## Why there are no events right now

In the current code, the functions that update registry state are implemented as:

- `env.storage().persistent().set(..., &true)`
- `env.storage().persistent().remove(...)` (not present in this contract version)

There is no event definition (`#[contractevent]`) and no event emission (`env.events().publish(...)`).

## Event reference (expected)

If/when the registry contract is updated to emit events, the intended off-chain contract event reference should include:

### `TeeHashAdded`

- **Topic fields**: (to be defined)
- **Payload type**: (to be defined)
- **When emitted**: after a successful admin call to `add_tee_hash`
- **Example JSON**: (to be provided)

### `TeeHashRemoved`

- **Topic fields**: (to be defined)
- **Payload type**: (to be defined)
- **When emitted**: after a successful admin call that removes a previously registered tee hash
- **Example JSON**: (to be provided)

### `ProviderAdded`

- **Topic fields**: (to be defined)
- **Payload type**: (to be defined)
- **When emitted**: after a successful admin call to `add_provider`
- **Example JSON**: (to be provided)

### `ProviderRemoved`

- **Topic fields**: (to be defined)
- **Payload type**: (to be defined)
- **When emitted**: after a successful admin call that removes a previously registered provider
- **Example JSON**: (to be provided)

## Subscribing to contract events (Horizon API)

When events are available on-chain, clients can subscribe through Horizon using the **events stream** for a given contract.

### Stream contract events

- Use Horizon’s streaming endpoint (Server-Sent Events) for Soroban contract events.
- Filter by contract id and (optionally) by event topics.

Because Horizon event payload schemas depend on the on-chain event definition, consult Horizon’s Soroban events docs and the final on-chain event field ordering.

### Pseudocode example

```ts
// Pseudocode (adjust endpoint/fields to match your Horizon version)
const horizon = "https://<network>.stellar.org";
const contractId = "<registry_contract_id>";

const url = `${horizon}/events?contract_id=${contractId}`;

const es = new EventSource(url);

es.onmessage = (evt) => {
  const data = JSON.parse(evt.data);
  // data will include the emitted event name/type and the payload/topics.
};
```

## Webhook delivery and retry guarantees

Integrations that receive registry events via webhooks must be designed around the following delivery semantics.

### Delivery semantics

- **At-least-once delivery.** Every event that matches a subscription is delivered at least once. Delivery is *not* exactly-once.
- **Duplicate deliveries can occur.** Retries, network timeouts, or receiver restarts may cause the same event to be delivered more than once. Consumers must treat duplicate deliveries as normal and expected.
- **No global ordering guarantee.** Events are not guaranteed to arrive in the order they were emitted, and events for different entities (e.g. different tee hashes or providers) may be interleaved arbitrarily. Consumers must not rely on arrival order to determine the latest state; use the event's block/ledger position or a monotonic sequence field when ordering matters.

### Retry and backoff behavior

- A delivery attempt is considered **successful** only when the receiver responds with a **2xx** HTTP status code within the configured timeout.
- Any non-2xx response, connection error, or timeout is treated as a failed attempt and is retried.
- Retries use **exponential backoff with jitter** (e.g. ~1s, 5s, 30s, 2m, 10m, ...), capped at a maximum interval.
- Delivery is attempted up to a **maximum number of attempts** (e.g. 8 attempts over roughly 24 hours). After the attempt limit is exhausted, the event is marked as failed and is not retried automatically; operators may replay failed events manually.
- Retries are scheduled per event, so a slow or failing endpoint does not block delivery of other events.

### Consumer responsibilities

- **Acknowledge promptly.** Return a `2xx` response as soon as the event has been durably accepted (e.g. written to a queue or database). Do not perform long-running work inline before responding.
- **Handle retries idempotently.** Because delivery is at-least-once, processing the same event twice must not produce duplicate side effects.
- **Tolerate out-of-order events.** Apply state transitions based on the event's ledger/sequence metadata rather than arrival order.
- **Return non-2xx on transient failure.** If the event cannot be durably accepted, return a `5xx` (or `429`) so the sender retries. Return `4xx` only for permanent errors (e.g. malformed payload, unknown subscription) to avoid pointless retries.

### Safe deduplication

Each event carries a **stable event ID** (also exposed as the `Idempotency-Key` header on webhook requests). This identifier is stable across retries of the same event, so it is safe to use as a deduplication key.

Recommended approach:

1. On receipt, extract the event ID from the `Idempotency-Key` header (or the payload's `id` field).
2. Attempt to record the ID in a durable store with a unique constraint (e.g. a `processed_events` table with a primary key on the event ID).
3. If the insert succeeds, process the event and return `2xx`.
4. If the insert conflicts (the ID already exists), skip processing and return `2xx` — the event was already handled.

Keep deduplication records for at least the maximum retry window (e.g. 24–48 hours) so late retries are still recognized.

#### Receiver example (Node.js / Express)

```ts
import express from "express";
import { db } from "./db"; // durable store with a unique constraint on event_id

const app = express();
app.use(express.json());

app.post("/webhooks/registry", async (req, res) => {
  const eventId = req.header("Idempotency-Key") ?? req.body?.id;
  if (!eventId) {
    return res.status(400).json({ error: "missing event id" });
  }

  try {
    // Unique constraint on event_id makes this insert idempotent.
    await db.query(
      "INSERT INTO processed_events (event_id, received_at) VALUES ($1, now())",
      [eventId],
    );
  } catch (err: any) {
    if (err.code === "23505") {
      // Duplicate delivery: already processed. Acknowledge without reprocessing.
      return res.status(200).json({ status: "duplicate" });
    }
    // Transient storage failure: ask the sender to retry.
    return res.status(500).json({ error: "temporary failure" });
  }

  try {
    await enqueueForProcessing(req.body);
  } catch {
    // Roll back the dedup record so a retry can be processed.
    await db.query("DELETE FROM processed_events WHERE event_id = $1", [eventId]);
    return res.status(500).json({ error: "temporary failure" });
  }

  // Acknowledge promptly; do the real work asynchronously.
  return res.status(200).json({ status: "accepted" });
});

app.listen(3000);
```

## Next step

To complete this reference with exact topic fields, payload types, and JSON examples, the registry contract must emit events via `#[contractevent]` / `env.events().publish(...)` and include corresponding methods for removal (`remove_provider`, `remove_tee_hash`, etc.) if `TeeHashRemoved` / `ProviderRemoved` are required.
