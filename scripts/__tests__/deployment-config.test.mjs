import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { validateDeployConfig } from "../validate-contract-deploy-config.mjs";

const validatorPath = fileURLToPath(new URL("../validate-contract-deploy-config.mjs", import.meta.url));

function encodeStrKey(versionByte, payload) {
  const body = Uint8Array.from([versionByte, ...payload]);
  let crc = 0;
  for (const byte of body) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }

  const bytes = [...body, crc & 0xff, crc >>> 8];
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let result = "";
  let bits = 0;
  let accumulator = 0;
  for (const byte of bytes) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += alphabet[(accumulator >>> bits) & 31];
    }
  }
  if (bits > 0) result += alphabet[(accumulator << (5 - bits)) & 31];
  return result;
}

const publicKey = encodeStrKey(48, Array(32).fill(1));
const oracleId = encodeStrKey(16, Array(32).fill(2));
const registryId = encodeStrKey(16, Array(32).fill(3));
const provenanceId = encodeStrKey(16, Array(32).fill(4));

describe("validateDeployConfig", () => {
  it("accepts a complete provenance deployment configuration", () => {
    assert.deepEqual(
      validateDeployConfig("provenance", {
        STELLAR_NETWORK: "testnet",
        STELLAR_ACCOUNT: publicKey,
        ORACLE_CONTRACT_ID: oracleId,
      }),
      { errors: [] }
    );
  });

  it("reports all missing network and address settings with remediation", () => {
    const { errors } = validateDeployConfig("provenance", {});
    assert.equal(errors.length, 3);
    assert.match(errors[0], /STELLAR_NETWORK is required/);
    assert.match(errors[1], /STELLAR_ACCOUNT is required/);
    assert.match(errors[2], /ORACLE_CONTRACT_ID is required.*initialize provenance/);
  });

  it("reports missing dependency IDs for registry and oracle deployments", () => {
    const shared = { STELLAR_NETWORK: "testnet", STELLAR_ACCOUNT: publicKey };
    const registry = validateDeployConfig("registry", shared);
    const oracle = validateDeployConfig("oracle", shared);
    assert.match(registry.errors[0], /PROVENANCE_CONTRACT_ID is required/);
    assert.deepEqual(
      oracle.errors.map((error) => error.match(/^[A-Z_]+/)[0]),
      ["REGISTRY_CONTRACT_ID", "PROVENANCE_CONTRACT_ID"]
    );
  });

  it("rejects unsupported networks, invalid key checksums, and malformed contract IDs", () => {
    const { errors } = validateDeployConfig("provenance", {
      STELLAR_NETWORK: "testent",
      STELLAR_ACCOUNT: `${publicKey.slice(0, -1)}A`,
      ORACLE_CONTRACT_ID: "C_NOT_A_CONTRACT_ID",
    });
    assert.equal(errors.length, 3);
    assert.match(errors[0], /Unsupported STELLAR_NETWORK/);
    assert.match(errors[1], /STELLAR_ACCOUNT must be a valid/);
    assert.match(errors[2], /ORACLE_CONTRACT_ID must be a valid/);
  });

  it("rejects using the same address for distinct oracle dependencies", () => {
    const { errors } = validateDeployConfig("oracle", {
      STELLAR_NETWORK: "testnet",
      STELLAR_ACCOUNT: publicKey,
      REGISTRY_CONTRACT_ID: registryId,
      PROVENANCE_CONTRACT_ID: registryId,
    });
    assert.deepEqual(errors, [
      "REGISTRY_CONTRACT_ID and PROVENANCE_CONTRACT_ID must refer to different contracts.",
    ]);
  });

  it("prints actionable diagnostics and exits before deployment when config is invalid", () => {
    const result = spawnSync(process.execPath, [validatorPath, "provenance"], {
      encoding: "utf8",
      env: {},
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /STELLAR_NETWORK is required/);
    assert.match(result.stderr, /No deployment was attempted/);
  });

  it("runs the preflight before the deployment script can build or upload", () => {
    const rootDeployScript = fileURLToPath(new URL("../../deploy.sh", import.meta.url));
    const result = spawnSync("/bin/bash", [rootDeployScript], {
      encoding: "utf8",
      env: { PATH: process.env.PATH },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /STELLAR_NETWORK is required/);
    assert.doesNotMatch(result.stdout, /Building Provenance contract/);
  });
});
