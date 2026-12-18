# Release security and verification evidence

## HTTP baseline (#1010)

`frontend/e2e/security-headers.spec.ts` checks successful, non-redirected
responses for `/`, `/verify`, `/explore`, `/privacy`, and `/api/health` against
the baseline configured in `frontend/next.config.ts`. Tests use a production
build, including HSTS on local HTTP so a missing production header cannot be
hidden by the test transport. Required values cover HSTS (one year and
subdomains), nosniff, DENY framing, strict-origin-when-cross-origin referrers,
disabled camera/microphone/geolocation/payment, and restrictive CSP directives.
Every emitted cookie must have Secure, HttpOnly, SameSite=Lax or Strict,
Path=/, and no Domain attribute. Anonymous responses currently need no cookie;
the test checks each Set-Cookie separately if one is introduced.

Explicit existing CSP exceptions: inline styles support current styling;
jsDelivr and cdnjs are permitted script/style sources; Google Fonts is permitted
for styling/fonts. These are compatibility allowances, not permission to add
inline scripts or eval. Other existing directives allow HTTPS/data/blob images
and the configured Stellar/IPFS/WebSocket connections. Security maintainers
must review baseline changes and document their purpose here. This baseline
is ready for maintainer review; adding it does not imply external security approval.

The `headers` job in Release assurance must pass before Deploy Smoke Tests runs.
Configure it as a required branch/deployment check for any other deployment
pipeline; repository settings cannot be enforced by file edits alone. Results
are retained as `security-header-results`. This suite covers public response
cookies; authenticated cookie issuance requires separate authentication tests.

## Secret scanner regression fixtures (#1012)

`scripts/security/secret-scanner.test.mjs` constructs synthetic values in an
isolated temporary fixtures directory. Values are repetitive, never issued,
and never loaded into application configuration. PEM content is invalid key
material, JWT content is unsigned nonsense, and database URLs use `.invalid`.
No complete credential-shaped value needs to be committed or allowlisted.
There is one positive fixture for every scanner rule plus a clean negative
control. The CLI must fail with the expected rule name and redact source lines;
a missing detection or unexpected exit produces a named test failure.
CI runs these tests before scanning repository test artifacts. Never copy these
values into deployment configuration or add them to scanner exclusions.

## Dependency license inventory (#1011)

CI installs the complete pnpm workspace from `pnpm-lock.yaml` with development
dependencies and lifecycle scripts disabled. The inventory traverses installed
packages, scoped packages, transitive node_modules and pnpm's virtual store,
including root release tools, frontend, backend, and shared build tools.
Workspace source packages are excluded from the third-party inventory.
`reports/dependency-licenses.json` records package/version/license/status and
the lockfile SHA-256; ordering is stable and timestamps are omitted.

The explicit allowlist lives in `scripts/security/license-inventory.mjs`.
Unknown/missing licenses, unrecognized metadata, custom license references,
copyleft licenses, and SPDX exceptions require review and fail the check.
All branches of AND/OR expressions must be allowed (a deliberately conservative
policy). Review upstream LICENSE files and legal obligations before changing
policy. Do not silently approve UNKNOWN or add blanket exclusions. The report
is uploaded even when policy fails. This inventory covers JavaScript application
and build dependencies; Cargo dependencies require a separate Rust inventory.

## Release provenance and integrity (#1013)

Publishing a release triggers Release artifact provenance. A manual dispatch
with an existing release tag can recover a failed run. The workflow checks out
that tag, gates on assurance, builds frontend and backend, and attaches:

- `frontend.tar.gz` and `backend.tar.gz`: application build outputs.
- `SOURCE_REVISION.txt`: the exact checked-out source commit.
- `provenance.json`: an in-toto integrity statement naming both artifacts,
  SHA-256 digests, source repository/revision/tag, and builder run URL.
- `SHA256SUMS`: checksums for the artifacts, revision file, and statement.
- `provenance.sigstore.json`: signed GitHub build-provenance attestation bundle
  binding those files to the workflow identity.

These archives require the workspace's locked runtime dependencies; they are
not standalone deployment images. Contract WASM is not included or claimed as
attested. Any future downloadable release artifact must join this subject list.
Supported releases must have a successful provenance workflow and all evidence
before promotion. GitHub release publication itself precedes this asynchronous
workflow, so publication alone does not establish verification readiness.

Download the assets to an empty directory and independently verify:

```sh
sha256sum --check SHA256SUMS
gh attestation verify frontend.tar.gz --bundle provenance.sigstore.json --repo Stellar-Veriphy/Stellar-Veriphy --signer-workflow Stellar-Veriphy/Stellar-Veriphy/.github/workflows/release-provenance.yml
gh attestation verify backend.tar.gz --bundle provenance.sigstore.json --repo Stellar-Veriphy/Stellar-Veriphy --signer-workflow Stellar-Veriphy/Stellar-Veriphy/.github/workflows/release-provenance.yml
gh attestation verify provenance.json --bundle provenance.sigstore.json --repo Stellar-Veriphy/Stellar-Veriphy --signer-workflow Stellar-Veriphy/Stellar-Veriphy/.github/workflows/release-provenance.yml
gh attestation verify SHA256SUMS --bundle provenance.sigstore.json --repo Stellar-Veriphy/Stellar-Veriphy --signer-workflow Stellar-Veriphy/Stellar-Veriphy/.github/workflows/release-provenance.yml
```

Inspect verified attestation source revision fields and compare them with
`SOURCE_REVISION.txt`, `provenance.json`, and the independently resolved release
tag commit. A checksum alone establishes consistency, not publisher identity.
Reject wrong-repository/workflow attestations, mismatched revisions, missing
subjects, and failed signatures. GitHub attestation availability/permissions
must be enabled for the repository; failures block evidence upload.

Release notes must link to the successful builder run, the license/header
evidence from its assurance jobs, and the attached checksum/statement/bundle
assets. Existing assets are never overwritten automatically: investigate a
partial publication before retrying.
