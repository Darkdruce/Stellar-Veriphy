# Sample Policy Bundle for Enterprise Tenants

A documented, least-privilege sample configuration for an enterprise tenant. The
source is [`docs/security/examples/enterprise-tenant-policy-bundle.ts`](examples/enterprise-tenant-policy-bundle.ts);
it uses the real shared policy types and rule engines rather than a separate format.

## What the sample configures

| Area | Sample value | Shared module |
|---|---|---|
| Tenant isolation | `enterprise` tier, `dataIsolation: "strict"`, `allowCrossTenant: false`, `trustedTenants: []`, `auditAllAccess: true`, `policyVersion: "1.0.0"` | `packages/shared/tenant` (`TenantPolicy`, `TenantRegistry.register`) |
| Tenant quotas | `maxConcurrentJobs: 25`, `dailyVerificationLimit: 500` | `packages/shared/tenant` |
| Registry governance | `tier: "admin"` scoped to this tenant only, `approvalThreshold: 2`, `canReadCrossTenant: false`, `canProposeTrustAnchorChanges: false`, `active: true` | `packages/shared/registry-governance` (`RegistryTenantContext`) |
| Members | One `observer`, one `operator`, two `admin` members. No `platform` member. | `packages/shared/registry-governance` (`TenantMember`) |
| Access rules | Read-only enterprise access to `read:certificate`, `read:attestation`, `read:analytics`, `export:certificate`; auditor reads; high-trust verifier attestation reads; EU read condition; explicit deny for revoked resources, other tenants, and locked modifications | `packages/shared/access-policy` (`AccessPolicyRuleSet`, `evaluateAccessPolicy`) |
| Verification rules | Blocks legal documents unless the creator segment is `enterprise` and `aiLabel` is `human_created`; blocks files over `104857600` bytes; then applies the baseline rules | `packages/shared/policy` (`PolicyRuleSet`, `evaluatePolicy`, `defaultRuleSet`) |

## Least-privilege guarantees

- The access rule set grants no `write:manifest`, `revoke:certificate`,
  `transfer:ownership`, `share:certificate`, `read:full_manifest`, or
  `admin:override` action. Unmatched requests hit the engine's `default_deny`.
- No admin override rule is included, so an `admin` governance member does not
  bypass access evaluation.
- Actors from any other tenant (or with no `tenantId`) are denied before allow
  rules run. Cross-tenant data access and cross-tenant registry reads are disabled.
- Members are limited to `observer`, `operator`, and `admin` roles; no member
  receives the `platform` tier.
- Registry trust-anchor changes (`register_tee_hash`, `register_provider_key`,
  and related revocations) require the two-approval proposal flow, and the sample
  sets `canProposeTrustAnchorChanges: false` so this tenant does not propose
  global changes.
- On-chain contract administration remains outside tenant control: contracts are
  governed by their configured admin / policy governance addresses described in
  [`registry-governance.md`](registry-governance.md) and
  [`verification-policy-governance.md`](verification-policy-governance.md). This
  bundle does not grant contract admin or `platform` rights.

## Using the sample

1. Replace the four placeholder Stellar public keys in `enterpriseMembers` with
   the tenant's actual addresses.
2. Register the tenant with `enterpriseTenant` through `TenantRegistry.register`.
3. Load `enterpriseGovernanceTenant` and `enterpriseMembers` into the registry
   governance context store (the module expects a `Map` keyed by tenant ID).
4. Evaluate access with `evaluateAccessPolicy(enterpriseAccessRuleSet, ctx)` and
   verification with `evaluatePolicy(enterpriseVerificationRuleSet, ctx)`.
5. Review and version the bundle like any policy change (update `version` /
   `policyVersion` and document the change).

## Related

- [`provenance-access-policy.md`](provenance-access-policy.md)
- [`registry-governance.md`](registry-governance.md)
- [`cross-tenant-segregation.md`](cross-tenant-segregation.md)
- [`docs/features/compliance-policy.md`](../features/compliance-policy.md)
