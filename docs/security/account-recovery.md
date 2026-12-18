# Phishing-Resistant Account Recovery

Guidance for recovering access to a StellarVeriphy account, wallet identity, or
enterprise tenant without giving attackers or social engineers a shortcut around
authentication.

> **Core rule:** recovery is **re-verification**, not support override. Support
> staff can help a legitimate user complete the standard checks, but cannot
> bypass, approve, or manually perform an identity check on the user's behalf.

## Threats this guidance addresses

- An attacker calling or messaging support while impersonating the account owner.
- Stolen email access, session tokens, or wallet signatures replayed against a
  recovery flow.
- Phishing pages that collect a verification code, recovery phrase, or signed
  challenge.
- Insider or compromised-support attempts to issue a session, move a wallet
  binding, change an email, or grant an admin role directly.

## Controls that must stay in force

1. **Fresh authentication first.** Expired or revoked sessions are recovered by
   signing in again, not by restoring a saved session. The client clears unusable
   sessions stored under `sv_auth_session`; support cannot recreate a session.
2. **Wallet proof of control.** Wallet identity recovery or re-binding requires a
   fresh server-issued nonce challenge signed by the wallet (`WalletIdentityPanel`
   and `walletIdentityService`). The challenge is shown verbatim so the user can
   verify what they sign. A support agent never signs for the user and never asks
   for the wallet's secret key or recovery phrase.
3. **Verified-channel email challenge.** Email ownership is proven through
   `/api/auth/verify-email`: a 6-digit code valid for 10 minutes, one request per
   60 seconds per email, and at most 5 attempts per code. Codes are delivered
   only to the verified email address and are never read back to a caller or
   pasted into support chat.
4. **Two-person approval for privileged recovery.** Enterprise tenant membership,
   registry governance roles, and trust-anchor changes go through the governance
   proposal flow (`packages/shared/registry-governance`): a configurable approval
   threshold (recommended `>= 2`), proposal expiry, and audit events
   (`GovernanceAuditEvent`). Emergency revocation remains gated by the two-person
   integrity rule in [`key-rotation-revocation.md`](key-rotation-revocation.md).
5. **Step-up verification for high-risk changes.** Changing a recovery email,
   replacing a bound wallet, or granting an enterprise role requires the verified
   email challenge **and** a fresh wallet signature (or enterprise admin
   two-person approval), followed by a notification to the previously verified
   contact channel. One factor alone is never enough for a privileged change.
6. **Cool-down and confirmation.** High-risk recovery requests are held for a
   documented cool-down (at least 24 hours for enterprise admin or wallet-binding
   changes) and the user is notified through the previously verified channel. If
   the user did not request recovery, they can stop it during the cool-down.
7. **No silent credential transfer.** Support cannot move a wallet identity
   binding, change an account email, issue a recovery session, grant an admin
   role, or reveal a verification code. If the user cannot pass verification, the
   outcome is a documented denial or a fresh identity, not an override.
8. **Single-use, short-lived recovery material.** Any recovery link, token, or
   challenge must be scoped to one request, expire quickly, be stored server-side
   only as a hash, and become invalid after use, failure limits, or cancellation.
   Existing auth session refresh tokens already follow this model; recovery
   material must not be weaker.

## User recovery procedure

1. **Open StellarVeriphy directly** by typing the known URL. Do not follow a
   recovery link from an unexpected email or message.
2. **Sign in from the standard login flow.** If the saved session is expired or
   revoked, sign in again with your API credential. Do not ask support to restore
   a session.
3. **Complete the email challenge in the app.** Request a code from
   `/api/auth/verify-email`, enter it within 10 minutes, and never share it.
4. **Complete the wallet challenge when prompted.** Connect the wallet, read the
   exact message shown, and sign only challenges you initiated on the real site.
5. **Use the governance flow for enterprise or registry roles.** A tenant admin
   submits a proposal; the configured number of admins approve it before it
   executes. No single support agent or tenant member can approve it alone.
6. **Wait for cool-down and confirmation.** A recovery request triggers a
   notification on the verified channel; follow the instructions there if you did
   not request it.

