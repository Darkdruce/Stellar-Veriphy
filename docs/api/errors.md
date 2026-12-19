# Error responses

Every failure, whether expected or not, returns the same JSON shape:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "One or more fields are invalid.",
    "retryable": false,
    "requestId": "0b6c1f0e-5d1e-4f8e-9a51-2a8f1f0c7d3e",
    "details": {
      "fields": [
        { "field": "email", "code": "required", "message": "Email is required." }
      ]
    }
  }
}
```

| Field | Meaning |
|---|---|
| `code` | A stable, machine-readable identifier. Branch on this, not on `message`. |
| `message` | A human-readable message that is safe to show to end users. |
| `retryable` | `true` means sending the same request later may succeed. `false` means the user (or the client code) must change something. |
| `retryAfterSeconds` | Optional. The minimum time to wait before retrying. The same value is also sent in the `Retry-After` header. |
| `requestId` | Matches the `X-Request-Id` header and the server logs. Show it in "contact support" messages. |
| `details` | Optional structured context. `details.fields` lists field-level validation errors. |

## Deciding what to do

```
retryable === true   → retry with backoff (respect Retry-After); show a transient notice if it keeps failing
retryable === false  → don't retry; alert the user:
                         VALIDATION_FAILED → show details.fields next to the matching inputs
                         UNAUTHENTICATED   → prompt the user to sign in
                         FORBIDDEN         → explain that they lack permission
                         INTERNAL_ERROR    → generic error, plus requestId for support
