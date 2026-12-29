# EnvelopePay — Private Gift Envelopes & Recurring Shielded Payouts on BNB Chain

> Built for the **BNB Chain Privacy Hackathon — AnomaPay Track ("Onchain Privacy Made Easy")**

**Live app:** [Try EnvelopePay](https://catalinc-builds.github.io/envelopepay-bnb-anomapay/) · **Video pitch:** [Download MP4 (2:27)](https://github.com/catalinc-builds/envelopepay-bnb-anomapay/releases/download/v1.0.0/envelopepay-pitch.mp4) · [Release page](https://github.com/catalinc-builds/envelopepay-bnb-anomapay/releases/tag/v1.0.0)

EnvelopePay makes AnomaPay's shielded ERC-20 payments effortless for everyday BNB Chain users. Send **claimable private gift links (with QR codes)** and execute **atomic multi-recipient recurring payouts** without exposing your wallet balance, net worth, or counterparties on BscScan.

## Why EnvelopePay?

On public EVM chains like BNB Smart Chain, sending a simple birthday gift, contributor tip, or weekly payroll exposes your entire wallet balance and transaction graph to every recipient and observer.

EnvelopePay solves both usability and education in one client-side app powered by the real **`@anomaorg/anoma-app-sdk` (`v2.0.1`)** and **`@anomaorg/arm-bindings` (`v2.0.0` Rust WASM)**:

1. **Private Gift Envelopes (Claimable `#claim=` Links & QR)**
   - Derives a fresh ephemeral AnomaPay keyring (`createUserKeyringFromIkm`) and builds a real signed shielded transfer (`ParametersDraftResolver` + `PayloadBuilder`) to that ephemeral Pay Address.
   - Packs the claim secret strictly in the URL `#fragment` (never sent to any server).
   - Recipient opens the link and either **sweeps into their own shielded AnomaPay Pay Address** or **unshields directly to any BNB Chain `0x` address** — with zero onchain link to the sender.
2. **Recurring Shielded Payouts & Batch Payroll**
   - Define weekly, bi-weekly, or monthly schedules for multiple Pay Address recipients.
   - Executes an **atomic multi-receiver shielded batch** in a single AnomaPay action with automatic UTXO selection and shielded change.
3. **Interactive BscScan vs. Shielded Pool X-Ray**
   - Side-by-side inspector showing **what BscScan sees** (Protocol Adapter contract, opaque 32-byte nullifiers & resource commitments, hidden sender/recipient/amount) vs. **what you see locally**, plus the raw signed `Parameters` JSON produced by the SDK.

## Privacy Model: What Stays Private vs. Public

| Operation | Visible on BscScan (Public) | Hidden via AnomaPay Shielded Pool |
| :--- | :--- | :--- |
| **Shield (Mint)** | Depositor `0x` address & deposited amount entering Protocol Adapter | Recipient Pay Address & encrypted resource note |
| **Private Gift Envelope** | Only Protocol Adapter call, nullifier hash, & commitment hash | **Sender, ephemeral envelope, recipient, & amount** |
| **Gift Claim (Shielded)** | Only Protocol Adapter call, nullifier hash, & commitment hash | **Sender, recipient, & amount** |
| **Recurring Multi-Recipient Batch** | Only Protocol Adapter call, nullifiers, & commitments | **Sender, all recipients, & individual payout amounts** |
| **Unshield (Burn)** | Destination `0x` address & withdrawn amount | **Original sender & prior shielded history** |

## Real AnomaPay SDK Integration

Every cryptographic step in EnvelopePay calls `@anomaorg/anoma-app-sdk@2.0.1` + `@anomaorg/arm-bindings@2.0.0` WASM directly in the browser:
- `initSdk()` — loads the Rust ARM WASM module.
- `createUserKeyring()` / `createUserKeyringFromPasskey()` / `createUserKeyringFromIkm()` — key derivation (WebAuthn PRF Passkey with local CSPRNG fallback).
- `getPayAddressFromKeyring()` / `encodePayAddress()` / `decodePayAddress()` / `isValidPayAddress()` — 184-char AnomaPay Pay Addresses.
- `TransferBuilder.init()` & `client.createMintResources()` — shielded deposits + Permit2 typed data.
- `ParametersDraftResolver` & `PayloadBuilder.withAuthorization().build()` — multi-receiver coin selection, change notes, nonce derivation, and authority signing.

### Sandbox Mode vs. Live Backend Mode
- **Zero-Setup Sandbox Mode (default):** Runs 100% real ARM WASM cryptography locally with an in-browser shielded pool ledger so judges and users can test every flow in 30 seconds without Heliax prover credentials or gas.
- **Live Backend Mode:** Click **Sandbox Mode ⚙** in the top bar to configure your AnomaPay Backend & Indexer URLs and submit built `Parameters` payloads directly to `POST /transfer`.

## Quick Start

```bash
npm install
npm test        # Runs Vitest suite against real ARM WASM bindings
npm run dev     # Starts local Vite dev server
npm run build   # Builds static bundle (with WASM asset) to dist/
```

## AI Assistance Disclosure

This project was designed, coded, and documented with LLM assistance (Grok Bot) as explicitly welcomed by the AnomaPay track brief. All `@anomaorg/anoma-app-sdk` integrations, Rust WASM bindings, and end-to-end tests were verified locally with `vitest` and `vite build`.

## License

MIT
