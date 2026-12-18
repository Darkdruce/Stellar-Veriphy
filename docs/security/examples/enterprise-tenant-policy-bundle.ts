/**
 * Sample least-privilege policy bundle for an enterprise tenant (#1004).
 *
 * All shapes and imports map to the existing shared policy modules:
 * - TenantRegistry / TenantPolicy: packages/shared/tenant
 * - RegistryTenantContext / TenantMember: packages/shared/registry-governance
 * - AccessPolicyRuleSet: packages/shared/access-policy
 * - PolicyRuleSet: packages/shared/policy
 *
 * Replace the placeholder Stellar member addresses before use.
 */

import type { AccessPolicyRuleSet } from "../../../packages/shared/access-policy";
import { defaultRuleSet, type PolicyRuleSet } from "../../../packages/shared/policy";
import type {
  RegistryTenantContext,
  TenantMember,
} from "../../../packages/shared/registry-governance";
import type { TenantPolicy, TenantTier } from "../../../packages/shared/tenant";

export const ENTERPRISE_TENANT_ID = "acme-enterprise";

// Tenant isolation and quotas. Cross-tenant grants stay disabled.
export const enterpriseTenantPolicy: TenantPolicy = {
  dataIsolation: "strict",
  allowCrossTenant: false,
  trustedTenants: [],
  maxConcurrentJobs: 25,
  dailyVerificationLimit: 500,
  auditAllAccess: true,
  policyVersion: "1.0.0",
};

export const enterpriseTenant: {
  id: string;
  displayName: string;
  tier: TenantTier;
  policy: TenantPolicy;
} = {
  id: ENTERPRISE_TENANT_ID,
  displayName: "Acme Enterprise",
  tier: "enterprise",
  policy: enterpriseTenantPolicy,
};

// Tenant-scoped registry governance. No platform tier, no cross-tenant reads,
// no trust-anchor proposals, and two approvals are required for proposals.
export const enterpriseGovernanceTenant: RegistryTenantContext = {
  tenantId: ENTERPRISE_TENANT_ID,
  displayName: "Acme Enterprise",
  tier: "admin",
  approvalThreshold: 2,
  canReadCrossTenant: false,
  canProposeTrustAnchorChanges: false,
  createdAt: "2026-01-01T00:00:00Z",
  active: true,
};

export const enterpriseMembers: TenantMember[] = [
  {
    memberId: "acme-observer-1",
    tenantId: ENTERPRISE_TENANT_ID,
    address: "GAW5L5BUHB7WVPWZPNYCR7O2OUL4FG4MP3M3J3QJAHGAL3DJFMHWJJF",
    role: "observer",
    assignedAt: "2026-01-01T00:00:00Z",
    active: true,
  },
  {
    memberId: "acme-operator-1",
    tenantId: ENTERPRISE_TENANT_ID,
    address: "GB56BIZNNRTHGKT7U26I63UTXLFLLD7QUVZFC2CN4GDX3VFVFZFNLVTK",
    role: "operator",
    assignedAt: "2026-01-01T00:00:00Z",
    active: true,
  },
  {
    memberId: "acme-admin-1",
    tenantId: ENTERPRISE_TENANT_ID,
    address: "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H",
    role: "admin",
    assignedAt: "2026-01-01T00:00:00Z",
    active: true,
  },
  {
    memberId: "acme-admin-2",
    tenantId: ENTERPRISE_TENANT_ID,
    address: "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37",
    role: "admin",
    assignedAt: "2026-01-01T00:00:00Z",
    active: true,
  },
];

const ENTERPRISE_READ_ACTIONS = new Set([
  "read:certificate",
  "read:attestation",
  "read:analytics",
  "export:certificate",
]);

