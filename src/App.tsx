import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import type { UserKeyring } from "@anomaorg/anoma-app-sdk";
import type { Address } from "viem";
import { BNB_CHAINS, BNB_TOKENS, type BnbNetworkKey } from "./config/chains";
import {
  ensureAnomaSdk,
  createNewKeyring,
  createKeyringWithWebAuthnPasskey,
  deriveKeyringFromSeedHex,
  serializeKeyring,
  deserializeKeyring,
  getPayAddress,
  validatePayAddress,
  inspectPayAddress,
  buildShieldedMint,
  buildShieldedTransfer,
  generateEnvelopeSeedHex,
  encodeGiftClaimFragment,
  decodeGiftClaimFragment,
  parseTokenAmount,
  formatTokenDisplay,
  type GiftEnvelopePayload,
  type GiftTheme,
} from "./lib/anomaEngine";
import {
  loadSandboxState,
  saveSandboxState,
  createInitialSandboxState,
  getShieldedBalance,
  getUnspentResources,
  applyOperationToSandbox,
  submitToLiveBackend,
  type SandboxState,
  type RecurringRecipient,
  type RecurringSchedule,
} from "./lib/sandboxPool";

const KEYRING_STORAGE = "envelopepay:keyring:v1";
const DEMO_EVM_ADDRESS: Address = "0x71C7656EC7ab88b098defB751B7401B5f6d8976F";

type TabKey = "gift" | "claim" | "recurring" | "xray";

const THEME_META: Record<GiftTheme, { label: string; emoji: string }> = {
  "red-packet": { label: "Red Packet", emoji: "🧧" },
  birthday: { label: "Birthday Gift", emoji: "🎂" },
  "thank-you": { label: "Thank You", emoji: "💐" },
  contributor: { label: "Contributor Tip", emoji: "⚡" },
};

