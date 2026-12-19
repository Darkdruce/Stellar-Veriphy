# Payload Size Limits

This document describes the request and response size boundaries enforced by the API. Integrators should use these limits when designing clients, batching requests, and handling uploads.

All limits are configurable by the operator. The defaults listed below apply unless the deployment overrides them.

## Summary of limits

| Limit | Configuration key | Default | Applies to |
| --- | --- | --- | --- |
| JSON request body | `config.http.maxBodyBytes` | 64 KiB (65,536 bytes) | All endpoints that accept a JSON request body |
| Media upload | `config.http.maxUploadBytes` | 25 MiB (26,214,400 bytes) | Upload endpoints (`POST /v1/uploads`, `PUT /v1/uploads/{id}/parts/{part}`) |
| Response body | `config.http.maxResponseBytes` | 10 MiB (10,485,760 bytes) | All endpoints that return a response body |

Limits are measured in bytes of the raw request or response body, before any decompression. If a client sends a compressed request body (`Content-Encoding: gzip`), the limit applies to the compressed size as received on the wire.

## JSON request body limit

`config.http.maxBodyBytes` (default 64 KiB) caps the size of JSON request bodies.

**Subject to this limit:**

- `POST`, `PUT`, and `PATCH` requests with `Content-Type: application/json`
- Batch endpoints such as `POST /v1/batch` (the entire batch envelope counts toward the limit)

**Not subject to this limit:**

- `GET` and `DELETE` requests (which have no request body)
- Media upload endpoints, which use `config.http.maxUploadBytes` instead
- Requests with `Content-Type: multipart/form-data`, which are rejected on JSON-only endpoints

If you need to send more data than the JSON limit allows, split the work across multiple requests or use a media upload endpoint.

## Media upload limit

`config.http.maxUploadBytes` (default 25 MiB) caps the size of each individual upload part.

**Subject to this limit:**

- `POST /v1/uploads` — the initial upload request body
- `PUT /v1/uploads/{id}/parts/{part}` — each part upload

The limit applies per part, not to the total size of a multipart upload. A multipart upload may consist of many parts, each within `config.http.maxUploadBytes`. The total upload size is bounded by the number of parts permitted for the upload session; see the upload session response for `maxParts`.

## Response size limit

`config.http.maxResponseBytes` (default 10 MiB) caps the size of any response body the API will produce.

**Subject to this limit:**

- All endpoints that return a response body, including list endpoints and export endpoints

If a response would exceed the limit, the API does not truncate it silently. Instead, it returns a `413` error (see below) with remediation guidance. To retrieve large result sets, use pagination (see [Pagination](./pagination.md)) and request smaller pages via the `limit` query parameter.

## Oversized request response

When a request exceeds an applicable limit, the API rejects it with HTTP status `413 Payload Too Large` and a structured JSON error body. The request is not processed.

### Response format

```json
{
  "error": {
    "code": "payload_too_large",
    "message": "Request body exceeds the maximum allowed size.",
    "limitBytes": 65536,
    "receivedBytes": 98304,
    "remediation": "Reduce the request body to 65536 bytes or fewer, or split the payload across multiple requests. See https://docs.example.com/api/payload-limits for details."
  }
}
```

### Fields

| Field | Type | Description |
| --- | --- | --- |
| `error.code` | string | Always `payload_too_large` for size-limit violations. |
| `error.message` | string | Human-readable description of the violation. |
| `error.limitBytes` | integer | The limit that was exceeded, in bytes. |
| `error.receivedBytes` | integer | The size of the request body as received, in bytes. May be omitted when the size could not be determined (for example, when the request was rejected before the body was fully read). |
| `error.remediation` | string | Actionable guidance describing how to resolve the error. |

### Example: oversized JSON request

```http
POST /v1/items HTTP/1.1
Host: api.example.com
Content-Type: application/json
Content-Length: 98304

{"items": [ ... 96 KiB of JSON ... ]}
```

Response:

```http
HTTP/1.1 413 Payload Too Large
Content-Type: application/json

{
  "error": {
    "code": "payload_too_large",
    "message": "Request body exceeds the maximum allowed size.",
    "limitBytes": 65536,
    "receivedBytes": 98304,
    "remediation": "Reduce the request body to 65536 bytes or fewer, or split the payload across multiple requests. See https://docs.example.com/api/payload-limits for details."
  }
}
```

### Example: oversized upload part

```http
PUT /v1/uploads/up_123/parts/1 HTTP/1.1
Host: api.example.com
Content-Type: application/octet-stream
Content-Length: 31457280

<30 MiB of binary data>
```

Response:

```http
HTTP/1.1 413 Payload Too Large
Content-Type: application/json

{
  "error": {
    "code": "payload_too_large",
    "message": "Upload part exceeds the maximum allowed size.",
    "limitBytes": 26214400,
    "receivedBytes": 31457280,
    "remediation": "Split the upload into parts of 26214400 bytes or fewer and retry the part upload. See https://docs.example.com/api/payload-limits for details."
  }
}
```

## Handling `413` responses

Clients should treat `413` as a non-retryable error for the same payload. Recommended handling:

1. Read `error.limitBytes` and `error.receivedBytes` to determine how much to reduce the payload.
2. Follow `error.remediation` for the specific corrective action.
3. For JSON endpoints, split the payload across multiple requests or use a media upload endpoint.
4. For upload endpoints, split the data into smaller parts and retry each part.

Do not retry the identical request; it will fail with the same error.

## Related documentation

- [Pagination](./pagination.md) — retrieving large result sets within the response size limit
- [Manifest schema](../manifest-schema.md) — schema constraints and field-level size guidance
- [API overview](./README.md) — authentication, versioning, and error format