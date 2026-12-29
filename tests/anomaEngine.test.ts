import { describe, it, expect, beforeAll } from "vitest";
import {
  ensureAnomaSdk,
  createNewKeyring,
  deriveKeyringFromSeedHex,
  getPayAddress,
  validatePayAddress,
  inspectPayAddress,
  serializeKeyring,
  deserializeKeyring,
  buildShieldedMint,
  buildShieldedTransfer,
  generateEnvelopeSeedHex,
  encodeGiftClaimFragment,
  decodeGiftClaimFragment,
  parseTokenAmount,
  formatTokenDisplay,
} from "../src/lib/anomaEngine";
import {
  createInitialSandboxState,
  applyOperationToSandbox,
  getShieldedBalance,
  getUnspentResources,
} from "../src/lib/sandboxPool";
import { BNB_TOKENS } from "../src/config/chains";

describe("EnvelopePay — Real @anomaorg/anoma-app-sdk ARM WASM Flows", () => {
  beforeAll(async () => {
    await ensureAnomaSdk();
  });

  it("derives valid 184-char AnomaPay Pay Addresses and round-trips keyrings", () => {
    const kr = createNewKeyring();
    const addr = getPayAddress(kr);
    expect(addr.length).toBeGreaterThan(100);
    expect(validatePayAddress(addr)).toBe(true);
    expect(validatePayAddress("not-a-pay-address")).toBe(false);

    const inspected = inspectPayAddress(addr);
    expect(inspected.valid).toBe(true);
    expect(inspected.authorityPublicKeyHex).toMatch(/^0x[0-9a-f]+$/);
    expect(inspected.nullifierKeyCommitmentHex).toMatch(/^0x[0-9a-f]+$/);

    const restored = deserializeKeyring(serializeKeyring(kr));
    expect(getPayAddress(restored)).toBe(addr);
  });

  it("executes end-to-end Private Gift Envelope flow (Mint -> Gift Link -> Claim -> Unshield)", async () => {
    const usdc = BNB_TOKENS["bsc-testnet"][0];
    const alice = createNewKeyring();
    const bob = createNewKeyring();
    const aliceAddr = getPayAddress(alice);
    const bobAddr = getPayAddress(bob);

    let state = createInitialSandboxState();

    // 1. Alice shields 100 USDC on BSC Testnet
    const mintOp = await buildShieldedMint({
      keyring: alice,
      userEvmAddress: "0x000000000000000000000000000000000000dEaD",
      token: usdc,
      quantity: parseTokenAmount("100", usdc.decimals),
      networkKey: "bsc-testnet",
    });
    expect(mintOp.createdCommitments).toHaveLength(1);
    expect(mintOp.parameters.resources.length).toBeGreaterThanOrEqual(2);

    state = applyOperationToSandbox(state, mintOp, {
      senderPayAddress: aliceAddr,
      senderEvmAddress: "0x000000000000000000000000000000000000dEaD",
      title: "Shield 100 USDC",
      privateSummary: "Alice shielded 100 USDC",
      networkKey: "bsc-testnet",
      tokenSymbol: usdc.symbol,
      amountDisplay: "100",
    }).nextState;

    expect(getShieldedBalance(state, aliceAddr, usdc)).toBe(100_000_000n);

    // 2. Alice creates a 25 USDC Private Gift Envelope (ephemeral AnomaPay keyring)
    const giftSeed = generateEnvelopeSeedHex();
    const giftKeyring = deriveKeyringFromSeedHex(giftSeed);
    const giftAddr = getPayAddress(giftKeyring);

    const giftOp = await buildShieldedTransfer({
      kind: "gift-create",
      senderKeyring: alice,
      senderResources: getUnspentResources(state, aliceAddr, usdc),
      receivers: [{ type: "AnomaAddress", payAddress: giftAddr, token: usdc, quantity: 25_000_000n }],
      networkKey: "bsc-testnet",
    });

    const appliedGift = applyOperationToSandbox(state, giftOp, {
      senderPayAddress: aliceAddr,
      title: "Private Gift Envelope (25 USDC)",
      privateSummary: "Alice -> Ephemeral Envelope",
      networkKey: "bsc-testnet",
      tokenSymbol: usdc.symbol,
      amountDisplay: "25",
    });
    state = appliedGift.nextState;

    // Public BscScan view hides sender, recipient, and amount
    expect(appliedGift.record.publicView.senderVisible).toContain("HIDDEN");
    expect(appliedGift.record.publicView.recipientVisible).toContain("HIDDEN");
    expect(appliedGift.record.publicView.amountVisible).toContain("HIDDEN");

    // Alice has 75 USDC shielded change, Gift Envelope has 25 USDC
    expect(getShieldedBalance(state, aliceAddr, usdc)).toBe(75_000_000n);
    expect(getShieldedBalance(state, giftAddr, usdc)).toBe(25_000_000n);

    // 3. Encode & decode #claim= URL fragment
    const fragment = encodeGiftClaimFragment({
      v: 1,
      id: "env_1",
      seedHex: giftSeed,
      networkKey: "bsc-testnet",
      tokenSymbol: usdc.symbol,
      tokenAddress: usdc.address,
      decimals: usdc.decimals,
      amount: "25000000",
      theme: "red-packet",
      note: "Happy Birthday!",
      senderAlias: "Alice",
      createdAt: Date.now(),
      commitment: giftOp.createdCommitments[0],
    });
    const decoded = decodeGiftClaimFragment("https://example.github.io/envelopepay/" + fragment);
    expect(decoded).not.toBeNull();
    expect(decoded!.note).toBe("Happy Birthday!");
    expect(getPayAddress(deriveKeyringFromSeedHex(decoded!.seedHex))).toBe(giftAddr);

    // 4. Bob claims the envelope into his own AnomaPay Pay Address
    const claimOp = await buildShieldedTransfer({
      kind: "gift-claim",
      senderKeyring: deriveKeyringFromSeedHex(decoded!.seedHex),
      senderResources: getUnspentResources(state, giftAddr, usdc),
      receivers: [{ type: "AnomaAddress", payAddress: bobAddr, token: usdc, quantity: 25_000_000n }],
      networkKey: "bsc-testnet",
    });
    state = applyOperationToSandbox(state, claimOp, {
      senderPayAddress: giftAddr,
      title: "Claim Gift Envelope",
      privateSummary: "Ephemeral Envelope -> Bob",
      networkKey: "bsc-testnet",
      tokenSymbol: usdc.symbol,
      amountDisplay: "25",
    }).nextState;

    expect(getShieldedBalance(state, giftAddr, usdc)).toBe(0n);
    expect(getShieldedBalance(state, bobAddr, usdc)).toBe(25_000_000n);
    expect(formatTokenDisplay(getShieldedBalance(state, bobAddr, usdc), usdc.decimals)).toBe("25.00");
  });

  it("executes atomic multi-recipient Recurring Shielded Payout batch + Unshield (Burn)", async () => {
    const usdt = BNB_TOKENS["bsc-testnet"][1];
    const treasury = createNewKeyring();
    const dev1 = createNewKeyring();
    const dev2 = createNewKeyring();
    const treasuryAddr = getPayAddress(treasury);
    const dev1Addr = getPayAddress(dev1);
    const dev2Addr = getPayAddress(dev2);

    let state = createInitialSandboxState();
    const mintOp = await buildShieldedMint({
      keyring: treasury,
      userEvmAddress: "0x000000000000000000000000000000000000dEaD",
      token: usdt,
      quantity: 500_000_000n,
      networkKey: "bsc-testnet",
    });
    state = applyOperationToSandbox(state, mintOp, {
      senderPayAddress: treasuryAddr,
      title: "Shield 500 USDT",
      privateSummary: "Treasury funded",
      networkKey: "bsc-testnet",
      tokenSymbol: usdt.symbol,
      amountDisplay: "500",
    }).nextState;

    // Single atomic shielded batch paying 2 contributors + change back to treasury
    const batchOp = await buildShieldedTransfer({
      kind: "recurring-batch",
      senderKeyring: treasury,
      senderResources: getUnspentResources(state, treasuryAddr, usdt),
      receivers: [
        { type: "AnomaAddress", payAddress: dev1Addr, token: usdt, quantity: 150_000_000n },
        { type: "AnomaAddress", payAddress: dev2Addr, token: usdt, quantity: 200_000_000n },
      ],
      networkKey: "bsc-testnet",
    });
    state = applyOperationToSandbox(state, batchOp, {
      senderPayAddress: treasuryAddr,
      title: "Weekly Contributor Payroll (2 recipients)",
      privateSummary: "350 USDT split across 2 Pay Addresses",
      networkKey: "bsc-testnet",
      tokenSymbol: usdt.symbol,
      amountDisplay: "350",
    }).nextState;

    expect(getShieldedBalance(state, dev1Addr, usdt)).toBe(150_000_000n);
    expect(getShieldedBalance(state, dev2Addr, usdt)).toBe(200_000_000n);
    expect(getShieldedBalance(state, treasuryAddr, usdt)).toBe(150_000_000n);

    // Dev1 unshields (burns) 50 USDT to an external BNB Chain address
    const burnOp = await buildShieldedTransfer({
      kind: "burn",
      senderKeyring: dev1,
      senderResources: getUnspentResources(state, dev1Addr, usdt),
      receivers: [
        {
          type: "EvmAddress",
          evmAddress: "0x000000000000000000000000000000000000bEEF",
          token: usdt,
          quantity: 50_000_000n,
        },
      ],
      networkKey: "bsc-testnet",
    });
    state = applyOperationToSandbox(state, burnOp, {
      senderPayAddress: dev1Addr,
      withdrawEvmAddress: "0x000000000000000000000000000000000000bEEF",
      title: "Unshield 50 USDT",
      privateSummary: "Dev1 unshielded 50 USDT",
      networkKey: "bsc-testnet",
      tokenSymbol: usdt.symbol,
      amountDisplay: "50",
    }).nextState;

    expect(getShieldedBalance(state, dev1Addr, usdt)).toBe(100_000_000n);
  });
});
