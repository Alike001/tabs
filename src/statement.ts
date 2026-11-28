import { formatUsdc, outstanding } from './money.ts';

type ChargeRow = { description: string; amount_units: string | number; status: string; created_at: string; due_date?: string | null };
type PaymentRow = { amount_units: string | number; signature: string; created_at: string };

function csvText(value: string): string {
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function csvRow(values: string[]): string {
  return values.map(csvText).join(',');
}

export function statementCsv(tab: { title: string; seller_wallet: string; buyer_wallet: string | null }, charges: ChargeRow[], payments: PaymentRow[]): string {
  const events = [
    ...charges.map((charge) => ({
      at: charge.created_at,
      type: 'Charge',
      description: charge.description,
      status: charge.status,
      dueDate: charge.due_date ?? '',
      amount: formatUsdc(charge.amount_units),
      signature: '',
    })),
    ...payments.map((payment) => ({
      at: payment.created_at,
      type: 'USDC repayment',
      description: 'Verified Solana payment',
      status: 'verified',
      dueDate: '',
      amount: formatUsdc(-BigInt(payment.amount_units)),
      signature: payment.signature,
    })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  return [
    csvRow(['Tabs statement', tab.title]),
    csvRow(['Seller wallet', tab.seller_wallet]),
    csvRow(['Buyer wallet', tab.buyer_wallet ?? 'Not joined']),
    csvRow(['Agreed balance', formatUsdc(outstanding(charges, payments))]),
    csvRow(['Note', 'Only accepted charges count. This is an editable snapshot, not an independently verified backup.']),
    '',
    csvRow(['Date (UTC)', 'Type', 'Description', 'Status', 'Due date', 'Amount', 'Solana signature']),
    ...events.map((event) => csvRow([event.at, event.type, event.description, event.status, event.dueDate, event.amount, event.signature])),
    '',
  ].join('\r\n');
}