// Read-only tenant access with explicit hard blocks and no admin override.
// Any unmatched action falls through to the evaluator's default deny.
export const enterpriseAccessRuleSet: AccessPolicyRuleSet = {
  id: "acme-enterprise-access",
  version: "1.0.0",
  description: "Least-privilege access policy for Acme Enterprise tenant members",
  rules: [
    {
      id: "enterprise-deny-revoked",
      description: "Revoked resources are inaccessible to all tenant members.",
      predicate: (ctx) => ctx.resource.revoked === true,
      effect: "deny",
      reason: "revoked_resource",
    },
    {
      id: "enterprise-deny-other-tenant",
      description: "Only actors belonging to this tenant may use this policy.",
      predicate: (ctx) => ctx.actor.tenantId !== ENTERPRISE_TENANT_ID,
      effect: "deny",
      reason: "insufficient_role",
    },
    {
      id: "enterprise-deny-locked-modification",
      description: "Locked resources cannot be modified, revoked, or transferred.",
      predicate: (ctx) =>
        (ctx.resource.locked ?? false) &&
        (ctx.requestedAction === "write:manifest" ||
          ctx.requestedAction === "revoke:certificate" ||
          ctx.requestedAction === "transfer:ownership"),
      effect: "deny",
      reason: "locked_resource",
    },
    {
      id: "enterprise-eu-read-condition",
      description: "EU certificate reads by enterprise members are logged under GDPR.",
      predicate: (ctx) =>
        ctx.resource.jurisdiction === "EU" &&
        ctx.actor.role === "enterprise" &&
        ctx.requestedAction === "read:certificate",
      effect: "condition",
      reason: "role_allowed",
      conditionText:
        "EU access is logged. The data subject may request erasure of off-chain metadata under Article 17 GDPR.",
    },
    {
      id: "enterprise-allow-read-only",
      description:
        "Enterprise members may read certificates, attestations and analytics, and export certificates.",
      predicate: (ctx) =>
        ctx.actor.role === "enterprise" && ENTERPRISE_READ_ACTIONS.has(ctx.requestedAction),
      effect: "allow",
      reason: "role_allowed",
    },
    {
      id: "enterprise-allow-auditor-read",
      description: "Tenant auditors may read certificates, attestations, and analytics.",
      predicate: (ctx) =>
        ctx.actor.role === "auditor" &&
        (ctx.requestedAction === "read:certificate" ||
          ctx.requestedAction === "read:attestation" ||
          ctx.requestedAction === "read:analytics"),
      effect: "allow",
      reason: "auditor_read",
    },
    {
      id: "enterprise-allow-high-trust-verifier-attestation",
      description: "Only high-trust tenant verifiers may read attestation evidence.",
      predicate: (ctx) =>
        ctx.actor.role === "verifier" &&
        ctx.actor.trustPosture === "high" &&
        ctx.requestedAction === "read:attestation",
      effect: "allow",
      reason: "trusted_verifier",
    },
  ],
};

// Enterprise verification rules: stricter checks run before the default rules.
export const enterpriseVerificationRuleSet: PolicyRuleSet = {
  ...defaultRuleSet,
  id: "acme-enterprise-verification",
  version: "1.0.0",
  description: "Enterprise verification rules layered on the StellarVeriphy baseline",
  rules: [
    {
      id: "enterprise-legal-document-enterprise-only",
      description: "Legal documents are only verified for enterprise-segment creators.",
      predicate: (ctx) =>
        ctx.assetClass === "legal_document" && ctx.creatorSegment !== "enterprise",
      effect: "blocked",
      message: "Legal document verification is restricted to enterprise-segment creators.",
      remediation: "Use an enterprise creator segment or a different asset class.",
    },
    {
      id: "enterprise-legal-document-human-only",
      description: "Legal documents must be explicitly human-created.",
      predicate: (ctx) =>
        ctx.assetClass === "legal_document" && ctx.aiLabel !== "human_created",
      effect: "blocked",
      message:
        "Legal documents must be labeled human_created; AI-assisted or unknown labels are blocked.",
      remediation: "Confirm the document is human-created and set aiLabel to human_created.",
    },
    {
      id: "enterprise-upload-size-limit",
      description: "Uploads larger than the 100 MiB media limit are blocked.",
      predicate: (ctx) => typeof ctx.fileSize === "number" && ctx.fileSize > 104857600,
      effect: "blocked",
      message: "Files larger than 104857600 bytes (100 MiB) are not accepted for this tenant.",
      remediation: "Reduce the file size before submitting verification.",
    },
    ...defaultRuleSet.rules,
  ],
};
