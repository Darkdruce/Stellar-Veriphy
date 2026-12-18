# Privacy Request Handling Guide

> Closes #1000. Companion to the [Privacy Policy](privacy-policy.md), [Data Retention Policy](data-retention-policy.md), and [SECURITY.md](../../SECURITY.md).

This guide describes how maintainers validate and fulfil requests to **access, correct, export, or delete** personal data.

## 1. Intake

- Requests arrive by email (security@stellarveriphy.com) or through a GitHub issue. If a request is posted publicly with personal details, ask the requester to move it to email and hide the issue.
- Log each request with a reference ID, date received, request type, and the deadline. Respond within **30 days** (GDPR) or **45 days** (CCPA), whichever is shorter.

## 2. Identity verification and authorization

Do not act on a request until the requester has proven control of the data subject:

| Data subject | Accepted proof |
|---|---|
| Wallet address | Signature of a one-time challenge message from that wallet |
| Email-linked report or contact | Reply from the same email address to a one-time code |
| Agent acting for someone else | The proof above **plus** written authorization (for example a power of attorney) |

- Never ask for more personal data than is needed to verify identity.
- Reject requests if verification fails, and note the reason in the log.

## 3. Applicable record types and legal limits

| Record type | Where | Access / export | Correct | Delete |
|---|---|---|---|---|
| Browser data (theme, drafts, local audit log, preferences) | User's `localStorage` | Self-service: **Export my data** | Self-service | Self-service: **Delete all my data** |
| Security reports and correspondence | Maintainer email / advisories | Yes | Yes | Yes, unless needed for an open security or legal matter |
| Compliance audit entries | Compliance audit trail | Yes, entries about the subject | No. Add a correcting entry | No. Retained 7 years ([audit trail](compliance-audit-trail.md)) |
| On-chain records (verifications, certificates, registry entries) | Stellar public ledger | Yes, they are public | Metadata update or revocation by the owner only | **Not possible.** Ledger data is permanent |
| Infrastructure / CI logs | Hosting providers | Yes, if retained | No | Expires per [retention policy](data-retention-policy.md) |

Explain these limits to the requester plainly. On-chain data cannot be erased by anyone. The most we can do is revoke a certificate or hide it in the StellarVeriphy UI.

## 4. Fulfilment

For tenant-wide deletion, use the reviewed scope inventory, exception register, and independent completion summary in the [tenant deletion verification workflow](tenant-deletion-verification.md). For new collection, sharing, or retention features, complete the [privacy impact assessment](privacy-impact-assessment-template.md) before release.

- **Access / export:** send a machine-readable export (JSON) over a secure channel. Do not attach it to a public issue.
- **Correction:** update off-chain records. For on-chain metadata, guide the owner to make the update from their wallet.
- **Deletion:** delete off-chain copies, confirm self-service deletion for browser data, and document any items kept under a legal exception.

## 5. Auditable outcome

For every request, record a compliance audit entry (`POST /api/compliance/audit`) with:

- `actionType` and `legalBasis` for the request
- `actor`: the maintainer who handled it
- `reason`: the request reference ID. Do not include the requester's personal data.
- `outcome`: `fulfilled`, `partially fulfilled` (list the exceptions), or `rejected` (give the reason)

Send the requester a closing reply that states what was done and what was kept and why.
