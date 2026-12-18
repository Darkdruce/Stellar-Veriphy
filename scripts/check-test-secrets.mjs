#!/usr/bin/env node
/**
 * Automated secret-format check for test artifacts.
 *
 * Scans test fixtures, mock data, logs, and generated artifacts for common
 * secret formats (API keys, private keys, Stellar secret seeds, JWTs, bearer
 * tokens, passwords, and high-entropy credential patterns) and exits non-zero
 * when matches are found.
 *
 * Usage:
 *   node scripts/check-test-secrets.mjs [--root <dir>] [--verbose]
 *
 * Allowlist:
 *   Known synthetic fixture values live in scripts/test-secrets-allowlist.json
 *   (an array of strings). Any match whose captured secret exactly equals an
 *   allowlisted value is ignored.
 */

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = join(__filename, '..');
const REPO_ROOT = join(__dirname, '..');

const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const rootArgIndex = args.indexOf('--root');
const SCAN_ROOT = rootArgIndex !== -1 && args[rootArgIndex + 1]
  ? join(process.cwd(), args[rootArgIndex + 1])
  : REPO_ROOT;

/** Directories that are scanned for test artifacts. */
const SCAN_DIRS = [
  'frontend/e2e',
  'frontend/playwright-report',
  'frontend/test-results',
  'frontend/src/__mocks__',
  'frontend/src/test',
  'frontend/src/tests',
  'frontend/__mocks__',
  'frontend/__tests__',
  'frontend/fixtures',
  'frontend/mock-data',
  'frontend/mocks',
  'frontend/logs',
  'frontend/coverage',
  'tests',
  'test',
  '__tests__',
  'fixtures',
  'mocks',
  'mock-data',
  'logs',
  'coverage',
  'playwright-report',
  'test-results',
  'docs/testing',
];

/** Individual files that are always scanned when present. */
const SCAN_FILES = [
  'frontend/playwright-report/index.html',
  'frontend/test-results/.last-run.json',
];

/** File extensions worth scanning. */
const SCAN_EXTENSIONS = new Set([
  '.json', '.jsonl', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.html', '.htm', '.log', '.txt', '.md', '.yaml', '.yml', '.env',
  '.csv', '.xml', '.snap', '.snapshot', '.har', '.ndjson',
]);

/** Directories never descended into. */
const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', 'dist', 'build', '.cache',
  '.turbo', '.venv', 'venv', '__pycache__',
]);

/** Maximum file size to scan (5 MB). */
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Load the allowlist of known synthetic fixture values. */
function loadAllowlist() {
  const allowlistPath = join(__dirname, 'test-secrets-allowlist.json');
  if (!existsSync(allowlistPath)) return new Set();
  try {
    const parsed = JSON.parse(readFileSync(allowlistPath, 'utf8'));
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v) => typeof v === 'string'));
  } catch (err) {
    console.error(`[check-test-secrets] Failed to parse allowlist: ${err.message}`);
    return new Set();
  }
}

const ALLOWLIST = loadAllowlist();

/**
 * Secret detection rules. Each rule has a name, a regex, and an optional
 * capture group index used to extract the secret value for allowlist checks.
 */
