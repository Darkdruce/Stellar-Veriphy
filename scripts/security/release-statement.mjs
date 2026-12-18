import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const revision = readFileSync('release-artifacts/SOURCE_REVISION.txt', 'utf8').trim();
const repository = process.env.GITHUB_REPOSITORY;
if (!/^[a-f0-9]{40}$/.test(revision) || !repository) throw new Error('Missing exact source revision or repository');
const statement = {
  _type: 'https://in-toto.io/Statement/v1',
  subject: ['frontend.tar.gz', 'backend.tar.gz'].map(name => ({ name, digest: {
    sha256: createHash('sha256').update(readFileSync(`release-artifacts/${name}`)).digest('hex'),
  } })),
  predicateType: 'https://stellar-veriphy.github.io/release-integrity/v1',
  predicate: {
    source: { uri: `https://github.com/${repository}`, revision, tag: process.env.RELEASE_TAG },
    builder: `https://github.com/${repository}/actions/runs/${process.env.GITHUB_RUN_ID}`,
    workflow: '.github/workflows/release-provenance.yml',
    artifacts: 'Node application build outputs; dependencies and contract WASM are not bundled.',
  },
};
writeFileSync('release-artifacts/provenance.json', JSON.stringify(statement, null, 2) + '\n');
