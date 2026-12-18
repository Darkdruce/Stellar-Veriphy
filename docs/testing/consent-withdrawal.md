# Consent withdrawal coverage and propagation gap

Issue #1016 is only partially covered by the current application. The consent banner acknowledges functional browser storage; it is not an optional analytics consent toggle. Provenance grants in `frontend/lib/security/permissionModel.ts` are stored in `sv_consent_grants` in the browser. No backend consent withdrawal endpoint or recipient propagation mechanism currently exists. Browser revocation must not be presented as server-wide withdrawal.

`frontend/lib/security/__tests__/consent-withdrawal.test.ts` exercises the real grant, revoke, and permission functions with browser storage. It checks suppression of future certificate/analytics access, stored and exposed grant agreement, unaffected recipients, repeated withdrawals, storage failures with caller retries, and audit failure after successful removal with retry. These tests do not simulate a backend and do not establish frontend/backend agreement.

Current revocation removes the matching grant; it does not delete pre-existing content or unrelated browser data. Existing data follows the [retention policy](../legal/data-retention-policy.md) and [request handling guide](../legal/privacy-request-handling.md). Public ledger records remain permanent. A failed storage write rejects withdrawal and requires retry; the application must not display success on rejection. An audit failure after removal does not restore consent.

## Required before closing #1016

When server-side optional processing is introduced, define an authenticated, tenant-scoped authoritative consent store and withdrawal API, versioned state, recipient inventory, durable retry mechanism, and processing gates. Add integration coverage against the actual endpoint and processor:

1. Grant optional processing, observe it enabled in both frontend and backend, then withdraw and verify both agree and subsequent processing is suppressed.
2. Verify existing records are removed or restricted according to the approved feature retention policy, including exceptions and recipient acknowledgments.
3. Fail a recipient update: persist a pending withdrawal, suppress processing, expose pending status, and verify retry convergence without duplicate effects.
4. Lose the response after server commit: retry the same withdrawal and verify consistent state after reload and from another session.
5. Reject unauthorized and cross-tenant withdrawal requests; verify an older delayed grant cannot overwrite newer withdrawal state.

Until those integration checks exist and pass, backend propagation acceptance criteria remain open. The new local tests have not been executed as part of this change.
