# ADR-NNNN: Title

- **Status:** Proposed | Accepted | Deprecated | Superseded by ADR-NNNN
- **Date:** YYYY-MM-DD
- **Deciders:** names or roles involved

> **New to ADRs?** See the worked example in [ADR-0001: Example — Adopt a Documented Architecture Decision Process](./0001-example-adr.md) for the expected depth of context, alternatives, consequences, and rollout implications. This template is intentionally a skeleton; the example shows what a complete ADR looks like.

## Context

What problem are we solving? What constraints (technical, business, timeline) shaped the decision? Include the options that were considered, not just the one that was chosen.

Be specific about the forces at play: current pain points, scale or performance requirements, compliance or security obligations, team capacity, and deadlines. A reader who joins the project a year from now should be able to understand *why* this decision was needed without asking anyone.

## Alternatives considered

List each realistic option, including the status quo, with its main pros and cons. Explain why each was rejected or deferred. "We didn't consider anything else" is rarely true — if the decision was forced by a constraint, say so explicitly.

| Option | Pros | Cons | Outcome |
| --- | --- | --- | --- |
| Option A | ... | ... | Chosen |
| Option B | ... | ... | Rejected because ... |
| Do nothing | ... | ... | Rejected because ... |

## Decision

The choice we made, stated as a single clear sentence, followed by the reasoning.

## Consequences

What becomes easier or harder as a result. Include tradeoffs and known limitations honestly — an ADR that only lists benefits isn't useful to the next reader. Note any follow-up work the decision implies.

### Rollout implications

How does this decision reach production? Cover migration steps, backwards-compatibility concerns, feature flags, data backfills, documentation and training updates, and who owns each follow-up. Call out anything that must happen before the decision can be considered fully adopted.

## References

Link to related ADRs, design docs, issues, and external sources. Important decisions this one builds on or supersedes should be linked here so the decision history stays navigable.

- Related ADRs: [ADR-0001: Example — Adopt a Documented Architecture Decision Process](./0001-example-adr.md)
- Supersedes / Superseded by: ADR-NNNN (if applicable)
- Issues / PRs: #NNN
- External references: links to specs, benchmarks, or vendor documentation