## Support agent rules

- Verify the request through the authenticated account interface; do not accept
  screenshots, email forwards, or chat claims as proof of identity.
- Never ask for, accept, or paste secrets: Stellar secret keys (`S...`), 24-word
  recovery phrases, wallet passwords, API tokens, session/refresh tokens (`sva_…`
  / `svr_…`), or email verification codes.
- Never run a "manual override", edit account state directly, or share internal
  recovery tooling. If recovery checks fail, explain the standard path and log
  the attempt.
- Escalate suspected phishing, account takeover, or insider requests through
  [`SECURITY.md`](../../SECURITY.md) and the incident process rather than
  attempting recovery in the ticket.
- For compromise involving keys or deployer/admin addresses, follow
  [`key-rotation-revocation.md`](key-rotation-revocation.md) and
  [`key-management.md`](key-management.md).

## User warnings

StellarVeriphy staff will **never**:

- Ask for your Stellar secret key, recovery phrase, wallet password, API token,
  session/refresh token, or verification code.
- Ask you to install remote-access software or a wallet update to "recover" an
  account.
- Ask you to sign a challenge you did not request, or tell you that a failure
  message is "safe to ignore".
- Ask you to send funds to unlock recovery.

If a message, call, or site claims otherwise, stop and report it privately via
[`SECURITY.md`](../../SECURITY.md). Check the sender and URL, do not reuse a
compromised password or seed phrase elsewhere, and sign out of any active session
you do not recognize (the current session is revoked by `DELETE
/api/v1/auth/session`; sessions are also revoked automatically after refresh-token
reuse or timeout).

## Audit logging and monitoring

Every recovery-related event is recorded with a UTC timestamp, request/event ID,
actor or member ID, tenant ID, verified outcome/reason, and the support review
decision. Events feed the tamper-evident audit log
(`frontend/lib/security/auditLogger.ts`) and, for governance actions,
`GovernanceAuditEvent`; never log secrets, codes, tokens, or recovery phrases.

| Event | Severity | Required details |
|---|---|---|
| Recovery request opened / cancelled | info | Requester, tenant, reason, channel |
| Email challenge issued / verified / failed | warning on failure | Request ID, masked email, attempt count, outcome |
| Wallet challenge issued / signature verified / failed | warning on failure | Public key, nonce ID, outcome |
| Step-up approval or denial by second reviewer | info / warning | Reviewer member ID, request ID, decision |
| Cool-down started / elapsed / aborted | info | Request ID, start/end UTC timestamps |
| Binding revoked or re-bound | critical | Old/new public key, request ID, actor |
| Session login / refresh / logout / revocation | info | Session ID, subject, reason (`logout`, `refresh_token_reuse`, `admin`) |
| Support override attempt (must not succeed) | critical | Agent ID, ticket ID, requested action, denied reason |
| Governance recovery proposal created / approved / rejected / executed | info / critical | Proposal ID, tenant, action type, approvers, outcome |

Alert on: more than 5 failed attempts for one challenge or request, recovery of
an admin/enterprise account, any support override attempt, wallet-binding changes,
rapid email or member changes, and requests originating from unexpected networks.
Retain logs under the [data-retention policy](data-retention.md) and preserve
relevant entries during an incident.

## Related

- [`auth-session-refresh.md`](auth-session-refresh.md) — session lifecycle, single-use refresh tokens
- [`key-management.md`](key-management.md) — key custody, backup, and recovery limits
- [`key-rotation-revocation.md`](key-rotation-revocation.md) — rotation and emergency revocation
- [`registry-governance.md`](registry-governance.md) — multi-tenant governance and proposals
- [`frontend/context/AuthSessionContext.tsx`](../../frontend/context/AuthSessionContext.tsx) — client session state machine
- [`frontend/components/auth/WalletIdentityPanel.tsx`](../../frontend/components/auth/WalletIdentityPanel.tsx) — wallet challenge UI
- [`frontend/app/api/auth/verify-email/route.ts`](../../frontend/app/api/auth/verify-email/route.ts) — email challenge endpoint
