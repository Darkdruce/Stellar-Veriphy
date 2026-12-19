# Pagination for collection endpoints

Every list endpoint returns results in pages and includes a `pagination` object next to `data`. The rules live in `packages/shared/validation/pagination.ts` (`parsePaginationParams`, `paginate`), so all endpoints accept the same parameters and return the same fields.

## Endpoints

| Endpoint | Sort order | Tie-breaker | Envelope |
|----------|------------|-------------|----------|
| `GET /api/uploads?contentHash=…` | Insertion order (oldest first) | `id` ascending | `{ status, data, pagination }` |
| `GET /api/uploads/sessions?creator=…` | Most recently updated first | `id` descending | `{ status, data, pagination }` |
| `GET /api/disputes` | Newest first (`createdAt` descending) | `id` descending | `{ success, data, pagination }` |
| `GET /api/admin/moderation` | Newest first (`createdAt` descending, `data.items`) | `id` descending | `{ success, data: { items, summary }, pagination }` |
| `GET /api/audit-logs` | Newest first (`createdAt` descending) | `id` descending | `{ success, data, pagination }` |
| `GET /api/versions` | Insertion order (oldest first) | `id` ascending | `{ success, data, pagination }` |

Filters such as `status` or `contentHash` are applied before paging, so `total` counts only the matching records.

### Ordering guarantees

