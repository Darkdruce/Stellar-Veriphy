#!/usr/bin/env node
/**
 * Validates manifest examples embedded in documentation against the manifest schema.
 *
 * Extracts fenced ```json code blocks from guide documents (docs/manifest-schema.md and
 * other guide examples) and validates each one using the shared manifest validation
 * logic in packages/shared/validation/manifest.ts.
 *
 * Exits with a non-zero status code and a clear message identifying the example
 * location and offending field when an example is invalid.
 */

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

/**
 * Documents that may contain manifest examples.
 * Paths are relative to the repository root.
 */
const GUIDE_DOCUMENTS = [
  'docs/manifest-schema.md',
  'docs/examples-plan.md',
];

/**
 * Fenced code block languages that are treated as JSON manifest examples.
 */
const JSON_FENCE_LANGUAGES = new Set(['json', 'jsonc']);

/**
 * Load the manifest validator from the shared package.
 *
 * The shared validation module is written in TypeScript, so we try a few
 * resolution strategies: a compiled JS build, a direct TS import (when a TS
 * loader is registered), and finally a dynamic import of the source file.
 */
async function loadManifestValidator() {
  const candidates = [
    path.join(REPO_ROOT, 'packages/shared/validation/manifest.js'),
    path.join(REPO_ROOT, 'packages/shared/validation/manifest.mjs'),
    path.join(REPO_ROOT, 'packages/shared/validation/manifest.ts'),
  ];

  const errors = [];

  for (const candidate of candidates) {
    if (!existsSync(candidate)) {
      continue;
    }

    try {
      const mod = await import(pathToFileURL(candidate).href);
      const validator = resolveValidatorExport(mod);
      if (validator) {
        return validator;
      }
      errors.push(`${candidate}: no manifest validation export found`);
    } catch (error) {
      errors.push(`${candidate}: ${error?.message ?? String(error)}`);
    }
  }

  throw new Error(
    [
      'Unable to load the manifest validator from packages/shared/validation/manifest.ts.',
      'Tried:',
      ...errors.map((e) => `  - ${e}`),
      'Ensure the shared package is built or that a TypeScript loader is available.',
    ].join('\n'),
  );
}

/**
 * Find the validation function exported by the shared manifest module.
 * Supports a few common export shapes.
 */
function resolveValidatorExport(mod) {
  const candidates = [
    mod.validateManifest,
    mod.validate,
    mod.default?.validateManifest,
    mod.default?.validate,
    mod.default,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === 'function') {
      return candidate;
    }
  }

  return null;
}

/**
 * Normalize the result of a validation call into a list of issues.
 * Each issue has a `path` (field location) and `message`.
 */
function normalizeValidationResult(result) {
  if (result == null) {
    return [];
  }

  // Boolean result: true = valid, false = invalid (no details available).
  if (typeof result === 'boolean') {
    return result ? [] : [{ path: '', message: 'Manifest failed validation.' }];
  }

  // Array of issues.
  if (Array.isArray(result)) {
    return result.map(normalizeIssue);
  }

  // Object with `valid` and `errors`/`issues`.
  if (typeof result === 'object') {
    const issues = result.errors ?? result.issues ?? result.problems;

    if (Array.isArray(issues)) {
      return issues.map(normalizeIssue);
    }

    if (result.valid === true || result.success === true) {
      return [];
    }

    if (result.valid === false || result.success === false) {
      return [
        {
          path: result.path ?? '',
          message: result.message ?? 'Manifest failed validation.',
        },
      ];
    }
  }

  return [];
}

function normalizeIssue(issue) {
  if (typeof issue === 'string') {
    return { path: '', message: issue };
  }

  if (issue && typeof issue === 'object') {
    const pathValue =
      issue.path ??
      issue.instancePath ??
      issue.field ??
      issue.propertyPath ??
      (Array.isArray(issue.path) ? issue.path.join('.') : '');

    const message =
      issue.message ??
      issue.error ??
      issue.description ??
      'Invalid value.';

    return {
      path: Array.isArray(pathValue) ? pathValue.join('.') : String(pathValue ?? ''),
      message: String(message),
    };
  }

  return { path: '', message: String(issue) };
}

/**
 * Extract fenced JSON code blocks from a markdown document.
 * Returns an array of { content, startLine, language }.
 */
