# EnvelopePay — Video Pitch Script & Storyboard (2 min 30 sec)

Target length: **2:15 – 2:45** (concise, demo-first, screen-recorded).

## Storyboard & Script

### Scene 1 — Hook & Problem (0:00 – 0:25)
- **Visual:** Split screen: a public BscScan wallet page showing full balance + history, contrasted with EnvelopePay's clean dark-gold UI.
- **Voiceover:**
  > "Ever sent someone a crypto gift or paid a contributor on BNB Chain — and realized you just handed them your entire net worth and transaction history on BscScan? On public chains, one transfer leaks everything. That's why we built **EnvelopePay**, powered by **AnomaPay**, to make onchain privacy feel as simple as sending a link."

### Scene 2 — 1-Click Shielded Onboarding (0:25 – 0:50)
- **Visual:** Click **Create Shielded Wallet with Passkey** (or **Instant Sandbox Keyring**). Show the real 184-character AnomaPay Pay Address, click **Inspect 4 Public Keys**, then click **+ Shield (Mint)** for 250 USDC.
- **Voiceover:**
  > "EnvelopePay runs the real `@anomaorg/anoma-app-sdk` and Rust ARM WebAssembly directly in your browser. In one click, you get a Passkey-backed AnomaPay Pay Address with separate authority, discovery, encryption, and nullifier keys. Shielding USDC on BNB Chain takes one click — and judges can try everything immediately in our zero-setup sandbox, or plug in live AnomaPay backend endpoints."

### Scene 3 — Private Gift Envelopes (0:50 – 1:30)
- **Visual:** Open **Private Gift Envelopes** tab → choose 25 USDC, Red Packet theme, add a personal note → click **Seal Private Gift Envelope**. Show generated QR code & `#claim=` link → click **Test Claim as Recipient →** → click **Claim to My Shielded Balance**.
- **Voiceover:**
  > "Want to gift 25 USDC privately? Pick a theme, write a note, and seal the envelope. Under the hood, EnvelopePay derives an ephemeral AnomaPay keyring, runs `ParametersDraftResolver` and `PayloadBuilder` to sign a real shielded transfer, and puts the claim secret strictly in the URL `#fragment` — never on any server. Your friend opens the link and claims straight into their shielded balance or unshields to any BNB Chain address, with zero onchain link to your wallet."

### Scene 4 — Recurring Shielded Payouts (1:30 – 2:00)
- **Visual:** Open **Recurring Shielded Payouts** tab → click **+ Add Demo Teammate Pay Address** twice → save weekly schedule → click **▶ Run Shielded Batch Now**.
- **Voiceover:**
  > "For teams and DAOs, EnvelopePay also supports recurring shielded payouts. Add multiple contributor Pay Addresses and execute a single atomic multi-receiver AnomaPay action — paying everyone privately in one transaction with automatic shielded change."

### Scene 5 — BscScan vs. Shielded X-Ray & Close (2:00 – 2:30)
- **Visual:** Open **BscScan vs. Shielded X-Ray** tab → highlight left side (**What BscScan Sees: Sender HIDDEN, Recipient HIDDEN, Amount HIDDEN**, real 32-byte nullifiers & commitments) vs. right side (decrypted local summary) → expand **Inspect SDK Parameters JSON**.
- **Voiceover:**
  > "Finally, our built-in Privacy X-Ray helps anyone understand *why* AnomaPay works: BscScan sees only the Protocol Adapter, opaque nullifiers, and commitments — never who paid whom or how much. EnvelopePay brings private gifting, shielded payroll, and privacy education together on BNB Chain. Try the live demo today!"
