import type { AppResource, Parameters, TokenRegistry } from "@anomaorg/anoma-app-sdk";
import type { BnbNetworkKey } from "../config/chains";
import type { GiftEnvelopePayload, ShieldedOperationResult } from "./anomaEngine";

export interface PoolRecord {
  id: string;
  timestamp: number;
  kind: ShieldedOperationResult["kind"];
  networkKey: BnbNetworkKey;
  txHash: string;
  title: string;
  privateSummary: string;
  publicView: {
    contractCalled: string;
    senderVisible: string;
    recipientVisible: string;
    amountVisible: string;
    nullifiers: string[];
    commitments: string[];
    ciphertextBytes: number;
  };
  parametersJson: string;
}

export interface RecurringRecipient {
  id: string;
  label: string;
  payAddress: string;
  amountHuman: string;
}

export interface RecurringSchedule {
  id: string;
  name: string;
  tokenSymbol: string;
  cadence: "weekly" | "biweekly" | "monthly";
  recipients: RecurringRecipient[];
  runsCompleted: number;
  lastRunAt: number | null;
  nextDueAt: number;
}

export interface LiveBackendConfig {
  enabled: boolean;
  backendUrl: string;
  indexerUrl: string;
  envioUrl: string;
}

export interface SandboxState {
  ownerResources: Record<string, AppResource[]>;
  spentNullifiers: string[];
  claimedEnvelopeIds: string[];
  sentEnvelopes: GiftEnvelopePayload[];
  schedules: RecurringSchedule[];
  history: PoolRecord[];
  liveConfig: LiveBackendConfig;
}

const STORAGE_KEY = "envelopepay:sandbox:v1";

export function createInitialSandboxState(): SandboxState {
  return {
    ownerResources: {},
    spentNullifiers: [],
    claimedEnvelopeIds: [],
    sentEnvelopes: [],
    schedules: [],
    history: [],
    liveConfig: {
      enabled: false,
      backendUrl: "https://backend.anoma.money",
      indexerUrl: "https://indexer.anoma.money",
      envioUrl: "https://envio.anoma.money/v1/graphql",
    },
  };
}

export function loadSandboxState(): SandboxState {
  if (typeof window === "undefined") return createInitialSandboxState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialSandboxState();
    const parsed = JSON.parse(raw, (_k, v) =>
      typeof v === "string" && /^__bigint:(-?\d+)$/.test(v) ? BigInt(v.slice(9)) : v
    );
    return { ...createInitialSandboxState(), ...parsed };
  } catch {
    return createInitialSandboxState();
  }
}

export function saveSandboxState(state: SandboxState): void {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(state, (_k, v) =>
    typeof v === "bigint" ? `__bigint:${v.toString()}` : v
  );
  window.localStorage.setItem(STORAGE_KEY, serialized);
}

export function getUnspentResources(
  state: SandboxState,
  ownerPayAddress: string,
  token?: TokenRegistry
): AppResource[] {
  const list = state.ownerResources[ownerPayAddress] ?? [];
  if (!token) return list;
  return list.filter(
    (r) =>
      r.erc20TokenAddress.toLowerCase() === token.address.toLowerCase() &&
      r.network === token.network
  );
}

export function getShieldedBalance(
  state: SandboxState,
  ownerPayAddress: string,
  token: TokenRegistry
): bigint {
  return getUnspentResources(state, ownerPayAddress, token).reduce(
    (sum, r) => sum + BigInt(r.quantity),
    0n
  );
}

function fakeTxHash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const part = (h >>> 0).toString(16).padStart(8, "0");
  return "0x" + (part + part + part + part + part + part + part + part).slice(0, 64);
}

export function applyOperationToSandbox(
  state: SandboxState,
  op: ShieldedOperationResult,
  meta: {
    senderPayAddress: string;
    senderEvmAddress?: string;
    withdrawEvmAddress?: string;
    title: string;
    privateSummary: string;
    networkKey: BnbNetworkKey;
    tokenSymbol: string;
    amountDisplay: string;
  }
): { nextState: SandboxState; record: PoolRecord } {
  const nextOwnerResources: Record<string, AppResource[]> = {};
  for (const [k, v] of Object.entries(state.ownerResources)) {
    nextOwnerResources[k] = [...v];
  }

  // Remove consumed resources from sender (match by exact consumed count / commitments or replace with newly created change)
  if (op.kind !== "mint") {
    const consumedSet = new Set<string>();
    for (const r of op.parameters.resources) {
      if ("consumed" in r) {
        consumedSet.add(r.consumed.resource.nonce);
      }
    }
    const existing = nextOwnerResources[meta.senderPayAddress] ?? [];
    nextOwnerResources[meta.senderPayAddress] = existing.filter(
      (r) => !consumedSet.has(r.nonce)
    );
  }

  // Add newly created persistent resources to their owners
  for (const created of op.createdAppResources) {
    const list = nextOwnerResources[created.ownerAddress] ?? [];
    list.push(created.resource);
    nextOwnerResources[created.ownerAddress] = list;
  }

  const parametersJson = JSON.stringify(
    op.parameters,
    (_k, v) => (typeof v === "bigint" ? v.toString() : v),
    2
  );

  const isShieldedInternal =
    op.kind === "gift-create" || op.kind === "gift-claim" || op.kind === "recurring-batch";

  const record: PoolRecord = {
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    kind: op.kind,
    networkKey: meta.networkKey,
    txHash: fakeTxHash(op.createdCommitments.join("") + Date.now()),
    title: meta.title,
    privateSummary: meta.privateSummary,
    publicView: {
      contractCalled: `Anoma Protocol Adapter (${op.actionSummary.protocolAdapter.slice(0, 10)}...)`,
      senderVisible:
        op.kind === "mint"
          ? `${meta.senderEvmAddress ?? "0xUser"} (deposit only)`
          : "HIDDEN (Shielded Pool)",
      recipientVisible:
        op.kind === "burn"
          ? `${meta.withdrawEvmAddress ?? "0xDest"} (unshield only — sender hidden)`
          : "HIDDEN (Encrypted Resource)",
      amountVisible: isShieldedInternal
        ? "HIDDEN (Zero-Knowledge Proof)"
        : `${meta.amountDisplay} ${meta.tokenSymbol} (${op.kind === "mint" ? "entering" : "exiting"} pool)`,
      nullifiers: op.consumedNullifiers,
      commitments: op.createdCommitments,
      ciphertextBytes: parametersJson.length,
    },
    parametersJson,
  };

  const nextState: SandboxState = {
    ...state,
    ownerResources: nextOwnerResources,
    spentNullifiers: [...state.spentNullifiers, ...op.consumedNullifiers],
    history: [record, ...state.history].slice(0, 50),
  };

  return { nextState, record };
}

/**
 * Optional Live Mode submission helper: posts the real Parameters payload
 * to a configured AnomaPay proving backend (/transfer endpoint).
 */
export async function submitToLiveBackend(
  config: LiveBackendConfig,
  parameters: Parameters
): Promise<{ transaction_hash: string }> {
  const res = await fetch(`${config.backendUrl.replace(/\/$/, "")}/transfer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(parameters),
  });
  if (!res.ok) {
    throw new Error(`AnomaPay backend returned HTTP ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as { transaction_hash: string };
}
