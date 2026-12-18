# Key Compromise Response Runbook

This runbook covers containment, revocation, communication, and recovery when a StellarVeriphy signing, deployer, provider, API, or CI/CD key is suspected or confirmed compromised. It complements the lifecycle model in [`key-rotation-revocation.md`](key-rotation-revocation.md) and the key inventory in [`key-management.md`](key-management.md).

## Scope and key categories

| Category | Example keys | Primary owner | Compromise impact |
|---|---|---|---|
| `tee_enclave` | AWS Nitro Enclave attestation signing key | Platform / Security | Forged verification attestations; affected code hash and certificates |
| `oracle_provider` | Oracle provider Ed25519 signing key | Oracle Operator / Platform Security | Forged attestations for the provider; provider trust and certificates |
| `stellar_deployer` | Contract admin/deployer key | Platform Admin | Unauthorized contract administration or deployment |
| `api_key` | Application API token (`svk_…`) | End User / Platform Support | API access within the token's surface/scopes |
| `ci_cd` | GHCR PAT, SSH deploy key, deployment secret | Platform Admin | Arbitrary image push or deployment |

Encryption-key incidents (CEK/KEK) follow the procedures in [`kms-architecture.md`](kms-architecture.md).

## Detection and recovery responsibilities

Detection and recovery are deliberately separated so the people declaring an incident are not the only people who can approve and verify recovery.

| Phase | Responsible role | Accountable for | Must not |
|---|---|---|---|
| Detection and triage | On-call engineer, Security operations | Confirm signal, classify severity, open incident, preserve evidence, identify key category and key ID | Approve their own emergency revocation or declare recovery complete |
| Incident command | Incident commander (Security lead or delegate) | Coordinate response, assign owners, approve communications and impact assessment | Execute the technical revocation steps alone |
| Containment | Platform Admin or Oracle Operator for the affected key category | Stop use of the compromised key, pause contracts/jobs as needed, revoke credentials at source | Change production key material without a second approver for two-person-integrity categories |
| Revocation approval | Second approver (Security or Platform lead) | Review `evaluateEmergencyRevocation` decision, confirm justification, approve 2PI revocation | Skip the impact assessment or evidence preservation |
| Recovery and verification | Recovery owner (Platform / QA or Oracle Operator, not the detection on-call) | Issue replacement key, restore service, run revocation tests, obtain sign-off | Reuse the compromised key or close the incident before verification tests pass |
| Communication | Incident commander with Security/Support | Notify internal responders, affected users/partners, and legal/regulatory contacts when required | Disclose unconfirmed root cause or unredacted secrets |
| Post-incident review | Security lead | Record timeline, root cause, impact, follow-up actions with owners and due dates | Leave key revocation test results undocumented |

### Detection signals

Treat any of the following as a potential compromise signal and escalate to Security:

- Oracle anomaly alert `signature_inconsistency` (three or more signature validation failures in the configured window) or `attestation_reuse`.
- `AttestationError.InvalidSignature` or `UnauthorizedEnclaveImage` from the TEE attestation verification service.
- Unexpected contract writes, admin calls, provider registrations, TEE-hash changes, or certificate revocations in on-chain events.
- Unexpected deployment runs, image pushes, or GitHub Environment secret access.
- `api_token.denied` spikes, token use from unexpected origins, or a leaked `svk_` token reported by a secret scanner or user.
- Integrity failure (`verifyModerationAuditChain`, audit receipt mismatch, or missing expected audit sequence) that suggests tampering or key misuse.

The on-call engineer records the signal, key ID, first observed timestamp, and evidence links before making changes.

## Impact assessment requirements

Complete an impact assessment before revocation approval for suspected compromise and before recovery is declared complete for confirmed compromise. The assessment must record at least:

1. **Key identity:** category, key ID/public key, owner, creation date, rotation interval, and whether the key is still active.
2. **Compromise status:** `suspected` or `confirmed`, the confidence level, and the evidence or detection signal that established it.
3. **Exposure window:** start and end time of potential attacker access, including any uncertainty, plus the time zone.
4. **Blast radius:** contracts, providers, TEE hashes, API tokens, CI/CD environments, certificates, verification jobs, audit records, or users that the key could affect.
5. **Actions performed with the key:** all contract calls, attestations, certificate mints/revocations, deployments, token uses, or admin actions in the exposure window, with transaction/event IDs or log references.
6. **Data and privacy exposure:** whether secrets, personal data, private evidence, or credentials were accessible, and the relevant data classification.
7. **In-flight work:** attestations, verification jobs, or API clients that may still depend on the old key and need draining or cancellation.
8. **Notification obligations:** affected users/partners, legal, regulatory, or security-contact notifications required and their deadlines.
9. **Residual risk:** what remains uncertain or unverifiable after containment and what compensating controls are active.

