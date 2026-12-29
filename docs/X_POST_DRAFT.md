# X Post — EnvelopePay (BNB Chain Privacy Hackathon · AnomaPay Track)

## Primary Post (Single Post — Ready to Copy)

```text
Meet EnvelopePay on @BNBCHAIN, powered by @AnomaPay: private gift links, shielded recurring payouts, and a Privacy X-Ray.

Try it: https://catalinc-builds.github.io/envelopepay-bnb-anomapay/
Code: https://github.com/catalinc-builds/envelopepay-bnb-anomapay

#BNBPrivacyHackathon
```

278 characters without URL shortening; 206 characters under X's counting, where each URL counts as 23. Not yet published.

---

## Optional Reply / Thread Tweet 2 (Technical Depth)

Under the hood, EnvelopePay uses `@anomaorg/anoma-app-sdk@2.0.1` + `@anomaorg/arm-bindings` WASM directly in the browser:
- Real 184-char Pay Addresses (Passkey PRF or local keyring)
- `TransferBuilder.createMintResources` + Permit2 typed data
- `ParametersDraftResolver` + `PayloadBuilder.withAuthorization()` for atomic multi-receiver shielded batches
- Zero-server `#claim=` URL fragments + optional Live Backend Mode for Heliax endpoints
