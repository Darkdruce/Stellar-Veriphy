# Documentation

Start with [onboarding](onboarding.md), then bookmark [common contributor tasks](contributor-tasks.md) for setup, tests, issue triage, and release validation.

| Guide                                                                       | For                                                   | Covers                                                                                                              |
| --------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [Developer Onboarding Guide](onboarding.md)                                 | Contributors                                          | Environment setup, dependency install, local dev workflow, testing, code style, contribution process, common issues |
| [Smart Contract API Reference](api/CONTRACTS.md)                            | Contract integrators                                  | Public Soroban functions, parameters, return values, examples, RustDoc generation, GitHub Pages publishing          |
| [Integration Guide](INTEGRATION_GUIDE.md)                                   | External app developers                               | Step-by-step integration, JavaScript/Python/CLI examples, authentication, errors, rate limits, troubleshooting      |
| [Contract Deployment Process](deployment.md)                                | Contributors deploying contracts                      | Prerequisites, network config, step-by-step deploy, initialization, verification, rollback, checklist               |
| [Branch Preview Deployments](deployment/preview-deployments.md)             | Contributors, reviewers, QA                           | Creating previews from feature branches, environment differences, QA validation checklist                           |
| [Environment Drift Detection](operations/environment-drift.md)              | Operators, contributors changing config               | Expected-vs-live config check, how drift is detected, acting on findings                                            |
| [Upload Load Test Baseline](testing/upload-load-baseline.md)                | Contributors touching uploads or storage              | Upload-heavy k6 scenario, bottlenecks, recommended thresholds, recording results                                    |
| [User Guide and Tutorials](user-guide.md)                                   | End users                                             | Getting started, content verification and certificate-viewing walkthroughs, troubleshooting, FAQ                    |
| [Gas Costs and Fee Reference](gas-costs.md)                                 | Integrators, providers, requesters                    | Stellar/Soroban fee mechanics, per-operation cost tiers, application-level pricing, staking, TTL, optimization tips |
| [Glossary](glossary.md)                                                     | Everyone                                              | Definitions for all domain terms, contract concepts, and Stellar/Soroban fundamentals used across the project       |
| [Contract Error Codes](api/error-codes.md)                                  | Contributors, support, integrators                    | Contract-specific error enums, triggers, and first-pass remediation                                                 |
| [Request IDs](api/request-ids.md)                                           | Support, contributors, integrators                    | `X-Request-Id` header, log correlation, troubleshooting a failed request                                            |
| [Rate Limits](api/rate-limits.md)                                           | Frontend contributors, integrators                    | Per-route limits, `X-RateLimit-*` / `Retry-After` headers, 429 body format                                          |
| [Manifest Storage API](api/manifest-storage.md)                             | Integrators, backend contributors                     | Creating, validating and retrieving manifests; request/response examples; error list; auth status                   |
| [Upload Sessions API](api/upload-sessions.md)                               | Integrators, frontend/backend contributors            | Resumable uploads: session lifecycle, progress tracking, resume and restart                                         |
| [Pagination](api/pagination.md)                                             | Contributors, integrators                             | Pagination parameters and metadata shared by collection endpoints                                                   |
| [Server-side Validation](api/validation.md)                                 | Backend contributors                                  | Shared validation rules, error format, how to write a validator                                                     |
| [Video Tutorials](tutorials/README.md)                                      | End users, onboarding help                            | Tutorial scripts/transcripts for recording and YouTube publishing                                                   |
| [Architecture Decision Records](adr/README.md)                              | Contributors, especially anyone touching architecture | Why the system is built the way it is                                                                               |
| [Governance and Policy Review Framework](security/governance-framework.md)  | Contributors, operators, community                    | Stakeholder roles, review paths, trust thresholds, emergency actions, accountability                                |
| [Long-Term Platform Stewardship Plan](governance/stewardship-plan.md)       | Maintainers, stewards, community                     | Long-term stewardship, maintainership, funding, and policy review plan                                               |
| [Testing Strategy Design Docs](testing/README.md)                           | Contributors picking up testing work                  | Contract snapshot testing, chaos engineering, API contract testing, visual regression testing                       |
| [Accessibility Review Checklist](testing/accessibility-review-checklist.md) | Frontend contributors and reviewers                   | Keyboard, contrast, semantics, screen-reader basics, and app-specific flows                                         |
| [Frontend State Architecture](frontend-state-architecture.md)               | Frontend contributors                                 | State boundaries, context, data fetching, where new features belong                                                 |
| [Data Retention Policy Summary](security/data-retention.md)                 | Users, contributors, operators                        | Active vs. archival records, retention rules, archival and removal of user and asset data                           |
| [Frontend Render Benchmarks](performance/frontend-render-benchmarks.md)     | Frontend contributors                                 | Benchmarked render paths, repeatable method, hotspots, running the benchmark locally                               |
| [Accessibility Review Checklist](testing/accessibility-review-checklist.md) | Frontend contributors and reviewers                   | Keyboard, contrast, semantics, screen-reader basics, and app-specific flows                                         |

Security and operations: [vulnerability reporting](../SECURITY.md#quick-reporting-summary),
[dependency security and maintenance](security/dependency-review.md), and
[incident communication](operations/incident-communication.md).

## How work is categorized

Issues and pull requests use the canonical label taxonomy defined in
[CONTRIBUTING.md](../CONTRIBUTING.md#issue-and-pr-labels). Use those labels
consistently when filing issues, referencing work in changelogs, and writing
internal docs so contributors can tell how work is categorized.

Start with the [Developer Onboarding Guide](onboarding.md) if you're new to the project.
