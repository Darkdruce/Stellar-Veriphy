# Server-side validation

All request validation is built from one set of shared rules, so a wallet address, a hash or a text limit is checked the same way in the browser and on every endpoint.

## Where the rules live

| Module | Contents |
|--------|----------|
| `packages/shared/validation/fields.ts` | Field rules: `textField`, `stellarAddressField`, `sha256Field`, `enumField`, `integerField`, `stringListField`, `rejectUnknownFields`, `requireObject`, `toValidationResult` |
| `packages/shared/validation/stellar.ts` | Stellar StrKey public key check, including the checksum |
| `packages/shared/validation/hash.ts` | SHA-256 normalization and checks |
| `packages/shared/validation/manifest.ts` | `validateManifest` |
| `packages/shared/validation/upload.ts` | `validateUploadMetadata` and `checkFileFields` |
| `packages/shared/validation/uploadSession.ts` | Resumable upload session start and update |
| `packages/shared/validation/profile.ts` | `validateUserProfile` (wallet address, display name, bio, email, website) |
| `packages/shared/validation/pagination.ts` | Pagination query parameters |
| `frontend/lib/server/validators.ts` | Route request validators for disputes, the moderation queue and certificate regeneration |
| `frontend/lib/server/http.ts` | `validationError`, `readValidated`, `readPagination`, `legacyValidationError` |

## Error format

Every validator returns `ValidationResult<T>`, which is either `{ ok: true, value }` with normalized input or `{ ok: false, errors }`. Each error has this shape:

```json
{ "field": "manifest.creator", "message": "The key checksum is invalid.", "hint": "The address may contain a typo. Copy it again from your wallet." }
```

`field` is a dotted path into the request body. Array items use their index, for example `evidence.0.type`. `hint` is optional.

Routes using the `{ status }` envelope return **422**:

```json
{ "status": "validation_error", "message": "The request is invalid. See `errors` for details.", "errors": [ … ] }
```

Older routes using the `{ success }` envelope return **400** with the same `errors` list:

```json
{ "success": false, "error": "contentHash: Hash is empty.", "errors": [ … ] }
```

## Shared rules

| Input | Rule | Normalized to |
|-------|------|---------------|
| Stellar address | `G…`, 56 chars, valid base32 and CRC16 checksum. Secret keys (`S…`) get a dedicated warning | Trimmed, uppercase |
| SHA-256 hash | 64 hex chars. `0x` and `sha256:` prefixes and whitespace are accepted | Lowercase hex |
| Text | Optional `minLength`, `maxLength`, `singleLine` (rejects control characters), `pattern` | Trimmed. An empty optional value becomes absent |
| Enum | Must be one of the listed values. The hint lists them | Unchanged |
| Integer | Whole number with optional `min` and `max` | Unchanged |
| String list | Array of strings with optional `maxItems`, `itemMaxLength`, `lowercase`, `unique` | Trimmed, empty items dropped |
| Unknown fields | Rejected wherever a validator calls `rejectUnknownFields` | |

## Writing a validator

```ts
import { requireObject, rejectUnknownFields, sha256Field, stellarAddressField, textField, toValidationResult } from "@stellarveriphy/shared";

export function validateThing(input: unknown) {
  const body = requireObject(input);
  if (!body.ok) return body;
  const errors: FieldError[] = [];
  rejectUnknownFields(body.value, ["owner", "contentHash", "note"], errors);
  const owner = stellarAddressField(body.value, "owner", { required: true }, errors);
  const contentHash = sha256Field(body.value, "contentHash", { required: true }, errors);
  const note = textField(body.value, "note", { maxLength: 500 }, errors);
  return toValidationResult(errors, () => ({ owner: owner!, contentHash: contentHash!, note }));
}
```

In a route:

```ts
const parsed = await readValidated(req, validateThing);   // 415 / 400 / 422 handled
if ("response" in parsed) return parsed.response;
```

Do not write new regexes for wallet addresses or hashes. A regex such as `/^G[A-Z2-7]{55}$/` accepts addresses with a typo, because it skips the checksum.

