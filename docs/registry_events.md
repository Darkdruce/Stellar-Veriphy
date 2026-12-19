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

## Integration / webhook event schemas

Off-chain integrations (webhooks) consume the registry events above. Every emitted integration event is validated against a shared, **versioned** JSON schema before it is delivered to subscribers. The schemas live alongside the integration code and are the single source of truth for both emitters and consumers.

### Envelope

All integration events share a common envelope:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `schemaVersion` | string | yes | Semantic version of the event schema, e.g. `"1.0.0"`. Consumers must reject unknown major versions. |
| `eventType` | string | yes | One of the supported event types listed below. |
| `eventId` | string | yes | Unique identifier for this event instance (used for de-duplication). |
| `occurredAt` | string (ISO-8601 UTC) | yes | Timestamp at which the on-chain event was observed. |
| `contractId` | string | yes | Registry contract id that produced the event. |
| `payload` | object | yes | Event-specific payload, validated against the schema for `eventType`. |

### Supported event types

| `eventType` | Schema version | Required `payload` fields |
| --- | --- | --- |
| `TeeHashAdded` | `1.0.0` | `teeHash` (string, non-empty), `provider` (string, non-empty), `ledger` (integer >= 0) |
| `TeeHashRemoved` | `1.0.0` | `teeHash` (string, non-empty), `ledger` (integer >= 0) |
| `ProviderAdded` | `1.0.0` | `provider` (string, non-empty), `ledger` (integer >= 0) |
| `ProviderRemoved` | `1.0.0` | `provider` (string, non-empty), `ledger` (integer >= 0) |

Field rules common to all payloads:

- Unknown/extra fields are rejected (`additionalProperties: false`).
- String fields must be non-empty and must not contain control characters.
- `ledger` must be a non-negative integer.
- `occurredAt` must parse as an ISO-8601 UTC timestamp.

### Valid payload examples

`TeeHashAdded`:

```json
{
  "schemaVersion": "1.0.0",
  "eventType": "TeeHashAdded",
  "eventId": "evt_01HZX8YQ2M4T6V9W3K5N7P1R2S",
  "occurredAt": "2024-06-01T12:00:00Z",
  "contractId": "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
  "payload": {
    "teeHash": "0x9f2c1b7a4e5d6c8b0a1f2e3d4c5b6a79887766554433221100ffeeddccbbaa99",
    "provider": "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    "ledger": 51234567
  }
}
```

`ProviderRemoved`:

```json
{
  "schemaVersion": "1.0.0",
  "eventType": "ProviderRemoved",
  "eventId": "evt_01HZX9A1B2C3D4E5F6G7H8J9K0",
  "occurredAt": "2024-06-01T12:05:30Z",
  "contractId": "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM",
  "payload": {
    "provider": "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    "ledger": 51234601
  }
}
```

### Validation behavior

Validation runs on every emitted event before delivery:

1. **Envelope check** — `schemaVersion`, `eventType`, `eventId`, `occurredAt`, `contractId`, and `payload` must all be present and of the correct type.
2. **Version check** — `schemaVersion` must match a known schema for the given `eventType`. Unknown major versions are rejected.
3. **Event type check** — `eventType` must be one of the supported types above; unsupported types are rejected.
4. **Payload check** — the payload is validated against the schema for `eventType` (required fields, types, non-empty strings, non-negative `ledger`, no additional properties).
5. **Failure handling** — an invalid event is **not** delivered to subscribers. The emitter records a validation error (including the failing field path) and the event is dropped. Focused tests assert that each supported event type rejects malformed payloads (missing required fields, wrong types, negative `ledger`, unknown fields, unsupported `eventType`, and unknown `schemaVersion`).

### Schema evolution

- Adding optional fields is a **minor** version bump (`1.0.0` -> `1.1.0`).
- Removing fields, changing types, or making previously optional fields required is a **major** version bump (`1.0.0` -> `2.0.0`).
- Consumers should ignore events whose major version they do not support rather than failing the whole stream.

## Next step

To complete this reference with exact topic fields and payload types, the registry contract must emit events via `#[contractevent]` / `env.events().publish(...)` and include corresponding methods for removal (`remove_provider`, `remove_tee_hash`, etc.) if `TeeHashRemoved` / `ProviderRemoved` are required.
