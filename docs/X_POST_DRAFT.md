# X Post Draft — EnvelopePay (BNB Chain Privacy Hackathon · AnomaPay Track)

## Primary Post (Single Post — Ready to Copy)

Sending a crypto gift or paying contributors on BNB Chain shouldn't leak your entire wallet balance on BscScan.

Meet **EnvelopePay** — built for the #BNBPrivacyHackathon (@BNBCHAIN) on the @anoma AnomaPay track:

🧧 **Private Gift Envelopes**: Shareable `#claim=` links & QR codes powered by ephemeral AnomaPay keyrings — zero sender-to-recipient link onchain
🔁 **Recurring Shielded Payouts**: Atomic multi-recipient private payroll in one AnomaPay action
🔍 **BscScan vs. Shielded X-Ray**: Live side-by-side view of what the public chain sees vs. what stays private

Built with real `@anomaorg/anoma-app-sdk` + Rust ARM WASM running in your browser. Try the zero-setup demo 👇

🌐 Demo: <GITHUB_PAGES_URL>
💻 Code: <GITHUB_REPO_URL>

#BNBChain #AnomaPay #OnchainPrivacy #Web3

---

## Optional Reply / Thread Tweet 2 (Technical Depth)

Under the hood, EnvelopePay uses `@anomaorg/anoma-app-sdk@2.0.1` + `@anomaorg/arm-bindings` WASM directly in the browser:
- Real 184-char Pay Addresses (Passkey PRF or local keyring)
- `TransferBuilder.createMintResources` + Permit2 typed data
- `ParametersDraftResolver` + `PayloadBuilder.withAuthorization()` for atomic multi-receiver shielded batches
- Zero-server `#claim=` URL fragments + optional Live Backend Mode for Heliax endpoints
