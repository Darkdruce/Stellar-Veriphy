# What a Certificate Proves (and What It Does Not)

> Closes #998. Plain-language companion to the [User Guide](user-guide.md#viewing-a-certificate).

A StellarVeriphy certificate is a permanent record on the Stellar network that links a file's fingerprint (its content hash) to who registered it, when, and what checks were run. This page explains what that record can and cannot tell you.

## The short version (for everyone)

A certificate tells you:

- **This exact file was registered.** If your copy produces the same fingerprint, it is byte-for-byte identical to the registered file.
- **Who registered it.** The creator's Stellar wallet address signed the request.
- **When it was registered.** The ledger timestamp shows when the record was written. It cannot be backdated.
- **Which checks ran.** The verification confidence score and history show what evidence was recorded, for example enclave attestation or metadata.

A certificate does **not** tell you:

- That the content is **true, accurate, or legal**.
- That the wallet owner is the **original author** or holds the **copyright**. It shows only that this wallet registered the file first on StellarVeriphy.
- **Who the person is.** A wallet address is not proof of real-world identity unless they verified it some other way.
- That a **similar** file is the same file. A file that has been resized, re-encoded, or cropped has a different fingerprint and does not match.
- That the certificate is **still in good standing**. Check whether it has been revoked or locked (see below).

## For technical readers

| Claim | Backed by | Limit |
|---|---|---|
| File integrity | SHA-256 content hash stored in the `ProvenanceCert` | Proves exact-byte identity only; no perceptual matching |
| Registrant | Creator address authorized the Soroban transaction | Proves key control, not legal identity |
| Time of registration | Ledger close time of the minting transaction | Proves registration time, not creation time of the content |
| Verification evidence | Oracle/TEE attestation recorded with the certificate | Only as strong as the approved enclave code hashes and providers in `contracts/registry` |
| Immutability | On-chain storage | Metadata may still be updated or the certificate revoked/locked; history records every change |

You can read the record yourself without trusting the StellarVeriphy frontend. See [Verifying a certificate yourself (CLI)](user-guide.md#verifying-a-certificate-yourself-cli).

## Known limitations

- **Garbage in, garbage out.** If someone registers content they do not own, the certificate faithfully records that false claim. Disputes are handled under the [dispute workflow](security/dispute-workflow.md).
- **Evidence may be missing.** Certificates minted before evidence tracking, or while the oracle was degraded, can show a low confidence score even though they are active.
- **Trust in providers and enclaves.** Attestation results depend on the registry's approved TEE code hashes and providers. If one of those is later deprecated or removed, older evidence becomes less trustworthy. See [verifier reputation](security/verifier-reputation-network.md).
- **Public and permanent.** Anything written on-chain is visible to anyone and cannot be erased.

## If something looks wrong (recovery steps)

1. **Fingerprint does not match.** Make sure you have the original file and not a re-saved or compressed copy. Then compare again using [Checking a file against its provenance record](user-guide.md#checking-a-file-against-its-provenance-record).
2. **Certificate shows as revoked or locked.** Do not rely on it. Check the history to see who revoked or locked it and why.
3. **Low confidence score.** Read the per-factor breakdown (**Why this score?**). Missing attestation or metadata is the most common cause.
4. **Certificate not found.** Confirm that the network (testnet or mainnet) and contract ID are correct. See [deployment](deployment.md).
5. **You believe the registration is fraudulent.** Open a dispute following the [dispute workflow](security/dispute-workflow.md). For security issues, follow [SECURITY.md](../SECURITY.md).