Record the assessment in the incident record and link it to the `KeyRevocationEvent.eventId` from `buildRevocationEvent`. The second approver must explicitly confirm that impact assessment items 1–7 are complete before an emergency revocation is executed; items 8–9 may be finalized during communication and recovery.

## Emergency revocation gate

Run the structured gate before break-glass revocation:

```ts
import { evaluateEmergencyRevocation } from "@stellarveriphy/shared/key-lifecycle";

const decision = evaluateEmergencyRevocation({
  key,
  requestedBy,
  approvedBy, // required for two-person-integrity categories
  justification: "Confirmed key compromise: <incident ref and impact assessment link>",
  now: new Date().toISOString(),
});
```

Expected outcomes:

| Outcome | Meaning | Action |
|---|---|---|
| `missing_justification` | Justification is empty | Stop; record the incident reference and impact assessment reference |
| `requires_second_approver` | Key category requires two-person integrity and no approver is present | Obtain the second approver before any revocation step |
| `already_revoked` | Key is already `revoked` or `expired` | Continue with impact review and recovery; do not duplicate the revocation event |
| `approved_single` | Gate passed | Execute the category playbook below and record each test result |

`tee_enclave`, `stellar_deployer`, `oracle_provider`, and `ci_cd` keys require two-person integrity. `api_key` may be revoked by the end user or support with a single approver.

## Containment and revocation playbook

Perform the steps in order. Record the timestamp, operator, and test result for every step. For on-chain calls, load the contract IDs from deployment configuration and use the configured admin/source identity; do not paste secret keys into shell history or tickets.

### 1. Suspected `tee_enclave` key compromise

**Contain**

1. Pause oracle submissions until the affected enclave hash is removed or rotated:
   ```bash
   stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" --source "$ADMIN_SOURCE" -- pause
   ```
2. Preserve enclave logs, attestation documents, and the incident window's verification records.
3. If the enclave image or host is suspected compromised, stop the affected enclave workers and rotate any hosting credentials.

**Revoke and replace**

4. Rebuild the enclave image; the new image generates a fresh key pair at boot and produces a new PCR0/code hash.
5. Rotate the old TEE hash to the new one, or add the new hash and deprecate the old one:
   ```bash
   stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" --source "$ADMIN_SOURCE" -- \
     rotate_tee_hash --old_hash "$OLD_TEE_HASH" --new_hash "$NEW_TEE_HASH"
   ```
   If in-flight jobs must drain first, register the new hash with `add_tee_hash` and deprecate the old hash with `deprecate_tee_hash` after the drain window.
6. Resume oracle operations only after the replacement hash is approved:
   ```bash
   stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" --source "$ADMIN_SOURCE" -- unpause
   ```

**Testable revocation checks (all must pass)**

```bash
# Old hash must not be approved; new hash must be approved.
stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" -- \
  is_tee_hash_approved --code_hash "$OLD_TEE_HASH"
# Expected: false

stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" -- \
  is_tee_hash_approved --code_hash "$NEW_TEE_HASH"
# Expected: true

# A verification using the old TEE hash must fail oracle verification.
stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" -- \
  verify_tee_hash --tee_hash "$OLD_TEE_HASH"
# Expected: error (TeeNotVerified)

# A new verification job using the new enclave hash must succeed.
curl -fsS "$BACKEND_URL/health" | jq '.dependencies[] | select(.name == "tee_oracle")'
```

- [ ] Old TEE hash rejected by `is_tee_hash_approved` and `oracle.verify_tee_hash`.
- [ ] New TEE hash approved and a test verification reaches a terminal certificate state.
- [ ] All attestations signed with the old key in the exposure window are listed in the impact assessment and invalidated/reviewed as required.

### 2. Confirmed `oracle_provider` key compromise

**Contain**

1. Remove the provider from active oracle service so it cannot submit new attestations:
   ```bash
   stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" --source "$ADMIN_SOURCE" -- \
     remove_provider --provider "$PROVIDER_ADDRESS"
   ```
2. Revoke the provider public key in the registry:
   ```bash
   stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" --source "$ADMIN_SOURCE" -- \
     deactivate_provider --provider "$PROVIDER_PUBLIC_KEY_HEX"
   ```
   Use `finalize_removal` if the registry record is ready for permanent removal.
3. Preserve oracle node logs, signed attestations, and provider request history.

**Revoke and replace**

