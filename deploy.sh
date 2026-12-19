#!/bin/bash
set -euo pipefail

# Provenance Contract Deployment Script
#
# This script builds and deploys the Provenance contract to a Stellar testnet.
#
# Required environment variables:
#   STELLAR_NETWORK: testnet, futurenet, mainnet, or local
#   STELLAR_ACCOUNT: The public key of the account deploying the contract
#   ORACLE_CONTRACT_ID: The Oracle contract to initialize Provenance with
#
# Optional:
#   STELLAR_SECRET_KEY: The secret key of the deployment account (if not already
#                       configured in the Stellar CLI config)
#
# Usage:
#   STELLAR_NETWORK=testnet STELLAR_ACCOUNT=G... ORACLE_CONTRACT_ID=C... ./deploy.sh
#
# For branch preview deployments, only ever use testnet:
# docs/deployment/preview-deployments.md#2-contracts-for-a-preview

# Validate all network and address settings before build or upload.
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
if [[ -z "${ORACLE_CONTRACT_ID:-}" && -t 0 ]]; then
  read -rp "Enter the Oracle contract ID for initialization: " ORACLE_CONTRACT_ID || true
fi
export ORACLE_CONTRACT_ID
node "$SCRIPT_DIR/scripts/validate-contract-deploy-config.mjs" provenance

# If secret key is provided, add it to the CLI config (if not already present)
if [[ -n "${STELLAR_SECRET_KEY:-}" ]]; then
  echo "Adding secret key to Stellar CLI configuration..."
  stellar config account set "$STELLAR_SECRET_KEY" --global || true
fi

# Change to the contract directory
cd "$SCRIPT_DIR"

echo "Building Provenance contract..."
cargo build --target wasm32-unknown-unknown --release

WASM_PATH="target/wasm32-unknown-unknown/release/provenance_contract.wasm"
if [[ ! -f "$WASM_PATH" ]]; then
  echo "Error: WASM file not found at $WASM_PATH"
  exit 1
fi

echo "Uploading contract to $STELLAR_NETWORK..."
CONTRACT_OUTPUT=$(stellar contract upload \
  --wasm "$WASM_PATH" \
  --network "$STELLAR_NETWORK" \
  --source "$STELLAR_ACCOUNT" 2>&1)

if [[ $? -ne 0 ]]; then
  echo "Error uploading contract:"
  echo "$CONTRACT_OUTPUT"
  exit 1
fi

# Extract contract address from output
CONTRACT_ADDRESS=$(echo "$CONTRACT_OUTPUT" | grep -oP '(?<=Contract ID: )\S+' || echo "$CONTRACT_OUTPUT" | tail -1 | awk '{print $NF}')
if [[ -z "$CONTRACT_ADDRESS" || "$CONTRACT_ADDRESS" == *"Error"* ]]; then
  echo "Could not extract contract address from output:"
  echo "$CONTRACT_OUTPUT"
  exit 1
fi

echo "Contract uploaded successfully. Address: $CONTRACT_ADDRESS"

echo "Initializing contract with Oracle address: $ORACLE_CONTRACT_ID..."
INIT_OUTPUT=$(stellar contract invoke \
  --id "$CONTRACT_ADDRESS" \
  --network "$STELLAR_NETWORK" \
  --source "$STELLAR_ACCOUNT" \
  -- \
  initialize \
  --oracle "$ORACLE_CONTRACT_ID" 2>&1)

if [[ $? -ne 0 ]]; then
  echo "Error initializing contract:"
  echo "$INIT_OUTPUT"
  exit 1
fi

echo "Contract initialized successfully."
echo "Deployment complete!"
echo "Contract Address: $CONTRACT_ADDRESS"
echo "Oracle Address: $ORACLE_CONTRACT_ID"
