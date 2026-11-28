import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const shared = readFileSync(resolve(root, 'supabase/functions/_shared/payment-verifier.ts'), 'utf8')
  .replace(/^export /gm, '');
const edge = readFileSync(resolve(root, 'supabase/functions/tabs-payments/index.ts'), 'utf8');
const marker = "import { DEVNET_USDC_MINT, verifyPaymentTransaction } from '../_shared/payment-verifier.ts';";
if (!edge.includes(marker)) throw new Error('Shared verifier import changed; update the dashboard bundle script.');
const output = edge.replace(marker, shared.trim());
const destination = resolve(root, 'deploy/tabs-payments-dashboard.ts');
mkdirSync(dirname(destination), { recursive: true });
writeFileSync(destination, `// Generated from the checked-in Edge Function and shared verifier.\n// Paste the entire file into the Supabase Dashboard function editor.\n${output}`);
console.log(destination);
