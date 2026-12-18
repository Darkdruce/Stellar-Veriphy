# External Provider Integration Checklist

> Closes #1001. For oracle/verification providers joining StellarVeriphy. See also the [Integration Guide](../INTEGRATION_GUIDE.md) and [security docs](../security/).

Complete every item before an application is approved. Reviewers tick items off during `review_application`. Items marked **(policy)** are commitments the provider makes, not things the system checks.

## 1. Identity

- [ ] Provider submits `submit_provider_application` from a Stellar account it controls, with a 32-byte `provider_key` and metadata that names the operating legal entity and a security contact.
- [ ] The legal entity, domain, and security contact are verified out-of-band (for example DNS TXT record or signed email).
- [ ] **(policy)** The provider notifies StellarVeriphy within 72 hours of a change in ownership, control, or contact details.

## 2. Signing and key management

- [ ] The signing key is stored in an HSM, KMS, or TEE, never in plaintext on disk. See [key management](../security/key-management.md).
- [ ] The enclave code hash is submitted for registry approval (`add_tee_hash`) and matches a reproducible build.
- [ ] The provider has a documented key rotation plan that follows [key rotation and revocation](../security/key-rotation-revocation.md).
- [ ] **(policy)** The provider reports a key compromise immediately to security@stellarveriphy.com.

## 3. Availability

- [ ] The provider declares a service tier and supported regions (`set_provider_tier`, `set_provider_regions`).
- [ ] The provider publishes a health endpoint and uptime target, and both are monitored through [attestation and oracle failover](../security/attestation-oracle-failover.md).
- [ ] The provider responds within the documented timeouts and can handle retries.
- [ ] **(policy)** The provider gives at least 30 days' notice before planned decommissioning, matching the on-chain grace period.

## 4. Evidence handling

- [ ] Attestation output binds to the content hash and passes all steps in the [TEE attestation service](../security/tee-attestation-service.md).
- [ ] The provider does not keep submitted content beyond what verification needs, and its retention period is documented.
- [ ] Evidence for disputes can be produced in the format in [dispute evidence packaging](../security/dispute-evidence-packaging.md).
- [ ] **(policy)** The provider never alters or backdates attestation results.

## Responsibilities

| Area | Provider | StellarVeriphy |
|---|---|---|
| Key custody and rotation | Owns | Records approved code hashes; revokes on compromise |
| Uptime | Meets declared tier | Monitors, fails over, adjusts trust score |
| Attestation correctness | Owns | Validates, scores, handles disputes |
| Incident reporting | Reports promptly | Coordinates response and user communication |

## Review process

1. The applicant submits the application. Its status is `Pending`.
2. A reviewer checks this list and the provider's evidence. The decision and reasons are recorded in the [compliance audit trail](../legal/compliance-audit-trail.md).
3. If approved, `review_application(id, true)` registers the provider as an active Basic-tier provider. Higher tiers need a separate review.
4. Each approved provider is reviewed again every 12 months, and also after a sustained drop in [trust score](../features/provider-trust-scoring.md) or a confirmed dispute.

## Revocation process

1. **Triggers:** key compromise, repeated failed attestations, a confirmed fraudulent result, policy breach, or the provider's own request.
2. **Emergency:** if keys are compromised, deprecate the enclave hash (`deprecate_tee_hash`) and begin deactivation immediately.
3. **Graceful:** `deactivate_provider` blocks new requests at once. Requests already in progress may finish during the 30-day grace period.
4. **Finalize:** after the grace period, `finalize_removal` sets the provider status to `Removed`.
5. Record the reason and the affected certificates in the audit trail, and notify affected users following [incident communication](../operations/incident-communication.md).
