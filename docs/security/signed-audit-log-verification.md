# Signed Audit Log Verification Guide

This guide explains how a reviewer can independently validate StellarVeriphy operational and provenance audit records using only public information and artifacts supplied to the reviewer. No private key, admin token, database credential, or platform account is required except where noted.

"Public information" means contract IDs, transaction hashes, on-chain events and contract state, provider public keys, TEE hashes, exported JSON records, webhook headers/bodies, and receipts or head hashes retained outside the exporter's database.

## Record types and what each proves

| Record type | Crypto mechanism | Trust anchor | What it proves | What it cannot prove alone |
|---|---|---|---|---|
| Oracle / provenance attestation | Ed25519 signature over exact payload bytes, verified on-chain by `oracle.verify_attestation` | `registry` approved provider key and TEE code-hash allow-list, changed through governance | The holder of the registered provider key signed this exact payload; TEE hash was approved when the transaction executed | That the signer's key was not compromised, or that off-chain content matches real-world facts |
| Moderation audit trail | Unkeyed SHA-256 hash chain | Externally retained head hash and admin-exported entries | Entries were not edited, reordered, or removed between genesis and the anchored head | That the original writer did not omit events at creation time |
| Backend audit export | Unkeyed SHA-256 digest of canonical JSON (`sorted-json-v1`) plus separate receipt | Receipt retained in append-only/WORM storage, or independently recorded digest | Payload matches the digest recorded at export time | That the runtime database administrator did not tamper with both payload and receipt; that the export is an atomic cross-collection snapshot |
| Client operational audit log (`sv_audit_events`) | Unkeyed SHA-256 hash chain in browser `localStorage` | None beyond the browser/profile owner | Local entries were not accidentally edited or reordered | Independent authenticity or completeness; a local user can rewrite the whole chain |
| Outbound webhook | HMAC-SHA256 over `<timestamp>.<raw body>` | Shared signing secret exchanged out-of-band | Request came from a holder of the signing secret and is fresh | Proves nothing about records not delivered by webhook |

