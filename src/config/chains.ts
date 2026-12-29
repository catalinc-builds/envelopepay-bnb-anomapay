import type { SupportedChainConfig, TokenRegistry, UserPublicKeys } from "@anomaorg/anoma-app-sdk";
import type { Address } from "viem";

export type BnbNetworkKey = "bsc-testnet" | "bsc-mainnet";

/**
 * Default TransferLogic verifying key (32-byte hex without 0x prefix).
 * In Live Mode, replace with the active verifying key returned by the AnomaPay backend config.
 */
export const DEFAULT_TRANSFER_LOGIC_VK =
  "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";

export const DEFAULT_GENERIC_CALL_VK =
  "098f7e6d5c4b3a291807f6e5d4c3b2a1098f7e6d5c4b3a291807f6e5d4c3b2a1";

export const PERMIT2_ADDRESS: Address = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

const PLACEHOLDER_FEE_KEYS: UserPublicKeys = {
  authorityPublicKey: new Uint8Array(32),
  discoveryPublicKey: new Uint8Array(32),
  encryptionPublicKey: new Uint8Array(32),
  nullifierKeyCommitment: new Uint8Array(32),
};

export const BNB_TOKENS: Record<BnbNetworkKey, TokenRegistry[]> = {
  "bsc-testnet": [
    {
      address: "0x64544969ed7EBf5f083679233325356EbE738930",
      decimals: 6,
      name: "USD Coin (BSC Testnet)",
      symbol: "USDC",
      network: "bsc-testnet",
      feeEnabled: true,
    },
    {
      address: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
      decimals: 6,
      name: "Tether USD (BSC Testnet)",
      symbol: "USDT",
      network: "bsc-testnet",
      feeEnabled: true,
    },
  ],
  "bsc-mainnet": [
    {
      address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
      decimals: 6,
      name: "USD Coin (BNB Smart Chain)",
      symbol: "USDC",
      network: "bsc",
      feeEnabled: true,
    },
    {
      address: "0x55d398326f99059fF775485246999027B3197955",
      decimals: 6,
      name: "Tether USD (BNB Smart Chain)",
      symbol: "USDT",
      network: "bsc",
      feeEnabled: true,
    },
  ],
};

export const BNB_CHAINS: Record<BnbNetworkKey, SupportedChainConfig> = {
  "bsc-testnet": {
    chainId: 97,
    enabled: true,
    testnet: true,
    network: "bsc-testnet",
    protocolAdapterAddress: "0x0000000000000000000000000000000000009701",
    forwarderAddress: "0x0000000000000000000000000000000000009702",
    genericCallForwarderAddress: "0x0000000000000000000000000000000000009703",
    transferLogicVerifyingKey: DEFAULT_TRANSFER_LOGIC_VK,
    genericCallLogicVerifyingKey: DEFAULT_GENERIC_CALL_VK,
    percentageFee: 0,
    baseFee: 0,
    resourceFee: 0,
    tokens: BNB_TOKENS["bsc-testnet"],
    feePublicKeys: PLACEHOLDER_FEE_KEYS,
  },
  "bsc-mainnet": {
    chainId: 56,
    enabled: true,
    testnet: false,
    network: "bsc",
    protocolAdapterAddress: "0x0000000000000000000000000000000000005601",
    forwarderAddress: "0x0000000000000000000000000000000000005602",
    genericCallForwarderAddress: "0x0000000000000000000000000000000000005603",
    transferLogicVerifyingKey: DEFAULT_TRANSFER_LOGIC_VK,
    genericCallLogicVerifyingKey: DEFAULT_GENERIC_CALL_VK,
    percentageFee: 0,
    baseFee: 0,
    resourceFee: 0,
    tokens: BNB_TOKENS["bsc-mainnet"],
    feePublicKeys: PLACEHOLDER_FEE_KEYS,
  },
};

export const EXPLORER_BASE: Record<BnbNetworkKey, string> = {
  "bsc-testnet": "https://testnet.bscscan.com",
  "bsc-mainnet": "https://bscscan.com",
};