const RULES = [
  {
    name: 'private-key-pem',
    description: 'PEM private key block',
    regex: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----[\s\S]{0,4096}?-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g,
    group: 0,
  },
  {
    name: 'stellar-secret-seed',
    description: 'Stellar secret seed (S...)',
    regex: /\bS[A-Z2-7]{55}\b/g,
    group: 0,
  },
  {
    name: 'jwt',
    description: 'JSON Web Token',
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    group: 0,
  },
  {
    name: 'bearer-token',
    description: 'Bearer token header value',
    regex: /\bBearer\s+([A-Za-z0-9._~+/-]{16,}=*)/gi,
    group: 1,
  },
  {
    name: 'aws-access-key-id',
    description: 'AWS access key ID',
    regex: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|AIPA|ANPA|ANVA)[A-Z0-9]{16}\b/g,
    group: 0,
  },
  {
    name: 'aws-secret-access-key',
    description: 'AWS secret access key assignment',
    regex: /(?:aws_secret_access_key|awsSecretAccessKey|AWS_SECRET_ACCESS_KEY)\s*[:=]\s*["']?([A-Za-z0-9/+=]{40})["']?/gi,
    group: 1,
  },
  {
    name: 'github-token',
    description: 'GitHub personal access token',
    regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/g,
    group: 0,
  },
  {
    name: 'github-fine-grained-token',
    description: 'GitHub fine-grained token',
    regex: /\bgithub_pat_[A-Za-z0-9_]{22,}\b/g,
    group: 0,
  },
  {
    name: 'slack-token',
    description: 'Slack token',
    regex: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
    group: 0,
  },
  {
    name: 'google-api-key',
    description: 'Google API key',
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
    group: 0,
  },
  {
    name: 'stripe-key',
    description: 'Stripe API key',
    regex: /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
    group: 0,
  },
  {
    name: 'openai-key',
    description: 'OpenAI API key',
    regex: /\bsk-[A-Za-z0-9]{20,}\b/g,
    group: 0,
  },
  {
    name: 'anthropic-key',
    description: 'Anthropic API key',
    regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
    group: 0,
  },
  {
    name: 'npm-token',
    description: 'npm access token',
    regex: /\bnpm_[A-Za-z0-9]{36}\b/g,
    group: 0,
  },
  {
    name: 'generic-api-key-assignment',
    description: 'API key / secret assignment',
    regex: /(?:api[_-]?key|apikey|secret[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)\s*[:=]\s*["']([A-Za-z0-9._~+/-]{16,})["']/gi,
    group: 1,
  },
  {
    name: 'password-assignment',
    description: 'Password assignment with literal value',
    regex: /(?:password|passwd|pwd|passphrase)\s*[:=]\s*["']([^"'\s]{6,})["']/gi,
    group: 1,
    ignoreValues: new Set([
      'password', 'changeme', 'example', 'test', 'testing', 'secret',
      'placeholder', 'dummy', 'fake', 'sample', 'redacted', '***',
      'xxxxxxxx', '123456', 'password123', 'testpassword', 'test-password',
      'test_password', 'mock-password', 'mock_password', 'synthetic',
    ]),
  },
  {
    name: 'connection-string-credentials',
    description: 'Credentials embedded in a connection URI',
    regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp|https?):\/\/[^:\s/]+:([^@\s/]{6,})@/gi,
    group: 1,
    ignoreValues: new Set(['password', 'pass', 'secret', 'test', 'changeme', 'example']),
  },
  {
    name: 'high-entropy-token',
    description: 'High-entropy credential-like string',
    regex: /["']([A-Za-z0-9+/=_-]{32,})["']/g,
    group: 1,
    entropyCheck: true,
  },
];

/** Compute Shannon entropy of a string (bits per character). */
function shannonEntropy(str) {
  const freq = new Map();
  for (const ch of str) freq.set(ch, (freq.get(ch) || 0) + 1);
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / str.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

/** Heuristic: does a string look like a high-entropy credential? */
function isHighEntropyCredential(value) {
  if (value.length < 32) return false;
  if (shannonEntropy(value) < 4.2) return false;
  // Require a mix of character classes to avoid flagging hashes of plain words.
  const hasUpper = /[A-Z]/.test(value);
  const hasLower = /[a-z]/.test(value);
  const hasDigit = /[0-9]/.test(value);
  const classes = [hasUpper, hasLower, hasDigit].filter(Boolean).length;
  if (classes < 2) return false;
  // Skip common non-secret identifiers.
  if (/^[a-f0-9]+$/i.test(value) && value.length <= 64) return false; // hex hash
  if (/^[A-Za-z0-9_-]+$/.test(value) && /^[a-z0-9-]+$/.test(value)) return false; // slug
  if (/^(?:[A-Za-z0-9]+[-_]){3,}/.test(value) && !/[0-9]/.test(value)) return false;
  return true;
}

/** Recursively collect candidate files under a directory. */
function collectFiles(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, out);
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase();
      if (SCAN_EXTENSIONS.has(ext) || entry.name.startsWith('.env')) {
        out.push(full);
      }
    }
  }
}

