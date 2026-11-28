# Tabs

**One agreed running balance for repeat work.** A seller proposes a charge; the buyer accepts or disputes it. Accepted charges form the shared USDC balance. A buyer can repay part or all through Pollar on Solana Devnet. Tabs checks the finalized transaction independently before both sides see a lower balance.

Example: a video editor delivers three $20 clips to an overseas agency. The agency accepts $60 owed, pays $25 USDC, and both see $35 left with a Solana receipt. A screenshot cannot reduce the balance.

## What is built

- Supabase Solana Web3 sign-in; the database derives the participant wallet from the verified Auth identity.
- Private two-person tabs, one-use buyer invitations, proposed/accepted/disputed charges, and participant-scoped Row Level Security.
- Integer micro-USDC accounting. Proposed and disputed charges do not count as owed.
- Pollar Testnet Solana wallet connection and Devnet USDC transfer. The connected Pollar wallet must match the Supabase-verified wallet.
- A server-side payment function creates a short-lived intent before payment, then checks finalized Solana RPC data: buyer signer/source, seller destination, Circle Devnet USDC mint, exact amount, slot, success, and token balance deltas. A unique signature can be applied once.
- Both participants can inspect the receipt and remaining balance. The app refreshes its shared record every seven seconds.

This is a working implementation awaiting hosted Supabase deployment and a two-account end-to-end test. The earlier [payment matching spike](../spikes/tabs-payment-matching/README.md) proved a fresh 0.01 Devnet USDC transfer and exact matching on 28 November 2026; it is separate from this product app.

## Local setup

1. Use Node 24. In this folder run `npm install --legacy-peer-deps`, then copy `.env.example` to `.env.local` and add only the Pollar Testnet publishable key, Supabase project URL, and Supabase publishable key. No service-role key belongs in a Vite variable or `.env.local`.
2. In Supabase, enable **Authentication → Providers → Web3 Wallet → Solana** and allow `http://localhost:5173/**` under **Authentication → URL Configuration → Redirect URLs**.
3. In the Pollar Testnet app, enable Solana and allow `http://localhost:5173` as a domain.
4. Deploy the database and Edge Function below. Then run `npm run dev` and open `http://localhost:5173` with Phantom on **Solana Devnet**. If the old payment spike occupies port 5173, stop that server first.

## Deploy Supabase backend

The project owner must perform these dashboard steps; the publishable key cannot change schema or deploy functions.

1. Open your Supabase project **SQL Editor → New query**. Paste all of [`supabase/migrations/202611280001_tabs.sql`](supabase/migrations/202611280001_tabs.sql) and run it once. This creates four tables, private read policies, and controlled mutation functions. The migration was applied and exercised against a disposable local Postgres 17 database.
2. Open **Edge Functions → Deploy a new function → Via Editor**. Name it `tabs-payments`. Replace the editor contents with all of [`deploy/tabs-payments-dashboard.ts`](deploy/tabs-payments-dashboard.ts) and deploy. That single-file artifact is generated from the source in `supabase/functions/`; regenerate it with `npm run bundle:dashboard` after changing the payment verifier. If the dashboard gave the function a different slug, set `VITE_TABS_PAYMENT_FUNCTION` in `.env.local` to that exact slug and restart Vite. This project's first dashboard deployment used `rapid-handler`. Keep JWT verification enabled when available; the function also verifies every user token itself.
3. The function receives `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the Supabase runtime. Do **not** paste the service-role key into the dashboard code, Vite app, GitHub, or a chat. The function defaults to public Solana Devnet RPC. If it is rate limited, set `SOLANA_DEVNET_RPC_URL` as an **Edge Function secret** to a private Devnet RPC endpoint.
4. Refresh the app. Sign in as the seller with one Phantom account, create a tab and share its invitation. Open the invitation in another browser profile, or sign out of Tabs and switch Phantom accounts in the same browser. The buyer must use a **different** Solana address. Join and accept a new charge; the seller cannot accept it for the buyer.

For CLI deployment later, run `supabase link --project-ref <your-project-ref>`, `supabase db push`, then `supabase functions deploy tabs-payments` from this folder. The checked-in `supabase/config.toml` keeps JWT verification enabled.

## Verify before submission

- Seller creates a fresh tab and shares its one-use link; buyer joins and accepts a $1 charge. Both see $1 owed.
- Buyer connects the same wallet through Pollar, prepares a $0.25 Devnet USDC repayment, reviews seller address/amount/network, and approves in Phantom. Both see $0.75 after finality.
- The receipt opens the actual Solana Devnet transaction. Retrying the same signature returns the same payment and does not reduce the balance twice.
- A third signed-in wallet cannot read the tab. A disputed charge is visible but never increases the agreed balance.

Run `npm test` for amount and adverse transaction checks, and `npm run build` for the frontend. The database migration was also checked locally for participant authorization and once-only repayment. A public HTTPS deployment, public GitHub repository, and demo video of at most two minutes are still needed for the Pollar hackathon track.

## Limits

Tabs records voluntary agreements; it does not enforce repayment or reverse a Solana transfer. Tab details remain in a private Supabase database, not onchain. Only the USDC payment is onchain. The current MVP uses external Phantom wallets and Devnet test tokens; it does not claim fee sponsorship, fiat payout, voice integration, or independent recovery. A payment sent without a usable signature needs manual review; do not send a second payment while it is unresolved.
