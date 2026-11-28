# Tabs submission copy

## Project name

Tabs

## Short description

Tabs gives a repeat seller and buyer one private, shared USDC running balance. The seller proposes each charge, the buyer accepts or disputes it, and a verified Solana repayment updates the balance for both.

## Problem and example

A freelance editor delivers several jobs for the same agency. A spreadsheet, chat thread, and wallet history can disagree after a partial payment. In Tabs, both parties see which jobs were accepted and what remains owed. For example, they agree to $1, the buyer pays $0.25 USDC, and both see $0.75 with the same Solana receipt. This is an illustrative scenario, not a claim of measured customer demand.

## How the sponsors are used

- **Solana:** real Circle Devnet USDC transfer, finalized transaction lookup, and an independently checked recipient, buyer, token mint and amount.
- **Pollar:** the buyer connects the same Solana wallet through the Pollar SDK and sends the USDC repayment through `sendPayment`. Tabs does not claim Pollar fee sponsorship or fiat payout.
- **Supabase:** Solana wallet sign-in, private hosted Postgres records with participant access rules, and an Edge Function that verifies a payment before the database counts it.

## Proof for judges

- [Open-source repository](https://github.com/Alike001/tabs)
- [Live Devnet receipt from the full two-account test](https://explorer.solana.com/tx/2o3U8WCEdx2hrWW9gDddRq6MyqE2d8qTJxAUQaZL3eXchSK2LDEFL5s6FuTbL7iBhJcy4pictNU2z1jQJ1QmxKhx?cluster=devnet)
- [Public Vercel app](https://tabs-weld-theta.vercel.app/) — buyer sign-in, shared balance, receipt, and same-wallet Pollar connection verified on the hosted domain. The finalized payment test used the same backend from localhost; a hosted payment was not repeated.
- Demo video: add the URL after recording; Pollar requires no more than two minutes.

## Honest scope

Devnet test tokens only. Tabs records a voluntary agreement; it cannot enforce repayment. Charge details live in private Supabase tables, while payment evidence is on Solana. Customer demand, backup recovery and voice entry have not been validated or shipped.
