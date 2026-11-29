# Tabs

## How to test (Solana Devnet)

**Fastest review:** open the [live app](https://tabs-weld-theta.vercel.app/), watch the [1:58 real-wallet demo](demo/tabs-live-pollar-demo.mp4), and inspect its [finalized Solana Devnet receipt](https://explorer.solana.com/tx/2o3U8WCEdx2hrWW9gDddRq6MyqE2d8qTJxAUQaZL3eXchSK2LDEFL5s6FuTbL7iBhJcy4pictNU2z1jQJ1QmxKhx?cluster=devnet). The app starts without seeded clients or shared test credentials; anyone can create a new account with their own wallets.

For a fresh end-to-end test, use **two different Solana wallet addresses** (seller and buyer). Phantom on Devnet works; two browser profiles make switching between people easier. Use test tokens only.

1. **Seller:** open the app, click **Start a tab**, select Phantom in Pollar, and approve the wallet prompts. Pollar connects the wallet; Tabs asks the same wallet for a second sign-in to protect private records. Click **+ New account**, enter a client name, then **Create and record work**.
2. In that account, record a job such as **“Edited video” for $1.00 USDC**, optionally set a due date, then click **Share invitation** to share or copy its link. The job is proposed; the amount owed is still $0.00.
3. **Buyer:** open that invitation in the other browser profile with the second wallet on Devnet. Connect, sign in, click **Join tab**, and **Accept work**. Both people should now see **$1.00 agreed and unpaid**. A disputed job does not increase this balance.
4. To test payment, fund **the buyer's public address** with a small amount of [Devnet SOL from Solana's faucet](https://faucet.solana.com/) for network fees and [Devnet USDC from Circle's faucet](https://faucet.circle.com/?chain=SOL). On Circle, select **USDC** and **Solana Devnet**. These tokens have no real-world value; do not use a Mainnet wallet or send a seed phrase.
5. As the buyer, open the account's payment area, enter **0.25**, click **Review payment**, check the amount, seller address and **Solana Devnet**, then **Approve in your wallet** through Pollar. Its technical confirmation may show `250000` base units; that equals **$0.25 USDC**. If the wallet lacks test USDC, Tabs shows the shortage before opening the payment prompt.
6. After Solana verification, the buyer and seller should each see **$0.75 left** and the same verified receipt in **Shared history**. Open **View on Solana** to inspect it. If verification is pending, recheck the **same transaction signature**; do not send a second payment.

You can test the account, invitation, and approval flow **without funding either wallet**; only the final USDC transfer needs test SOL and test USDC in the buyer wallet.

**One agreed running balance for repeat work.** A seller proposes a charge; the buyer accepts or disputes it. Accepted charges form the shared USDC balance. A buyer can repay part or all through Pollar on Solana Devnet. Tabs checks the finalized transaction independently before both sides see a lower balance.

Example: a video editor delivers three $20 clips to an overseas agency. The agency accepts $60 owed, pays $25 USDC, and both see $35 left with a Solana receipt. A screenshot cannot reduce the balance.

If the same buyer accepts several bills from one seller, Tabs adds them into that shared account's balance. For example, $42 + $25.50 + $20 accepted, minus $25 already paid, leaves $62.50. The buyer can pay any amount up to the balance in one USDC transfer. Tabs applies a partial payment to the oldest accepted bill first. Proposed or disputed bills stay outside the balance. Different sellers have separate accounts and payment destinations.

## Demo videos

- [Live Pollar submission demo (1:58)](demo/tabs-live-pollar-demo.mp4) — narrated footage of the real seller and buyer flow, including the wallet approval and verified repayment. Fits the track's two-minute limit.
- [Illustrated product demo (1:41)](demo/tabs-pollar-2min.mp4) — short explanation of the workflow and problem.
- [Full product story (2:57)](demo/tabs-story-3min.mp4) — explains the problem, workflow, tested payment, and sponsor roles in more detail.

The live demo uses the builder's actual screen recordings from two wallets on the hosted app. Playback is accelerated to fit the prize limit; the wallet actions and resulting $0.75 balance are real. The other two films use the real hosted landing page, the buyer's tested account, and the [finalized Devnet payment receipt](https://explorer.solana.com/tx/2o3U8WCEdx2hrWW9gDddRq6MyqE2d8qTJxAUQaZL3eXchSK2LDEFL5s6FuTbL7iBhJcy4pictNU2z1jQJ1QmxKhx?cluster=devnet), with illustrative story cards clearly labeled. All videos contain narration.

## What is built

- Pollar's login interface for installed Solana wallets (Phantom, Solflare, or Backpack). Tabs then asks the same wallet to sign a separate Supabase sign-in message so private records use a verified address. The wallet may ask for two signature approvals during first sign-in. Pollar's Google/email options are hidden because those identities cannot yet open the private tabs.
- Private two-person tabs, one-use buyer invitations, proposed/accepted/disputed charges, optional due dates, and participant-scoped Row Level Security. A seller can record work before the buyer joins.
- Integer micro-USDC accounting. Proposed and disputed charges do not count as owed.
- Pollar Testnet Solana wallet connection and Devnet USDC transfer. The connected Pollar wallet must match the Supabase-verified wallet.
- A buyer payment workspace shows every unpaid accepted bill, the balance calculation, a partial or full payment amount, and the projected balance after payment. Review happens in the same full-width page, with the full seller address and network visible before Phantom approval.
- A seller home shows the real total owed across clients, past-due and coming-due amounts, work awaiting buyer approval, verified USDC received, and the clients needing attention first. A prominent Record work action goes to the chosen client. The Accounts view filters actual accounts by owing, past due, due soon, or buyer review. A buyer sees their own obligations. Opening an account shows its shared history, decisions, payment controls, and an optional reminder. Verified repayments cover the oldest accepted work first when calculating per-charge amounts due.
- A server-side payment function creates a short-lived intent before payment, then checks finalized Solana RPC data: buyer signer/source, seller destination, Circle Devnet USDC mint, exact amount, slot, success, and token balance deltas. A unique signature can be applied once.
- Both participants can inspect the receipt and remaining balance. The app refreshes its shared record every seven seconds.
- Either participant can download a CSV statement of proposed, accepted and disputed charges plus verified repayments and their Solana signatures. It is an editable snapshot, not an independent backup proof.

The hosted Supabase backend and the two-account flow were tested on 28 November 2026. A fresh seller and buyer created a tab, joined, agreed to a $1 charge, and the buyer repaid $0.25 real Devnet USDC. Both accounts showed $0.75 and the same verified [Solana receipt](https://explorer.solana.com/tx/2o3U8WCEdx2hrWW9gDddRq6MyqE2d8qTJxAUQaZL3eXchSK2LDEFL5s6FuTbL7iBhJcy4pictNU2z1jQJ1QmxKhx?cluster=devnet). Rechecking that receipt kept the balance at $0.75.

## Local setup

1. Use Node 24. In this folder run `npm install --legacy-peer-deps`, then copy `.env.example` to `.env.local` and add only the Pollar Testnet publishable key, Supabase project URL, and Supabase publishable key. No service-role key belongs in a Vite variable or `.env.local`.
2. In Supabase, enable **Authentication → Providers → Web3 Wallet → Solana** and allow `http://localhost:5173/**` under **Authentication → URL Configuration → Redirect URLs**.
3. In the Pollar Testnet app, enable Solana and allow `http://localhost:5173` as a domain.
4. Deploy the database and Edge Function below. Then run `npm run dev` and open `http://localhost:5173` with Phantom on **Solana Devnet**. If the old payment spike occupies port 5173, stop that server first.

## Deploy Supabase backend

The project owner must perform these dashboard steps; the publishable key cannot change schema or deploy functions.

1. Open your Supabase project **SQL Editor → New query**. Paste all of [`supabase/migrations/202611280001_tabs.sql`](supabase/migrations/202611280001_tabs.sql) and run it once. This creates four tables, private read policies, and controlled mutation functions. In a second new query, run [`supabase/migrations/202611280002_charge_due_dates.sql`](supabase/migrations/202611280002_charge_due_dates.sql) once to enable optional due dates and recording before the buyer joins. Existing records and receipts are retained. Both migrations passed a disposable Postgres 17 test; the second test confirmed the seller could record work before joining and a different user could not.
2. Open **Edge Functions → Deploy a new function → Via Editor**. Name it `tabs-payments`. Replace the editor contents with all of [`deploy/tabs-payments-dashboard.ts`](deploy/tabs-payments-dashboard.ts) and deploy. That single-file artifact is generated from the source in `supabase/functions/`; regenerate it with `npm run bundle:dashboard` after changing the payment verifier. If the dashboard gave the function a different slug, set `VITE_TABS_PAYMENT_FUNCTION` in `.env.local` to that exact slug and restart Vite. This project's first dashboard deployment used `rapid-handler`. Keep JWT verification enabled when available; the function also verifies every user token itself.
3. The function receives `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the Supabase runtime. Do **not** paste the service-role key into the dashboard code, Vite app, GitHub, or a chat. The function defaults to public Solana Devnet RPC. If it is rate limited, set `SOLANA_DEVNET_RPC_URL` as an **Edge Function secret** to a private Devnet RPC endpoint.
4. Refresh the app. Connect the seller's Phantom account through Tabs, approve the Pollar login and the separate Tabs sign-in message, create a client account, record the work, and share its invitation. Open the invitation in another browser profile, or sign out of Tabs and switch Phantom accounts in the same browser. The buyer must use a **different** Solana address. Join and accept a new charge; the seller cannot accept it for the buyer.

For CLI deployment later, run `supabase link --project-ref <your-project-ref>`, `supabase db push`, then `supabase functions deploy tabs-payments` from this folder. The checked-in `supabase/config.toml` keeps JWT verification enabled.

## Verify before submission

- Seller starts on a real all-client home, creates a fresh account, records a $1 charge with a due date, and shares its one-use link; buyer joins and accepts it. Both see $1 owed in that account, and the seller's home total updates.
- Buyer prepares a $0.25 Devnet USDC repayment through the wallet already connected with Pollar, reviews seller address/amount/network, and approves in Phantom. Both see $0.75 after finality.
- The receipt opens the actual Solana Devnet transaction. Retrying the same signature returns the same payment and does not reduce the balance twice.
- A third signed-in wallet cannot read the tab. A disputed charge is visible but never increases the agreed balance.

Run `npm test` for amount and adverse transaction checks, and `npm run build` for the frontend. The database migration was also checked locally for participant authorization and once-only repayment. The live two-account test above passed. The [public repository](https://github.com/Alike001/tabs) and [Vercel app](https://tabs-weld-theta.vercel.app/) are published. The hosted buyer previously signed in with Phantom, saw the $0.75 balance and verified receipt, and connected the same wallet through Pollar. The new Home and Accounts interface was checked locally with that existing account; the public bundle was checked after deployment. A hosted payment was not repeated.

## Public demo deployment

The [production site](https://tabs-weld-theta.vercel.app/) deploys this repository as a Vite project. The checked-in `vercel.json` sets the install, build, and output settings. In Vercel Project Settings → Environment Variables, add these **public** values from your local `.env.local`: `VITE_POLLAR_API_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_TABS_PAYMENT_FUNCTION=rapid-handler`. Do not add a service-role key or wallet secret. Deploy the production branch after the variables are saved.

Allow `https://tabs-weld-theta.vercel.app` in the Pollar Testnet app's domains, and `https://tabs-weld-theta.vercel.app/**` in Supabase Auth redirect URLs. Then test the published invitation and payment flow with fresh wallets and Devnet tokens. Vercel publishes the frontend only; the hosted Supabase database and payment Edge Function remain the backend.

## Limits

Tabs records voluntary agreements; it does not enforce repayment or reverse a Solana transfer. Tab details remain in a private Supabase database, not onchain. Only the USDC payment is onchain. The current MVP requires an installed Solana wallet with message signing; Pollar social login and managed wallets cannot open the shared records yet. Pollar connects the wallet and sends the payment; Supabase separately verifies that same wallet for private, participant-only records. The two first-time signatures cannot safely be collapsed into one until a verified Pollar-to-Supabase identity bridge is built. Reminders are shared only when the seller chooses to do so; Tabs does not send automatic notifications. Due amounts use oldest-accepted-charge-first allocation, not a per-charge payment designation. It uses Devnet test tokens and does not claim fee sponsorship, fiat payout, voice integration, or independent recovery. A payment sent without a usable signature needs manual review; do not send a second payment while it is unresolved.

The next product work is to validate Pollar authentication server-side and map its verified wallet/user identity to private tab permissions. Only then can social/managed wallets open records and the second signature be removed without weakening access rules. After that, add reminders and safer pending-payment recovery. Mainnet, local cash-out, and sponsored fees require separate provider availability, cost, and security checks; they are not part of this Devnet demonstration.
