# Tenant deletion verification workflow

Use this workflow with the [privacy request guide](privacy-request-handling.md) and [retention policy](data-retention-policy.md). This is an operator verification procedure; it does not implement a tenant purge endpoint. Do not equate soft deletion with erasure.

## Authorize and review scope

Record request ID, verified tenant administrator authorization, tenant identifier, operator, independent reviewer, and target completion date in a restricted case record. Never use an unverified tenant ID from a public issue as deletion authority.

Before deletion, the operator and reviewer must approve a tenant ownership map and dependency inventory. For each store record the tenant selector, linked record selectors, count, deletion method, and owner. Include:

- Backend databases, soft-deleted records, derived indexes, and retention cleanup exclusions.
- Frontend server file collections under `VERIPHY_DATA_DIR` (or `.data`), uploads and upload sessions, verification records, and associated files.
- Object storage and replicas, search indexes, caches, queued work, failed jobs, exports, and processor copies.
- Credentials, sessions, integrations, scheduled jobs, telemetry, logs, and compliance audit entries.
- Browser copies requiring user action, backups, and immutable public ledger records.

Mark stores not deployed as not applicable with evidence. Do not infer tenant ownership from a wallet or creator field without a reviewed mapping. Include shared records and prove that other tenants' data will remain intact. Missing ownership mappings block completion.

## Contain and delete

1. Disable tenant writes, sessions, integrations, scheduled jobs, and processing before the deletion snapshot. Drain or cancel queued work so it cannot recreate data.
2. Capture counts and evidence references without copying payloads into the case record.
3. Delete active operational copies using the reviewed selectors, then remove derived copies and obtain processor acknowledgments.
4. Track each failed step with owner, error, retry date, and attempt history. Retries must be safe after partial completion. Keep the case open while any required store is unverified.
5. Independently query each store and derived system after deletion. Record zero remaining records or an approved retention exception. Check that a representative other tenant remains unaffected and that old credentials and jobs cannot recreate tenant data.

## Exceptions, backups, and legal holds

| Store / backup ID | Remaining category and count | Policy reference / hold ID and reason | Restricted custodian / access | Expiry or hold review date | Disposal owner / evidence |
|---|---|---|---|---|---|
| | | | | | |

For backups record snapshot dates, scheduled expiry, deletion feasibility, and restore controls. A restore must reapply the deletion ledger before data becomes accessible or processing resumes. For a legal hold record authorization, scope, periodic review, and disposal after release. Do not invent a retention period for an undocumented store: obtain a reviewed policy decision first. Explain permanent on-chain records and browser copies separately to the requester.

## Auditable completion summary

Retain a restricted summary containing request ID, scoped tenant reference, approved inventory version, start/end timestamps, operator and reviewer, before/after counts per store, verification methods and evidence references, processor acknowledgments, retry history, and every retained-data exception with owner and expiry. Avoid raw personal data and deleted payloads.

The independent reviewer signs and dates one outcome: **verified deletion**, **verified deletion with documented retention exceptions**, or **incomplete**. Unknown stores, failed checks, and unapproved retention require an incomplete outcome. Record a compliance audit event using the existing request-handling process and send the requester a summary of deletion, remaining copies, reasons, and expected expiry. Track exception disposal to completion separately; retained backups must never be described as already erased.