function extractJsonBlocks(markdown) {
  const lines = markdown.split(/\r?\n/);
  const blocks = [];

  let inFence = false;
  let fenceChar = '';
  let fenceLength = 0;
  let language = '';
  let blockStartLine = 0;
  let buffer = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fenceMatch = line.match(/^(\s*)(`{3,}|~{3,})\s*([^\s`~]*)\s*$/);

    if (!inFence) {
      if (fenceMatch) {
        inFence = true;
        fenceChar = fenceMatch[2][0];
        fenceLength = fenceMatch[2].length;
        language = (fenceMatch[3] || '').toLowerCase();
        blockStartLine = i + 1; // 1-based line number of the opening fence
        buffer = [];
      }
      continue;
    }

    // Closing fence: same char, at least as long, nothing else on the line.
    const closingMatch = line.match(/^(\s*)(`{3,}|~{3,})\s*$/);
    if (
      closingMatch &&
      closingMatch[2][0] === fenceChar &&
      closingMatch[2].length >= fenceLength
    ) {
      if (JSON_FENCE_LANGUAGES.has(language)) {
        blocks.push({
          content: buffer.join('\n'),
          startLine: blockStartLine,
          language,
        });
      }
      inFence = false;
      fenceChar = '';
      fenceLength = 0;
      language = '';
      buffer = [];
      continue;
    }

    buffer.push(line);
  }

  return blocks;
}

/**
 * Determine whether a parsed JSON value looks like a manifest example.
 * Manifest examples are objects; we skip obviously unrelated JSON snippets
 * (e.g. arrays or primitives) unless they are clearly manifest-shaped.
 */
function looksLikeManifest(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  // A manifest typically declares a schema/version or a name.
  const keys = Object.keys(value);
  if (keys.length === 0) {
    return false;
  }

  const manifestHints = [
    'schema',
    'schemaVersion',
    'version',
    'name',
    'manifestVersion',
    'kind',
    'apiVersion',
  ];

  return keys.some((key) => manifestHints.includes(key));
}

/**
 * Format a validation issue for display.
 */
function formatIssue(issue) {
  const field = issue.path ? `field "${issue.path}"` : 'manifest';
  return `${field}: ${issue.message}`;
}

async function main() {
  const validateManifest = await loadManifestValidator();

  let totalExamples = 0;
  let totalFailures = 0;
  const report = [];

  for (const relativeDoc of GUIDE_DOCUMENTS) {
    const docPath = path.join(REPO_ROOT, relativeDoc);

    if (!existsSync(docPath)) {
      // Missing optional guide documents are skipped, but note it.
      report.push(`Skipping ${relativeDoc} (not found).`);
      continue;
    }

    const markdown = await readFile(docPath, 'utf8');
    const blocks = extractJsonBlocks(markdown);

    if (blocks.length === 0) {
      continue;
    }

    for (const block of blocks) {
      let parsed;

      try {
        parsed = JSON.parse(block.content);
      } catch (error) {
        // Non-JSON or intentionally illustrative snippets are skipped only if
        // they are not manifest-shaped; otherwise report a parse failure.
        const snippet = block.content.trim();
        if (!snippet.startsWith('{')) {
          continue;
        }

        totalExamples += 1;
        totalFailures += 1;
        report.push(
          [
            `✗ ${relativeDoc}:${block.startLine} — invalid JSON in manifest example`,
            `  ${error?.message ?? String(error)}`,
          ].join('\n'),
        );
        continue;
      }

      if (!looksLikeManifest(parsed)) {
        continue;
      }

      totalExamples += 1;

      let result;
      try {
        result = await validateManifest(parsed);
      } catch (error) {
        totalFailures += 1;
        report.push(
          [
            `✗ ${relativeDoc}:${block.startLine} — validator threw while validating manifest example`,
            `  ${error?.message ?? String(error)}`,
          ].join('\n'),
        );
        continue;
      }

      const issues = normalizeValidationResult(result);

      if (issues.length > 0) {
        totalFailures += 1;
        const details = issues.map((issue) => `  - ${formatIssue(issue)}`).join('\n');
        report.push(
          [
            `✗ ${relativeDoc}:${block.startLine} — manifest example failed validation`,
            details,
          ].join('\n'),
        );
      }
    }
  }

  if (report.length > 0) {
    console.log(report.join('\n'));
  }

  if (totalExamples === 0) {
    console.log('No manifest examples found to validate.');
    return;
  }

  if (totalFailures > 0) {
    console.error(
      `\nManifest example validation failed: ${totalFailures} of ${totalExamples} example(s) are invalid.`,
    );
    process.exitCode = 1;
    return;
  }

  console.log(
    `✓ Validated ${totalExamples} manifest example(s) successfully.`,
  );
}

main().catch((error) => {
  console.error('Manifest example validation crashed:');
  console.error(error?.stack ?? String(error));
  process.exitCode = 1;
});