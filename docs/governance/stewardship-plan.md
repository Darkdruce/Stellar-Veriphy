# StellarVeriphy Long-Term Platform Stewardship Plan

**Status:** Active
**Owner:** Governance Lead (see [Roles](#1-stewardship-roles))
**Review cadence:** Annual (see [Section 5](#5-annual-review-milestones))
**Related documents:** [`README.md`](../../README.md), [`CONTRIBUTING.md`](../../CONTRIBUTING.md), [`docs/`](../)

---

## 1. Purpose

This plan defines how StellarVeriphy is stewarded over the long term. It answers three questions:

1. **Who** is responsible for keeping the project healthy, secure, and releasable?
2. **How** is the project funded, and who is accountable for that funding?
3. **When and how** are governance and policy decisions reviewed, and how do we know the review actually happened?

The goal is continuity: the project must remain maintainable, funded, and governed even as individual contributors change.

---

## 2. Stewardship Roles

Stewardship roles are held by named individuals recorded in [`MAINTAINERS.md`](../../MAINTAINERS.md) (or the equivalent maintainer roster referenced from `README.md`). Every role below must have at least one **primary** and one **backup** holder at all times.

### 2.1 Maintainers

**Responsibility:** Day-to-day stewardship of the codebase and community.

- Triage issues and pull requests within the response targets in `CONTRIBUTING.md`.
- Review and merge changes; enforce coding standards, tests, and documentation requirements.
- Own the repository's branch protection rules and merge policy.
- Mentor contributors toward reviewer and maintainer status.
- Keep `README.md`, `CONTRIBUTING.md`, and `docs/` accurate.

**Succession needs:** Maintainers are expected to nominate at least one contributor per year for promotion to reviewer/maintainer. A maintainer who becomes inactive for **90 consecutive days** without notice is moved to *emeritus* status and their access is rotated (see [Section 4](#4-succession-and-access-rotation)).

### 2.2 Release Managers

**Responsibility:** Own the release process end to end.

- Maintain the release calendar and cut releases on schedule.
- Verify changelog entries, version bumps, and release notes.
- Run the release checklist and publish signed artifacts.
- Coordinate rollback or hotfix procedures when a release regresses.

**Succession needs:** The release manager role rotates at least once per year. A **backup release manager** must be able to cut a release independently; this is verified by the annual succession drill ([Section 5](#5-annual-review-milestones)).

### 2.3 Security Stewards

**Responsibility:** Own vulnerability handling and security posture.

- Triage reports received via the process in `SECURITY.md`.
- Coordinate disclosure timelines and advisories.
- Track dependency and supply-chain risk; schedule dependency upgrades.
- Maintain the security review checklist used before releases.

**Succession needs:** Security stewardship requires **two** named holders so that a report is never blocked on a single person's availability. Access to private security advisories and signing keys is rotated annually and on any holder departure.

### 2.4 Community Moderators

**Responsibility:** Own community health and conduct enforcement.

- Enforce the Code of Conduct across issues, discussions, and chat channels.
- Handle conduct reports confidentially and document outcomes.
- Onboard new contributors and maintain the "good first issue" backlog.
- Escalate policy questions to the Governance Lead.

**Succession needs:** At least two moderators must be active at all times. Moderator access to community platforms is rotated annually.

### 2.5 Governance Lead

**Responsibility:** Own this plan and the policy review process.

- Maintain the stewardship plan and the maintainer roster.
- Schedule and run the annual governance review.
- Own the approval path for policy changes ([Section 6](#6-policy-review-responsibilities)).
- Ensure funding and policy reporting obligations are met on time.

**Succession needs:** The Governance Lead designates a **deputy** who can run the annual review if the lead is unavailable. The deputy is recorded alongside the lead in the maintainer roster.

### 2.6 Role Summary

| Role | Minimum holders | Primary duties | Backup required |
| --- | --- | --- | --- |
| Maintainer | 2 | Code review, triage, repo policy | Yes |
| Release Manager | 1 (+1 backup) | Releases, changelog, artifacts | Yes |
| Security Steward | 2 | Vulnerability handling, supply chain | Yes (peer) |
| Community Moderator | 2 | Conduct enforcement, onboarding | Yes (peer) |
| Governance Lead | 1 (+1 deputy) | Plan ownership, annual review, policy approval | Yes |

---

## 3. Funding Responsibilities

Funding keeps infrastructure, security tooling, and maintainer time sustainable. Responsibilities are explicit so that no obligation is orphaned.

| Responsibility | Owner | Backup | Cadence |
| --- | --- | --- | --- |
| Budget ownership and spend approval | Governance Lead | Maintainer on rotation | Quarterly review |
| Sponsorship program (platforms, tiers, acknowledgements) | Governance Lead | Community Moderator | Ongoing; reviewed quarterly |
| Grant applications and proposals | Governance Lead | Release Manager | As opportunities arise |
| Grant reporting and deliverable sign-off | Governance Lead | Security Steward | Per grant terms; at minimum annually |
| Expense records and public funding report | Governance Lead | Maintainer on rotation | Annual (see [Section 5](#5-annual-review-milestones)) |

**Rules:**

- Any single expenditure above the threshold recorded in the funding ledger requires approval from **two** stewards (Governance Lead plus one maintainer).
- Sponsorship and grant funds are tracked in a single ledger; the ledger is summarized in the annual public funding report.
- Grant-funded work must map to a tracked issue or milestone so deliverables are auditable.
- If the Governance Lead is unavailable for more than 30 days, the designated backup assumes budget authority and records the handover in the governance log.

---

## 4. Succession and Access Rotation

Stewardship must survive individual departures. The following practices are mandatory.

### 4.1 Backup Maintainers

- Every role in [Section 2](#2-stewardship-roles) has a named backup recorded in the maintainer roster.
- Backups are expected to exercise their role at least once per year (e.g., cut a release, handle a security triage, run a moderation case).
- The annual **maintainer succession drill** verifies that backups can perform their role without the primary present.

### 4.2 Documented Handover

When a steward steps down or changes role:

1. Open a handover issue using the stewardship handover template.
2. Record outstanding responsibilities, in-flight work, and known risks.
3. Transfer ownership of accounts, calendars, and documents listed in the access inventory.
4. Update the maintainer roster and this plan's role table if holder counts change.
5. Confirm the handover in the governance log within **14 days**.

### 4.3 Access Rotation

- Repository, CI, package registry, community platform, and signing-key access is reviewed **annually** and on every departure.
- Access is granted on least-privilege terms and revoked within **7 days** of a role ending.
- Signing keys and security-advisory access are rotated annually by the Security Stewards.
- The access inventory is stored with the governance records and is reviewed as part of the annual governance review.

### 4.4 Inactivity and Emeritus Status

- A steward inactive for **90 days** without notice is contacted by the Governance Lead.
- If inactivity continues to **180 days**, the steward moves to *emeritus* status: listed for credit, removed from access lists, and their backup assumes the role.
- Emeritus stewards may return to active status by notifying the Governance Lead.

---

## 5. Annual Review Milestones

The governance year runs **1 January – 31 December**. The following milestones are measurable and must be reported in the annual governance review.

| # | Milestone | Target date | Owner | Success criteria |
| --- | --- | --- | --- | --- |
| 1 | Annual governance review completed | 31 January | Governance Lead | Review meeting held; minutes published in `docs/governance/`; action items assigned with owners and due dates |
| 2 | Maintainer roster and role coverage verified | 28 February | Governance Lead | Every role in [Section 2](#2-stewardship-roles) has a primary and backup; roster updated in `MAINTAINERS.md` |
| 3 | Access rotation completed | 31 March | Security Stewards | Access inventory reviewed; stale access revoked; signing keys rotated; completion recorded in governance log |
| 4 | Policy review sign-off | 30 April | Governance Lead | All policies in [Section 6](#6-policy-review-responsibilities) reviewed; each has a recorded owner, review date, and approval |
| 5 | Maintainer succession drill | 30 June | Release Manager | Backup release manager cuts a release and backup security steward completes a triage exercise without primary assistance; drill report published |
| 6 | Mid-year funding and budget review | 31 July | Governance Lead | Budget vs. actuals reviewed; sponsorship pipeline updated; variances documented |
| 7 | Public funding report published | 31 October | Governance Lead | Report covers income, expenditure, sponsors, and grant deliverables; published in `docs/governance/` |
| 8 | Stewardship plan review and re-approval | 30 November | Governance Lead | This document reviewed; changes approved per [Section 6](#6-policy-review-responsibilities); new version dated |
| 9 | Year-end retrospective and next-year goals | 31 December | Governance Lead | Retrospective published; next year's milestones and owners confirmed |

**Measurement:** Each milestone is tracked as a GitHub issue with the `governance` label and a due date. A milestone is *complete* only when its success criteria are met and the evidence is linked from the issue. The Governance Lead reports completion status at each quarterly maintainer sync.

---

## 6. Policy Review Responsibilities

Policies covered by this section include: this stewardship plan, `CONTRIBUTING.md`, the Code of Conduct, `SECURITY.md`, the release policy, and the funding/sponsorship policy.

| Aspect | Definition |
| --- | --- |
| **Owner** | Governance Lead owns the review process. Each individual policy has a named owner recorded in the policy index. |
| **Cadence** | Every policy is reviewed **at least annually**, by the date in milestone #4. Policies may be reviewed sooner if a triggering event occurs (security incident, conduct escalation, funding change, or major release process change). |
| **Approval path** | Proposal issue → public comment period of **14 days** → approval by the Governance Lead **and** at least one maintainer → merge with a dated changelog entry. Security-sensitive changes may use a shortened comment period with Security Steward approval. |
| **Record keeping** | Each approved change is recorded in the governance log with the approvers, date, and a link to the discussion. |
| **Escalation** | If the Governance Lead is unavailable, the deputy runs the review. If consensus cannot be reached, the decision escalates to a maintainer vote requiring a simple majority of active maintainers. |

---

## 7. Reporting and Transparency

- The annual governance review minutes, the public funding report, the succession drill report, and the year-end retrospective are published under `docs/governance/`.
- The maintainer roster and access inventory are kept current and are available to active stewards.
- Any change to this plan follows the approval path in [Section 6](#6-policy-review-responsibilities).

---

## 8. Change Log

| Date | Version | Change | Approved by |
| --- | --- | --- | --- |
| — | 1.0 | Initial stewardship plan created | Governance Lead, Maintainers |