/** Build the list of files to scan. */
function gatherTargets() {
  const targets = new Set();

  for (const rel of SCAN_FILES) {
    const full = join(SCAN_ROOT, rel);
    if (existsSync(full) && statSync(full).isFile()) targets.add(full);
  }

  for (const rel of SCAN_DIRS) {
    const full = join(SCAN_ROOT, rel);
    if (!existsSync(full)) continue;
    const stat = statSync(full);
    if (stat.isDirectory()) {
      const found = [];
      collectFiles(full, found);
      for (const f of found) targets.add(f);
    } else if (stat.isFile()) {
      targets.add(full);
    }
  }

  return [...targets].sort();
}

/** Redact a secret for safe reporting. */
function redact(value) {
  if (value.length <= 8) return '*'.repeat(value.length);
  return `${value.slice(0, 4)}${'*'.repeat(Math.min(12, value.length - 8))}${value.slice(-4)}`;
}

/** Scan a single file and return findings. */
function scanFile(filePath) {
  const findings = [];
  let content;
  try {
    const stat = statSync(filePath);
    if (stat.size > MAX_FILE_BYTES) {
      if (verbose) {
        console.log(`[check-test-secrets] Skipping large file: ${relative(SCAN_ROOT, filePath)}`);
      }
      return findings;
    }
    content = readFileSync(filePath, 'utf8');
  } catch (err) {
    if (verbose) {
      console.warn(`[check-test-secrets] Could not read ${filePath}: ${err.message}`);
    }
    return findings;
  }

  for (const rule of RULES) {
    // Reset lastIndex for global regexes.
    rule.regex.lastIndex = 0;
    let match;
    while ((match = rule.regex.exec(content)) !== null) {
      const captured = rule.group !== undefined ? match[rule.group] : match[0];
      if (!captured) continue;

      if (ALLOWLIST.has(captured)) continue;
      if (rule.ignoreValues && rule.ignoreValues.has(captured.toLowerCase())) continue;
      if (rule.entropyCheck && !isHighEntropyCredential(captured)) continue;

      // Determine line number from match index.
      const before = content.slice(0, match.index);
      const lineNumber = before.split(/\r?\n/).length;
      findings.push({
        file: relative(SCAN_ROOT, filePath),
        line: lineNumber,
        rule: rule.name,
        description: rule.description,
        secret: redact(captured),
        context: '[redacted: source line may contain credentials]',
      });

      // Avoid infinite loops on zero-length matches.
      if (match[0].length === 0) rule.regex.lastIndex += 1;
    }
  }

  return findings;
}

function main() {
  if (!existsSync(SCAN_ROOT)) {
    console.error(`[check-test-secrets] Scan root does not exist: ${SCAN_ROOT}`);
    process.exit(1);
  }

  const targets = gatherTargets();
  if (verbose) {
    console.log(`[check-test-secrets] Scanning ${targets.length} file(s) under ${SCAN_ROOT}`);
  }

  const allFindings = [];
  for (const file of targets) {
    allFindings.push(...scanFile(file));
  }

  if (allFindings.length === 0) {
    console.log(`[check-test-secrets] OK — no secret patterns found in ${targets.length} file(s).`);
    process.exit(0);
  }

  console.error(`[check-test-secrets] FAIL — found ${allFindings.length} potential secret(s):\n`);
  for (const f of allFindings) {
    console.error(`  ${f.file}:${f.line}  [${f.rule}] ${f.description}`);
    console.error(`    value:   ${f.secret}`);
    console.error(`    context: ${f.context}`);
    console.error('');
  }
  console.error(
    'If a match is a known synthetic fixture value, add it to ' +
    'scripts/test-secrets-allowlist.json. Otherwise, replace it with ' +
    'synthetic/anonymized data.'
  );
  process.exit(1);
}

export { RULES };

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
