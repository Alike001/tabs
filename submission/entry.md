# Tabs submission copy

## Project name

Tabs

## Short description

Tabs gives repeat sellers and buyers one shared account for work, due dates, and USDC repayments. The buyer must approve each charge; both see what remains after a verified Solana payment.

## Problem and example

A freelance editor delivers several jobs for the same agency. The work is agreed in chat, a due date is forgotten, and a partial payment makes the remaining amount hard to reconcile. In Tabs, the editor records each job as it happens, the agency approves it, and both see what is owed and due. They can agree to $1, pay $0.25 USDC, and see $0.75 with the same Solana receipt. This is an illustrative scenario, not a claim of measured customer demand.

The work descriptions, due dates, and buyer decisions are visible only to the two participants. The USDC payment has a public Solana receipt that either side can inspect. The seller can share a reminder from the agreed record; the buyer does not need to reconcile a chat thread against a wallet history.

## How the sponsors are used

- **Solana:** real Circle Devnet USDC transfer, finalized transaction lookup, and an independently checked recipient, buyer, token mint and amount.
- **Pollar:** both people enter through its external Solana wallet integration; the buyer uses its SDK to send USDC through `sendPayment`. Tabs does not claim Pollar fee sponsorship or fiat payout.
- **Supabase:** Solana wallet sign-in, private hosted Postgres records with participant access rules, and an Edge Function that verifies a payment before the database counts it.

## Proof for judges

- [Open-source repository](https://github.com/Alike001/tabs)
- [Live Devnet receipt from the full two-account test](https://explorer.solana.com/tx/2o3U8WCEdx2hrWW9gDddRq6MyqE2d8qTJxAUQaZL3eXchSK2LDEFL5s6FuTbL7iBhJcy4pictNU2z1jQJ1QmxKhx?cluster=devnet)
- [Public Vercel app](https://tabs-weld-theta.vercel.app/) — the first release's buyer sign-in, shared balance, receipt, and Pollar connection were verified on the hosted domain. The finalized payment test used the same backend from localhost. The updated interface is being checked before production release.
- Demo video: add the URL after recording; Pollar requires no more than two minutes.

## Honest scope

Devnet test tokens only. Tabs records a voluntary agreement; it cannot enforce repayment. Charge details live in private Supabase tables, while payment evidence is on Solana. Customer demand, backup recovery and voice entry have not been validated or shipped.
