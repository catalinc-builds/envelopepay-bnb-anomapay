import {
  initSdk,
  createUserKeyring,
  createUserKeyringFromIkm,
  createUserKeyringFromPasskey,
  toUserKeyringJson,
  fromUserKeyringJson,
  getPayAddressFromKeyring,
  getUserPublicKeysFromKeyring,
  encodePayAddress,
  decodePayAddress,
  isValidPayAddress,
  TransferBuilder,
  ParametersDraftResolver,
  PayloadBuilder,
  NullifierKey,
  Resource,
  randomBytes,
  formatBalance,
  type UserKeyring,
  type AppResource,
  type TokenRegistry,
  type SupportedChainConfig,
  type Parameters,
  type PayAddress,
  type Receiver,
  type PrfCredential,
} from "@anomaorg/anoma-app-sdk";
import type { Address } from "viem";
import { BNB_CHAINS, PERMIT2_ADDRESS, type BnbNetworkKey } from "../config/chains";

let sdkReady = false;
const builderCache = new Map<string, TransferBuilder>();

export async function ensureAnomaSdk(): Promise<void> {
  if (!sdkReady) {
    await initSdk();
    sdkReady = true;
  }
}

export async function getTransferBuilder(chain: SupportedChainConfig): Promise<TransferBuilder> {
  await ensureAnomaSdk();
  const cached = builderCache.get(chain.transferLogicVerifyingKey);
  if (cached) return cached;
  const builder = await TransferBuilder.init(chain.transferLogicVerifyingKey);
  builderCache.set(chain.transferLogicVerifyingKey, builder);
  return builder;
}

export function createNewKeyring(): UserKeyring {
  return createUserKeyring();
}

export function deriveKeyringFromSeedHex(seedHex: string, salt = "envelopepay:v1"): UserKeyring {
  const clean = seedHex.replace(/^0x/, "");
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return createUserKeyringFromIkm(bytes, salt);
}

export async function createKeyringWithWebAuthnPasskey(
  label = "EnvelopePay User"
): Promise<{ keyring: UserKeyring; mode: "passkey" | "fallback" }> {
  await ensureAnomaSdk();
  if (typeof window !== "undefined" && window.PublicKeyCredential && navigator.credentials?.create) {
    try {
      const challenge = crypto.getRandomValues(new Uint8Array(32));
      const userId = crypto.getRandomValues(new Uint8Array(16));
      const credential = (await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: "EnvelopePay (AnomaPay on BNB Chain)" },
          user: { id: userId, name: label, displayName: label },
          pubKeyCredParams: [
            { alg: -7, type: "public-key" },
            { alg: -257, type: "public-key" },
          ],
          extensions: {
            prf: {
              eval: { first: new TextEncoder().encode("envelopepay:anomapay:keyring") },
            },
          } as AuthenticationExtensionsClientInputs,
        },
      })) as PrfCredential | null;

      if (credential?.getClientExtensionResults?.()?.prf?.results?.first) {
        const kr = createUserKeyringFromPasskey(credential, "envelopepay:v1");
        return { keyring: kr, mode: "passkey" };
      }
    } catch {
      // Fall through to local CSPRNG keyring when WebAuthn PRF is unavailable in the browser/environment
    }
  }
  return { keyring: createUserKeyring(), mode: "fallback" };
}

export function serializeKeyring(keyring: UserKeyring): string {
  return JSON.stringify(toUserKeyringJson(keyring));
}

export function deserializeKeyring(jsonStr: string): UserKeyring {
  return fromUserKeyringJson(JSON.parse(jsonStr));
}

export function getPayAddress(keyring: UserKeyring): PayAddress {
  return getPayAddressFromKeyring(keyring);
}

export function validatePayAddress(addr: string): boolean {
  try {
    return isValidPayAddress(addr.trim());
  } catch {
    return false;
  }
}

export function inspectPayAddress(addr: string): {
  valid: boolean;
  authorityPublicKeyHex?: string;
  discoveryPublicKeyHex?: string;
  encryptionPublicKeyHex?: string;
  nullifierKeyCommitmentHex?: string;
} {
  if (!validatePayAddress(addr)) return { valid: false };
  const keys = decodePayAddress(addr.trim());
  const toHex = (u: Uint8Array) =>
    "0x" + Array.from(u).map((b) => b.toString(16).padStart(2, "0")).join("");
  return {
    valid: true,
    authorityPublicKeyHex: toHex(keys.authorityPublicKey),
    discoveryPublicKeyHex: toHex(keys.discoveryPublicKey),
    encryptionPublicKeyHex: toHex(keys.encryptionPublicKey),
    nullifierKeyCommitmentHex: toHex(keys.nullifierKeyCommitment),
  };
}