## Example responses

The examples below use placeholder values only. Addresses, hashes, tokens and URLs are sanitized; never paste real keys, credentials or production URLs into documentation or tests.

### Success

A validated request returns the normalized input alongside the resource. Machine-readable fields (`status`, `data`) are stable; `message` is safe to show to a user.

```json
{
  "status": "ok",
  "message": "Verification created.",
  "data": {
    "id": "ver_0000000000000000",
    "owner": "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
    "contentHash": "0000000000000000000000000000000000000000000000000000000000000000",
    "note": "Example note",
    "createdAt": "2025-01-01T00:00:00.000Z"
  }
}
```

### Validation errors

Routes using the `{ status }` envelope return **422** with a human-readable `message` and a machine-readable `errors` list. Each error carries `field`, `message` and an optional `hint`.

```json
{
  "status": "validation_error",
  "message": "The request is invalid. See `errors` for details.",
  "errors": [
    {
      "field": "owner",
      "message": "The key checksum is invalid.",
      "hint": "The address may contain a typo. Copy it again from your wallet."
    },
    {
      "field": "contentHash",
      "message": "Hash is empty."
    },
    {
      "field": "note",
      "message": "Must be at most 500 characters."
    }
  ]
}
```

Older routes using the `{ success }` envelope return **400**. The `error` string is a human-readable summary; `errors` keeps the same machine-readable shape.

```json
{
  "success": false,
  "error": "contentHash: Hash is empty.",
  "errors": [
    { "field": "contentHash", "message": "Hash is empty." }
  ]
}
```

Unknown fields are reported the same way, so clients can surface them without parsing the summary text:

```json
{
  "status": "validation_error",
  "message": "The request is invalid. See `errors` for details.",
  "errors": [
    { "field": "extraField", "message": "Unknown field." }
  ]
}
```

### Authorization errors

Missing or invalid credentials return **401**. The client should not retry until it has a new credential.

```json
{
  "status": "unauthorized",
  "code": "UNAUTHORIZED",
  "message": "Authentication is required.",
  "retryable": false
}
```

Authenticated callers without permission for the resource return **403**. The response never reveals whether the resource exists.

```json
{
  "status": "forbidden",
  "code": "FORBIDDEN",
  "message": "You do not have permission to access this resource.",
  "retryable": false
}
```

### Retryable errors

Provider and transient failures return a machine-readable `retryable` flag, a `code` and, when known, a `Retry-After` header in seconds. Clients should honor `Retry-After` and use bounded retries with backoff; retries are capped so a persistent failure surfaces instead of looping.

```http
HTTP/1.1 503 Service Unavailable
Content-Type: application/json
Retry-After: 5

{
  "status": "provider_unavailable",
  "code": "PROVIDER_UNAVAILABLE",
  "message": "The verification provider is temporarily unavailable. Please try again shortly.",
  "retryable": true,
  "retryAfterSeconds": 5
}
```

A rate-limited response uses the same shape with **429**:

```http
HTTP/1.1 429 Too Many Requests
Content-Type: application/json
Retry-After: 30

{
  "status": "rate_limited",
  "code": "RATE_LIMITED",
  "message": "Too many requests. Please slow down and try again.",
  "retryable": true,
  "retryAfterSeconds": 30
}
```

When retries are exhausted, the final response is non-retryable so clients stop:

```json
{
  "status": "provider_unavailable",
  "code": "PROVIDER_UNAVAILABLE",
  "message": "The verification provider is temporarily unavailable. Please try again shortly.",
  "retryable": false,
  "attempts": 3
}
```

Client guidance:

- Retry only when `retryable` is `true` and the status is **429**, **502**, **503** or **504**.
- Wait at least `Retry-After` (or `retryAfterSeconds`) before the next attempt.
- Cap attempts (for example, 3) and back off exponentially between them.
- Never retry **400**, **401**, **403** or **422** responses unchanged.
- Log `code` and `status` for diagnostics; do not log request bodies, tokens or full addresses.
