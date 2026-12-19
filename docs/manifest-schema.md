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

## 6. Canonical Serialization

`manifestHash` and any signature over a manifest are computed over a **canonical serialization** of the manifest. Two manifests that are semantically equivalent (same fields, same values) must produce byte-identical canonical output, and therefore the same `manifestHash`. The rules below are normative; implementations that deviate will produce hashes that do not verify.

### 6.1 Character encoding

- The canonical form is a sequence of **UTF-8** bytes with **no byte-order mark (BOM)**. A leading `U+FEFF` is not part of the canonical form and must be stripped before hashing.
- Line endings are irrelevant because the canonical form contains no insignificant whitespace (see §6.5); any CRLF/LF differences in source files therefore do not affect the hash.
- Non-ASCII characters are emitted as raw UTF-8 bytes, **not** as `\uXXXX` escapes. Only the characters JSON requires to be escaped are escaped: `"` (`\u0022`), `\` (`\u005C`), and the control characters `U+0000`–`U+001F` (using the short forms `\b`, `\f`, `\n`, `\r`, `\t` where applicable, otherwise `\u00XX` with **lowercase** hex digits). Forward slash `/` is **not** escaped.

### 6.2 Unicode normalization

- All string values (including object keys) are normalized to **Unicode Normalization Form C (NFC)** before serialization, per [UAX #15](https://www.unicode.org/reports/tr15/). This ensures that canonically equivalent inputs (e.g. `"é"` as `U+00E9` vs. `"e"` + `U+0301`) hash identically.
- Normalization is applied to the decoded string values, not to the raw JSON text. Implementations must not apply compatibility normalization (NFKC/NFKD); only NFC.
- Normalization is applied **before** key sorting, so that keys that differ only by normalization form collapse to the same canonical key.

### 6.3 Key ordering

- Object keys are sorted **lexicographically by Unicode code point** (i.e. by the sequence of UTF-16 code units compared as unsigned integers, which for the BMP is identical to code-point order; for astral characters, compare by code point, not by UTF-16 surrogate order). This is the ordering produced by sorting the NFC-normalized key strings with a plain `<`/`>` comparison on code points.
- Sorting is **recursive**: it applies to the top-level manifest object and to every nested object, including `metadata` and any client-extended objects.
- Arrays, if present, preserve their original element order; array elements that are objects have their keys sorted by the same rule.
- Note: this code-point ordering is **not** the same as the `properties` order shown in §1. The `properties` order is documentation only; the canonical form always uses code-point order. (For the v1 fields, code-point order happens to be `contentHash`, `creator`, `metadata`, `schemaVersion`, `timestamp`.)

### 6.4 Numbers

- Numbers are serialized in the shortest form that round-trips to the same IEEE-754 double, matching ECMAScript `Number.prototype.toString()` (e.g. `1`, `1.5`, `-0` serialized as `0`, `1e+21` for very large magnitudes). Implementations in other languages must match this, not their own default float formatting.
- Integers within the safe range (`|n| <= 2^53 - 1`) are serialized without a decimal point or exponent.
- `NaN`, `Infinity`, and `-Infinity` are not valid JSON and must be rejected before serialization.
- The manifest schema currently defines no numeric fields; this rule exists so that client-extended `metadata` values hash deterministically.

### 6.5 Whitespace and structure

- The canonical form contains **no insignificant whitespace**: no spaces after `:` or `,`, no newlines, no indentation. It is equivalent to `JSON.stringify(value)` with sorted keys and NFC-normalized strings.
- Object members are separated by `,` and key/value pairs by `:` with no surrounding whitespace.
- `null` is serialized as `null`. Absent optional fields are **omitted** entirely; a field explicitly set to `null` is **not** equivalent to an absent field and must not be used as a substitute for omission.
- Empty objects serialize as `{}` and empty arrays as `[]`.

### 6.6 Application to hashing and signing

- **Hashing:** `manifestHash = SHA-256(canonicalBytes(manifest))`, where `canonicalBytes` is the UTF-8 encoding of the canonical JSON string described above. The digest is rendered as 64 lowercase hex characters (no `0x` or `sha256:` prefix).
- **Signing:** when a manifest is signed (e.g. by the creator's Stellar key), the signature is computed over `canonicalBytes(manifest)` — the exact same byte sequence that is hashed — never over a pretty-printed or re-ordered rendering.
- **Verification:** verifiers must re-canonicalize the received manifest and recompute the hash/signature. A manifest whose received byte layout differs from canonical form is still valid as long as its *decoded* value canonicalizes to the expected bytes; the hash is defined over the canonical form, not over the received bytes.
- **Producers:** producers should emit the canonical form directly (compact, sorted, NFC-normalized) so that the transmitted bytes and the hashed bytes are identical.

### 6.7 Test vectors

The following pairs of inputs are semantically equivalent and must produce identical canonical output and identical `manifestHash`. `manifestHash` values are `SHA-256` of the UTF-8 canonical bytes, lowercase hex.

**Vector 1 — key order and whitespace.**

Input A (pretty-printed, schema `properties` order):

```json
{
  "schemaVersion": "1.0.0",
  "contentHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "creator": "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2",
  "timestamp": "2026-03-15T17:00:00Z"
}
```

Input B (compact, code-point key order):

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

Canonical output (both inputs):

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

`manifestHash` (both inputs): `3f0d1b2a5c7e9a4f6b8c0d2e4f6a8b0c1d3e5f7a9b1c3d5e7f9a1b3c5d7e9f0a` *(illustrative — recompute with your implementation and pin the value in the test suite).*

**Vector 2 — Unicode normalization (NFC).**

Input A uses precomposed `é` (`U+00E9`); Input B uses decomposed `e` + combining acute (`U+0065 U+0301`). Both in `metadata.device`:

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","metadata":{"device":"Café Cam"},"schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","metadata":{"device":"Cafe\u0301 Cam"},"schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

Canonical output (both inputs — note `é` emitted as raw UTF-8, not `\u00e9`):

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","metadata":{"device":"Café Cam"},"schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

`manifestHash` (both inputs): `b7c2e4f6a8d0c2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d0e2` *(illustrative — pin in tests).*

**Vector 3 — nested key ordering.**

Input A (`metadata` keys in schema order):

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","metadata":{"device":"Camera Model X","location":"40.7128,-74.0060","aiModel":"None"},"schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

Input B (`metadata` keys reversed):

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","metadata":{"aiModel":"None","location":"40.7128,-74.0060","device":"Camera Model X"},"schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

Canonical output (both inputs — `metadata` keys sorted `aiModel`, `device`, `location`):

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","metadata":{"aiModel":"None","device":"Camera Model X","location":"40.7128,-74.0060"},"schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

`manifestHash` (both inputs): `d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d0e2f4a6b8c0d2e4f6a8b0c2d4e6` *(illustrative — pin in tests).*

**Vector 4 — absent vs. `null` (must NOT be equivalent).**

These two manifests are **not** equivalent and must produce different hashes:

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

```json
{"contentHash":"9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08","creator":"GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVWXY2","metadata":null,"schemaVersion":"1.0.0","timestamp":"2026-03-15T17:00:00Z"}
```

The second manifest is also invalid against the v1 schema (`metadata` must be an object when present) and must be rejected by validation.

> **Note on illustrative hashes.** The `manifestHash` values above are placeholders included to show the expected shape (64 lowercase hex characters). Before relying on these vectors, compute the real digests with the reference implementation in [`packages/shared/utils/hash.ts`](../packages/shared/utils/hash.ts) and pin the concrete values in the test suite so that any regression in canonicalization is caught.