export function resourceToAppResource(
  resource: Resource,
  chain: SupportedChainConfig,
  token: TokenRegistry
): AppResource {
  const encoded = resource.encode();
  return {
    ...encoded,
    chainId: chain.chainId,
    network: chain.network,
    erc20TokenAddress: token.address,
    forwarder: chain.forwarderAddress,
  };
}

export interface ShieldedOperationResult {
  kind: "mint" | "gift-create" | "gift-claim" | "recurring-batch" | "burn";
  parameters: Parameters;
  consumedNullifiers: string[];
  createdCommitments: string[];
  createdAppResources: { ownerAddress: string; resource: AppResource }[];
  actionSummary: {
    consumedCount: number;
    createdCount: number;
    network: string;
    chainId: number;
    protocolAdapter: Address;
    forwarder: Address;
  };
  permit2TypedData?: Record<string, unknown>;
}

/**
 * Builds a real AnomaPay shielded mint (deposit ERC-20 -> shielded pool)
 * using TransferBuilder.client.createMintResources + buildMintParameters.
 */
export async function buildShieldedMint(params: {
  keyring: UserKeyring;
  userEvmAddress: Address;
  token: TokenRegistry;
  quantity: bigint;
  networkKey: BnbNetworkKey;
}): Promise<ShieldedOperationResult> {
  const chain = BNB_CHAINS[params.networkKey];
  const tb = await getTransferBuilder(chain);

  const mintResources = tb.client.createMintResources({
    userAddress: params.userEvmAddress,
    forwarderAddress: chain.forwarderAddress,
    token: params.token.address,
    quantity: params.quantity,
    keyring: params.keyring,
  });

  const deadline = Math.floor(Date.now() / 1000) + 1800;
  const nonce = BigInt(Date.now());
  const actionRootHex = mintResources.actionTree.root().toHex();

  // EIP-712 Permit2 WitnessTransferFrom structure (used in Live Mode with user wallet)
  const permit2TypedData = {
    domain: {
      name: "Permit2",
      chainId: chain.chainId,
      verifyingContract: PERMIT2_ADDRESS,
    },
    primaryType: "PermitWitnessTransferFrom",
    message: {
      permitted: { token: params.token.address, amount: params.quantity.toString() },
      spender: chain.forwarderAddress,
      nonce: nonce.toString(),
      deadline: deadline.toString(),
      witness: { actionTreeRoot: actionRootHex },
    },
  };

  // Real buildMintParameters call (with placeholder 65-byte sig for sandbox; live mode replaces with wallet sig)
  const demoSignature = ("0x" + "ab".repeat(65)) as `0x${string}`;
  const parameters = tb.buildMintParameters(
    mintResources,
    { deadline, nonce: nonce.toString(), signature: demoSignature },
    params.userEvmAddress,
    params.token.address,
    params.keyring
  );

  const nk = new NullifierKey(params.keyring.nullifierKeyPair.nk);
  const consumedNullifier = mintResources.consumedResource.nullifier(nk).toHex();
  const createdCommitment = mintResources.createdResource.commitment().toHex();
  const appRes = resourceToAppResource(mintResources.createdResource, chain, params.token);

  return {
    kind: "mint",
    parameters,
    consumedNullifiers: [consumedNullifier],
    createdCommitments: [createdCommitment],
    createdAppResources: [{ ownerAddress: getPayAddress(params.keyring), resource: appRes }],
    actionSummary: {
      consumedCount: 1,
      createdCount: 1,
      network: chain.network,
      chainId: chain.chainId,
      protocolAdapter: chain.protocolAdapterAddress,
      forwarder: chain.forwarderAddress,
    },
    permit2TypedData,
  };
}

/**
 * Builds and signs a real AnomaPay multi-receiver shielded transfer (or burn/unshield)
 * using ParametersDraftResolver + PayloadBuilder.withAuthorization().build().
 */
