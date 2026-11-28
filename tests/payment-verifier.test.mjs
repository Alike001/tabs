import assert from 'node:assert/strict';
import test from 'node:test';
import { DEVNET_USDC_MINT, verifyPaymentTransaction } from '../supabase/functions/_shared/payment-verifier.ts';

const buyer = '4C2GznkXgEp2EhcXkPyBQh9feYvAkCcN2bWDrGjbkwvR';
const seller = '8qPphiCcDMv5W8UgYssfqFNbYpKyUHhUtNj1XqvDJTJh';
const source = 'GhVfyTgi5GnNrSUCVY4PPWkLGC52J1cS8vSN3tDd9Eqb';
const destination = 'GtyhATxf8H6PnyAAtjE6dhpjN28k7YYFns5Je5BCQEzi';
const tokenProgram = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const expected = { buyerWallet: buyer, sellerWallet: seller, mint: DEVNET_USDC_MINT, amountUnits: '10000', startSlot: 99 };

function key(value, signer = false) { return { pubkey: { toBase58: () => value }, signer }; }
function balance(accountIndex, owner, amount) {
  return { accountIndex, owner, mint: DEVNET_USDC_MINT, programId: tokenProgram, uiTokenAmount: { amount, decimals: 6 } };
}
function transaction() {
  return {
    slot: 100,
    meta: {
      err: null,
      preTokenBalances: [balance(1, buyer, '4000000')],
      postTokenBalances: [balance(1, buyer, '3990000'), balance(2, seller, '10000')],
      innerInstructions: [],
    },
    transaction: {
      message: {
        accountKeys: [key(buyer, true), key(source), key(destination)],
        instructions: [{
          program: 'spl-token',
          parsed: { type: 'transferChecked', info: {
            authority: buyer, source, destination, mint: DEVNET_USDC_MINT,
            tokenAmount: { amount: '10000', decimals: 6 },
          } },
        }],
      },
    },
  };
}

test('a single exact buyer-to-seller USDC transfer matches', () => {
  assert.equal(verifyPaymentTransaction(transaction(), expected).ok, true);
});

test('wrong recipient, buyer, amount, mint, or pre-intent slot never credits', () => {
  const cases = [
    [{ ...expected, sellerWallet: buyer }, 'WRONG_TOKEN_OWNERS'],
    [{ ...expected, buyerWallet: seller }, 'BUYER_DID_NOT_SIGN'],
    [{ ...expected, amountUnits: '9999' }, 'WRONG_AMOUNT'],
    [{ ...expected, mint: seller }, 'WRONG_MINT'],
    [{ ...expected, startSlot: 100 }, 'PRE_INTENT_TRANSFER'],
  ];
  for (const [input, code] of cases) {
    assert.equal(verifyPaymentTransaction(transaction(), input).code, code);
  }
});

test('failed, ambiguous and balance-offset transactions never credit', () => {
  const failed = transaction();
  failed.meta.err = { InstructionError: [0, 'Custom'] };
  assert.equal(verifyPaymentTransaction(failed, expected).code, 'TX_FAILED');

  const ambiguous = transaction();
  ambiguous.transaction.message.instructions.push(ambiguous.transaction.message.instructions[0]);
  assert.equal(verifyPaymentTransaction(ambiguous, expected).code, 'AMBIGUOUS_TRANSFERS');

  const offset = transaction();
  offset.meta.postTokenBalances[1].uiTokenAmount.amount = '0';
  assert.equal(verifyPaymentTransaction(offset, expected).code, 'WRONG_BALANCE_DELTA');
});
