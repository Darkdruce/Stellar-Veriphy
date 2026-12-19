# Content Manifest Schema

Addresses issue #396.

The content manifest is the piece of JSON metadata attached to every asset submitted to StellarVeriphy. It describes what the content is, who created it, and how it was captured, and it is hashed to produce `manifestHash`, the value that gets embedded on-chain in a `ProvenanceCert` (see [`packages/shared/types/index.ts`](../packages/shared/types/index.ts) and [`contracts/provenance/src/lib.rs`](../contracts/provenance/src/lib.rs)).

## 1. JSON Schema

The version-specific JSON Schema documents are authoritative:
[`content-manifest.schema.v1.json`](manifest-schema/content-manifest.schema.v1.json)
and
[`content-manifest.schema.v2.json`](manifest-schema/content-manifest.schema.v2.json).
They differ in which fields are required and which fields are supported; see
the field reference below and the [schema release notes](manifest-schema/releases.md)
for the version-by-version change history and upgrade paths.

## 2. Field Reference

| Field | Type | Requirement | Meaning |
|---|---|---|---|
| `schemaVersion` | string | v1: optional; v2: required | If present, must be `1.0.0` in v1 or `2.0.0` in v2. |
| `contentHash` | string | Required in v1 and v2 | 64-character hexadecimal SHA-256 digest of the media file, without a `sha256:` prefix. Hash the file, not the manifest. |
| `creator` | string | Required in v1 and v2 | Stellar `G...` public key identifying the submitting account; must pass StrKey validation. |
| `timestamp` | string | Required in v1 and v2 | ISO 8601 date-time with timezone for when the manifest was assembled, not necessarily when the media was captured. |
| `metadata` | object | Optional in v1 and v2 | Capture context. If present, only `device`, `location`, and `aiModel` are supported. |
| `metadata.device` | string | Optional when `metadata` is present | Human-readable capture device/software name; 1–256 characters. |
| `metadata.location` | string | Optional when `metadata` is present | Location descriptor; 1–256 characters. |
| `metadata.aiModel` | string | Optional when `metadata` is present | Generative model identifier or `"None"` for non-AI content; 1–256 characters. |
| `media` | object | Unsupported in v1; optional in v2 | Media metadata. Its fields are independently optional when the object is present. |
| `media.fileName` | string | Optional when v2 `media` is present | Original filename; 1–128 characters and must not contain a path. |
| `media.fileType` | string | Optional when v2 `media` is present | One of `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `video/mp4`, `video/webm`, `audio/mpeg`, or `audio/wav`. |
| `media.fileSizeBytes` | integer | Optional when v2 `media` is present | File size in bytes, from 1 through 104857600 (100 MB). |

“Optional” means the field can be omitted; it does not become required just
because its parent object is present. Unknown fields are rejected.

### Conditional example: `schemaVersion`

In v1, `schemaVersion` may be omitted. This minimal manifest is valid:

```json
{
  "contentHash": "a3f5c2e1b4d6789012345678901234567890abcdef1234567890abcdef123456",
  "creator": "GAWA5L5BUHB7WVPWZPNYCR7O2OUL4FG4MP3M3J3QJAHGAL3DJFMHWJJF",
  "timestamp": "2026-07-29T20:45:00Z"
}
```

In v2, the same fields require `schemaVersion: "2.0.0"`:

```json
{
  "schemaVersion": "2.0.0",
  "contentHash": "a3f5c2e1b4d6789012345678901234567890abcdef1234567890abcdef123456",
  "creator": "GAWA5L5BUHB7WVPWZPNYCR7O2OUL4FG4MP3M3J3QJAHGAL3DJFMHWJJF",
  "timestamp": "2026-07-29T20:45:00Z"
}
```

## 3. Validation Rules

- **`contentHash`** must match `^[a-fA-F0-9]{64}$` (bare hex). The strict schema validator rejects a `sha256:` prefix. Reject manifests where the recomputed hash of the submitted file doesn't match this field — that mismatch is exactly what the manifest is meant to prevent.
- **`creator`** must be a valid Stellar ed25519 public key (StrKey `G...`, 56 characters). Validate with the Stellar SDK's `StrKey.isValidEd25519PublicKey()` rather than the regex alone, since the regex only checks shape, not checksum.
- **`timestamp`** must be a valid ISO 8601 date-time and should not be in the future relative to server receipt time (allow small clock-skew tolerance, e.g. ±5 minutes).
- **`metadata`** is optional and accepts only `device`, `location` and `aiModel`, each 1–256 characters (`additionalProperties: false` in the published v1 and v2 schemas). Adding a field needs a schema version bump.
- Manifests are hashed for on-chain storage via `sha256(JSON.stringify(manifest))` (see [`buildManifestHash`](../packages/shared/utils/hash.ts)). Because `JSON.stringify` key ordering affects the hash, producers **must** serialize manifest keys in the order they appear in the matching version's schema `properties` block so independent implementations reproduce the same `manifestHash`.

- **Enforcement.** `validateUploadMetadata` (in `packages/shared/validation/upload.ts`) runs `validateManifestSchema(manifest, "v1")` on the normalised manifest before anything is stored. The check is strict, so a manifest that passes it matches the published schema exactly. See [`packages/shared/validation/manifestSchema.ts`](../packages/shared/validation/manifestSchema.ts).

## 4. Schema Versioning

- The schema is versioned independently of the app, using semver. A v1 manifest may omit `schemaVersion`; when present it must be `1.0.0`. A v2 manifest must include `schemaVersion: "2.0.0"`.
- **Patch** (`1.0.x`): documentation/description fixes only, no wire-format change.
- **Minor** (`1.x.0`): additive, backward-compatible changes — e.g. a new optional field under `metadata`. Old manifests remain valid; validators must not require the new field.
- **Major** (`x.0.0`): breaking changes — a required field added/removed/renamed, or a type/pattern change to an existing field. Verifiers must support the manifest's declared `schemaVersion` explicitly; do not assume forward compatibility across major versions.
- Contracts and the verification pipeline should reject manifests whose `schemaVersion` major component they don't recognize, rather than attempting best-effort parsing.

## 5. Example Manifests

Minimal (no optional metadata):

```json
{
  "schemaVersion": "1.0.0",
  "contentHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "creator": "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2",
  "timestamp": "2026-03-15T17:00:00Z"
}
```

Full example (photo capture):

```json
{
  "schemaVersion": "1.0.0",
  "contentHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "creator": "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2",
  "timestamp": "2026-03-15T17:00:00Z",
  "metadata": {
    "device": "Camera Model X",
    "location": "40.7128,-74.0060",
    "aiModel": "None"
  }
}
```

AI-generated content example:

```json
{
  "schemaVersion": "1.0.0",
  "contentHash": "3b5d5c3712955042212316173ccf37be9b6d3e17e3b96f8f2e3b1a6ef2f4c5d",
  "creator": "GZYXWVUTSRQPONMLKJIHGFEDCBA234567ZYXWVUTSRQPONMLKJIHGFE234",
  "timestamp": "2026-03-15T18:22:41Z",
  "metadata": {
    "device": "StellarVeriphy Web Uploader",
    "aiModel": "stable-diffusion-3.5"
  }
}
```
