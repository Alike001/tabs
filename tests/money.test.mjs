import assert from 'node:assert/strict';
import test from 'node:test';
import { formatUsdc, outstanding, parseUsdc } from '../src/money.ts';

test('USDC amounts preserve six decimal places without floating point rounding', () => {
  assert.equal(parseUsdc('0.000001'), '1');
  assert.equal(parseUsdc('0.25'), '250000');
  assert.equal(parseUsdc('1.0000001'), null);
  assert.equal(parseUsdc('0'), null);
  assert.equal(formatUsdc('750000'), '$0.75');
});

test('only accepted charges add to the balance and verified payments reduce it', () => {
  const charges = [
    { status: 'accepted', amount_units: '1000000' },
    { status: 'proposed', amount_units: '400000' },
    { status: 'disputed', amount_units: '800000' },
  ];
  assert.equal(outstanding(charges, [{ amount_units: '250000' }]), 750000n);
});
