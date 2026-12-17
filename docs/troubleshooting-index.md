# Contributor Troubleshooting Index

This index links common setup, test, build, and deployment problems to actionable fixes in the current repository. Use it as the first stop when something breaks locally or in CI.

> **Note on outdated instructions:** Some older guides (notably legacy notes in `DEPLOYMENT.md`) are superseded by newer documentation. Where that is the case, the entry below is explicitly marked **Outdated / Superseded** and points to the current source of truth.

---

## Setup

| Symptom | Actionable fix |
| --- | --- |
| Fresh clone won't bootstrap / missing dependencies | Run [`scripts/setup.sh`](../scripts/setup.sh) to install dependencies and prepare the local environment. |
| Environment variables missing or out of sync | Run [`scripts/env-drift.mjs`](../scripts/env-drift.mjs) to detect drift between your local env and the expected configuration, then update your `.env` accordingly. |
| New contributor unsure where to start | Follow [`docs/onboarding.md`](onboarding.md) for the step-by-step local setup walkthrough. |
| Need a first task or guided contribution path | See [`docs/contributor-tasks.md`](contributor-tasks.md) for scoped starter tasks and prerequisites. |
| General setup errors not covered above | Check [`docs/troubleshooting.md`](troubleshooting.md) for the consolidated setup troubleshooting guide. |

---

## Test

| Symptom | Actionable fix |
| --- | --- |
| Local database state is corrupt or tests fail due to stale data | Run [`scripts/reset-db.sh`](../scripts/reset-db.sh) to reset the database to a clean state, then re-run tests. |
| Test environment / config mismatch | Run [`scripts/env-drift.mjs`](../scripts/env-drift.mjs) to verify environment configuration before re-running the suite. |
| Test failures with unclear cause | Consult [`docs/troubleshooting.md`](troubleshooting.md) for known test failure patterns and fixes. |
| Unsure of the expected local dev/test workflow | Follow [`DEVELOPMENT_WORKFLOW.md`](../DEVELOPMENT_WORKFLOW.md) for the canonical test and development loop. |

---

## Build

| Symptom | Actionable fix |
| --- | --- |
| Build fails after dependency or config changes | Re-run [`scripts/setup.sh`](../scripts/setup.sh) to restore a consistent toolchain, then rebuild. |
| Build errors caused by environment drift | Run [`scripts/env-drift.mjs`](../scripts/env-drift.mjs) and reconcile any reported differences. |
| Build-related failures with no obvious cause | See [`docs/troubleshooting.md`](troubleshooting.md) for build troubleshooting steps. |
| Need the standard build/verification workflow | Follow [`DEVELOPMENT_WORKFLOW.md`](../DEVELOPMENT_WORKFLOW.md). |

---

## Deployment

| Symptom | Actionable fix |
| --- | --- |
| Container/service unhealthy after deploy | Run [`scripts/check-container-health.sh`](../scripts/check-container-health.sh) to diagnose container health and get remediation steps. |
| Deployment steps or environment configuration | Follow [`docs/deployment.md`](deployment.md) — this is the **current** deployment guide. |
| Deployment failure during rollout | See [`docs/troubleshooting.md`](troubleshooting.md) for deployment troubleshooting, and [`docs/deployment.md`](deployment.md) for rollback/verification steps. |
| Legacy deployment notes in `DEPLOYMENT.md` | **Outdated / Superseded.** The root [`DEPLOYMENT.md`](../DEPLOYMENT.md) contains legacy notes that are superseded by [`docs/deployment.md`](deployment.md). Do **not** follow legacy steps there; use `docs/deployment.md` instead. |

---

## Related Documentation

- [`CONTRIBUTING.md`](../CONTRIBUTING.md) — contribution guidelines and workflow expectations.
- [`DEVELOPMENT_WORKFLOW.md`](../DEVELOPMENT_WORKFLOW.md) — canonical local development, test, and build workflow.
- [`docs/onboarding.md`](onboarding.md) — onboarding walkthrough.
- [`docs/contributor-tasks.md`](contributor-tasks.md) — scoped contributor tasks.
- [`docs/troubleshooting.md`](troubleshooting.md) — consolidated troubleshooting guide.
- [`docs/deployment.md`](deployment.md) — current deployment guide (supersedes legacy `DEPLOYMENT.md` notes).

---

## Helper Scripts

- [`scripts/setup.sh`](../scripts/setup.sh) — bootstrap local environment and dependencies.
- [`scripts/env-drift.mjs`](../scripts/env-drift.mjs) — detect environment configuration drift.
- [`scripts/reset-db.sh`](../scripts/reset-db.sh) — reset local database to a clean state.
- [`scripts/check-container-health.sh`](../scripts/check-container-health.sh) — diagnose container health after deployment.