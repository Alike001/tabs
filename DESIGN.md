# Tabs visual direction

Reference research, 28 November 2026: Refero styles **Qonto — business in motion** and **Stripe — spectral infrastructure**; Refero screens **Square invoice dashboard** and **Wise transaction detail**; Refero flow **Acctual Create and Send Invoice**. Tabs is a new design, not a replica of these sources.

**Reference lock:** Qonto leads: confident monochrome structure, a rounded grotesk, compact rectangular actions, white product pages and soft gray feature surfaces. From Stripe, borrow only fine structural rules and the idea of a real interface as product proof; do not copy spectral gradients or violet actions. From Square, borrow an obvious amount/status list; from Wise, borrow an inspectable receipt with exact transaction status. The Acctual flow shows the value of review before sending, but Tabs reduces it to one short charge form plus a buyer decision because repeat pairs should not fill out a full invoice each time.

| Decision | Source | Role in Tabs |
|---|---|---|
| White canvas, near-black ink, pale gray panels | Qonto style | Business records stay legible and calm; no decorative color in basic chrome. |
| DM Sans display and interface text | Qonto's specified substitute | Broad, plain headings and compact readable labels. |
| 8px action corners; dark primary, outlined secondary | Qonto style | Payment and decision actions are clear without pill buttons. |
| Hairline ledger dividers | Stripe style | Separate accepted, pending and paid entries without bulky cards. |
| Outstanding amount first, status beside each entry | Square invoice screen | Show the answer to “what is owed?” immediately. |
| Transaction hash, finality and explorer link | Wise transaction detail | Make a repayment inspectable by either person. |
| Short form, explicit review and one buyer response | Acctual invoice flow, reduced for repeat use | Prevent accidental charges while keeping the repeat workflow fast. |

Signature detail: the tab has an **agreement rail**. Each proposed charge starts on the seller side, then joins the shared balance only when the buyer accepts. Payments get a verified chain receipt on the same rail. Disputes remain visible off the agreed balance. This visual structure teaches the product's trust model in seconds.

Tokens: ink `#101716`, canvas `#ffffff`, surface `#f4f6f4`, border `#d9e0dc`, muted `#58706a`, action `#101716`, confirmed status `#137b58`, disputed status `#9b5724`. The green and amber are status only. Mobile layout is one column; desktop uses a restrained 2-column workspace. Focus states use visible ink outlines. No seeded record appears in the signed-in app.

## Product clarity pass, 28 November

The landing now leads with a repeat seller/buyer problem, an original two-sided product illustration, a three-step interactive explanation, and a link to a real Devnet receipt. The image and steps are labelled illustrative; the signed-in product starts empty. Qonto remains the leading visual direction. Trustly contributes checkable proof beside the claim, while Mercury's transfer review reinforces the full recipient, amount, network and confirmation before a payment. The mobile workspace has three anchored destinations for the only three things it currently contains: tabs, activity and the next action. The wallet is connected through Pollar at entry and used again for payment; Supabase asks it to sign a separate message to protect the private records.

The workspace now leads with what each person needs to decide: balance, buyer approvals, unpaid work past its due date, and the next action. The seller can capture work before sending the invitation, then share a reminder from the live tab once the buyer has agreed. Technical payment details remain available behind a disclosure while the amount, recipient, and Devnet network stay visible at review.

The signed-in layout has one header with stable Home and Accounts navigation. Home puts one real all-client amount beside a prominent “Record work” action. The Accounts view filters real records by owing, past due, due soon, and buyer review. Creating an account asks whom the seller worked for and then opens the record-work form; the buyer is invited after the first job is saved. Opening a relationship shows its current balance, next action, decisions, and verified payment history. The buyer can fill the full amount with one click while keeping partial payment available. On a phone, the bottom navigation keeps Home, Accounts, and the current action reachable; the account form appears only when requested.

Both participants can download an editable CSV statement showing every charge decision and verified payment signature. This supports the exact reconciliation problem while remaining distinct from an independently verifiable backup, which is not shipped.

## Signed-in product flow

The first signed-in screen is a private overview across real client accounts. The seller sees the total accepted and unpaid amount, past-due and coming-due amounts, work awaiting buyer approval, verified USDC received, and a short list of clients ordered by attention. A buyer-only user sees the same structure for their obligations; a user with both roles sees buyer accounts in a separate group. No example customers or balances are loaded into the app. The client list comes before secondary totals on a narrow phone screen.

The visual system uses a warm off-white canvas, restrained deep teal actions, small tabular numbers, and a serif display face for headings and large amounts. The record action is a distinct horizontal band. Account rows use sparse separators, and the secondary totals share one quiet surface. This replaces the oversized balance billboard and repeated card grid while keeping the existing transaction flow intact.

Opening a client reveals the existing shared agreement rail: proposed work, buyer decision, verified repayment, remaining balance, and the next relevant action. This keeps the all-client question separate from a single relationship's detail. The signed-in language uses “client account” and “shared account” where those terms explain the workflow; the product name remains Tabs.
