# Content Manifest Schema Documentation

This document defines the Stellar Veriphy content manifest contract used by verification services and contract-facing clients.

## Schema Definitions

- `content-manifest.schema.v1.json`: baseline schema for existing manifests.
- `content-manifest.schema.v2.json`: current schema with required `schemaVersion` and optional media metadata.
- [Schema release notes](./releases.md): additions, changes, removals, and upgrade guidance for each published schema version.

Both schemas use JSON Schema Draft 2020-12 and set `additionalProperties: false` to reject malformed requests.

## Field Requirements and Meaning

“Required” means the field must be present in that version. “Optional” means it
may be omitted; if an optional parent object is included, its child fields are
still individually optional. Unknown fields are rejected at every level.

| Field | Type | Requirement | Meaning and constraints |
|---|---|---|---|
| `schemaVersion` | string | v1: optional; v2: required | If present in v1, it must be `1.0.0`; v2 must be `2.0.0`. |
| `contentHash` | string | Required in v1 and v2 | 64 hexadecimal characters representing the SHA-256 digest of the media file. |
| `creator` | string | Required in v1 and v2 | Valid Stellar ed25519 public key (`G...`), including a valid StrKey checksum. |
| `timestamp` | string | Required in v1 and v2 | ISO 8601 date-time with a timezone, such as `2026-07-29T20:45:00Z`. |
| `metadata` | object | Optional in v1 and v2 | Capture context. Only `device`, `location`, and `aiModel` are supported. |
| `metadata.device` | string | Optional when `metadata` is present | Capture device or software name; 1–256 characters. |
| `metadata.location` | string | Optional when `metadata` is present | Location descriptor; 1–256 characters. |
| `metadata.aiModel` | string | Optional when `metadata` is present | Model attribution; 1–256 characters. |
| `media` | object | v1: unsupported; v2: optional | Media validation metadata. Only the fields below are supported. |
| `media.fileName` | string | Optional when v2 `media` is present | Original filename; 1–128 characters, without a path. |
| `media.fileType` | string | Optional when v2 `media` is present | MIME type: `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `video/mp4`, `video/webm`, `audio/mpeg`, or `audio/wav`. |
| `media.fileSizeBytes` | integer | Optional when v2 `media` is present | File size in bytes, from 1 through 104857600 (100 MB). |

### Conditional example: `schemaVersion`

The version determines whether `schemaVersion` is required. This is a valid v1
manifest without that field:

```json
{
  "contentHash": "a3f5c2e1b4d6789012345678901234567890abcdef1234567890abcdef123456",
  "creator": "GAWA5L5BUHB7WVPWZPNYCR7O2OUL4FG4MP3M3J3QJAHGAL3DJFMHWJJF",
  "timestamp": "2026-07-29T20:45:00Z"
}
```

For v2, include the required version value. The other fields in this minimal
example are the same, and `metadata` and `media` remain optional:

```json
{
  "schemaVersion": "2.0.0",
  "contentHash": "a3f5c2e1b4d6789012345678901234567890abcdef1234567890abcdef123456",
  "creator": "GAWA5L5BUHB7WVPWZPNYCR7O2OUL4FG4MP3M3J3QJAHGAL3DJFMHWJJF",
  "timestamp": "2026-07-29T20:45:00Z"
}
```

## Validation Rules

- Reject unknown top-level fields and unknown nested fields.
- `contentHash` must match `^[a-fA-F0-9]{64}$`.
- `creator` must match `^G[A-Z2-7]{55}$`.
- `timestamp` must be a valid ISO 8601 date-time.
- String fields are length-limited and sanitized before downstream processing (see [Sanitization](#sanitization)).
- Media type and file size are validated for anti-abuse and malformed payload protection.

## Sanitization

Every manifest goes through `findUnsafeManifestContent` (`packages/shared/validation/manifestSanitize.ts`) before any field is read. Both `validateManifest` and `validateManifestSchema` call it first, and `parseManifestJson` runs it on raw upload bodies. If any check fails, the manifest is rejected straight away. The response has one error per offending field, with a dotted `field` path (e.g. `manifest.metadata.device`), a `message`, and usually a `hint`.

| Check | Rejected input | Message |
| --- | --- | --- |
| Body size | Raw JSON over 16 KB | `Manifest is too large (N bytes; at most 16384).` |
| JSON syntax | Unparseable body | `Manifest is not valid JSON: <parser message>` |
| Structure | Nesting deeper than 4 levels, more than 64 keys, non-plain objects | `Nested too deeply …`, `Manifest has too many fields …`, `Must be plain JSON data.` |
| Prototype keys | `__proto__`, `constructor`, `prototype` | `Field name "__proto__" is not allowed.` |
| String length | Any string over 1024 characters (field limits are stricter) | `Text is too long …` |
| Unicode | Unpaired surrogates | `Contains invalid Unicode.` |
| Control characters | U+0000–U+001F, U+007F–U+009F | `Contains control characters.` |
| Bidi controls | U+202A–U+202E, U+2066–U+2069, U+200E/F, U+061C | `Contains text direction control characters.` |
| Invisible characters | Zero-width spaces/joiners, U+2060, BOM, soft hyphen | `Contains invisible characters.` |
| Markup | HTML tags (`<b`, `</`, `<!`) and character entities (`&lt;`, `&#60;`) | `Contains HTML markup or character entities.` |
| Script | `javascript:` / `vbscript:` / `data:<mime>` URLs, `on…=` handlers | `Contains script content.` |
| File paths | `media.fileName` with `/`, `\`, `..` or a drive letter | `File name must not contain a path.` |

Unsafe content is rejected, never silently stripped. Stored manifests are therefore exactly what the client signed and what the schema describes. Field names are checked as well as values.

## Example Manifests

- v1 example: `examples.manifest.v1.json`
- v2 example: `examples.manifest.v2.json`

## Invalid Manifest Fixtures

`invalid-manifests.json` is a fixture catalog used by
`packages/shared/tests/manifestSchema.test.ts`. Each case includes the manifest,
the schema version to validate against, and the expected validation error
fields and messages. The test validates every catalog entry so documented
expectations remain aligned with parser/validator behavior.

The raw parser fixture `invalid-manifest-json.txt` contains truncated JSON.
`parseManifestJson` must reject it at `manifest` with a message beginning
`Manifest is not valid JSON:` and a hint to check for trailing commas, unquoted
keys or truncated content.

| Fixture ID | Invalid input | Expected validation result |
|---|---|---|
| `missing-content-hash` | v1 omits `contentHash` | `contentHash`: `Content hash is required.` |
| `missing-creator` | v1 omits `creator` | `creator`: `Creator public key is required.` |
| `missing-timestamp` | v1 omits `timestamp` | `timestamp`: `Timestamp is required.` |
| `missing-v2-schema-version` | v2 omits `schemaVersion` | `schemaVersion`: `Schema version is required for v2 manifests.` |
| `metadata-device-wrong-type` | `metadata.device` is a number | `metadata.device`: `Must be text.` |
| `media-file-size-wrong-type` | `media.fileSizeBytes` is a string | `media.fileSizeBytes`: `File size must be a whole number of bytes from 1 to 104857600.` |
| `unknown-top-level-field` | v1 includes `owner` | `owner`: `Unknown field "owner".` |
| `unknown-metadata-field` | metadata includes `gps` | `metadata.gps`: `Unknown field "gps".` |
| `v1-unsupported-media-field` | v1 includes v2-only `media` | `media`: `Unknown field "media".` |
| `unsupported-media-type` | v2 uses `application/pdf` | `media.fileType`: `Unsupported media type "application/pdf".` |

## Schema Versioning Guide

- Use semantic versions in `schemaVersion`.
- Backward-compatible changes (adding optional fields) increment **minor** version.
- Breaking changes (new required fields, field removals, stricter constraints) increment **major** version.
- Consumers should:
  1. Read `schemaVersion`.
  2. Validate against matching schema.
  3. Reject unknown/unsupported major versions.

## Migration Guide

### v1 -> v2 (`1.0.0` to `2.0.0`)

1. Add required field: `"schemaVersion": "2.0.0"`.
2. Keep existing `contentHash`, `creator`, `timestamp`, and `metadata` unchanged.
3. Optionally add `media.fileName`, `media.fileType`, `media.fileSizeBytes` for stronger verification service controls.
4. Validate resulting payload against `content-manifest.schema.v2.json`.

### Suggested migration strategy in services

1. Introduce dual-validation period (accept v1 and v2).
2. Emit deprecation warning for v1 payloads.
3. Migrate SDK/UI generators to default to v2.
4. Sunset v1 support after agreed cutover date.
