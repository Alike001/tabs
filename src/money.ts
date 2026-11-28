const UNIT = 1_000_000n;

export function parseUsdc(input: string): string | null {
  const match = /^(0|[1-9]\d{0,8})(?:\.(\d{1,6}))?$/.exec(input.trim());
  if (!match) return null;
  const amount = BigInt(match[1]) * UNIT + BigInt((match[2] ?? '').padEnd(6, '0'));
  return amount > 0n && amount <= 1_000_000_000_000_000n ? amount.toString() : null;
}

export function formatUsdc(units: string | number | bigint): string {
  const value = BigInt(units);
  const sign = value < 0n ? '-' : '';
  const absolute = value < 0n ? -value : value;
  const integer = (absolute / UNIT).toLocaleString('en-US');
  const fraction = (absolute % UNIT).toString().padStart(6, '0').replace(/0+$/, '');
  return `${sign}$${integer}${fraction ? `.${fraction}` : ''}`;
}

export function outstanding(charges: { status: string; amount_units: string | number }[], payments: { amount_units: string | number }[]): bigint {
  return charges.filter((charge) => charge.status === 'accepted').reduce((sum, charge) => sum + BigInt(charge.amount_units), 0n)
    - payments.reduce((sum, payment) => sum + BigInt(payment.amount_units), 0n);
}

export function shortWallet(value: string): string {
  return value ? `${value.slice(0, 5)}…${value.slice(-5)}` : '';
}
