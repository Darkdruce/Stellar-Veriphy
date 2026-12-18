# Runbook: Reindex Failures

> Closes #999. Companion to the [Record Reindexing Operator Guide](reindexing.md) and [job recovery](job-recovery.md).

Use this runbook when a selective reindex (`POST /api/admin/reindex`) does not finish, finishes partially, or leaves verification/provenance data stale.

Reindexing only refreshes **derived** data. It must never be used to edit source verification records or on-chain provenance. The steps below keep that guarantee.

## Symptoms

- `GET /api/admin/reindex/:id` returns `status: "dead"` or has a non-null `lastErrorCode`.
- The job stays `running` with no change in `progress.completed` across several polls.
- The job is `succeeded`, but lookups for the targeted hashes or verification IDs still return stale results.
- Error logs contain `INVALID_CHECKPOINT`, `REINDEX_UNAVAILABLE`, or `ABORTED`.
- The `reindex` queue depth grows while other queues drain normally.

## Safe first checks (read-only)

1. **Get every chunk.** One request is split into chunks of up to 100 items. All chunks share the `correlationId` returned by the `POST`. Check the status of each `jobId`, not just the first.
2. **Read the job state.** Record `status`, `attempts`, `lastErrorCode`, `progress` (`completed`/`total`), `startedAt`, and `finishedAt`.
3. **Check the error code:**

   | Code | Meaning | First action |
   |---|---|---|
   | `REINDEX_UNAVAILABLE` | Worker started without a reindex store | Check the deployment config. Do not resubmit until it is fixed |
   | `INVALID_CHECKPOINT` | Saved offset is larger than the current target count | The target set changed. Resubmit a fresh request (do not force-retry) |
   | `ABORTED` | Job hit its per-attempt timeout or was cancelled | Check database latency, then let the queue retry or resubmit smaller chunks |
   | other / null with `dead` | Record refresh threw an error | Look in the logs for the failing record ID |

4. **Check dependencies.** Look at MongoDB health and pool saturation ([database-pool-saturation.md](database-pool-saturation.md)), and at [health checks](health-checks.md).
5. **Confirm the source is correct.** If the source verification record itself is wrong, reindexing cannot fix it. Stop and fix the source first.

## Recovery

1. **Let retries finish.** Jobs resume from the last saved checkpoint (every 100 records), so a retry does not redo completed batches.
2. **Resubmit only the failed scope.** Collect the IDs or hashes from failed chunks and submit a new request with the same `scope` and at most 500 targets. Reindexing is idempotent, so reprocessing a record is safe.
3. **Do not change `scope`** between `contentHashes` and `verificationIds` while recovering. Use the same identifier type as the original request so the audit trail stays comparable.
4. **Do not edit records by hand** in the verifications or provenance collections to "fix" derived data. Provenance integrity depends on derived data always being recomputed from source.
5. **Verify.** After the jobs reach `succeeded`, spot-check several targets through the public lookup API and compare them with the source records.
6. **Record the incident.** Note the `correlationId`, affected targets, cause, and resolution in the incident log or the [compliance audit trail](../legal/compliance-audit-trail.md) when records were user-visible.

## Escalation criteria

Escalate to the backend on-call and follow [incident severity escalation](incident-severity-escalation.md) when:

- The same chunk reaches `dead` again after one resubmission.
- `REINDEX_UNAVAILABLE` appears in production.
- More than 10% of targets in a request fail, or more than one request is failing at once.
- Derived data is still wrong after a `succeeded` reindex. This may mean source data is corrupted.
- Any provenance record appears to have been changed by the reindex. Treat this as a SEV-1 integrity incident.
