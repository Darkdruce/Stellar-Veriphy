# 0000 — Example: Adopt a Pluggable Storage Layer

> **This is a worked example, not a real decision.** It is kept as `0000` so it sorts
> before every real ADR and is never mistaken for an active record. Copy
> [`template.md`](./template.md) to start a new ADR, and use this file as a reference for
> the level of detail expected in each section.

| Field | Value |
| --- | --- |
| **Status** | Accepted |
| **Date** | 2025-01-15 |
| **Deciders** | Architecture Guild (A. Rivera, J. Okafor, M. Lindqvist) |
| **Consulted** | Platform team, SRE, Security review |
| **Informed** | All engineering |
| **Supersedes** | — |
| **Superseded by** | — |
| **Related** | [ADR-0005](./0005-pluggable-storage-layer.md), [ADR-0002](./0002-adr-process.md), [ADR-0007](./0007-configuration-precedence.md) |

---

## Context

### Problem

The service currently talks to PostgreSQL directly from the domain layer through a
hand-rolled `db` package. Two things forced this decision:

1. **Deployment pressure.** A growing number of self-hosted and air-gapped customers
   cannot run PostgreSQL. We have lost at least three deals to this constraint, and the
   support burden of "run Postgres next to us" is now a recurring theme in escalations.
2. **Test friction.** Integration tests require a live PostgreSQL instance, so the
   default `make test` path is slow and flaky. Contributors routinely skip it, which
   means storage regressions are caught late.

### Constraints

- **No breaking API changes.** The public HTTP API and the on-disk format of existing
  PostgreSQL deployments must remain stable across the migration.
- **Single binary.** The product ships as one binary; we cannot require operators to
  install a separate database service for the embedded mode.
- **Transactional semantics.** Core write paths assume multi-statement transactions
  with read-your-writes consistency. Any candidate store must offer an equivalent
  guarantee or an explicit, documented degradation.
- **Team capacity.** Two engineers are available for the initial implementation; the
  work must be shippable incrementally rather than as a big-bang rewrite.
- **Licensing.** Any embedded engine must be permissively licensed (Apache-2.0, MIT,
  BSD, or similar) to keep the distribution terms unchanged.

### Considered alternatives

| Option | Summary | Why not chosen |
| --- | --- | --- |
| **A. Keep PostgreSQL only** | Do nothing; document Postgres as a hard requirement. | Rejected. Does not address the deployment constraint, and the test-friction problem persists. |
| **B. Pluggable storage interface with two backends** | Define a narrow `Store` interface in the domain layer; ship PostgreSQL and SQLite implementations. | **Chosen.** Solves both problems, keeps the door open for future backends, and can be rolled out incrementally. |
| **C. Replace PostgreSQL with SQLite everywhere** | Drop Postgres entirely and standardise on SQLite. | Rejected. Loses the operational maturity, replication, and concurrency characteristics that existing large deployments depend on. Would be a breaking change for them. |
| **D. Embedded key-value store (e.g. BoltDB) behind an adapter** | Use a KV store for the embedded mode and keep Postgres for hosted. | Rejected for now. A KV store cannot express the relational queries the reporting features rely on without reimplementing a query layer. Revisit if reporting moves out of process. |
| **E. Abstract over an ORM** | Adopt an ORM that supports multiple dialects. | Rejected. An ORM leaks dialect differences anyway, adds a large dependency, and would obscure the transaction boundaries we care about. |

---

## Decision

**We will introduce a narrow `Store` interface in the domain layer and implement it
with two backends — PostgreSQL (existing, default) and SQLite (new, embedded) —
selected at startup via configuration.**

The interface is deliberately small: it exposes the operations the domain actually
needs (not a generic query builder), so each backend can be implemented and tested
independently. Backend selection follows the precedence rules established in
[ADR-0007](./0007-configuration-precedence.md).

### Reasoning

- **It solves both problems with one change.** The same seam that lets us ship an
  embedded backend also lets tests run against an in-memory SQLite database, removing
  the live-Postgres dependency from the default test path.
- **It is incremental.** The interface can be introduced behind the existing `db`
  package, with the PostgreSQL implementation wrapping current code. No big-bang
  rewrite is required.