If a reviewer needs stronger assurance than an unkeyed hash chain provides, anchor the head hash or digest in a system the audited operator cannot write to (for example a signed review report, a ticket in the reviewer's own system, or an independent append-only store) and compare that anchor on each review.

---

## 1. Oracle and provenance attestations (Ed25519)

### What is signed

The oracle payload is signed with Ed25519 (64-byte signature) by an oracle provider/TEE key and submitted to `contracts/oracle.verify_attestation(provider, tee_hash, payload, signature)`. The contract checks that `provider` is an active registry provider, that `tee_hash` is an approved TEE code hash, and then calls `env.crypto().ed25519_verify(&provider, &payload, &signature)`.

- **Signed bytes:** the exact raw `payload` bytes. Do not deserialize and re-serialize JSON before verifying; whitespace or key order changes break the signature.
- **Algorithm:** Ed25519, 32-byte raw public key, 64-byte signature.
- **Key identifier:** the `provider` public key bytes (`BytesN<32>`) registered in `contracts/registry`; the `tee_hash` is a `BytesN<32>` approved code hash.

### Public information checklist

- [ ] Certificate ID or verification job/tx hash.
- [ ] Oracle contract ID, registry contract ID, and the Stellar network passphrase/network name.
- [ ] `provider` public key, `tee_hash`, exact payload bytes (hex or raw file), and `signature`.
- [ ] Registry state at the transaction ledger: `is_provider(provider)` and `is_tee_hash_approved(tee_hash)`.
- [ ] Governance history for additions/revocations of that provider key or TEE hash, including any compromise revocation event.

### Key trust decisions

1. **Approved key, not embedded key.** Never trust a public key copied from the same record or website that supplied the signature. The trusted key set is the `contracts/registry` allow-list (`add_provider`, `deactivate_provider`, `finalize_removal`) and approved TEE hash set (`add_tee_hash`, `rotate_tee_hash`, `deprecate_tee_hash`).
2. **Governance authority.** Registry changes are authorized through registry governance proposals requiring the tenant's approval threshold (`register_provider_key`, `register_tee_hash` and their revoke counterparts; see [`key-rotation-revocation.md`](key-rotation-revocation.md#governance-integration)). A key added outside that history is not trusted.
3. **Time-of-signing vs current status.** A signature that was valid at the transaction ledger remains cryptographically valid after a key is revoked. Check the recorded transaction ledger and compare it with any revocation event. A signature made after the provider was deactivated or suspended must be treated as invalid, even if the raw Ed25519 check passes.
4. **Compromise handling.** If the provider key or TEE hash was revoked for compromise, do not treat affected attestations as trustworthy merely because the signature verifies. Apply the impact assessment in [`key-compromise-response.md`](key-compromise-response.md) and verify whether the certificate was revoked.

### Verification steps

1. **Verify the signature locally (offline, public math only).** Using Node.js with the raw 32-byte provider public key:

```js
const { createPublicKey, verify } = require("node:crypto");

const ed25519SpkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
const key = createPublicKey({
  key: Buffer.concat([ed25519SpkiPrefix, Buffer.from(providerPublicKeyHex, "hex")]),
  format: "der",
  type: "spki",
});

const ok = verify(
  null, // Ed25519 uses no separate digest algorithm
  Buffer.from(payloadHex, "hex"),
  key,
  Buffer.from(signatureHex, "hex"),
);
console.log(ok ? "SIGNATURE VALID" : "SIGNATURE INVALID");
```

2. **Check on-chain approval and verification (read-only simulation, no privileged key).** Do not use an admin/deployer secret for reads; if the CLI requires a source identity, use an unprivileged public identity.

```bash
stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" -- \
  is_provider --provider "$PROVIDER_PUBLIC_KEY_HEX"
# Expected: true for an active provider

stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" -- \
  is_tee_hash_approved --code_hash "$TEE_HASH_HEX"
# Expected: true for an approved TEE hash

stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" -- \
  verify_attestation \
  --provider "$PROVIDER_PUBLIC_KEY_HEX" \
  --tee_hash "$TEE_HASH_HEX" \
  --payload "$PAYLOAD_HEX" \
  --signature "$SIGNATURE_HEX"
# Expected: success (no error) for a valid, approved attestation
```

3. **Check the provenance certificate publicly.** Read `contracts/provenance.get_certificate(cert_id)` and `is_certificate_revoked(cert_id)` through a public RPC endpoint or CLI simulation. Compare the certificate's stored `attestation_hash` / manifest hash and `creator` against the record under review.

4. **Check transaction context.** Inspect the transaction and contract events on a public Stellar RPC/Horizon endpoint (or an independent explorer): ledger sequence, timestamp, caller, contract ID, and event payload. Confirm the ledger timestamp falls inside the key's active period and before any revocation event.

### Tamper and missing-record scenarios

| Scenario | How it manifests | Reviewer action |
|---|---|---|
| Payload changed | Local Ed25519 check fails; on-chain `verify_attestation` fails with `UnauthorizedSigner`/invalid signature; stored hash no longer matches certificate `attestation_hash` | Do not trust the altered copy; obtain the original payload from the transaction/event archive or another independent replica and re-verify |
| Signature replaced or truncated | Signature length is not 64 bytes or local check fails | Reject; look up the transaction as submitted on-chain and compare raw bytes |
| Provider/TEE hash not approved at signing ledger | Registry read at that ledger returns `false` (or historical governance event shows no approval yet) | Treat attestation as invalid; check whether another valid attestation exists |
| Key compromised / revoked later | Signature verifies, but a later governance/emergency revocation exists | Mark certificate/record as exposed; verify certificate revocation status and follow the impact assessment |
| Record missing from API or archive | Certificate/job lookup returns not found while a tx hash was supplied | Query the contract directly by ID and the public transaction/event archive by tx hash. An on-chain transaction cannot be deleted; absence from the platform API is an availability/indexing check, not proof of non-existence. If the tx is not on the canonical ledger, it was never confirmed |
| Transaction not visible on the expected network | Tx hash not found on the stated network | Confirm the network passphrase, contract ID, and ledger range. A tx from another network or fork is not valid evidence for this deployment |
| Certificate revoked | `is_certificate_revoked(cert_id)` returns `true` | Treat as revoked regardless of a valid historical signature; review revocation reason and transaction |

---

## 2. Moderation audit hash chain (SHA-256)

### What is recorded and how it is hashed

Entries are stored in the `moderation-audit` JSON collection. Each entry has fixed fields:

`id`, `sequence`, `timestamp`, `actor`, `actorRole`, `action`, `targetType`, `targetId`, `assetId?`, `contentHash?`, `outcome`, `reason?`, `changes?`, `requestId?`, `previousHash`, `hash`.

`hash` is SHA-256 (lowercase hex) over the UTF-8 encoding of `JSON.stringify([...])` of this fixed-order array:

```json
[
  "id",
  1,
  "timestamp",
  "actor",
  "actorRole",
  "action",
  "moderation_item",
  "targetId",
  "assetId or null",
  "contentHash or null",
  "outcome",
  "reason or null",
  "changes or null",
  "requestId or null",
  "previousHash"
]
```

- Optional fields hash as `null` when absent (`entry.assetId ?? null`).
- The first entry (sequence 1) has `previousHash: "genesis"`.
- The chain is append-only; entries are appended with increasing `sequence`, `previousHash` equals the prior entry's `hash`, and the application exposes no update/delete function for this collection.

### Public information checklist

- [ ] Exported audit entries in sequence order (`GET /api/admin/moderation/audit`, including `verify=true` output if available). The raw entries are the evidence; the endpoint's `integrity` block is only a convenience.
- [ ] An externally retained head hash (or full earlier export) captured at a prior review or incident. Without this, a reviewer can detect internal edits but not deletion/replacement of the newest entries.

### Key trust decisions

- The chain is **unkeyed**: anyone can recompute SHA-256, so a correctly recomputed chain proves internal consistency, not independent authorship.
- Trust that entries were produced by the moderation service comes from access controls, request logs/`requestId` correlation, and anchoring the head hash outside the service. If the entire collection and its head are controlled by the same party with no external anchor, the chain cannot prove completeness against that party.
- `GET /api/admin/moderation/audit` requires an admin-surface token with `moderation:read`; that token is used only to obtain data, not to verify hashes. Share exported entries and the reviewer's own computed head hash with reviewers rather than sharing admin tokens.

### Verification steps

1. **Recompute every hash and link locally.** Save the exported entries in sequence order and run:

```python
import hashlib, json, sys

entries = json.load(open(sys.argv[1], encoding="utf-8"))
# Export newest-first from the API, or sort here:
entries = sorted(entries, key=lambda e: e["sequence"])

previous = "genesis"
for i, entry in enumerate(entries, start=1):
    fields = [
        entry["id"], entry["sequence"], entry["timestamp"], entry["actor"],
        entry["actorRole"], entry["action"], entry["targetType"], entry["targetId"],
        entry.get("assetId") if entry.get("assetId") is not None else None,
        entry.get("contentHash") if entry.get("contentHash") is not None else None,
        entry["outcome"],
        entry.get("reason") if entry.get("reason") is not None else None,
        entry.get("changes") if entry.get("changes") is not None else None,
        entry.get("requestId") if entry.get("requestId") is not None else None,
        entry["previousHash"],
    ]
    canonical = json.dumps(fields, separators=(",", ":"), ensure_ascii=False)
    expected = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
    if entry["sequence"] != i:
        print(f"SEQUENCE GAP at position {i}: found sequence {entry['sequence']}")
        break
    if entry["previousHash"] != previous:
        print(f"BROKEN LINK at sequence {entry['sequence']}: previousHash does not match prior hash")
        break
    if expected != entry["hash"]:
        print(f"HASH MISMATCH at sequence {entry['sequence']}: expected {expected}, found {entry['hash']}")
        break
    previous = entry["hash"]
else:
    print(f"OK: {len(entries)} entries verified; head hash {previous}")
```

2. **Compare the head hash and sequence count** with the externally retained anchor. The chain hash does not cover the sequence count by itself, so also confirm the exported entry count equals the anchored count.
3. **Spot-check attribution.** Confirm `requestId`/`timestamp` correlate with your own reverse-proxy or gateway access logs for sensitive decisions (for example evidence package views). If you did not retain logs, record that as a limitation.

### Tamper and missing-record scenarios

| Scenario | How it manifests | Reviewer action |
|---|---|---|
| Entry edited (field, reason, outcome, changes) | Recomputed `hash` for that sequence mismatches; verification reports `brokenAt: sequence` | Preserve the export and compute the first broken sequence; obtain a fresh export from another replica/backup; treat the edited entry and all following entries as untrusted until independently reconciled |
| Entry deleted or inserted in the middle | `sequence` gap or `previousHash` mismatch at the next entry | Same as above; identify the missing/inserted range and compare against gateway logs, request IDs, and downstream records |
| Chain re-ordered | Sequence order fails; `previousHash` links break | Restore to sequence order from raw export; if ordering remains inconsistent, treat as tampering |
| Newest entries truncated / whole tail replaced | Internal verification can still pass if the attacker recomputes the entire tail. The sequence count and head hash differ from the external anchor | Restore from backup or another replica; ask the operator for events covering the missing interval; escalate as an audit integrity incident |
| No records exist for a period you expect activity | Empty result or no entries between two timestamps, but other logs show moderation calls | Check filters (`actor`, `targetId`, `from`/`to`), query without filters, and cross-check reverse-proxy logs. Missing writes during a known outage should be recorded as a control failure |
| Endpoint returns `verify=true`, `intact: true`, but entries are unanchored | Internal recomputation succeeds | Do not treat `intact: true` as proof against full-history rewrite; rely on the independent head anchor |

---

## 3. Backend audit export and receipt (sorted-JSON digest)

### What is exported

`POST /admin/audit-exports/:jobId` (operator-only because the payload contains private provenance) returns:

- `payload` with `format: "stellar-veriphy-audit/v1"`, `exportId`, `exportedAt`, `requestedBy`, `source`, `verification`, `events` (from `security_audit_events`, sorted by `at`, `_id`), and lifecycle fields.
- `integrity: { algorithm: "sha256", canonicalization: "sorted-json-v1", sha256 }`.

Before returning, the service persists a separate record in `audit_export_receipts` containing `exportId`, `sha256`, `at`, `actor`, and `jobId`, and appends an `audit.export` security audit event. Read semantics are explicitly recorded; this is not an atomic snapshot across collections.

### Canonicalization and algorithm

`sorted-json-v1` works recursively on the parsed JSON value:

- Object keys are sorted lexicographically and serialized with no whitespace.
- Array order is preserved.
- Scalars use standard JSON encoding (`JSON.stringify` semantics).
- The resulting UTF-8 bytes are hashed with SHA-256 (lowercase hex).

### Public information checklist

- [ ] The full exported `payload` JSON.
- [ ] `integrity.sha256` and `integrity.exportId`.
- [ ] The separately retained `audit_export_receipts` record for that `exportId` (a copy preserved in reviewer-controlled or WORM storage), or the `audit.export` event.
- [ ] Optionally, the reviewer's own copy of the payload or digest saved at receipt time.

### Key trust decisions

- The digest is **unkeyed**. A digest packaged only inside the same response as the payload does not authenticate anything: an attacker able to replace both payload and `integrity.sha256` can produce a consistent pair.
- Authenticity comes from comparing `integrity.sha256` with the digest recorded in the separately persisted receipt (or independently known copy). The service persists the receipt before returning the export, and the runtime database principal should be restricted to insert/find on receipts and audit events (no update/delete). Preserve receipts in independent append-only/WORM storage for stronger assurance.
- Application code does not claim to defeat a malicious database administrator who can rewrite payload, events, and receipt together. Independent reviewer retention closes that gap.
- Shared admin tokens identify a credential class (`requestedBy`), not an individual reviewer. Use distinct authenticated credentials upstream if per-reviewer attribution is required.

### Verification steps

1. **Recompute the canonical digest locally.** Save the `payload` JSON exactly as returned (or any copy you received) and run:

```python
import hashlib, json, sys

payload = json.load(open(sys.argv[1], encoding="utf-8"))
canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
digest = hashlib.sha256(canonical.encode("utf-8")).hexdigest()
print(digest)
```

Compare the printed value with `integrity.sha256` using a constant-time or ordinary string equality in your own terminal. Note: Python's float/int formatting differs from JavaScript for non-integer numbers; exported audit payloads use strings/booleans/integers, so this matches `canonical()` in `backend/src/security/policy.ts`.

2. **Compare against the separate receipt.** Ask the operator for the `audit_export_receipts` row (or inspect your retained copy) and confirm `receipt.exportId == payload.exportId` and `receipt.sha256 == integrity.sha256` and that `receipt.at` precedes or matches the delivery time. Confirm an `audit.export` event exists with the same `exportId` and `sha256`.
3. **Inspect the payload content.**
   - Verify `verification` fields and `source` match the job under review.
   - Confirm `events` are sorted by `at` then `_id`, and every event has the expected `action`, `actor`/credential class, and timestamp within the review window.
   - If the export claims a complete history for a `jobId`, compare event count and timestamps with other logs (application logs, moderation audit, on-chain tx hashes). Record any read-semantics caveat in the review notes.

### Tamper and missing-record scenarios

| Scenario | How it manifests | Reviewer action |
|---|---|---|
| Payload modified after export | Recomputed digest differs from `integrity.sha256` | Reject the copy; request a fresh export and compare against the separately retained receipt from the original export time |
| Both payload and `integrity.sha256` replaced in a hand-off copy | Recomputed digest matches the replacement payload/digest, but it does not match the independently retained receipt digest | Trust the receipt digest and original export, not the replacement; escalate as tampering |
| Receipt modified or deleted | Receipt missing, `exportId`/`sha256` mismatch, or its timestamp is after delivery | Query `security_audit_events` for `audit.export` with the same `exportId`; if receipts and events disagree, escalate to Security and preserve database logs |
| Events missing from `events` array | Gaps in `at` timestamps or missing expected action that exists in other logs; digest still valid for the truncated payload | A valid digest only proves the truncated payload was exported intact. Compare with `security_audit_events` counts, `audit.export` receipt metadata, and independent operational logs; request a full export or database-level review |
| Export not found for a job | No `audit_export_receipts` record and no `audit.export` event | Confirm the job ID and query window. If an export was claimed but no receipt/event exists, treat the claim as unverified |
| Reviewer sees a digest with no receipt access | Only `{ payload, integrity }` supplied | Note in review notes that the export is unauthenticated until matched to a separately retained receipt or independently witnessed digest |

---

## 4. Client-side operational audit log (browser `localStorage`)

The frontend `auditLogger` stores up to 250 entries under `localStorage["sv_audit_events"]` with 90-day retention. Each entry (`id`, `timestamp`, `actor`, `category`, `action`, `severity`, `details`, `previousHash`, `chainHash`) is chained newest-first:

- Genesis entry has `previousHash: "genesis"`.
- For each entry, `chainHash = lowercase_hex(SHA-256(previousHash + "|" + timestamp + "|" + actor + "|" + category + "|" + action + "|" + severity + "|" + details))` over UTF-8.
- Entries are newest-first: `entries[0]` is the head, and each older entry (`entries[i]`, i > 0) has `previousHash === entries[i-1].chainHash`.

Verification steps (browser console or a JSON export of `sv_audit_events`):

```js
const entries = JSON.parse(localStorage.getItem("sv_audit_events") || "[]");
let ok = true;
for (let i = 0; i < entries.length; i++) {
  const e = entries[i];
  const canonical = [e.previousHash, e.timestamp, e.actor, e.category, e.action, e.severity, e.details].join("|");
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  const linked = i === 0 || e.previousHash === entries[i - 1].chainHash;
  if (hex !== e.chainHash || !linked) {
    ok = false;
    console.log("BROKEN AT", i, e.id);
  }
}
const oldest = entries[entries.length - 1];
console.log(ok ? "LOCAL CHAIN CONSISTENT" : "LOCAL CHAIN BROKEN", "oldest previousHash:", oldest?.previousHash);
```

- `getSummary().tamperProof` only checks `previousHash` links; it does **not** recompute `chainHash` and does not detect a fully rewritten chain. Do not rely on it as a verification result.
- This log is under the browser profile's control. It is useful for local troubleshooting and accidental-edit detection, not as independent audit evidence. For authoritative operational records use the moderation audit chain, backend audit export receipts, or on-chain records above.
- Tamper/truncation: `previousHash !== "genesis"` on the oldest entry, a hash mismatch, a broken link, or an entry count below 250 when older entries are known to have existed indicates local deletion/rewriting. Preserve the raw `sv_audit_events` value first, then cross-check with server-side logs.
- Missing entries: `pruneExpiredEntries` removes entries older than 90 days by design; absence older than 90 days is expected retention, not tampering.

---

## 5. Outbound webhook signatures (HMAC-SHA256)

Webhook deliveries are signed as `t=<unix-seconds>,v1=<hex>` in `X-Veriphy-Signature`, with `HMAC-SHA256(secret, timestamp + "." + rawBodyBytes)`. Receivers must verify over raw body bytes, reject timestamps more than 5 minutes old, compare signatures in constant time, accept either active/previous secret during rotation, and require `X-Veriphy-Timestamp` to equal the signed `t`. See [`docs/api/webhooks.md`](../api/webhooks.md) for the full receiver checklist and helper code.

- **Key trust decision:** the HMAC secret is a shared symmetric secret, not a public key. Reviewers cannot verify a webhook without obtaining the secret from the operator through a channel independent of the webhook payload; never embed the secret in logs, tickets, or reports.
- **Tamper:** any change to body bytes, timestamp, or delivery header fails the HMAC check.
- **Missing delivery:** a valid signature only proves what was delivered. For missing events, check the delivery/retry record and metrics in [`docs/operations/webhooks.md`](../operations/webhooks.md), and reconcile with the backend audit export for the same interval.

---

## Review checklist

- [ ] Identify the record type and trust anchor from the table above before running any verification.
- [ ] Use only public keys/state or reviewer-held public artifacts; never request private keys, raw tokens, or admin credentials to verify a record.
- [ ] For Ed25519 attestations: verify raw payload bytes locally and confirm provider/TEE approval at the signing ledger via public contract reads.
- [ ] For hash chains: recompute every hash and link locally, verify sequence continuity, and compare head hash and count with an externally retained anchor.
- [ ] For audit exports: recompute the canonical SHA-256 and compare it with the separately retained receipt and `audit.export` event, not only the response's `integrity` block.
- [ ] For any mismatch or unexplained gap: preserve the original artifact, stop relying on the altered copy, re-fetch from an independent source, and report as an audit integrity incident with the first broken sequence/digest.
- [ ] Record in the review notes which anchors were checked, which were unavailable, and any residual trust assumptions (for example operator-only receipt storage).

## References

- `contracts/oracle/src/lib.rs` — `verify_attestation`, provider/TEE hash checks
- `contracts/registry/src/lib.rs` — provider and TEE hash allow-list state
- `contracts/provenance/src/lib.rs` — certificate reads and revocation status
- `frontend/lib/server/moderation-audit.ts` — moderation hash chain implementation
- `frontend/lib/security/auditLogger.ts` — client-side operational audit log
- `backend/src/security/service.ts` and `backend/src/security/policy.ts` — audit export and canonical digest
- [`moderation-audit-log.md`](moderation-audit-log.md) — moderation audit query API
- [`docs/compliance/security-review.md`](../compliance/security-review.md) — independent review context and receipt trust caveats
- [`key-compromise-response.md`](key-compromise-response.md) — handling keys revoked for compromise
- [`docs/api/webhooks.md`](../api/webhooks.md) — webhook signature verification
- [`tee-attestation-service.md`](tee-attestation-service.md) — TEE attestation payload and failure handling
