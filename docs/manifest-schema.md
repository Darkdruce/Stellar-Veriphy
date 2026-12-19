# Content Manifest Schema

Addresses issue #396.

The content manifest is the piece of JSON metadata attached to every asset submitted to StellarVeriphy. It describes what the content is, who created it, and how it was captured, and it is hashed to produce `manifestHash`, the value that gets embedded on-chain in a `ProvenanceCert` (see [`packages/shared/types/index.ts`](../packages/shared/types/index.ts) and [`contracts/provenance/src/lib.rs`](../contracts/provenance/src/lib.rs)).

## 1. JSON Schema

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://stellarveriphy.dev/schemas/manifest/1.0.0.json",
  "title": "StellarVeriphy Content Manifest",
  "type": "object",
  "required": ["schemaVersion", "contentHash", "creator", "timestamp"],
  "additionalProperties": false,
  "properties": {
    "schemaVersion": {
      "type": "string",
      "description": "Semantic version of this manifest schema.",
      "pattern": "^\\d+\\.\\d+\\.\\d+$",
      "examples": ["1.0.0"]
    },
    "contentHash": {
      "type": "string",
      "description": "SHA-256 digest of the raw media file, prefixed with the algorithm name.",
      "pattern": "^[a-fA-F0-9]{64}$",
      "examples": ["9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"]
    },
    "creator": {
      "type": "string",
      "description": "Stellar public key (G...) of the account that created/uploaded the content.",
      "pattern": "^G[A-Z2-7]{55}$"
    },
    "timestamp": {
      "type": "string",
      "description": "ISO 8601 UTC timestamp of when the manifest was generated.",
      "format": "date-time"
    },
    "metadata": {
      "type": "object",
      "description": "Optional, freeform capture context. All fields are optional and may be extended by clients.",
      "additionalProperties": true,
      "properties": {
        "device": {
          "type": "string",
          "description": "Capture device or software identifier.",
          "examples": ["Camera Model X", "iPhone 15 Pro"]
        },
        "location": {
          "type": "string",
          "description": "Capture location as \"lat,long\" decimal degrees.",
          "pattern": "^-?\\d{1,3}(\\.\\d+)?,-?\\d{1,3}(\\.\\d+)?$",
          "examples": ["40.7128,-74.0060"]
        },
        "aiModel": {
          "type": "string",
          "description": "Name/version of the generative model used, or \"None\" for organic capture.",
          "examples": ["None", "stable-diffusion-3.5"]
        }
      }
    }
  }
}
```

## 2. Field Reference

| Field | Type | Required | Description |
|---|---|---|---|
| `schemaVersion` | string | yes | Semver of the manifest schema this document conforms to. See [Versioning](#4-schema-versioning). |
| `contentHash` | string | yes | 64-character hex SHA-256 digest of the raw media bytes, without a `sha256:` prefix. Computed with [`buildManifestHash`](../packages/shared/utils/hash.ts) style hashing — hash the file, not the manifest, for this field. |
| `creator` | string | yes | Stellar `G...` public key identifying the submitting account. Must pass StrKey validation. |
| `timestamp` | string | yes | ISO 8601 UTC datetime the manifest was assembled (not necessarily when the media was captured). |
| `metadata` | object | no | Freeform capture context. Unknown keys are permitted so clients can attach extra context without a schema bump. |
| `metadata.device` | string | no | Human-readable capture device/software name. |
| `metadata.location` | string | no | `"lat,long"` decimal-degree pair. |
| `metadata.aiModel` | string | no | Generative model identifier, or the literal string `"None"` for non-AI content. |

## 3. Validation Rules

- **`contentHash`** must match `^[a-fA-F0-9]{64}$` (bare hex). Input that carries a `sha256:` prefix is normalised before validation, but the stored value is bare hex. Reject manifests where the recomputed hash of the submitted file doesn't match this field — that mismatch is exactly what the manifest is meant to prevent.
- **`creator`** must be a valid Stellar ed25519 public key (StrKey `G...`, 56 characters). Validate with the Stellar SDK's `StrKey.isValidEd25519PublicKey()` rather than the regex alone, since the regex only checks shape, not checksum.
- **`timestamp`** must be a valid ISO 8601 date-time and should not be in the future relative to server receipt time (allow small clock-skew tolerance, e.g. ±5 minutes).
- **`metadata`** is optional and accepts only `device`, `location` and `aiModel`, each 1–256 characters (`additionalProperties: false` in the published v1 and v2 schemas). Adding a field needs a schema version bump.
- Manifests are hashed for on-chain storage via `sha256(JSON.stringify(manifest))` (see [`buildManifestHash`](../packages/shared/utils/hash.ts)). Because `JSON.stringify` key ordering affects the hash, producers **must** serialize manifest keys in the order they appear in this schema's `properties` block so independent implementations reproduce the same `manifestHash`. See [Canonical Serialization](#6-canonical-serialization) for the full, normative rules.

- **Enforcement.** `validateUploadMetadata` (in `packages/shared/validation/upload.ts`) runs `validateManifestSchema(manifest, "v1")` on the normalised manifest before anything is stored. The check is strict, so a manifest that passes it matches the published schema exactly. See [`packages/shared/validation/manifestSchema.ts`](../packages/shared/validation/manifestSchema.ts).

## 4. Schema Versioning

- The schema is versioned independently of the app, using semver, and every manifest carries its own `schemaVersion`.
- **Patch** (`1.0.x`): documentation/description fixes only, no wire-format change.
- **Minor** (`1.x.0`): additive, backward-compatible changes — e.g. a new optional field under `metadata`. Old manifests remain valid; validators must not require the new field.
- **Major** (`x.0.0`): breaking changes — a required field added/removed/renamed, or a type/pattern change to an existing field. Verifiers must support the manifest's declared `schemaVersion` explicitly; do not assume forward compatibility across major versions.
- Contracts and the verification pipeline should reject manifests whose `schemaVersion` major component they don't recognize, rather than attempting best-effort parsing.

## 5. Example Manifests

> **Schema-validated examples.** Every fenced `json` block in this section is validated automatically against the JSON Schema in [Section 1](#1-json-schema) by the manifest example check (see [`docs/examples-plan.md`](./examples-plan.md)). If you edit an example, run the check locally; a failing example reports the file, the example's heading, and the offending field path.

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

## 6. Manifest Migration Guidance

When a new schema version is published, producers must be able to move existing manifests forward without breaking `manifestHash` reproducibility or verifier compatibility. This section describes how to detect the version a manifest was written against and the order in which migration steps must be applied.

### 6.1 Version detection

- Read `schemaVersion` from the manifest **before** any other processing. It is a required field, so a manifest without it is invalid and must be rejected rather than assumed to be `1.0.0`.
- Parse `schemaVersion` as semver and branch on the **major** component first:
  - Same major, lower minor/patch → the manifest is older but still readable; apply additive defaults only (see [Section 4](#4-schema-versioning)).
  - Same major, higher minor/patch → the manifest was produced by a newer producer. Do not silently downgrade; reject with a clear "unsupported schemaVersion" error unless the validator explicitly knows that version.
  - Different major → treat as an incompatible format. Reject and require the producer to migrate.
- Validate the declared version against the set of versions the validator supports (`validateManifestSchema(manifest, version)` in [`packages/shared/validation/manifestSchema.ts`](../packages/shared/validation/manifestSchema.ts)) rather than inferring the version from the shape of the object.
- Record the detected version in logs/telemetry alongside the rejection reason so operators can see which producers are lagging.

### 6.2 Migration sequencing

Always migrate in this order; skipping a step produces manifests whose `manifestHash` no longer matches the on-chain `ProvenanceCert`.

1. **Detect** — read and parse `schemaVersion` as described above. Abort if the major version is unknown.
2. **Validate** — validate the manifest against the schema for its *declared* version. Never transform a manifest that does not already validate; fix the source data first.
3. **Transform** — apply the version-to-version transformation (rename/add/remove fields, coerce types, fill defaults for newly required fields). Transformations must be pure and deterministic: the same input must always produce byte-identical output.
4. **Re-serialize** — write keys in the order they appear in the target schema's `properties` block (see [Section 3](#3-validation-rules)), then set `schemaVersion` to the target version.
5. **Re-validate** — validate the transformed manifest against the *target* schema. A manifest that fails here must not be submitted.
6. **Re-hash** — recompute `manifestHash` with [`buildManifestHash`](../packages/shared/utils/hash.ts) over the re-serialized manifest. The old hash is now stale and must not be reused.
7. **Resubmit** — submit the migrated manifest and new hash through the normal upload path so `validateUploadMetadata` runs again. Existing on-chain certificates are immutable; migration produces a new manifest/certificate pair, it does not rewrite history.

### 6.3 Compatibility considerations

- **Minor and patch bumps** are additive. Producers on an older minor version may keep emitting their current manifests; validators must accept them and must not require newly added optional fields. New optional fields should be omitted rather than emitted as `null` when unset, so hashes stay stable.
- **Major bumps** are breaking. There is no implicit conversion: a validator that does not recognize the major version must reject the manifest outright. Producers should migrate to the new major version before the old one is retired, and should keep emitting the old version only while it is still listed as supported.
- **Hashing is version-sensitive.** Because `manifestHash` is computed over the serialized JSON, any migration that changes key order, whitespace, or field presence changes the hash. Never compare hashes across schema versions.
- **Verifiers** should pin the schema versions they accept and surface the declared `schemaVersion` in verification output so mismatches are diagnosable.

### 6.4 Before-and-after example

A representative migration from `1.0.0` to a hypothetical `2.0.0` that renames `metadata.device` to `metadata.captureDevice` and makes `metadata.aiModel` required (with `"None"` for organic capture).

Before (`schemaVersion: "1.0.0"`):

```json
{
  "schemaVersion": "1.0.0",
  "contentHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "creator": "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2",
  "timestamp": "2026-03-15T17:00:00Z",
  "metadata": {
    "device": "Camera Model X",
    "location": "40.7128,-74.0060"
  }
}
```

After (`schemaVersion: "2.0.0"`):

```json
{
  "schemaVersion": "2.0.0",
  "contentHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "creator": "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2",
  "timestamp": "2026-03-15T17:00:00Z",
  "metadata": {
    "captureDevice": "Camera Model X",
    "location": "40.7128,-74.0060",
    "aiModel": "None"
  }
}
```

Note that `contentHash`, `creator` and `timestamp` are carried over unchanged, `device` is renamed to `captureDevice`, and `aiModel` is filled with the default `"None"`. The `manifestHash` must be recomputed after this transformation.
