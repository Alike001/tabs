export const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

export function validWalletAddress(value: unknown): value is string {
  // Address syntax is checked here; authenticated owner and token-account owners
  // are matched against independently parsed Solana RPC records below.
  return typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

function accountAddress(tx: any, accountIndex: number) {
  const entry = tx.transaction?.message?.accountKeys?.[accountIndex];
  return entry?.pubkey?.toBase58?.() ?? entry?.pubkey?.toString?.() ?? null;
}

function tokenBalance(meta: any, kind: 'before' | 'after', accountIndex: number, mint: string, owner: string) {
  const records = kind === 'before' ? meta.preTokenBalances : meta.postTokenBalances;
  return (records ?? []).find((item: any) =>
    item.accountIndex === accountIndex &&
    item.mint === mint &&
    item.owner === owner &&
    item.programId === TOKEN_PROGRAM &&
    item.uiTokenAmount?.decimals === 6
  );
}

function transferInstructions(tx: any) {
  const outer = tx.transaction?.message?.instructions ?? [];
  const inner = (tx.meta?.innerInstructions ?? []).flatMap((group: any) => group.instructions ?? []);
  return [...outer, ...inner].filter((instruction: any) =>
    instruction.program === 'spl-token' &&
    ['transfer', 'transferChecked'].includes(instruction.parsed?.type)
  );
}

/** Fail closed: a transfer counts only if every field and both token-balance deltas agree. */
export function verifyPaymentTransaction(tx: any, expected: {
  buyerWallet: string; sellerWallet: string; mint: string; amountUnits: string; startSlot: number;
}) {
  if (!tx) return { ok: false, code: 'NOT_FINALIZED' };
  if (!tx.meta || tx.meta.err !== null) return { ok: false, code: 'TX_FAILED' };
  if (!Number.isSafeInteger(tx.slot) || tx.slot <= expected.startSlot) {
    return { ok: false, code: 'PRE_INTENT_TRANSFER' };
  }
  if (expected.mint !== DEVNET_USDC_MINT) return { ok: false, code: 'WRONG_MINT' };
  if (!validWalletAddress(expected.buyerWallet) || !validWalletAddress(expected.sellerWallet)) {
    return { ok: false, code: 'INVALID_WALLET' };
  }
  if (!/^[1-9]\d*$/.test(expected.amountUnits)) return { ok: false, code: 'INVALID_AMOUNT' };

  const buyerSigned = tx.transaction?.message?.accountKeys?.some((entry: any) =>
    entry.signer && (entry.pubkey?.toBase58?.() ?? entry.pubkey?.toString?.()) === expected.buyerWallet
  );
  if (!buyerSigned) return { ok: false, code: 'BUYER_DID_NOT_SIGN' };

  const transfers = transferInstructions(tx);
  if (transfers.length !== 1) return { ok: false, code: 'AMBIGUOUS_TRANSFERS' };
  const transfer = transfers[0];
  if (transfer.parsed?.type !== 'transferChecked') return { ok: false, code: 'UNVERIFIED_TRANSFER_TYPE' };
  const info = transfer.parsed.info;
  if (info.mint !== expected.mint || info.tokenAmount?.decimals !== 6) {
    return { ok: false, code: 'WRONG_MINT' };
  }
  if (info.tokenAmount.amount !== expected.amountUnits) return { ok: false, code: 'WRONG_AMOUNT' };
  if (info.authority !== expected.buyerWallet) return { ok: false, code: 'WRONG_AUTHORITY' };

  const sourceIndex = tx.transaction.message.accountKeys.findIndex((_: any, index: number) => accountAddress(tx, index) === info.source);
  const destinationIndex = tx.transaction.message.accountKeys.findIndex((_: any, index: number) => accountAddress(tx, index) === info.destination);
  if (sourceIndex < 0 || destinationIndex < 0) return { ok: false, code: 'MISSING_TOKEN_ACCOUNT' };

  const buyerBefore = tokenBalance(tx.meta, 'before', sourceIndex, expected.mint, expected.buyerWallet);
  const buyerAfter = tokenBalance(tx.meta, 'after', sourceIndex, expected.mint, expected.buyerWallet);
  const sellerAfter = tokenBalance(tx.meta, 'after', destinationIndex, expected.mint, expected.sellerWallet);
  const sellerBefore = tokenBalance(tx.meta, 'before', destinationIndex, expected.mint, expected.sellerWallet);
  if (!buyerBefore || !buyerAfter || !sellerAfter) return { ok: false, code: 'WRONG_TOKEN_OWNERS' };

  const amount = BigInt(expected.amountUnits);
  const buyerDelta = BigInt(buyerBefore.uiTokenAmount.amount) - BigInt(buyerAfter.uiTokenAmount.amount);
  const sellerDelta = BigInt(sellerAfter.uiTokenAmount.amount) - BigInt(sellerBefore?.uiTokenAmount.amount ?? '0');
  if (buyerDelta !== amount || sellerDelta !== amount) return { ok: false, code: 'WRONG_BALANCE_DELTA' };

  return {
    ok: true,
    slot: tx.slot,
    buyerWallet: expected.buyerWallet,
    sellerWallet: expected.sellerWallet,
    amountUnits: expected.amountUnits,
    mint: expected.mint,
    sourceTokenAccount: info.source,
    destinationTokenAccount: info.destination,
  };
}
