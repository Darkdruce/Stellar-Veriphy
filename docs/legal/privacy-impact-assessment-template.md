# Privacy impact assessment template

Copy this template for each new or changed collection, sharing, or retention feature. Link the completed assessment from its implementation review before release. Reassess when the purpose, recipients, data, or retention changes.

## Ownership and scope

- Assessment ID, feature, version, date, and implementation link:
- Accountable product owner:
- Engineering owner:
- Privacy reviewer and security reviewer:
- Decision owner and next review date:
- Affected stakeholders: data subjects, tenant administrators, creators, consumers, support staff, processors, and other affected groups. Identify vulnerable groups and how their input was obtained.

## Purpose and necessity

- What specific user need does this processing meet?
- List each data field, source, sensitivity, and affected population.
- Why is each field necessary? Record alternatives considered, including collecting less data or processing locally.
- State the proposed processing basis and any optional consent scopes. Identify who must validate that basis.
- Diagram collection, storage, use, sharing, and deletion, including logs, queues, caches, exports, third parties, and on-chain writes.

## Access and sharing

| Data / store | Authorized roles and purpose | Tenant boundary / enforcement | Recipient / processor | Transfer safeguards | Owner |
|---|---|---|---|---|---|
| | | | | | |

Describe least privilege, authentication, access reviews, audit evidence, and incident response. Explain any public disclosure before collection; public ledger records cannot be erased.

## Retention and user rights

| Data / copies | Retention purpose and policy reference | Expiry trigger / duration | Deletion or anonymization method | Backups / legal holds | Verification owner |
|---|---|---|---|---|---|
| | | | | | |

- Explain notice, access, correction, export, deletion, objection, and consent withdrawal for this feature, including limitations and contact route.
- Explain how withdrawal suppresses future optional processing, propagates to recipients, handles existing data, and recovers from failures.
- Link the [retention policy](data-retention-policy.md), [request handling guide](privacy-request-handling.md), and applicable feature-specific policy. Record policy gaps as findings.

## Findings and release decision

| Finding ID | Affected people / harm | Likelihood / impact / risk level | Mitigation and owner | Due date | Evidence / residual risk | Resolution and reviewer |
|---|---|---|---|---|---|---|
| | | | | | | |

High-risk findings block release until explicitly resolved. Record mitigation evidence and reviewer verification, or a documented residual-risk acceptance signed and dated by the accountable privacy and decision owners with rationale, safeguards, and expiry. An unresolved finding, missing owner, or silent approval is not acceptance. If risk cannot be accepted, change or stop the feature.

- Decision: approved / approved with verified conditions / blocked:
- Conditions and evidence links:
- Privacy, security, and decision-owner names, decisions, and timestamps:
- Follow-up review date and triggers:
