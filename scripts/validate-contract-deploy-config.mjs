#!/usr/bin/env node

import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const NETWORKS = new Set(["testnet", "futurenet", "mainnet", "local"]);
const CONTRACT_DEPENDENCIES = {
  registry: ["PROVENANCE_CONTRACT_ID"],
  oracle: ["REGISTRY_CONTRACT_ID", "PROVENANCE_CONTRACT_ID"],
  provenance: ["ORACLE_CONTRACT_ID"],
};
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function decodeBase32(value) {
  const bytes = [];
  let bits = 0;
  let accumulator = 0;
  for (const char of value) {
    const digit = BASE32.indexOf(char);
    if (digit < 0) return null;
    accumulator = (accumulator << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((accumulator >>> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

function crc16Xmodem(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function hasValidStrKey(value, prefix, versionByte) {
  if (typeof value !== "string" || value.length !== 56 || !value.startsWith(prefix)) return false;
  const decoded = decodeBase32(value);
  if (!decoded || decoded.length !== 35 || decoded[0] !== versionByte) return false;
  const checksum = decoded[33] | (decoded[34] << 8);
  return crc16Xmodem(decoded.subarray(0, 33)) === checksum;
}

export function validateDeployConfig(contract, env = process.env) {
  const errors = [];
  const dependencies = CONTRACT_DEPENDENCIES[contract];
  if (!dependencies) {
    return {
      errors: [`Unknown contract "${contract}". Choose registry, oracle, or provenance.`],
    };
  }

  if (!env.STELLAR_NETWORK) {
    errors.push("STELLAR_NETWORK is required (testnet, futurenet, mainnet, or local).");
  } else if (!NETWORKS.has(env.STELLAR_NETWORK)) {
    errors.push(
      `Unsupported STELLAR_NETWORK "${env.STELLAR_NETWORK}". Choose testnet, futurenet, mainnet, or local.`
    );
  }

  if (!env.STELLAR_ACCOUNT) {
    errors.push("STELLAR_ACCOUNT is required; set it to the deployer's Stellar G... public key.");
  } else if (!hasValidStrKey(env.STELLAR_ACCOUNT, "G", 48)) {
    errors.push(
      "STELLAR_ACCOUNT must be a valid 56-character Stellar public key (G...); check its format and checksum."
    );
  }

  const providedAddresses = [];
  for (const name of dependencies) {
    const address = env[name];
    if (!address) {
      errors.push(
        `${name} is required to initialize ${contract}; set it to the dependency contract's C... ID on ${env.STELLAR_NETWORK || "the selected network"}.`
      );
    } else if (!hasValidStrKey(address, "C", 16)) {
      errors.push(
        `${name} must be a valid 56-character Stellar contract ID (C...); check its format and checksum.`
      );
    } else {
      providedAddresses.push([name, address]);
    }
  }

  if (contract === "oracle" && providedAddresses.length === 2) {
    if (providedAddresses[0][1] === providedAddresses[1][1]) {
      errors.push("REGISTRY_CONTRACT_ID and PROVENANCE_CONTRACT_ID must refer to different contracts.");
    }
  }

  return { errors };
}

function runCli(args, env = process.env) {
  if (args.length !== 1) {
    console.error("Usage: node scripts/validate-contract-deploy-config.mjs <registry|oracle|provenance>");
    return 2;
  }

  const contract = args[0];
  const { errors } = validateDeployConfig(contract, env);
  if (errors.length > 0) {
    console.error(`Invalid deployment configuration for ${contract}:`);
    for (const error of errors) console.error(`- ${error}`);
    console.error("No deployment was attempted. Correct the settings above and rerun.");
    return 1;
  }

  console.log(`Deployment configuration valid for ${contract} on ${env.STELLAR_NETWORK}.`);
  return 0;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = runCli(process.argv.slice(2));
}
