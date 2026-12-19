# Write-Request Idempotency

This document defines which write operations in the API can be safely retried after a
network interruption, how idempotency keys work, and what clients should expect when a
request is replayed.

## Summary

| Operation | Method | Retry-safe by default | Notes |
| --- | --- | --- | --- |
| Read resources | `GET`, `HEAD` | Yes | Safe and idempotent by HTTP definition. |
| Replace resource | `PUT` | Yes | Repeating the same request yields the same final state. |
| Remove resource | `DELETE` | Yes | Repeating a delete returns the same outcome (see below). |
| Submit verification | `POST /v1/verifications` | Only with `Idempotency-Key` | Without a key, a retry may create a second verification. |
| Create upload session | `POST /v1/uploads` | Only with `Idempotency-Key` | Without a key, a retry may create a second session. |
| Issue token | `POST /v1/tokens` | Only with `Idempotency-Key` | Without a key, a retry may issue an additional token. |
| Rotate token | `POST /v1/tokens/{id}/rotate` | Only with `Idempotency-Key` | Without a key, a retry may rotate twice. |
| Other `POST` endpoints | `POST` | No | Treat as non-idempotent; do not retry blindly. |

`GET` and `HEAD` requests are safe to retry at any time and never require an
`Idempotency-Key`.

`PUT` and `DELETE` are idempotent by definition: sending the same request more than once
produces the same final resource state. A repeated `DELETE` on an already-deleted resource
returns `404 Not Found` (or `204 No Content` if the resource was deleted by the first
attempt and the server still recognizes it); clients should treat both as success for the
purposes of a retry.

All other `POST` endpoints are **not** retry-safe. If a `POST` request fails with a network
error, the client cannot know whether the server processed it. Clients must not retry these
requests automatically unless the endpoint is listed above as accepting an
`Idempotency-Key`.

## The `Idempotency-Key` header

Endpoints that support idempotent `POST` accept an `Idempotency-Key` request header:

```
Idempotency-Key: <opaque client-generated string>
```

### Format

- Length: 1–255 characters.
- Allowed characters: `A-Z`, `a-z`, `0-9`, `-`, `_`, `.`, `~`.
- Recommended: a UUIDv4 or a similarly high-entropy random value. Do **not** derive the key
  from request content or from a counter that can repeat across different requests.
- The key must be generated **before** the first attempt and reused verbatim for every
  retry of that same logical operation.

### Scope

An idempotency key is scoped to:

- the **route** (method + path template, e.g. `POST /v1/verifications`), and
- the **caller identity** (the authenticated principal or API token used for the request).

The same key value used on a different route, or by a different caller, is treated as a
distinct key and does not conflict. Keys are never shared across tenants.

### Retention window

Idempotency records are retained for **24 hours** after the first request completes. After
that window the key is forgotten and a later request using the same key is processed as a
new request. Clients should not rely on replay behavior beyond 24 hours.

## Replay behavior

When a request arrives with an `Idempotency-Key` that has already been processed for the
same route and caller, the server does **not** execute the operation again. Instead it
returns the **original response** — the same HTTP status code and the same response body —
and adds the header:

```
Idempotency-Replayed: true
```

The first (non-replayed) response does not include this header.

Replays are returned regardless of whether the original response was a success (`2xx`) or
a client error (`4xx`). Server errors (`5xx`) are not recorded as completed operations, so
a retry after a `5xx` is processed as a fresh attempt.

### Key reuse with a different body

If a request reuses an `Idempotency-Key` that is still within the retention window but
sends a **different request body** (or different query parameters) than the original
request, the server rejects it with:

```
HTTP/1.1 422 Unprocessable Entity
Content-Type: application/json

{
  "error": {
    "code": "IDEMPOTENCY_KEY_REUSED",
    "message": "This Idempotency-Key was already used with a different request payload."
  }
}
```

This protects against accidental key reuse. To send a genuinely different request, generate
a new `Idempotency-Key`.

## Client guidance for retries

1. Generate an `Idempotency-Key` once, before the first attempt, and store it alongside the
   pending operation.
2. Send the request. If it fails with a network error, timeout, or `5xx`, retry with the
   **same** key and the **same** body.
3. Use exponential backoff with jitter between retries. Stop after a bounded number of
   attempts and surface the failure to the user.
4. If the response includes `Idempotency-Replayed: true`, the operation has already been
   applied; treat the response as the result of the original request.
5. Do not retry on `4xx` responses other than `408 Request Timeout` and `429 Too Many
   Requests`. In particular, do not retry `422 IDEMPOTENCY_KEY_REUSED` with the same key —
   generate a new key if the request is genuinely new.
6. For `POST` endpoints that do not accept `Idempotency-Key`, do not retry automatically.
   Instead, reconcile state with a `GET` before deciding whether to resend.

## Examples

### First submission

```bash
curl -X POST https://api.example.com/v1/verifications \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: 3f1c9a2e-7b64-4d0f-9a51-2c8e6b1d4f77" \
  -d '{
        "subject": "user_12345",
        "document_type": "passport"
      }'
```

Response:

```
HTTP/1.1 201 Created
Content-Type: application/json

{
  "id": "ver_01HZX8Q2M4",
  "status": "pending",
  "subject": "user_12345",
  "document_type": "passport"
}
```

### Retried duplicate

The client did not receive the response above (network interruption) and retries with the
same key and body:

```bash
curl -X POST https://api.example.com/v1/verifications \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: 3f1c9a2e-7b64-4d0f-9a51-2c8e6b1d4f77" \
  -d '{
        "subject": "user_12345",
        "document_type": "passport"
      }'
```

Response:

```
HTTP/1.1 201 Created
Idempotency-Replayed: true
Content-Type: application/json

{
  "id": "ver_01HZX8Q2M4",
  "status": "pending",
  "subject": "user_12345",
  "document_type": "passport"
}
```

The same verification record (`ver_01HZX8Q2M4`) is returned; no second record is created.

### Key reused with a different body

```bash
curl -X POST https://api.example.com/v1/verifications \
  -H "Authorization: Bearer $API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: 3f1c9a2e-7b64-4d0f-9a51-2c8e6b1d4f77" \
  -d '{
        "subject": "user_67890",
        "document_type": "passport"
      }'
```

Response:

```
HTTP/1.1 422 Unprocessable Entity
Content-Type: application/json

{
  "error": {
    "code": "IDEMPOTENCY_KEY_REUSED",
    "message": "This Idempotency-Key was already used with a different request payload."
  }
}