```

`ApiClientError` in `frontend/lib/api/client.ts` implements this logic. Check `error.retryable`, `error.shouldAlertUser` or `error.fieldErrors`. When the body isn't in this shape (for example, an HTML page from a proxy, or a network failure), the client builds an equivalent error: network failures become `NETWORK_ERROR` with `retryable: true`, and 502/503/504/429 responses are marked retryable.

## Codes

| Code | HTTP | Retryable |
|---|---|---|
| `BAD_REQUEST` | 400 | no |
| `INVALID_JSON` | 400 | no |
| `UNSUPPORTED_API_VERSION` | 400 | no |
| `UNAUTHENTICATED` | 401 | no |
| `SESSION_INVALID` | 401 | no |
| `SESSION_EXPIRED` | 401 | no |
| `SESSION_REVOKED` | 401 | no |
| `SESSION_REFRESH_SUPERSEDED` | 409 | yes |
| `FORBIDDEN` | 403 | no |
| `NOT_FOUND` | 404 | no |
| `CONFLICT` | 409 | no |
| `VALIDATION_FAILED` | 422 | no |
| `BULK_UPDATE_REJECTED` | 422 | no |
| `RATE_LIMITED` | 429 | yes |
| `INTERNAL_ERROR` | 500 | no |
| `SERVICE_UNAVAILABLE` | 503 | yes |
| `UPSTREAM_TIMEOUT` | 504 | yes |

The server may add new codes. Clients must handle codes they don't recognize by using `retryable`.

## Verification error codes

Verification endpoints (`/api/verification/*`) return the same error envelope, but use the codes defined in `backend/src/verification-errors.ts`. Each code has a fixed category, `retryable` flag, user-facing `message` and recommended client `action`.

| Code | Category | HTTP | Retryable | Message | Action |
|---|---|---|---|---|---|
| `INVALID_INPUT` | `validation` | 422 | no | "The verification request contains invalid or missing fields." | Fix the request using `details.fields` and resubmit. |
| `ACCESS_DENIED` | `authorization` | 403 | no | "You do not have permission to perform this verification." | Prompt the user to sign in or request access. |
| `PROVIDER_TIMEOUT` | `upstream` | 504 | yes | "The verification provider did not respond in time." | Retry with backoff, respecting `retryAfterSeconds` / `Retry-After`. |
| `PROVIDER_UNAVAILABLE` | `upstream` | 503 | yes | "The verification provider is temporarily unavailable." | Retry with backoff, respecting `retryAfterSeconds` / `Retry-After`. |
| `PROVIDER_INVALID_RESPONSE` | `upstream` | 502 | no | "The verification provider returned an unexpected response." | Do not retry automatically; surface `requestId` to support. |
| `CONFIGURATION_ERROR` | `server` | 500 | no | "Verification is not configured correctly." | Do not retry; report `requestId` to support. |
| `VERIFICATION_REJECTED` | `business` | 422 | no | "The verification was rejected." | Show the reason to the user; they must change their input before trying again. |
| `CANCELLED` | `client` | 409 | no | "The verification was cancelled." | Do not retry; start a new verification if the user still needs one. |
| `INTERNAL_ERROR` | `server` | 500 | no | "An unexpected error occurred during verification." | Do not retry; show a generic error and `requestId` for support. |

Notes:

- `category` is included in `details.category` so clients can group errors without matching on `code`.
- `retryable` is authoritative: if a future code is added, branch on `retryable` rather than on the code list.
- `PROVIDER_TIMEOUT` and `PROVIDER_UNAVAILABLE` include `retryAfterSeconds` when the provider supplies a hint; the same value is sent in the `Retry-After` header.
- `INVALID_INPUT` populates `details.fields` using the field error codes documented below.

### Sample verification failure response

```http
HTTP/1.1 503 Service Unavailable
Content-Type: application/json
X-Request-Id: 7f3a9c2e-1b4d-4e6a-9c8f-2d5e6a7b8c9d
Retry-After: 15

{
  "error": {
    "code": "PROVIDER_UNAVAILABLE",
    "message": "The verification provider is temporarily unavailable.",
    "retryable": true,
    "retryAfterSeconds": 15,
    "requestId": "7f3a9c2e-1b4d-4e6a-9c8f-2d5e6a7b8c9d",
    "details": {
      "category": "upstream"
    }
  }
}
```

A validation failure from the same endpoint:

```http
HTTP/1.1 422 Unprocessable Entity
Content-Type: application/json
X-Request-Id: 2c8e4f1a-6d3b-4a7c-8e9f-1b2c3d4e5f6a

{
  "error": {
    "code": "INVALID_INPUT",
    "message": "The verification request contains invalid or missing fields.",
    "retryable": false,
    "requestId": "2c8e4f1a-6d3b-4a7c-8e9f-1b2c3d4e5f6a",
    "details": {
      "category": "validation",
      "fields": [
        { "field": "documentNumber", "code": "required", "message": "Document number is required." }
      ]
    }
  }
}
```

### Field error codes (`details.fields[].code`)

The codes are `required`, `invalid_type`, `too_short`, `too_long`, `invalid_format`, `must_accept` and `unknown_field`. The messages come from `frontend/lib/validation/fields.ts`, so every endpoint uses the same wording.

## Unknown failures

When anything other than an `ApiError` is thrown inside a route wrapped with `defineRoute`:

- Timeouts (`AbortError`, `TimeoutError`, `ETIMEDOUT`) become `UPSTREAM_TIMEOUT` (retryable).
- Connection failures (`ECONNREFUSED`, `ECONNRESET`, `ENOTFOUND`, …) become `SERVICE_UNAVAILABLE` (retryable).
- Everything else becomes `INTERNAL_ERROR`. This is **not** retryable, because the server can't know whether the operation was idempotent or whether the fault is transient.

The original error's message, stack and name are written to the server log, together with the `requestId`. None of them appear in the response. Only the `message` and `details` of an explicitly thrown `ApiError` are public, so never put secrets, queries or internal identifiers in them.

## Throwing errors in route code

```ts
throw new ApiError("NOT_FOUND", { message: "Record not found." });
throw ApiError.validation([{ field: "email", code: "required", message: "Email is required." }]);
throw new ApiError("RATE_LIMITED", { retryAfterSeconds: 30 });
```
