# Manifest Schema Release Notes

This history records wire-format changes from the published versioned schemas.
Requirement details and field definitions are in the [schema reference](./README.md).

## 2.0.0

### Added

- Optional top-level `media` object with optional `fileName`, `fileType`, and
  `fileSizeBytes` fields. File names are limited to 128 characters; file types
  use the documented MIME allowlist; file sizes must be from 1 to 104857600
  bytes.

### Changed

- `schemaVersion` is now required and must be `2.0.0`. In v1, it could be
  omitted; if supplied, it had to be `1.0.0`.

### Removed

- None. The v1 fields `contentHash`, `creator`, `timestamp`, and optional
  `metadata` remain supported.

### Upgrade from 1.0.0

1. Keep `contentHash`, `creator`, `timestamp`, and any supported `metadata`
   values.
2. Set `schemaVersion` to `"2.0.0"`. The v2 `media` object is optional; add it
   only when its values are available and valid.
3. Validate against `content-manifest.schema.v2.json` and update consumers to
   select the v2 validator.
4. Recompute any digest, signature, or attestation over the serialized manifest:
   adding `schemaVersion` changes the manifest document. The file's
   `contentHash` itself does not change unless the media bytes change.

The change is breaking for v1 validators because they do not recognize
`schemaVersion: "2.0.0"` or the v2-only `media` field. A v2 document can be
converted back to v1 only by removing `media` and either omitting
`schemaVersion` or setting it to `"1.0.0"`; validate the result as v1 before
use.

## 1.0.0

### Added

- Initial manifest fields: required `contentHash`, `creator`, and `timestamp`;
  optional `schemaVersion` (when present, `"1.0.0"`) and `metadata`.
- Optional `metadata.device`, `metadata.location`, and `metadata.aiModel`
  fields.
- Strict rejection of fields not defined by the v1 schema.

### Changed

- None. This is the initial schema release.

### Removed

- None. This is the initial schema release.
