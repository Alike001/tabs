// Generated from the checked-in Edge Function and shared verifier.
// Paste the entire file into the Supabase Dashboard function editor.
import { createClient } from 'npm:@supabase/supabase-js@2.117.2';
const DEVNET_USDC_MINT = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

function validWalletAddress(value: unknown): value is string {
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
function verifyPaymentTransaction(tx: any, expected: {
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

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const rpcUrl = Deno.env.get('SOLANA_DEVNET_RPC_URL') ?? 'https://api.devnet.solana.com';
const admin = supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
}) : null;

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function fail(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

async function solanaRpc(method: string, params: unknown[]) {
  const response = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) fail(503, 'Solana Devnet RPC is unavailable. Retry shortly.');
  const body = await response.json();
  if (body.error) fail(503, 'Solana Devnet RPC could not check this transaction.');
  return body.result;
}

function verifiedWallet(user: { identities?: { provider: string; id: string }[] }) {
  const wallets = (user.identities ?? [])
    .filter((identity) => identity.provider === 'web3')
    .map((identity) => /^web3:solana:([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(identity.id)?.[1])
    .filter(Boolean);
  return wallets.length === 1 ? wallets[0] : null;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return respond(405, { error: 'POST required.' });
  try {
    if (!admin) fail(503, 'Payment service is not configured.');
    const jwt = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1];
    if (!jwt) fail(401, 'Sign in to Tabs first.');
    const { data: userResult, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userResult.user) fail(401, 'Your wallet sign-in expired. Sign in again.');
    const wallet = verifiedWallet(userResult.user);
    if (!wallet) fail(403, 'One verified Solana wallet identity is required.');

    const body = await request.json();
    if (!body || typeof body !== 'object') fail(400, 'Invalid request.');

    if (body.action === 'create') {
      if (typeof body.tabId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.tabId)) fail(400, 'Invalid tab ID.');
      if (typeof body.amountUnits !== 'string' || !/^[1-9]\d{0,14}$/.test(body.amountUnits)) fail(400, 'Invalid USDC amount.');
      const { data: tab, error: tabError } = await admin.from('tabs')
        .select('id,buyer_user_id,buyer_wallet,seller_wallet').eq('id', body.tabId).single();
      if (tabError || !tab || tab.buyer_user_id !== userResult.user.id || tab.buyer_wallet !== wallet)
        fail(403, 'Only the verified buyer wallet can open a payment request.');
      const slot = await solanaRpc('getSlot', [{ commitment: 'processed' }]);
      if (!Number.isSafeInteger(slot) || slot <= 0) fail(503, 'Solana RPC returned an invalid slot.');
      const { data: intent, error: intentError } = await admin.rpc('open_payment_intent', {
        p_tab_id: tab.id,
        p_buyer_user_id: userResult.user.id,
        p_amount_units: Number(body.amountUnits),
        p_start_slot: slot,
      });
      if (intentError) fail(409, intentError.message);
      return respond(201, { intent, mint: DEVNET_USDC_MINT, cluster: 'devnet' });
    }

    if (body.action === 'verify') {
      if (typeof body.intentId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.intentId)) fail(400, 'Invalid request ID.');
      if (typeof body.signature !== 'string' || !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(body.signature))
        fail(400, 'Invalid transaction signature.');
      const { data: intent, error: intentError } = await admin.from('tab_payment_intents')
        .select('*').eq('id', body.intentId).single();
      if (intentError || !intent) fail(404, 'Payment request not found.');
      const { data: tab, error: tabError } = await admin.from('tabs')
        .select('seller_user_id').eq('id', intent.tab_id).single();
      if (tabError || !tab || (intent.buyer_user_id !== userResult.user.id && tab.seller_user_id !== userResult.user.id))
        fail(404, 'Payment request not found.');
      if (intent.status === 'verified' && intent.signature === body.signature)
        return respond(200, { status: 'already_verified', signature: body.signature, intentId: intent.id });
      if (intent.status !== 'pending') fail(409, 'Request expired or already used. Review the transfer before paying again.');

      const tx = await solanaRpc('getTransaction', [body.signature, {
        encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0,
      }]);
      if (!tx) return respond(202, { status: 'pending', message: 'Transaction is not finalized. Retry verification; do not pay again.' });
      const result = verifyPaymentTransaction(tx, {
        buyerWallet: intent.buyer_wallet,
        sellerWallet: intent.seller_wallet,
        mint: DEVNET_USDC_MINT,
        amountUnits: String(intent.amount_units),
        startSlot: Number(intent.start_slot),
      });
      if (!result.ok) return respond(422, {
        status: 'review', code: result.code,
        message: 'This transfer does not match the request. The balance was not reduced; review the transaction before paying again.',
      });
      const { data: payment, error: paymentError } = await admin.rpc('apply_verified_payment', {
        p_intent_id: intent.id, p_signature: body.signature, p_slot: result.slot,
      });
      if (paymentError) fail(409, paymentError.message);
      return respond(200, { status: 'verified', payment, signature: body.signature, slot: result.slot });
    }

    return respond(400, { error: 'Unknown action.' });
  } catch (error) {
    const failure = error as Error & { status?: number };
    const status = Number.isInteger(failure?.status) ? failure.status! : 500;
    if (status >= 500) console.error('Tabs payment function error:', failure);
    return respond(status, { error: status >= 500 ? 'Payment check is temporarily unavailable. Retry verification before paying again.' : failure.message });
  }
});