- Each endpoint sorts by the key listed above, then by its tie-breaker, so the order is **total and deterministic**: two records with the same timestamp or insertion time always appear in the same relative order.
- The direction is fixed per endpoint; there is no `sort` or `order` parameter. To reverse a listing, page through it and reverse client-side.
- The order is stable for a given snapshot of the data, but not across writes — see [Records changing during traversal](#records-changing-during-traversal).
- `GET /api/jobs?ids=…` is not paginated. It returns the jobs you asked for, up to 50 IDs, in the order of the requested IDs.

`GET /api/jobs?ids=…` is not paginated. It returns the jobs you asked for, up to 50 IDs.

## Query parameters

| Parameter | Default | Rules |
|-----------|---------|-------|
| `pageSize` | `20` | Whole number from 1 to 100. `limit` works as an alias |
| `page` | `1` | Whole number of 1 or more |
| `cursor` | none | A `nextCursor` or `previousCursor` value from an earlier response. Do not send it together with `page` |

Details:

- **`pageSize` / `limit`** — `limit` is accepted for older clients; if both are sent, `pageSize` wins. Values are parsed as base-10 integers; `0`, negatives, fractions, non-numeric strings and values above `100` are rejected.
- **`page`** — 1-based. `page=0`, negatives and non-integers are rejected. A `page` beyond `totalPages` is not an error: it returns an empty `data` array with `total` and `totalPages` still describing the full result set.
- **`cursor`** — an opaque token copied verbatim from `nextCursor` or `previousCursor`. Sending `cursor` together with `page` is rejected, because the two addressing modes are mutually exclusive. Keep the same `pageSize` (and filters) on every request in a cursor walk; changing them invalidates the position.
- Unknown query parameters are ignored, so filters (`status`, `contentHash`, `creator`, …) can be combined freely with pagination parameters.

Parsing and slicing are implemented once in `packages/shared/validation/pagination.ts` (`parsePaginationParams`, `paginate`); every endpoint uses it, so the rules above apply uniformly.

Invalid values return a validation error (see [validation.md](./validation.md)):

```json
{
  "status": "validation_error",
  "message": "Pagination parameters are invalid.",
  "errors": [{ "field": "pageSize", "message": "Must be at most 100." }]
}
```

Older `{ success }` routes return the same `errors` list with HTTP 400.

## Response metadata

```json
{
  "success": true,
  "data": [ /* up to pageSize items */ ],
  "pagination": {
    "total": 47,
    "page": 2,
    "pageSize": 20,
    "totalPages": 3,
    "hasNextPage": true,
    "hasPreviousPage": true,
    "nextCursor": "bzo0MA",
    "previousCursor": "bzow"
  }
}
```

| Field | Meaning |
|-------|---------|
| `total` | Number of matching records across all pages |
| `page` | 1-based page number of this response |
| `pageSize` | Page size used |
| `totalPages` | `ceil(total / pageSize)`, and at least 1 even when `total` is 0 |
| `hasNextPage` / `hasPreviousPage` | Whether another page exists in that direction |
| `nextCursor` / `previousCursor` | Pass as `cursor` to get the next or previous page. `null` when there is no such page |

## Moving between pages

- **Page numbers:** request `page + 1` while `hasNextPage` is true. Use `totalPages` to draw page links.
- **Cursors:** request `?cursor=<nextCursor>` until `nextCursor` is `null`. Keep the same `pageSize` on every request.

Cursors are opaque. Do not parse or build them. They currently encode an offset, so a record created between two requests can move other records by one position. A later change to keyset cursors will not change the API.

## Records changing during traversal

Pagination is computed against the data as it exists when each request is served; there is no snapshot across requests. Because cursors currently encode an offset, writes between requests can shift the window:

| Change between requests | Effect on an offset-based walk |
|-------------------------|-------------------------------|
| Record **inserted** before the current position | The window shifts forward: the last item of the previous page is returned again on the next page (duplicate) |
| Record **inserted** after the current position | No effect on the current page; it appears later in the walk |
| Record **deleted** before the current position | The window shifts backward: the first item of the next page is skipped (missed record) |
| Record **updated** so it no longer matches the filter | Treated as a delete; `total` shrinks |
| Record **updated** so it now matches the filter | Treated as an insert at its new sort position |
| Record **updated** without changing its sort key | Position is unchanged; the next fetch returns the new values |

Guidance for clients:

- Treat `total` as a point-in-time count, not a promise that later pages will add up to it.
- If you need a consistent view, **re-fetch from page 1** (or restart the cursor walk) after a write, or narrow the request with a stable filter such as `createdAt` bounds or `contentHash` so the result set cannot change underneath you.
- Deduplicate by record `id` when accumulating pages, and do not assume a record appears exactly once.
- Do not cache `nextCursor` across writes and expect it to point at the same records.
- A future switch to keyset cursors will reduce (but not eliminate) shifting; the request/response shape will not change.

## Examples

### Empty result set

`GET /api/disputes?status=open&pageSize=20` when nothing matches:

```json
{
  "success": true,
  "data": [],
  "pagination": {
    "total": 0,
    "page": 1,
    "pageSize": 20,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPreviousPage": false,
    "nextCursor": null,
    "previousCursor": null
  }
}
```

Note that `totalPages` is `1`, not `0`, and both cursors are `null`.

### First page

`GET /api/disputes?pageSize=2` with 5 matching records:

```json
{
  "success": true,
  "data": [
    { "id": "dsp_105", "status": "open", "createdAt": "2024-06-05T10:00:00.000Z" },
    { "id": "dsp_104", "status": "open", "createdAt": "2024-06-04T09:30:00.000Z" }
  ],
  "pagination": {
    "total": 5,
    "page": 1,
    "pageSize": 2,
    "totalPages": 3,
    "hasNextPage": true,
    "hasPreviousPage": false,
    "nextCursor": "bzo0MA",
    "previousCursor": null
  }
}
```

### Subsequent page

`GET /api/disputes?pageSize=2&cursor=bzo0MA` (equivalent to `?pageSize=2&page=2`):

```json
{
  "success": true,
  "data": [
    { "id": "dsp_103", "status": "open", "createdAt": "2024-06-03T12:15:00.000Z" },
    { "id": "dsp_102", "status": "open", "createdAt": "2024-06-02T08:45:00.000Z" }
  ],
  "pagination": {
    "total": 5,
    "page": 2,
    "pageSize": 2,
    "totalPages": 3,
    "hasNextPage": true,
    "hasPreviousPage": true,
    "nextCursor": "bzo0NA",
    "previousCursor": "bzow"
  }
}
```

### Last page

`GET /api/disputes?pageSize=2&cursor=bzo0NA`:

```json
{
  "success": true,
  "data": [
    { "id": "dsp_101", "status": "open", "createdAt": "2024-06-01T07:00:00.000Z" }
  ],
  "pagination": {
    "total": 5,
    "page": 3,
    "pageSize": 2,
    "totalPages": 3,
    "hasNextPage": false,
    "hasPreviousPage": true,
    "nextCursor": null,
    "previousCursor": "bzo0Mg"
  }
}
```

The walk ends when `nextCursor` is `null` (or `hasNextPage` is `false`). The final page may contain fewer than `pageSize` items.

## Adding pagination to a new endpoint

```ts
import { paginate } from "@stellarveriphy/shared";
import { readPagination, respond } from "@/lib/server/http";

export async function GET(req: Request) {
  const pageParams = readPagination(req);            // 422 on bad params
  if ("response" in pageParams) return pageParams.response;

  const items = (await loadItems()).sort(newestFirst); // filter + sort first
  const page = paginate(items, pageParams.value);
  return respond(200, { status: "ok", data: page.items, pagination: page.pagination });
}
```

For `{ success }` routes, call `parsePaginationParams(searchParams)` and return `legacyValidationError(result.errors)` when it fails.
