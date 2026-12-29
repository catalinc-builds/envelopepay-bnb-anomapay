# HackQuest Submission — EnvelopePay (BNB Chain Privacy Hackathon · AnomaPay Track)

- **Hackathon:** BNB Privacy Hackathon (`https://hackquest.io/en/hackathons/BNB-Privacy-Hackathon`)
- **Track:** AnomaPay — Onchain Privacy Made Easy ($10,000 pool)
- **Deadline:** January 15, 2027, 23:59 UTC (**January 16, 2027, 01:59 Europe/Bucharest**)

---

## Ready-to-Paste HackQuest Fields

### Project Name
`EnvelopePay`

### One-Liner / Tagline
`Private gift links (QR & #claim URLs), atomic recurring shielded payouts, and a live BscScan Privacy X-Ray on BNB Chain — powered by AnomaPay.`

### Track Selection
`AnomaPay — Onchain Privacy Made Easy`

### Short Description (Copy-Paste)
EnvelopePay makes AnomaPay's onchain privacy effortless to use and understand on BNB Chain. Using the real `@anomaorg/anoma-app-sdk` (`v2.0.1`) and `@anomaorg/arm-bindings` Rust WASM directly in the browser, EnvelopePay lets anyone:

1. **Send Private Gift Envelopes:** Shield USDC/USDT on BNB Chain into an ephemeral AnomaPay keyring and share a `#claim=` link or QR code (secret stays strictly in the URL fragment, never touches a server). Recipients sweep into their own shielded Pay Address or unshield to any `0x` address with zero onchain link to the sender.
2. **Run Recurring Shielded Payouts:** Batch-pay multiple contributors or allowances in a single atomic multi-receiver AnomaPay action (`ParametersDraftResolver` + `PayloadBuilder`) with automatic UTXO selection and shielded change.
3. **Inspect Privacy with BscScan vs. Shielded X-Ray:** Compare what BscScan sees (Protocol Adapter, opaque nullifiers & commitments; sender/recipient/amount hidden) against your locally decrypted view and real signed SDK `Parameters` JSON.

Includes a zero-setup Sandbox Mode (100% real ARM WASM crypto, zero credentials needed for judging) plus a configurable Live Backend Mode for AnomaPay Heliax endpoints. *Built with LLM assistance as welcomed by the AnomaPay track brief.*

### Required 4 Submission Links (Fill After Publish)
1. **Project Codebase:** `https://github.com/catalinc-builds/envelopepay-bnb-anomapay` *(push local repo here)*
2. **App Website:** `https://catalinc-builds.github.io/envelopepay-bnb-anomapay/` *(auto-deployed by `.github/workflows/pages.yml`)*
3. **X Post Introducing the Product:** `<POST_URL_FROM_X>` *(draft in `docs/X_POST_DRAFT.md` — HackQuest lists all 4 links as required)*
4. **Video Pitch:** `<VIDEO_LINK_URL>` *(2:30 script & storyboard in `docs/PITCH_SCRIPT_AND_STORYBOARD.md`)*

---

## Pre-Submission Checklist (Actions Needed Before Submitting)

1. **GitHub Push (`catalinc-builds`):**
   - Create public repo `catalinc-builds/envelopepay-bnb-anomapay`.
   - Push `/workspace/crypto-earning/bnb-anomapay` (`main` branch).
   - In Repo Settings → Pages → Source: select **GitHub Actions** (workflow `.github/workflows/pages.yml` is already included and builds `dist/` with the ARM WASM binary).
2. **Video Pitch:**
   - Record a ~2:30 screen-capture walkthrough of the live GitHub Pages app following `docs/PITCH_SCRIPT_AND_STORYBOARD.md` and upload to YouTube (Unlisted/Public) or Loom.
3. **X Post:**
   - HackQuest explicitly states: *"Every HackQuest submission must include all four links below: Project codebase, App website, X post introducing the product, Video pitch."*
   - Post the copy from `docs/X_POST_DRAFT.md` (with live GitHub Pages & repo URLs filled in) from an X account and copy the post URL.
4. **HackQuest Registration & Submission:**
   - Sign up / log in on `https://hackquest.io/en/hackathons/BNB-Privacy-Hackathon` (with `c.c563@mail.grokbot.com`).
   - Register for the hackathon, select the **AnomaPay — Onchain Privacy Made Easy** track, paste the fields above + the 4 links, and submit before **Jan 16, 2027 01:59 Europe/Bucharest**.
