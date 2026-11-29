import assert from 'node:assert/strict';
import test from 'node:test';
import { formatUsdc, outstanding, parseUsdc, remainingByCharge } from '../src/money.ts';

test('USDC amounts preserve six decimal places without floating point rounding', () => {
  assert.equal(parseUsdc('0.000001'), '1');
  assert.equal(parseUsdc('0.25'), '250000');
  assert.equal(parseUsdc('1.0000001'), null);
  assert.equal(parseUsdc('0'), null);
  assert.equal(formatUsdc('750000'), '$0.75');
  assert.equal(formatUsdc('500000'), '$0.50');
});

test('partial repayments cover oldest accepted work before newer due amounts', () => {
  const charges = [
    { id: 'b', status: 'accepted', amount_units: '2000000', created_at: '2026-11-02' },
    { id: 'a', status: 'accepted', amount_units: '1000000', created_at: '2026-11-01' },
    { id: 'c', status: 'proposed', amount_units: '9000000', created_at: '2026-11-03' },
  ];
  const remaining = remainingByCharge(charges, [{ amount_units: '1500000' }]);
  assert.equal(outstanding(charges, [{ amount_units: '1500000' }]), 1500000n);
  assert.equal(remaining.get('a'), 0n);
  assert.equal(remaining.get('b'), 1500000n);
  assert.equal(remaining.has('c'), false);
});

test('only accepted charges add to the balance and verified payments reduce it', () => {
  const charges = [
    { status: 'accepted', amount_units: '1000000' },
    { status: 'proposed', amount_units: '400000' },
    { status: 'disputed', amount_units: '800000' },
  ];
  assert.equal(outstanding(charges, [{ amount_units: '250000' }]), 750000n);
});
