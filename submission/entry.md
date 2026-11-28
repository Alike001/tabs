# Tabs submission copy

## Submission fields

- **Project:** Tabs
- **Live app:** https://tabs-weld-theta.vercel.app/
- **Public repository:** https://github.com/Alike001/tabs
- **Cover:** [`landing-16x9.png`](landing-16x9.png)
- **Tracks to select:** Best App Overall on Solana; Best Solana app powered by Pollar; Best Solana app using Supabase.
- **Demo video:** add a public link after the under-two-minute edit is ready. This is the remaining Pollar qualification item.

## Project name

Tabs

## Short description

Tabs gives repeat service sellers a live view of what each client owes. Every client has a shared account for delivered work, buyer approvals, due dates, and verified USDC part payments.

## Problem and example

A freelance editor serves three agencies at once. Each agrees to small jobs in chat, pays in parts, and sometimes pays late. The editor needs to know which client owes what today; each buyer needs to see only the work they actually approved. In Tabs, the editor's home shows all client balances and due work. Each agency sees its own private account, approves jobs, and pays USDC. A $1 charge followed by a verified $0.25 payment becomes $0.75 for both people. This is an illustrative scenario, not a claim of measured customer demand.

The work descriptions, due dates, and buyer decisions are visible only to the two participants. The USDC payment has a public Solana receipt that either side can inspect. The seller can share a reminder from the agreed record; the buyer does not need to reconcile a chat thread against a wallet history.

## How the sponsors are used

- **Solana:** real Circle Devnet USDC transfer, finalized transaction lookup, and an independently checked recipient, buyer, token mint and amount.
- **Pollar:** its own login panel connects an installed Solana wallet, and its SDK sends the buyer's USDC repayment through `sendPayment`. Tabs does not claim Pollar fee sponsorship or fiat payout.
- **Supabase:** Solana wallet sign-in, private hosted Postgres records with participant access rules, and an Edge Function that verifies a payment before the database counts it.

## Proof for judges

- [Open-source repository](https://github.com/Alike001/tabs)
- [Live Devnet receipt from the full two-account test](https://explorer.solana.com/tx/2o3U8WCEdx2hrWW9gDddRq6MyqE2d8qTJxAUQaZL3eXchSK2LDEFL5s6FuTbL7iBhJcy4pictNU2z1jQJ1QmxKhx?cluster=devnet)
- [Public Vercel app](https://tabs-weld-theta.vercel.app/) — the buyer sign-in, shared balance, receipt, and Pollar connection were verified on the hosted domain. The finalized payment test used the same backend from localhost. The redesigned frontend is deployed; its current public bundle was checked after release.
- [Project cover screenshot](landing-16x9.png) — captured from the live hosted app. The two balances in its illustration are labelled as an illustrative example; the actual workspace starts with user-created records.
- Demo video: add the URL after recording; Pollar requires no more than two minutes.

## Honest scope

Devnet test tokens only. Tabs records a voluntary agreement; it cannot enforce repayment. Charge details live in private Supabase tables, while payment evidence is on Solana. Customer demand, backup recovery and voice entry have not been validated or shipped.