export async function buildShieldedTransfer(params: {
  kind: "gift-create" | "gift-claim" | "recurring-batch" | "burn";
  senderKeyring: UserKeyring;
  senderResources: AppResource[];
  receivers: Array<
    | { type: "AnomaAddress"; payAddress: string; token: TokenRegistry; quantity: bigint }
    | { type: "EvmAddress"; evmAddress: Address; token: TokenRegistry; quantity: bigint }
  >;
  networkKey: BnbNetworkKey;
}): Promise<ShieldedOperationResult> {
  const chain = BNB_CHAINS[params.networkKey];
  const tb = await getTransferBuilder(chain);

  const resolver = new ParametersDraftResolver(
    tb,
    getUserPublicKeysFromKeyring(params.senderKeyring),
    params.senderKeyring.nullifierKeyPair.nk,
    chain
  );

  for (const r of params.receivers) {
    if (r.type === "AnomaAddress") {
      const receiver: Receiver = {
        type: "AnomaAddress",
        userPublicKeys: decodePayAddress(r.payAddress),
        token: r.token,
        quantity: r.quantity,
      };
      resolver.addReceiver(receiver);
    } else {
      const receiver: Receiver = {
        type: "EvmAddress",
        address: r.evmAddress,
        token: r.token,
        quantity: r.quantity,
      };
      resolver.addReceiver(receiver);
    }
  }

  const resolved = resolver.build(params.senderResources);
  const payloadBuilder = new PayloadBuilder(resolved).withAuthorization(
    params.senderKeyring.authorityKeyPair.privateKey
  );
  const parameters = payloadBuilder.build();

  const consumedNullifiers: string[] = [];
  const createdCommitments: string[] = [];
  const createdAppResources: { ownerAddress: string; resource: AppResource }[] = [];

  for (const intent of payloadBuilder.intents) {
    if ("consume" in intent) {
      consumedNullifiers.push(
        intent.consume.resource.nullifier(intent.consume.nullifierKey).toHex()
      );
    } else {
      const res = intent.create.resource;
      createdCommitments.push(res.commitment().toHex());
      const encoded = res.encode();
      if (!encoded.isEphemeral && intent.create.receiver.type === "AnomaAddress") {
        const ownerAddress = encodePayAddress(intent.create.receiver.userPublicKeys);
        createdAppResources.push({
          ownerAddress,
          resource: resourceToAppResource(res, chain, intent.create.receiver.token),
        });
      }
    }
  }

  return {
    kind: params.kind,
    parameters,
    consumedNullifiers,
    createdCommitments,
    createdAppResources,
    actionSummary: {
      consumedCount: consumedNullifiers.length,
      createdCount: createdCommitments.length,
      network: chain.network,
      chainId: chain.chainId,
      protocolAdapter: chain.protocolAdapterAddress,
      forwarder: chain.forwarderAddress,
    },
  };
}

export type GiftTheme = "red-packet" | "birthday" | "thank-you" | "contributor";

export interface GiftEnvelopePayload {
  v: 1;
  id: string;
  seedHex: string;
  networkKey: BnbNetworkKey;
  tokenSymbol: string;
  tokenAddress: Address;
  decimals: number;
  amount: string; // bigint decimal string
  theme: GiftTheme;
  note: string;
  senderAlias: string;
  createdAt: number;
  commitment: string;
}

export function generateEnvelopeSeedHex(): string {
  const bytes = randomBytes();
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeGiftClaimFragment(payload: GiftEnvelopePayload): string {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload));
  return "#claim=" + bytesToBase64Url(jsonBytes);
}

export function decodeGiftClaimFragment(hashOrUrl: string): GiftEnvelopePayload | null {
  const idx = hashOrUrl.indexOf("#claim=");
  if (idx === -1) return null;
  const encoded = hashOrUrl.slice(idx + "#claim=".length).trim();
  if (!encoded) return null;
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(encoded));
    const parsed = JSON.parse(json) as GiftEnvelopePayload;
    if (parsed.v !== 1 || !parsed.seedHex || !parsed.amount) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseTokenAmount(human: string, decimals: number): bigint {
  const cleaned = human.trim();
  if (!/^\d+(\.\d+)?$/.test(cleaned)) {
    throw new Error("Enter a valid positive number");
  }
  const [whole, frac = ""] = cleaned.split(".");
  const paddedFrac = (frac + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(paddedFrac || "0");
}

export function formatTokenDisplay(quantity: bigint, decimals: number): string {
  return formatBalance(quantity, decimals);
}