4. Generate a fresh Ed25519 key pair on the oracle node in its secure storage; never export the private key to the control plane.
5. Re-register the new public key in the registry and add the provider back to the oracle:
   ```bash
   stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" --source "$ADMIN_SOURCE" -- \
     add_provider --provider "$NEW_PROVIDER_PUBLIC_KEY_HEX"
   stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" --source "$ADMIN_SOURCE" -- \
     add_provider --provider "$PROVIDER_ADDRESS"
   ```
6. If the provider was suspended by SLA/anomaly controls, reinstate it only after the checks below pass.

**Testable revocation checks (all must pass)**

```bash
# Old provider key must no longer be accepted by registry/oracle checks.
stellar contract invoke --id "$REGISTRY_ID" --network "$NETWORK" -- \
  is_provider --provider "$OLD_PROVIDER_PUBLIC_KEY_HEX"
# Expected: false

stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" -- \
  is_provider --provider "$PROVIDER_ADDRESS"
# Expected: false until the provider is re-added

# An attestation signed with the old key must be rejected.
stellar contract invoke --id "$ORACLE_ID" --network "$NETWORK" -- \
  verify_attestation \
  --provider "$OLD_PROVIDER_PUBLIC_KEY_HEX" \
  --tee_hash "$TEE_HASH" \
  --payload "$TEST_PAYLOAD" \
  --signature "$OLD_KEY_SIGNATURE"
# Expected: error (UnauthorizedSigner)

# New key must produce a valid attestation accepted by verify_attestation.
```

- [ ] Old provider key fails `registry.is_provider` and `verify_attestation`.
- [ ] New key passes `registry.is_provider` and signs a test attestation accepted by the oracle.
- [ ] All attestations signed by the old key during the exposure window are listed and reviewed; certificates relying on them are flagged or revoked per the dispute workflow.

### 3. `stellar_deployer` / admin key compromise

**Contain**

1. Remove the key from every secrets manager, CI secret, local keystore, and hardware-wallet backup location reachable by the attacker.
2. Pause contract administration where the contract exposes a pause function (`contracts/oracle.pause`), and preserve transaction logs for the exposure window.
3. Generate a new deployer/admin key using a hardware wallet for mainnet (or a secure `stellar keys` identity for testnet only).

**Revoke and replace**

