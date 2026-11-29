import assert from 'node:assert/strict';
import test from 'node:test';
import { statementCsv } from '../src/statement.ts';

test('statement preserves charge decisions and one verified repayment without running untrusted spreadsheet formulas', () => {
  const csv = statementCsv(
    { title: 'Editing, November', seller_wallet: 'sellerAddress', buyer_wallet: 'buyerAddress' },
    [
      { description: '=IMPORTXML("private")', amount_units: '1000000', status: 'accepted', due_date: '2026-12-01', created_at: '2026-11-28T11:00:00Z' },
      { description: 'Extra work', amount_units: '400000', status: 'disputed', created_at: '2026-11-28T11:01:00Z' },
    ],
    [{ amount_units: '250000', signature: 'receiptSignature', created_at: '2026-11-28T11:02:00Z' }],
  );
  assert.match(csv, /"Agreed balance","\$0\.75"/);
  assert.match(csv, /"'=IMPORTXML\(""private""\)"/);
  assert.match(csv, /"Extra work","disputed","","\$0\.40"/);
  assert.match(csv, /"accepted","2026-12-01","\$1\.00"/);
  assert.match(csv, /"USDC repayment","Verified Solana payment","verified","","'-\$0\.25","receiptSignature"/);
});
