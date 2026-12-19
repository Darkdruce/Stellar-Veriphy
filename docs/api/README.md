# StellarVeriphy HTTP API

The API is served by Next.js route handlers under `frontend/app/api`.

- [Versioning](./versioning.md): how to select a version, how deprecations are announced, and how to migrate
- [Errors](./errors.md): the error response shape, error codes, and retry guidance
- [Version negotiation](#version-negotiation): supported contract versions, discovery, fallback, and unsupported-version errors
- [Request correlation](#request-correlation): the `X-Request-Id` header and how it links responses to server logs
- [Rate limits](./rate-limits.md): frontend and backend API limits, identity tiers, and retry timing
- [Webhook signatures](./webhooks.md): signature verification, secret rotation, timestamp validation, and replay protection

## Conventions

| Topic | Convention |
|---|---|
| Base path | `/api/v1/...` (or `/api/...` with an `X-API-Version` header) |
| Request body | JSON, sent with `Content-Type: application/json` |
| Success body | `{ "data": ... }` |
| Error body | `{ "error": { code, message, retryable, requestId, details? } }` |
| Correlation | Every response includes `X-Request-Id`. If you send a safe `X-Request-Id`, the server reuses it. |
| Auth | `Authorization: Bearer <token>` (interim; tokens are configured through the `API_TOKENS` env var) |

From the browser, use `apiRequest` in `frontend/lib/api/client.ts`. It sends the version header, unwraps `data`, and throws an `ApiClientError` that has `retryable`, `shouldAlertUser` and `fieldErrors` set.

## Version negotiation

The API contract is versioned. The currently supported contract version is **`v1`**.

### Selecting a version

Clients can select a version in either of two ways:

1. **Path prefix** (recommended): `/api/v1/...`
2. **Header**: send `X-API-Version: v1` on any request under `/api/...`

If both are supplied, the path prefix wins. The header is intended for clients that cannot change their request paths.

### Discovering supported versions

- `GET /api/health` is unversioned and always available. It reports the supported versions in its response body (`supportedVersions`) and echoes the negotiated version in the `X-API-Version` response header.
- The `X-API-Version` response header is present on every versioned response and states the contract version the server actually applied.

### Fallback behavior

When a request supplies **no** version (no path prefix and no `X-API-Version` header), the server falls back to the latest supported version (`v1`) and reports it in the `X-API-Version` response header. Clients should still pin a version explicitly so that a future default change does not affect them.

### Unsupported versions

If a client requests a version that is not supported (for example `/api/v2/...` or `X-API-Version: v2`), the request is rejected with `400` and the error code `UNSUPPORTED_API_VERSION`. The error is actionable: `error.details.supportedVersions` lists the versions the server accepts, and `error.details.requestedVersion` echoes what was sent. See [Errors](./errors.md) for the full error envelope.

```json
{
  "error": {
    "code": "UNSUPPORTED_API_VERSION",
    "message": "API version 'v2' is not supported. Supported versions: v1.",
    "retryable": false,
    "requestId": "req_01H...",
    "details": {
      "requestedVersion": "v2",
      "supportedVersions": ["v1"]
    }
  }
}
```

## Request correlation

Every response — success or error — includes a non-sensitive `X-Request-Id` header. The identifier contains no user data, tokens or other sensitive values, so it is safe to log and to share with support.

- **Client-supplied IDs:** if you send a safe `X-Request-Id` (1–128 chars of `A–Z`, `a–z`, `0–9`, `-`, `_`, `.`), the server reuses it. Unsafe or malformed values are ignored and a fresh ID is generated.
- **Error payloads:** the same identifier is returned as `error.requestId` in the error body, so a client-visible failure can be matched to its response header.
- **Server logs:** the same identifier is attached to the structured log records emitted while handling the request, which lets you connect a client-visible failure to its server-side diagnostic record.

When reporting a problem, include the `X-Request-Id` value (or `error.requestId`) so the corresponding server logs can be located.

## Authentication (interim)

Until wallet-signature sessions exist, tokens are configured on the server:

```
API_TOKENS="tokenA:admin:ops-team,tokenB:moderator:mod-alice,tokenC:user:GABC...XYZ"
```

The format is `token:role:subject`. Roles are `admin`, `moderator` and `user`. For a `user` token, the subject must be that user's Stellar address.

## Endpoints (v1)

### `GET /api/health`

This is an unversioned liveness check. It also reports the supported API contract versions (`supportedVersions`) for version discovery.

### `POST /api/v1/users/onboarding`

Creates a user account. No auth is required.

| Field | Required | Rules |
|---|---|---|
| `displayName` | yes | 2–64 chars |
| `email` | yes | valid email, ≤ 254 chars |
| `stellarAddress` | yes | Stellar public key (`G` + 55 base32 chars) |
| `acceptedTerms` | yes | must be `true` |
| `bio` | no | ≤ 500 chars |

Responses:

- `201` with the profile on success
- `422 VALIDATION_FAILED` if any field is invalid
- `409 CONFLICT` if the address is already registered

### `GET /api/v1/users/{address}/profile`
### `PATCH /api/v1/users/{address}/profile`

Requires the user's own token or an admin token.

`PATCH` is a partial update of `displayName`, `email` and `bio`. Fields you leave out are unchanged. The required fields (`displayName`, `email`) can't be cleared: sending them blank or `null` returns the same `required` error that onboarding returns. Send `bio: null` to clear the bio. `stellarAddress` can't be changed.

Both endpoints use the field rules in `frontend/lib/validation/user.ts`. Client forms should import the same module, so client-side checks and server responses always agree.

### `POST /api/v1/records/bulk-status`

Changes the verification status of several records at once. Requires an `admin` or `moderator` token.

```json
{
  "ids": ["rec_1", "rec_2"],
  "status": "failed",
  "reason": "Manifest hash mismatch",
  "atomic": true
}
```

| Field | Required | Rules |
|---|---|---|
| `ids` | yes | 1–100 unique, non-empty strings |
| `status` | yes | `pending`, `processing`, `certified` or `failed` |
| `reason` | only when `status` is `failed` | ≤ 500 chars |
| `atomic` | no (default `true`) | `true`: if any record can't be updated, none are. `false`: valid records are updated and failures are reported. |

**Permissions:** Admins can set any status. Moderators can set `pending`, `processing` or `failed`, but not `certified`. Anyone else gets `403 FORBIDDEN`. A forbidden target status rejects the whole request before any record is examined.

**Allowed transitions:**

| From | To |
|---|---|
| `pending` | `processing`, `failed` |
| `processing` | `pending`, `certified`, `failed` |
| `failed` | `pending` |
| `certified` | none (terminal) |

Setting a record to the status it already has succeeds with `changed: false`.

**Success (`200`):**

```json
{
  "data": {
    "atomic": false,
    "summary": { "requested": 2, "succeeded": 1, "failed": 1, "changed": 1 },
    "results": [
      { "id": "rec_1", "ok": true, "previousStatus": "processing", "status": "failed", "changed": true },
      { "id": "rec_2", "ok": false, "error": { "code": "invalid_transition", "message": "Cannot change status from certified to failed." } }
    ]
  }
}
```

**Atomic rejection (`422 BULK_UPDATE_REJECTED`):** No records were written. `error.details` has the same `summary` and `results` structure, so the client can show which records blocked the batch.

Per-item error codes are `not_found` and `invalid_transition`.