4. Re-establish admin authority on each affected contract using the new key following [`docs/deployment.md`](../deployment.md#contract-initialization). For `contracts/provenance`, transfer admin with `set_admin`; for contracts initialized with an admin argument, complete the initialization/transfer procedure from the deployment runbook.
5. Update protected CI/CD environment secrets (`STELLAR_SECRET`, deployer credentials) with the new key material.
6. Delete/invalidate the old local `stellar keys` identity and revoke the old key anywhere it was registered.

**Testable revocation checks (all must pass)**

- [ ] A test transaction signed with the old admin identity is rejected; the new admin identity can submit a no-op/admin read.
- [ ] A smoke-test deployment to the target test network succeeds with the new key.
- [ ] `get_admin` (or the contract's documented admin getter) returns the new admin address for each affected contract.
- [ ] All contract writes during the exposure window are listed in the impact assessment and reviewed; unauthorized writes are reversed or escalated.

### 4. `api_key` token compromise

**Contain and revoke**

1. Revoke immediately with reason `compromised`. The CLI/API path invalidates the token and ends the grace window of any token it replaced:
   ```bash
   SV_ADMIN_TOKEN=svk_admin_… pnpm api-token compromised --id tok_…
   ```
   Equivalent API call:
   ```http
   DELETE /api/tokens/tok_…
   Authorization: Bearer svk_admin_…
   Content-Type: application/json

   { "reason": "compromised" }
   ```
2. Issue a replacement token with the minimum required surface and scopes, then redeploy the secret to the legitimate client.
3. Review `api_token.denied` operational logs, audit entries for `entityType: "api_token"`, and access logs from the exposure window.

**Testable revocation checks (all must pass)**

- [ ] A request using the old token returns `401` immediately.
- [ ] A request using the replacement token succeeds with the expected scope (for example `GET /api/verifications?...` returns the expected status).
- [ ] Audit log contains `api_token_revoked` with reason `compromised`, plus `api_token_issued` for the replacement.
- [ ] Token access in the exposure window is listed in the impact assessment and reviewed.

### 5. `ci_cd` credential compromise

**Contain**

1. Revoke the credential at its source immediately (GitHub PAT, SSH deploy key, container registry token, or cloud deployment credential).
2. Remove the exposed value from the GitHub Environment secret and any local/CI logs.
3. Preserve workflow run logs and deployment records for the exposure window.

**Revoke and replace**

4. Generate a new credential at the source and store it only in the protected GitHub Environment secret (and the team secrets manager).
5. Update the secret and trigger a test deployment through the protected pipeline.

**Testable revocation checks (all must pass)**

- [ ] Reusing the old credential at its source fails (for example the old PAT is rejected by the registry API; `docker push` with the old token fails).
- [ ] The deployment pipeline succeeds end-to-end with the new credential and required reviewers.
- [ ] All runs and image pushes during the exposure window are listed and reviewed; unauthorized artifacts are removed or blocked.

## Communication requirements

The incident commander owns communication and keeps a log of who was notified and when.

### Internal

- Post an initial incident notice with incident ID, severity, affected key category, known impact, and response lead.
- Give status updates at least every 30 minutes while containment is active, then at agreed checkpoints until closure.
- Notify Security, Platform/Oracle operators, Support, and Legal/Privacy when data exposure or certificate impact is possible.

### External

- Notify affected certificate owners, API clients, oracle providers, or partners through the established support/security channel once the affected scope is confirmed. Do not wait for full root-cause analysis before warning users whose keys or certificates were exposed.
- Provide a plain-language summary of what happened, what was revoked, what users must do (for example replace an API token or re-submit content for verification), and where to ask questions.
- If personal or sensitive data may have been exposed, follow `SECURITY.md` and applicable legal/regulatory notification obligations. Record the legal determination in the incident record.
- Never include private keys, raw tokens, credentials, or unredacted personal data in notifications or tickets. Use key IDs, token IDs/prefixes, transaction hashes, and certificate IDs only.

## Recovery and closure

Recovery begins after containment and revocation checks pass, and must be executed by a recovery owner who did not perform the initial detection triage.

1. **Restore service:** re-enable paused contracts/jobs, verify health checks (`GET /health`, readiness), and confirm provider/oracle metrics are normal.
2. **Reissue trust:** confirm replacement keys are registered, approved, and linked to the old key in lifecycle/audit records (`successorKeyId`, `KeyRevocationEvent`).
3. **Re-verify affected work:** re-run verification or re-issue certificates for artifacts affected by forged attestations; update or revoke affected certificates using the dispute/certificate procedures and record transaction hashes.
4. **Monitor:** watch `signature_inconsistency`, `attestation_reuse`, `api_token.denied`, authentication failures, and contract events for at least the configured anomaly window after recovery.
5. **Record and notify:** notify affected parties that recovery is complete and what action remains, if any.
6. **Post-incident review:** document root cause, detection gap, timeline, impact, revocation test outputs, and follow-up actions with owners and due dates.

### Closure criteria

- [ ] Impact assessment completed and approved, including exposure window and affected records.
- [ ] `KeyRevocationEvent` recorded with reason, operator, approver (for 2PI), timestamp, and `successorKeyId` where applicable.
- [ ] All category-specific revocation tests pass and are attached to the incident record.
- [ ] Replacement key is active and verified; old key is rejected by every check listed in the playbook.
- [ ] Service health and relevant metrics are stable; affected users/partners have been notified as required.
- [ ] Post-incident review is scheduled and owned.

## Rehearsal and testability

Test revocation procedures in staging at least quarterly without creating a real compromise:

1. Create a staging-only test key and key record for each category.
2. Seed `evaluateEmergencyRevocation` with missing justification, then with a non-2PI request, then with a valid second approver, and record the outcomes.
3. Execute the revocation and replacement steps against staging contracts/tokens.
4. Run the category-specific testable checks above and retain command outputs with the drill report.
5. Confirm the audit trail contains the revocation event, the replacement status, and no old-key acceptance.

A drill is incomplete if any testable check is skipped or reported only as "verified manually"; record the exact command, output, and operator.

## References

- [`key-rotation-revocation.md`](key-rotation-revocation.md) — lifecycle model, emergency procedures, and governance integration
- [`key-management.md`](key-management.md) — key inventory, custody, HSM/hardware-backed signing, and backup
- [`api-token-lifecycle.md`](api-token-lifecycle.md) — token rotation, revocation, and compromised-token handling
- [`tee-attestation-service.md`](tee-attestation-service.md) — TEE attestation validation and failure handling
- [`tee-remote-attestation-pipeline.md`](tee-remote-attestation-pipeline.md) — remote attestation checks
- [`docs/deployment.md`](../deployment.md) — contract initialization, admin authority, and rollback procedures
- `packages/shared/key-lifecycle/index.ts` — `evaluateEmergencyRevocation`, `buildRotationPlan`, `buildRevocationEvent`, `DEFAULT_EMERGENCY_PROCEDURES`
- `contracts/registry/src/lib.rs`, `contracts/oracle/src/lib.rs`, `contracts/provenance/src/lib.rs` — on-chain revocation and verification methods
- `frontend/lib/security/auditLogger.ts` — tamper-evident audit trail for key lifecycle events