- **It preserves existing deployments.** PostgreSQL remains the default; nothing
  changes for operators who are already running it.
- **It bounds the blast radius.** Because the interface is narrow and lives in the
  domain layer, backend-specific concerns (connection pooling, migrations, dialect
  quirks) stay out of business logic.

---

## Consequences

### Positive

- Self-hosted and air-gapped customers can run the product with no external database.
- The default test suite no longer needs a live PostgreSQL instance, which should
  materially reduce CI time and flakiness.
- Adding a third backend later (e.g. MySQL, or a managed cloud store) becomes a
  contained piece of work rather than an architectural change.
- Domain logic becomes easier to unit test with in-memory fakes.

### Negative / trade-offs

- **Two backends to maintain.** Every schema change must be written and tested twice,
  and dialect differences (type affinity, `RETURNING` support, locking behaviour) will
  surface as bugs. This is a real, ongoing cost.
- **Lowest-common-denominator risk.** Designing to the intersection of two engines may
  discourage use of PostgreSQL-specific features we would otherwise want. We accept
  this and will handle it with explicit, documented capability flags rather than
  leaking dialect checks into the domain layer.
- **SQLite concurrency limits.** SQLite serialises writers. Embedded mode will be
  documented as suitable for single-node, low-write-concurrency deployments; it is not
  a drop-in replacement for a multi-node PostgreSQL cluster.
- **Interface churn.** The first version of the `Store` interface will almost
  certainly be wrong in places. We expect one or two revisions as both backends are
  implemented.

### Limitations

- Embedded mode does **not** support horizontal scaling or read replicas.
- Cross-backend data migration (PostgreSQL → SQLite and back) is **out of scope** for
  this decision; it will be handled as a separate, explicitly documented tool if
  demand appears.
- Backup and restore semantics differ between backends and must be documented
  per-backend.

### Rollout and migration implications

1. **Phase 1 — Introduce the seam (no behaviour change).** Add the `Store` interface
   and a PostgreSQL implementation that delegates to the existing `db` package.
   Existing deployments are unaffected; the default remains PostgreSQL.
2. **Phase 2 — Add the SQLite backend.** Implement the interface against SQLite,
   including a migration runner. Ship it behind an opt-in configuration flag
   (`storage.backend=sqlite`) so it can be trialled without changing defaults.
3. **Phase 3 — Switch the test suite.** Point integration tests at an in-memory SQLite
   database. Keep a smaller PostgreSQL-backed suite running in CI to guard against
   dialect drift.
4. **Phase 4 — Promote embedded mode.** Once the SQLite backend has run in opt-in mode
   for one release cycle without P1 regressions, document it as a supported
   deployment option and update the installation guide.

**Rollback:** Phases 1–3 are reversible by reverting the configuration flag or the
commit range; no data format changes are introduced for existing PostgreSQL
deployments. Phase 4 is documentation-only and carries no runtime risk.

### Follow-up work

- [ ] Define the `Store` interface and publish it for review (owner: Platform).
- [ ] Write the PostgreSQL adapter and confirm parity with existing behaviour.
- [ ] Implement the SQLite backend, including migration tooling.
- [ ] Add capability flags for backend-specific behaviour and document them.
- [ ] Update `CONTRIBUTING.md` with guidance on writing backend-agnostic tests.
- [ ] Document per-backend backup/restore procedures in the operations guide.
- [ ] Revisit alternative **D** (embedded KV store) if reporting is moved out of
      process.

---

## Related decisions

- [ADR-0002 — Adopt Architecture Decision Records](./0002-adr-process.md): establishes
  the ADR process and the template this document follows.
- [ADR-0005 — Pluggable storage layer](./0005-pluggable-storage-layer.md): the decision
  this example illustrates; see it for the accepted, in-force version.
- [ADR-0007 — Configuration precedence](./0007-configuration-precedence.md): governs how
  `storage.backend` is resolved across flags, environment, and config file.

---

## References

- [`template.md`](./template.md) — the blank ADR template.
- [`README.md`](./README.md) — ADR index and numbering conventions.
- `CONTRIBUTING.md` — how to propose and review an ADR.