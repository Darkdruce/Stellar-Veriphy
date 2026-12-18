import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { RULES } from '../check-test-secrets.mjs';

// Deliberately constructed, repetitive, non-issued values. Never deploy these.
const cases = {
  'private-key-pem': '-----BEGIN PRIVATE KEY-----\nNOT-A-KEY\n-----END PRIVATE KEY-----',
  'stellar-secret-seed': 'S' + 'A'.repeat(55),
  jwt: 'eyJ' + 'A'.repeat(12) + '.' + 'B'.repeat(12) + '.' + 'C'.repeat(12),
  'bearer-token': 'Bearer ' + 'SYNTHETIC'.repeat(4),
  'aws-access-key-id': 'AKIA' + '0'.repeat(16),
  'aws-secret-access-key': 'AWS_SECRET_ACCESS_KEY="' + 'A'.repeat(40) + '"',
  'github-token': 'ghp_' + 'A'.repeat(36),
  'github-fine-grained-token': 'github_pat_' + 'A'.repeat(30),
  'slack-token': 'xoxb-' + '0'.repeat(24),
  'google-api-key': 'AIza' + 'A'.repeat(35),
  'stripe-key': 'sk_test_' + 'A'.repeat(24),
  'openai-key': 'sk-' + 'A'.repeat(24),
  'anthropic-key': 'sk-ant-' + 'A'.repeat(24),
  'npm-token': 'npm_' + 'A'.repeat(36),
  'generic-api-key-assignment': 'api_key="SYNTHETIC_NEVER_DEPLOY"',
  'password-assignment': 'password="SYNTHETIC_NEVER_DEPLOY"',
  'connection-string-credentials': 'postgres://fixture:SYNTHETIC_NEVER_DEPLOY@invalid.invalid/db',
  'high-entropy-token': '"SYNTHETIC_aB3dE5fG7hI9jK2mN4pQ6rT8vW0xYz"',
};

test('every scanner rule has a controlled positive fixture', () => {
  assert.deepEqual(Object.keys(cases).sort(), RULES.map(r => r.name).sort());
  for (const rule of RULES) {
    rule.regex.lastIndex = 0;
    assert.ok(rule.regex.test(cases[rule.name]), `Detection regressed: ${rule.name}`);
  }
});

for (const [name, value] of Object.entries(cases)) {
  test(`CLI rejects synthetic ${name} and redacts source`, () => {
    const root = mkdtempSync(join(tmpdir(), 'veriphy-synthetic-'));
    try {
      mkdirSync(join(root, 'fixtures'));
      writeFileSync(join(root, 'fixtures', 'synthetic.txt'), value);
      const result = spawnSync(process.execPath, [resolve('scripts/check-test-secrets.mjs'), '--root', root], { encoding: 'utf8' });
      assert.equal(result.status, 1, result.stderr || result.error?.message);
      assert.ok(result.stderr.includes(`[${name}]`), `Missing diagnostic: ${name}\n${result.stderr}`);
      assert.ok(!result.stderr.includes(value), 'Full fixture leaked into output');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

test('CLI accepts a clean negative fixture', () => {
  const root = mkdtempSync(join(tmpdir(), 'veriphy-clean-'));
  try {
    mkdirSync(join(root, 'fixtures'));
    writeFileSync(join(root, 'fixtures', 'clean.txt'), 'Public application example; no credentials.');
    const result = spawnSync(process.execPath, [resolve('scripts/check-test-secrets.mjs'), '--root', root], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