export default function App() {
  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState<string | null>(null);
  const [networkKey, setNetworkKey] = useState<BnbNetworkKey>("bsc-testnet");
  const [keyring, setKeyring] = useState<UserKeyring | null>(null);
  const [keyringMode, setKeyringMode] = useState<"passkey" | "local">("local");
  const [state, setState] = useState<SandboxState>(() => loadSandboxState());
  const [activeTab, setActiveTab] = useState<TabKey>("gift");
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showKeyInspector, setShowKeyInspector] = useState(false);
  const [showLiveDrawer, setShowLiveDrawer] = useState(false);

  // Mint / Burn inputs
  const [mintTokenSymbol, setMintTokenSymbol] = useState("USDC");
  const [mintAmount, setMintAmount] = useState("250");
  const [burnAmount, setBurnAmount] = useState("20");
  const [burnDest, setBurnDest] = useState<string>("0x000000000000000000000000000000000000bEEF");

  // Gift Envelope inputs
  const [giftTokenSymbol, setGiftTokenSymbol] = useState("USDC");
  const [giftAmount, setGiftAmount] = useState("25");
  const [giftTheme, setGiftTheme] = useState<GiftTheme>("red-packet");
  const [giftAlias, setGiftAlias] = useState("Catalin");
  const [giftNote, setGiftNote] = useState("Enjoy your private BNB Chain gift — zero wallet graph exposed!");
  const [latestClaimUrl, setLatestClaimUrl] = useState<string | null>(null);
  const [latestQrDataUrl, setLatestQrDataUrl] = useState<string | null>(null);

  // Claim Envelope state
  const [claimInput, setClaimInput] = useState("");
  const [activeClaim, setActiveClaim] = useState<GiftEnvelopePayload | null>(null);
  const [claimUnshieldAddr, setClaimUnshieldAddr] = useState("0x000000000000000000000000000000000000bEEF");

  // Recurring Schedule inputs
  const [schedName, setSchedName] = useState("Core Contributors Stipend");
  const [schedTokenSymbol, setSchedTokenSymbol] = useState("USDC");
  const [schedCadence, setSchedCadence] = useState<"weekly" | "biweekly" | "monthly">("weekly");
  const [schedRecipients, setSchedRecipients] = useState<RecurringRecipient[]>([]);

  // X-Ray expanded JSON
  const [expandedTxId, setExpandedTxId] = useState<string | null>(null);

  const tokens = BNB_TOKENS[networkKey];
  const payAddress = useMemo(() => (keyring ? getPayAddress(keyring) : ""), [keyring]);
  const keyDetails = useMemo(() => (payAddress ? inspectPayAddress(payAddress) : null), [payAddress]);

  useEffect(() => {
    let mounted = true;
    ensureAnomaSdk()
      .then(() => {
        if (!mounted) return;
        setSdkReady(true);
        const saved = window.localStorage.getItem(KEYRING_STORAGE);
        if (saved) {
          try {
            setKeyring(deserializeKeyring(saved));
          } catch {
            // ignore corrupted storage
          }
        }
        // Auto-detect #claim= URL fragment
        if (window.location.hash.startsWith("#claim=")) {
          const decoded = decodeGiftClaimFragment(window.location.hash);
          if (decoded) {
            setActiveClaim(decoded);
            setClaimInput(window.location.href);
            setActiveTab("claim");
          }
        }
      })
      .catch((err) => {
        if (mounted) setSdkError(String(err));
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    saveSandboxState(state);
  }, [state]);

  useEffect(() => {
    if (!latestClaimUrl) {
      setLatestQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(latestClaimUrl, { width: 170, margin: 1 })
      .then(setLatestQrDataUrl)
      .catch(() => setLatestQrDataUrl(null));
  }, [latestClaimUrl]);

  function notify(kind: "ok" | "err", text: string) {
    setToast({ kind, text });
  }

  function persistKeyring(kr: UserKeyring, mode: "passkey" | "local") {
    setKeyring(kr);
    setKeyringMode(mode);
    window.localStorage.setItem(KEYRING_STORAGE, serializeKeyring(kr));
  }

  async function handleCreateKeyring(usePasskey: boolean) {
    setBusy(true);
    try {
      if (usePasskey) {
        const res = await createKeyringWithWebAuthnPasskey("EnvelopePay Builder");
        persistKeyring(res.keyring, res.mode === "passkey" ? "passkey" : "local");
        notify(
          "ok",
          res.mode === "passkey"
            ? "Derived AnomaPay keyring from WebAuthn Passkey!"
            : "Passkey PRF unavailable here — generated real AnomaPay ARM WASM keyring locally."
        );
      } else {
        await ensureAnomaSdk();
        persistKeyring(createNewKeyring(), "local");
        notify("ok", "Generated real AnomaPay ARM WASM keyring & 184-char Pay Address.");
      }
    } catch (e) {
      notify("err", String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleMint() {
    if (!keyring) return;
    const token = tokens.find((t) => t.symbol === mintTokenSymbol) ?? tokens[0];
    setBusy(true);
    try {
      const qty = parseTokenAmount(mintAmount, token.decimals);
      const op = await buildShieldedMint({
        keyring,
        userEvmAddress: DEMO_EVM_ADDRESS,
        token,
        quantity: qty,
        networkKey,
      });

      if (state.liveConfig.enabled) {
        await submitToLiveBackend(state.liveConfig, op.parameters);
      }

      const { nextState } = applyOperationToSandbox(state, op, {
        senderPayAddress: payAddress,
        senderEvmAddress: DEMO_EVM_ADDRESS,
        title: `Shield ${mintAmount} ${token.symbol} into AnomaPay Pool`,
        privateSummary: `Minted ${mintAmount} ${token.symbol} into your private Pay Address (${payAddress.slice(0, 14)}...)`,
        networkKey,
        tokenSymbol: token.symbol,
        amountDisplay: mintAmount,
      });
      setState(nextState);
      notify("ok", `Shielded ${mintAmount} ${token.symbol} via real ARM WASM createMintResources!`);
    } catch (e) {
      notify("err", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleBurn() {
    if (!keyring) return;
    const token = tokens.find((t) => t.symbol === mintTokenSymbol) ?? tokens[0];
    if (!/^0x[0-9a-fA-F]{40}$/.test(burnDest.trim())) {
      notify("err", "Enter a valid BNB Chain 0x address (40 hex chars).");
      return;
    }
    setBusy(true);
    try {
      const qty = parseTokenAmount(burnAmount, token.decimals);
      const resources = getUnspentResources(state, payAddress, token);
      const op = await buildShieldedTransfer({
        kind: "burn",
        senderKeyring: keyring,
        senderResources: resources,
        receivers: [{ type: "EvmAddress", evmAddress: burnDest.trim() as Address, token, quantity: qty }],
        networkKey,
      });
      if (state.liveConfig.enabled) {
        await submitToLiveBackend(state.liveConfig, op.parameters);
      }
      const { nextState } = applyOperationToSandbox(state, op, {
        senderPayAddress: payAddress,
        withdrawEvmAddress: burnDest.trim(),
        title: `Unshield ${burnAmount} ${token.symbol} to BNB Chain`,
        privateSummary: `Burned ${burnAmount} ${token.symbol} to ${burnDest.trim()} without revealing sender wallet`,
        networkKey,
        tokenSymbol: token.symbol,
        amountDisplay: burnAmount,
      });
      setState(nextState);
      notify("ok", `Unshielded ${burnAmount} ${token.symbol} to ${burnDest.trim().slice(0, 10)}...`);
    } catch (e) {
      notify("err", e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateGiftEnvelope(e: React.FormEvent) {
    e.preventDefault();
    if (!keyring) return;
    const token = tokens.find((t) => t.symbol === giftTokenSymbol) ?? tokens[0];
    setBusy(true);
    try {
      const qty = parseTokenAmount(giftAmount, token.decimals);
      const resources = getUnspentResources(state, payAddress, token);
      const seedHex = generateEnvelopeSeedHex();
      const ephemeralKeyring = deriveKeyringFromSeedHex(seedHex);
      const ephemeralPayAddr = getPayAddress(ephemeralKeyring);

      const op = await buildShieldedTransfer({
        kind: "gift-create",
        senderKeyring: keyring,
        senderResources: resources,
        receivers: [{ type: "AnomaAddress", payAddress: ephemeralPayAddr, token, quantity: qty }],
        networkKey,
      });

      if (state.liveConfig.enabled) {
        await submitToLiveBackend(state.liveConfig, op.parameters);
      }

      const envelope: GiftEnvelopePayload = {
        v: 1,
        id: `env_${Date.now()}`,
        seedHex,
        networkKey,
        tokenSymbol: token.symbol,
        tokenAddress: token.address,
        decimals: token.decimals,
        amount: qty.toString(),
        theme: giftTheme,
        note: giftNote.trim() || "A private gift powered by AnomaPay",
        senderAlias: giftAlias.trim() || "Anonymous",
        createdAt: Date.now(),
        commitment: op.createdCommitments[0] ?? "",
      };

      const { nextState } = applyOperationToSandbox(state, op, {
        senderPayAddress: payAddress,
        title: `Created ${THEME_META[giftTheme].emoji} Private Gift Envelope (${giftAmount} ${token.symbol})`,
        privateSummary: `Shielded ${giftAmount} ${token.symbol} into ephemeral Pay Address ${ephemeralPayAddr.slice(0, 14)}...`,
        networkKey,
        tokenSymbol: token.symbol,
        amountDisplay: giftAmount,
      });

      setState({
        ...nextState,
        sentEnvelopes: [envelope, ...nextState.sentEnvelopes],
      });

      const baseUrl = window.location.href.split("#")[0];
      const url = baseUrl + encodeGiftClaimFragment(envelope);
      setLatestClaimUrl(url);
      notify("ok", `Gift Envelope sealed! Share the #claim= link or test claiming it now.`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function handleLoadClaimLink(rawUrl: string) {
    const decoded = decodeGiftClaimFragment(rawUrl);
    if (!decoded) {
      notify("err", "Invalid EnvelopePay #claim= link.");
      return;
    }
    setActiveClaim(decoded);
    setClaimInput(rawUrl);
    setActiveTab("claim");
    notify("ok", "Gift Envelope decrypted locally from URL #fragment!");
  }

  async function handleClaimEnvelope(mode: "shielded" | "unshield") {
    if (!activeClaim) return;
    if (state.claimedEnvelopeIds.includes(activeClaim.id)) {
      notify("err", "This Gift Envelope has already been claimed.");
      return;
    }
    if (mode === "shielded" && !keyring) {
      notify("err", "Create or load your AnomaPay Keyring first to receive into your shielded balance.");
      return;
    }
    if (mode === "unshield" && !/^0x[0-9a-fA-F]{40}$/.test(claimUnshieldAddr.trim())) {
      notify("err", "Enter a valid BNB Chain 0x destination address.");
      return;
    }

    setBusy(true);
    try {
      const ephKeyring = deriveKeyringFromSeedHex(activeClaim.seedHex);
      const ephPayAddr = getPayAddress(ephKeyring);
      const claimTokens = BNB_TOKENS[activeClaim.networkKey];
      const token =
        claimTokens.find((t) => t.symbol === activeClaim.tokenSymbol) ?? claimTokens[0];
      const qty = BigInt(activeClaim.amount);
      const resources = getUnspentResources(state, ephPayAddr, token);

      if (resources.length === 0) {
        throw new Error(
          "No unspent sandbox resource found for this envelope in this browser (it may already be claimed or created in another session)."
        );
      }

      const op = await buildShieldedTransfer({
        kind: "gift-claim",
        senderKeyring: ephKeyring,
        senderResources: resources,
        receivers:
          mode === "shielded"
            ? [{ type: "AnomaAddress", payAddress, token, quantity: qty }]
            : [{ type: "EvmAddress", evmAddress: claimUnshieldAddr.trim() as Address, token, quantity: qty }],
        networkKey: activeClaim.networkKey,
      });

      if (state.liveConfig.enabled) {
        await submitToLiveBackend(state.liveConfig, op.parameters);
      }

      const humanAmt = formatTokenDisplay(qty, activeClaim.decimals);
      const { nextState } = applyOperationToSandbox(state, op, {
        senderPayAddress: ephPayAddr,
        withdrawEvmAddress: mode === "unshield" ? claimUnshieldAddr.trim() : undefined,
        title: `Claimed Gift Envelope (${humanAmt} ${activeClaim.tokenSymbol})`,
        privateSummary:
          mode === "shielded"
            ? `Swept ${humanAmt} ${activeClaim.tokenSymbol} privately into your Pay Address`
            : `Unshielded ${humanAmt} ${activeClaim.tokenSymbol} straight to ${claimUnshieldAddr.trim()} (sender hidden)`,
        networkKey: activeClaim.networkKey,
        tokenSymbol: activeClaim.tokenSymbol,
        amountDisplay: humanAmt,
      });

      setState({
        ...nextState,
        claimedEnvelopeIds: [...nextState.claimedEnvelopeIds, activeClaim.id],
      });
      notify("ok", `Claimed ${humanAmt} ${activeClaim.tokenSymbol} privately!`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function addDemoRecipient() {
    const demoKr = createNewKeyring();
    const n = schedRecipients.length + 1;
    setSchedRecipients((prev) => [
      ...prev,
      {
        id: `rec_${Date.now()}_${n}`,
        label: `Contributor #${n}`,
        payAddress: getPayAddress(demoKr),
        amountHuman: String(25 * n),
      },
    ]);
  }

  function handleSaveSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (schedRecipients.length === 0) {
      notify("err", "Add at least one recipient Pay Address.");
      return;
    }
    for (const r of schedRecipients) {
      if (!validatePayAddress(r.payAddress)) {
        notify("err", `Invalid AnomaPay Pay Address for ${r.label}`);
        return;
      }
    }
    const cadenceMs =
      schedCadence === "weekly"
        ? 7 * 86400_000
        : schedCadence === "biweekly"
          ? 14 * 86400_000
          : 30 * 86400_000;
    const sched: RecurringSchedule = {
      id: `sched_${Date.now()}`,
      name: schedName.trim() || "Shielded Payout Schedule",
      tokenSymbol: schedTokenSymbol,
      cadence: schedCadence,
      recipients: schedRecipients,
      runsCompleted: 0,
      lastRunAt: null,
      nextDueAt: Date.now() + cadenceMs,
    };
    setState((prev) => ({ ...prev, schedules: [sched, ...prev.schedules] }));
    setSchedRecipients([]);
    notify("ok", `Saved recurring schedule "${sched.name}" with ${sched.recipients.length} recipients.`);
  }

  async function handleRunSchedule(sched: RecurringSchedule) {
    if (!keyring) return;
    const token = tokens.find((t) => t.symbol === sched.tokenSymbol) ?? tokens[0];
    setBusy(true);
    try {
      const receivers = sched.recipients.map((r) => ({
        type: "AnomaAddress" as const,
        payAddress: r.payAddress,
        token,
        quantity: parseTokenAmount(r.amountHuman, token.decimals),
      }));
      const totalQty = receivers.reduce((s, r) => s + r.quantity, 0n);
      const resources = getUnspentResources(state, payAddress, token);

      const op = await buildShieldedTransfer({
        kind: "recurring-batch",
        senderKeyring: keyring,
        senderResources: resources,
        receivers,
        networkKey,
      });

      if (state.liveConfig.enabled) {
        await submitToLiveBackend(state.liveConfig, op.parameters);
      }

      const totalDisplay = formatTokenDisplay(totalQty, token.decimals);
      const { nextState } = applyOperationToSandbox(state, op, {
        senderPayAddress: payAddress,
        title: `Recurring Batch: ${sched.name} (${sched.recipients.length} recipients)`,
        privateSummary: `Atomically paid ${totalDisplay} ${token.symbol} across ${sched.recipients.length} private Pay Addresses in one AnomaPay action`,
        networkKey,
        tokenSymbol: token.symbol,
        amountDisplay: totalDisplay,
      });

      const cadenceMs =
        sched.cadence === "weekly"
          ? 7 * 86400_000
          : sched.cadence === "biweekly"
            ? 14 * 86400_000
            : 30 * 86400_000;

      setState({
        ...nextState,
        schedules: nextState.schedules.map((s) =>
          s.id === sched.id
            ? {
                ...s,
                runsCompleted: s.runsCompleted + 1,
                lastRunAt: Date.now(),
                nextDueAt: Date.now() + cadenceMs,
              }
            : s
        ),
      });
      notify("ok", `Executed atomic shielded batch (${totalDisplay} ${token.symbol} to ${sched.recipients.length} recipients)!`);
    } catch (err) {
      notify("err", err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function handleResetDemo() {
    setState(createInitialSandboxState());
    setLatestClaimUrl(null);
    setActiveClaim(null);
    notify("ok", "Sandbox pool state reset.");
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">✉</div>
          <div>
            <h1>EnvelopePay</h1>
            <small>Private Gift Envelopes & Recurring Payouts on BNB Chain · Powered by AnomaPay</small>
          </div>
        </div>
        <div className="topbar-controls">
          <span className={`pill ${sdkReady ? "green" : "gold"}`}>
            {sdkReady ? "● ARM WASM Ready" : "○ Loading ARM WASM..."}
          </span>
          <select
            aria-label="BNB Chain Network"
            value={networkKey}
            onChange={(e) => setNetworkKey(e.target.value as BnbNetworkKey)}
            className="pill"
            style={{ cursor: "pointer" }}
          >
            <option value="bsc-testnet">BNB Smart Chain Testnet (97)</option>
            <option value="bsc-mainnet">BNB Smart Chain Mainnet (56)</option>
          </select>
          <button className="btn sm" onClick={() => setShowLiveDrawer((v) => !v)}>
            {state.liveConfig.enabled ? "Live Backend: ON" : "Sandbox Mode ⚙"}
          </button>
        </div>
      </header>

      {sdkError && (
        <div className="toast err">Failed to initialize @anomaorg/anoma-app-sdk WASM: {sdkError}</div>
      )}
      {toast && (
        <div className={`toast ${toast.kind}`} role="status">
          <div className="between">
            <span>{toast.text}</span>
            <button className="btn sm" onClick={() => setToast(null)}>✕</button>
          </div>
        </div>
      )}

      {showLiveDrawer && (
        <div className="card" style={{ marginBottom: 18 }}>
          <div className="between" style={{ marginBottom: 10 }}>
            <strong>AnomaPay Backend Mode (Sandbox vs. Live Heliax Endpoints)</strong>
            <button className="btn sm" onClick={handleResetDemo}>Reset Sandbox</button>
          </div>
          <p style={{ margin: "0 0 12px", fontSize: 13, color: "var(--muted)" }}>
            Sandbox Mode runs the <strong>real @anomaorg/anoma-app-sdk Rust WASM</strong> locally in your browser
            (real keyrings, Pay Addresses, nullifiers, commitments, and signed Parameters payloads) without needing
            prover credentials. Toggle Live Mode below to submit built payloads to your AnomaPay backend.
          </p>
          <div className="grid-3">
            <div className="field">
              <label>Backend URL</label>
              <input
                value={state.liveConfig.backendUrl}
                onChange={(e) =>
                  setState((s) => ({ ...s, liveConfig: { ...s.liveConfig, backendUrl: e.target.value } }))
                }
              />
            </div>
            <div className="field">
              <label>Indexer URL</label>
              <input
                value={state.liveConfig.indexerUrl}
                onChange={(e) =>
                  setState((s) => ({ ...s, liveConfig: { ...s.liveConfig, indexerUrl: e.target.value } }))
                }
              />
            </div>
            <div className="field">
              <label>Submission Mode</label>
              <button
                className={`btn ${state.liveConfig.enabled ? "primary" : ""}`}
                style={{ width: "100%" }}
                onClick={() =>
                  setState((s) => ({
                    ...s,
                    liveConfig: { ...s.liveConfig, enabled: !s.liveConfig.enabled },
                  }))
                }
              >
                {state.liveConfig.enabled ? "Live Backend Enabled" : "Using Zero-Setup Sandbox"}
              </button>
            </div>
          </div>
        </div>
      )}

      {!keyring ? (
        <div className="card" style={{ textAlign: "center", padding: "36px 24px", marginBottom: 22 }}>
          <span className="pill gold" style={{ marginBottom: 12 }}>BNB Chain Privacy Hackathon · AnomaPay Track</span>
          <h2 style={{ margin: "8px 0 10px", fontSize: 28 }}>Onchain Privacy Made Effortless</h2>
          <p style={{ maxWidth: 640, margin: "0 auto 22px", color: "var(--muted)", fontSize: 15 }}>
            Send <strong>claimable private gift links</strong> and <strong>multi-recipient recurring payouts</strong> on
            BNB Chain without exposing your wallet balance, net worth, or counterparties on BscScan.
            Powered by real <code>@anomaorg/anoma-app-sdk</code> Rust WASM.
          </p>
          <div className="row" style={{ justifyContent: "center" }}>
            <button
              className="btn primary"
              disabled={!sdkReady || busy}
              onClick={() => handleCreateKeyring(true)}
            >
              Create Shielded Wallet with Passkey
            </button>
            <button
              className="btn"
              disabled={!sdkReady || busy}
              onClick={() => handleCreateKeyring(false)}
            >
              Instant Sandbox Keyring
            </button>
          </div>
        </div>
      ) : (
        <section className="wallet-strip">
          <div className="card">
            <div className="between" style={{ marginBottom: 8 }}>
              <span className="pill purple">
                Your AnomaPay Pay Address ({keyringMode === "passkey" ? "Passkey PRF" : "ARM WASM"})
              </span>
              <div className="row">
                <button
                  className="btn sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(payAddress);
                    notify("ok", "Copied AnomaPay Pay Address!");
                  }}
                >
                  Copy
                </button>
                <button className="btn sm" onClick={() => setShowKeyInspector((v) => !v)}>
                  {showKeyInspector ? "Hide Keys" : "Inspect 4 Public Keys"}
                </button>
              </div>
            </div>
            <div className="addr-box mono">{payAddress}</div>
            {showKeyInspector && keyDetails?.valid && (
              <div style={{ marginTop: 10, fontSize: 11, color: "var(--muted)" }} className="mono">
                <div><strong>Authority PK:</strong> {keyDetails.authorityPublicKeyHex}</div>
                <div><strong>Discovery PK:</strong> {keyDetails.discoveryPublicKeyHex}</div>
                <div><strong>Encryption PK:</strong> {keyDetails.encryptionPublicKeyHex}</div>
                <div><strong>Nullifier Key Commitment:</strong> {keyDetails.nullifierKeyCommitmentHex}</div>
              </div>
            )}
            <div className="grid-2" style={{ marginTop: 14 }}>
              {tokens.map((tok) => {
                const bal = getShieldedBalance(state, payAddress, tok);
                const utxos = getUnspentResources(state, payAddress, tok).length;
                return (
                  <div className="balance-card" key={tok.symbol}>
                    <div className="between">
                      <span className="sym">Shielded {tok.symbol}</span>
                      <span className="pill">{utxos} note{utxos === 1 ? "" : "s"}</span>
                    </div>
                    <div className="amt">{formatTokenDisplay(bal, tok.decimals)} {tok.symbol}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <strong style={{ display: "block", marginBottom: 10 }}>
              Shield / Unshield on {BNB_CHAINS[networkKey].network}
            </strong>
            <div className="row" style={{ marginBottom: 10 }}>
              <select
                value={mintTokenSymbol}
                onChange={(e) => setMintTokenSymbol(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)" }}
              >
                {tokens.map((t) => (
                  <option key={t.symbol} value={t.symbol}>{t.symbol}</option>
                ))}
              </select>
              <input
                value={mintAmount}
                onChange={(e) => setMintAmount(e.target.value)}
                placeholder="Amount"
                style={{ flex: 1, padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)" }}
              />
              <button className="btn primary sm" disabled={busy} onClick={handleMint}>
                + Shield (Mint)
              </button>
            </div>
            <div className="row">
              <input
                value={burnAmount}
                onChange={(e) => setBurnAmount(e.target.value)}
                placeholder="Amt"
                style={{ width: 72, padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)" }}
              />
              <input
                value={burnDest}
                onChange={(e) => setBurnDest(e.target.value)}
                placeholder="0x BNB Chain address"
                style={{ flex: 1, padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)" }}
              />
              <button className="btn sm" disabled={busy} onClick={handleBurn}>
                Unshield
              </button>
            </div>
            <p style={{ margin: "10px 0 0", fontSize: 12, color: "var(--muted)" }}>
              Tip: Click <strong>+ Shield (Mint)</strong> first to fund your private balance with sandbox BSC testnet tokens.
            </p>
          </div>
        </section>
      )}

      <nav className="tabs">
        <button className={`tab ${activeTab === "gift" ? "active" : ""}`} onClick={() => setActiveTab("gift")}>
          🧧 Private Gift Envelopes
        </button>
        <button className={`tab ${activeTab === "claim" ? "active" : ""}`} onClick={() => setActiveTab("claim")}>
          🎁 Claim Envelope {activeClaim ? "●" : ""}
        </button>
        <button className={`tab ${activeTab === "recurring" ? "active" : ""}`} onClick={() => setActiveTab("recurring")}>
          🔁 Recurring Shielded Payouts
        </button>
        <button className={`tab ${activeTab === "xray" ? "active" : ""}`} onClick={() => setActiveTab("xray")}>
          🔍 BscScan vs. Shielded X-Ray ({state.history.length})
        </button>
      </nav>

      {activeTab === "gift" && (
        <div className="grid-2">
          <form className="card" onSubmit={handleCreateGiftEnvelope}>
            <h3 style={{ marginTop: 0 }}>Create a Private Gift Envelope</h3>
            <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 0 }}>
              Derives an ephemeral AnomaPay keyring, shields funds into it with real ARM WASM proofs, and puts the
              claim secret strictly in the URL <code>#fragment</code> (never sent to any server).
            </p>
            <div className="grid-2">
              <div className="field">
                <label>Token</label>
                <select value={giftTokenSymbol} onChange={(e) => setGiftTokenSymbol(e.target.value)}>
                  {tokens.map((t) => (
                    <option key={t.symbol} value={t.symbol}>{t.symbol}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Amount</label>
                <input value={giftAmount} onChange={(e) => setGiftAmount(e.target.value)} required />
              </div>
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Envelope Theme</label>
                <select value={giftTheme} onChange={(e) => setGiftTheme(e.target.value as GiftTheme)}>
                  {Object.entries(THEME_META).map(([k, v]) => (
                    <option key={k} value={k}>{v.emoji} {v.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>From (Alias)</label>
                <input value={giftAlias} onChange={(e) => setGiftAlias(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label>Private Note</label>
              <textarea rows={2} value={giftNote} onChange={(e) => setGiftNote(e.target.value)} />
            </div>
            <button className="btn primary" type="submit" disabled={!keyring || busy} style={{ width: "100%" }}>
              Seal Private Gift Envelope
            </button>
          </form>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Shareable Claim Link & QR</h3>
            {latestClaimUrl ? (
              <div>
                <div className="envelope-banner">
                  <div className="between">
                    <strong>{THEME_META[giftTheme].emoji} Envelope Sealed!</strong>
                    <span className="pill green">Zero Onchain Link</span>
                  </div>
                  <p style={{ margin: "6px 0 0", fontSize: 13 }}>
                    Send this link or QR to your recipient. BscScan cannot link your wallet to theirs.
                  </p>
                </div>
                {latestQrDataUrl && (
                  <div style={{ textAlign: "center", marginBottom: 12 }}>
                    <div className="qr-wrap">
                      <img src={latestQrDataUrl} alt="Gift Envelope Claim QR" width={160} height={160} />
                    </div>
                  </div>
                )}
                <div className="addr-box mono" style={{ maxHeight: 72, overflow: "auto", marginBottom: 10 }}>
                  {latestClaimUrl}
                </div>
                <div className="row">
                  <button
                    className="btn primary sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(latestClaimUrl);
                      notify("ok", "Copied #claim= link!");
                    }}
                  >
                    Copy Claim Link
                  </button>
                  <button className="btn purple sm" onClick={() => handleLoadClaimLink(latestClaimUrl)}>
                    Test Claim as Recipient →
                  </button>
                </div>
              </div>
            ) : (
              <p style={{ color: "var(--muted)", fontSize: 13 }}>
                Shield some USDC/USDT above, then seal a Gift Envelope to generate a claimable private link and QR code.
              </p>
            )}

            {state.sentEnvelopes.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <strong style={{ fontSize: 13 }}>Recent Envelopes ({state.sentEnvelopes.length})</strong>
                {state.sentEnvelopes.slice(0, 4).map((env) => {
                  const claimed = state.claimedEnvelopeIds.includes(env.id);
                  const url = window.location.href.split("#")[0] + encodeGiftClaimFragment(env);
                  return (
                    <div
                      key={env.id}
                      className="between"
                      style={{
                        padding: "8px 10px",
                        marginTop: 8,
                        borderRadius: 10,
                        background: "var(--surface-2)",
                        border: "1px solid var(--border)",
                        fontSize: 12,
                      }}
                    >
                      <span>
                        {THEME_META[env.theme].emoji} {formatTokenDisplay(BigInt(env.amount), env.decimals)}{" "}
                        {env.tokenSymbol}
                      </span>
                      <div className="row">
                        <span className={`pill ${claimed ? "green" : "gold"}`}>
                          {claimed ? "Claimed" : "Unclaimed"}
                        </span>
                        {!claimed && (
                          <button className="btn sm" onClick={() => handleLoadClaimLink(url)}>Open</button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "claim" && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Open & Claim a Private Gift Envelope</h3>
          <div className="row" style={{ marginBottom: 14 }}>
            <input
              value={claimInput}
              onChange={(e) => setClaimInput(e.target.value)}
              placeholder="Paste an EnvelopePay #claim=... link"
              style={{ flex: 1, padding: "10px 12px", borderRadius: 10, background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)" }}
            />
            <button className="btn" onClick={() => handleLoadClaimLink(claimInput)}>Load Link</button>
          </div>

          {activeClaim ? (
            <div className="envelope-banner">
              <div className="between">
                <span className="pill gold">{THEME_META[activeClaim.theme].emoji} {THEME_META[activeClaim.theme].label}</span>
                <span className="pill">{activeClaim.networkKey}</span>
              </div>
              <h2 style={{ margin: "12px 0 4px" }}>
                {formatTokenDisplay(BigInt(activeClaim.amount), activeClaim.decimals)} {activeClaim.tokenSymbol}
              </h2>
              <p style={{ margin: "0 0 8px", fontSize: 14 }}>
                From <strong>{activeClaim.senderAlias}</strong>: “{activeClaim.note}”
              </p>
              <div className="mono" style={{ color: "var(--muted)", marginBottom: 14 }}>
                Resource Commitment: {activeClaim.commitment}
              </div>

              {state.claimedEnvelopeIds.includes(activeClaim.id) ? (
                <span className="pill green">✓ Already Claimed</span>
              ) : (
                <div className="grid-2">
                  <div className="card">
                    <strong>Option A — Keep It Shielded (Recommended)</strong>
                    <p style={{ fontSize: 12, color: "var(--muted)" }}>
                      Sweeps the gift into your personal AnomaPay Pay Address. Amount, sender, and recipient stay 100% hidden.
                    </p>
                    <button
                      className="btn primary"
                      disabled={!keyring || busy}
                      onClick={() => handleClaimEnvelope("shielded")}
                    >
                      Claim to My Shielded Balance
                    </button>
                  </div>
                  <div className="card">
                    <strong>Option B — Unshield Directly to BNB Chain 0x</strong>
                    <p style={{ fontSize: 12, color: "var(--muted)" }}>
                      Withdraws straight to any public BNB Chain address while keeping the sender completely unlinkable.
                    </p>
                    <div className="row">
                      <input
                        value={claimUnshieldAddr}
                        onChange={(e) => setClaimUnshieldAddr(e.target.value)}
                        placeholder="0x..."
                        style={{ flex: 1, padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)" }}
                      />
                      <button
                        className="btn purple"
                        disabled={busy}
                        onClick={() => handleClaimEnvelope("unshield")}
                      >
                        Unshield Gift
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p style={{ color: "var(--muted)", fontSize: 13 }}>
              Paste a <code>#claim=...</code> link above, or create a gift envelope in the first tab and click <em>Test Claim as Recipient</em>.
            </p>
          )}
        </div>
      )}

      {activeTab === "recurring" && (
        <div className="grid-2">
          <form className="card" onSubmit={handleSaveSchedule}>
            <h3 style={{ marginTop: 0 }}>New Recurring Shielded Payout</h3>
            <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 0 }}>
              Batch-pay multiple contributors, contractors, or family allowances in <strong>one atomic AnomaPay shielded action</strong> —
              individual salaries and recipients stay invisible on BscScan.
            </p>
            <div className="field">
              <label>Schedule Name</label>
              <input value={schedName} onChange={(e) => setSchedName(e.target.value)} required />
            </div>
            <div className="grid-2">
              <div className="field">
                <label>Token</label>
                <select value={schedTokenSymbol} onChange={(e) => setSchedTokenSymbol(e.target.value)}>
                  {tokens.map((t) => (
                    <option key={t.symbol} value={t.symbol}>{t.symbol}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Cadence</label>
                <select value={schedCadence} onChange={(e) => setSchedCadence(e.target.value as "weekly" | "biweekly" | "monthly")}>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Bi-weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
            </div>

            <div className="between" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: 13 }}>Recipients ({schedRecipients.length})</strong>
              <button type="button" className="btn sm" onClick={addDemoRecipient} disabled={!sdkReady}>
                + Add Demo Teammate Pay Address
              </button>
            </div>

            {schedRecipients.map((r, idx) => (
              <div
                key={r.id}
                style={{
                  padding: 10,
                  marginBottom: 8,
                  borderRadius: 10,
                  background: "var(--surface-2)",
                  border: "1px solid var(--border)",
                }}
              >
                <div className="row" style={{ marginBottom: 6 }}>
                  <input
                    value={r.label}
                    onChange={(e) =>
                      setSchedRecipients((list) =>
                        list.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x))
                      )
                    }
                    placeholder="Name"
                    style={{ flex: 1, padding: "6px 8px", borderRadius: 6, background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
                  />
                  <input
                    value={r.amountHuman}
                    onChange={(e) =>
                      setSchedRecipients((list) =>
                        list.map((x, i) => (i === idx ? { ...x, amountHuman: e.target.value } : x))
                      )
                    }
                    placeholder="Amount"
                    style={{ width: 80, padding: "6px 8px", borderRadius: 6, background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
                  />
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => setSchedRecipients((list) => list.filter((_, i) => i !== idx))}
                  >
                    ✕
                  </button>
                </div>
                <input
                  value={r.payAddress}
                  onChange={(e) =>
                    setSchedRecipients((list) =>
                      list.map((x, i) => (i === idx ? { ...x, payAddress: e.target.value } : x))
                    )
                  }
                  placeholder="AnomaPay Pay Address"
                  className="mono"
                  style={{ width: "100%", padding: "6px 8px", borderRadius: 6, background: "var(--surface)", color: "var(--text)", border: "1px solid var(--border)" }}
                />
              </div>
            ))}

            <button className="btn primary" type="submit" style={{ width: "100%", marginTop: 6 }}>
              Save Recurring Schedule
            </button>
          </form>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Active Schedules ({state.schedules.length})</h3>
            {state.schedules.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: 13 }}>
                Add 2–3 demo teammates on the left and save a schedule to run an atomic multi-recipient shielded payout!
              </p>
            ) : (
              state.schedules.map((s) => (
                <div
                  key={s.id}
                  style={{
                    padding: 12,
                    marginBottom: 10,
                    borderRadius: 12,
                    background: "var(--surface-2)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div className="between">
                    <strong>{s.name}</strong>
                    <span className="pill gold">{s.cadence} · {s.tokenSymbol}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", margin: "6px 0 10px" }}>
                    {s.recipients.length} private recipients · Runs completed: {s.runsCompleted}
                  </div>
                  <button
                    className="btn primary sm"
                    disabled={!keyring || busy}
                    onClick={() => handleRunSchedule(s)}
                  >
                    ▶ Run Shielded Batch Now
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === "xray" && (
        <div className="card">
          <div className="between" style={{ marginBottom: 12 }}>
            <div>
              <h3 style={{ margin: 0 }}>Public Chain (BscScan) vs. AnomaPay Shielded View</h3>
              <small style={{ color: "var(--muted)" }}>
                See exactly what stays private on BNB Chain and inspect the real signed AnomaPay <code>Parameters</code> payload.
              </small>
            </div>
          </div>

          {state.history.length === 0 ? (
            <p style={{ color: "var(--muted)", fontSize: 13 }}>
              No transactions yet. Shield tokens, seal a Gift Envelope, or run a Recurring Batch to inspect the privacy X-Ray!
            </p>
          ) : (
            state.history.map((tx) => (
              <div
                key={tx.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 12,
                  padding: 14,
                  marginBottom: 14,
                  background: "rgba(19, 24, 35, 0.7)",
                }}
              >
                <div className="between">
                  <strong>{tx.title}</strong>
                  <div className="row">
                    <span className="pill">{tx.networkKey}</span>
                    <button
                      className="btn sm"
                      onClick={() => setExpandedTxId(expandedTxId === tx.id ? null : tx.id)}
                    >
                      {expandedTxId === tx.id ? "Hide Parameters JSON" : "Inspect SDK Parameters JSON"}
                    </button>
                  </div>
                </div>

                <div className="xray-grid">
                  <div className="xray-box public">
                    <h4>👁 What BscScan Sees (Public)</h4>
                    <div><strong>Contract:</strong> {tx.publicView.contractCalled}</div>
                    <div><strong>Sender:</strong> {tx.publicView.senderVisible}</div>
                    <div><strong>Recipient:</strong> {tx.publicView.recipientVisible}</div>
                    <div><strong>Amount:</strong> {tx.publicView.amountVisible}</div>
                    <div className="mono" style={{ marginTop: 6, color: "var(--muted)" }}>
                      <strong>Nullifiers ({tx.publicView.nullifiers.length}):</strong>{" "}
                      {tx.publicView.nullifiers.map((n) => n.slice(0, 14) + "...").join(", ")}
                    </div>
                    <div className="mono" style={{ color: "var(--muted)" }}>
                      <strong>Commitments ({tx.publicView.commitments.length}):</strong>{" "}
                      {tx.publicView.commitments.map((c) => c.slice(0, 14) + "...").join(", ")}
                    </div>
                  </div>
                  <div className="xray-box private">
                    <h4>🔒 What You See (Decrypted Locally)</h4>
                    <div>{tx.privateSummary}</div>
                    <div style={{ marginTop: 8, color: "var(--muted)" }}>
                      Payload size: <strong>{tx.publicView.ciphertextBytes.toLocaleString()} bytes</strong> (signed with your
                      Authority key via <code>PayloadBuilder.withAuthorization()</code>).
                    </div>
                  </div>
                </div>

                {expandedTxId === tx.id && (
                  <pre className="code-block" style={{ marginTop: 10 }}>{tx.parametersJson}</pre>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
