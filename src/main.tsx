import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient, FunctionsHttpError, type Session } from '@supabase/supabase-js';
import { LoginModalTemplate, PollarProvider, usePollar } from '@pollar/react';
import { solanaWalletStandardAdapters, type SolanaWalletStandardAdapter } from '@pollar/solana-wallet-standard-adapter';
import { formatUsdc, outstanding, parseUsdc, remainingByCharge, shortWallet } from './money';
import { statementCsv } from './statement';
import '@pollar/react/styles.css';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const pollarKey = import.meta.env.VITE_POLLAR_API_KEY as string | undefined;
const paymentFunctionName = (import.meta.env.VITE_TABS_PAYMENT_FUNCTION as string | undefined) || 'tabs-payments';
const appPath = import.meta.env.BASE_URL;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const adapters = solanaWalletStandardAdapters({ wallets: ['Phantom', 'Solflare', 'Backpack'], groupLabel: '' });
const devnetUsdcMint = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';
async function availableDevnetUsdc(address: string): Promise<bigint | null> {
  try {
    const response = await fetch('https://api.devnet.solana.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [address, { mint: devnetUsdcMint }, { encoding: 'jsonParsed', commitment: 'confirmed' }] }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const data = await response.json() as { result?: { value?: { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } }[] } };
    if (!Array.isArray(data.result?.value)) return null;
    return data.result.value.reduce((sum, account) => sum + BigInt(account.account.data.parsed.info.tokenAmount.amount), 0n);
  } catch { return null; }
}
const verifiedDemoSignature = '2o3U8WCEdx2hrWW9gDddRq6MyqE2d8qTJxAUQaZL3eXchSK2LDEFL5s6FuTbL7iBhJcy4pictNU2z1jQJ1QmxKhx';
const storySteps = [
  { label: 'Record the work', title: 'Record it while it is fresh.', body: 'The seller writes what was delivered, the amount, and when payment is due. They can do this before inviting the buyer.', amount: '$0.00', line: 'Three edited clips · due Friday', state: 'Needs approval', action: 'Invite the buyer' },
  { label: 'Agree together', title: 'The buyer checks the terms.', body: 'The buyer accepts or disputes the work. Only accepted charges enter the balance both people see.', amount: '$60.00', line: 'Three edited clips · due Friday', state: 'Accepted', action: 'Review the work' },
  { label: 'Pay and prove', title: 'Part payments stay clear.', body: 'The buyer pays with USDC through Pollar. Tabs checks the Solana payment before both people see what is left.', amount: '$35.00', line: 'USDC paid · $25.00', state: 'Payment verified', action: 'Open the receipt' },
] as const;

function dateLabel(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function localDay(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

if (location.hostname === '127.0.0.1') {
  const url = new URL(location.href);
  url.hostname = 'localhost';
  location.replace(url.href);
}

type Tab = {
  id: string; title: string; seller_user_id: string; seller_wallet: string;
  buyer_user_id: string | null; buyer_wallet: string | null; invite_token: string | null;
  created_at: string;
};
type Charge = { id: string; tab_id: string; description: string; amount_units: number | string; due_date: string | null; status: 'proposed' | 'accepted' | 'disputed'; created_at: string };
type Payment = { id: string; tab_id: string; intent_id: string; signature: string; amount_units: number | string; slot: number; created_at: string };
type Intent = { id: string; tab_id: string; buyer_wallet: string; seller_wallet: string; amount_units: number | string; status: 'pending' | 'expired' | 'verified'; signature: string | null; expires_at: string };

function walletFromUser(user: { identities?: { provider: string; id: string }[] } | null): string {
  const wallets = (user?.identities ?? []).filter((identity) => identity.provider === 'web3')
    .map((identity) => /^web3:solana:([1-9A-HJ-NP-Za-km-z]{32,44})$/.exec(identity.id)?.[1])
    .filter((value): value is string => Boolean(value));
  return wallets.length === 1 ? wallets[0] : '';
}

async function paymentFunction(body: Record<string, unknown>) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase.functions.invoke(paymentFunctionName, { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const detail = await error.context.json().catch(() => null);
      throw new Error(detail?.error ?? detail?.message ?? error.message);
    }
    throw error;
  }
  return data;
}

function PollarWalletLogin({ onClose, onAuthenticated }: { onClose: () => void; onAuthenticated: () => void }) {
  const { getClient, login, styles, configStatus } = usePollar();
  const [authState, setAuthState] = useState(() => getClient().getAuthState());
  useEffect(() => getClient().onAuthStateChange((next) => {
    setAuthState(next);
    if (next.step === 'authenticated') onAuthenticated();
  }), [getClient, onAuthenticated]);
  const walletAdapters = getClient().listWalletAdapters().filter((adapter) => adapter.chain === 'SOLANA');
  function close() { getClient().cancelLogin(); onClose(); }
  return <div className="pollar-overlay" onClick={close}>
    {configStatus !== 'ready' ? <div className="wallet-login-fallback" onClick={(event) => event.stopPropagation()}><strong>Opening Pollar…</strong><button type="button" onClick={close}>Close</button></div>
      : walletAdapters.length === 0 ? <div className="wallet-login-fallback" onClick={(event) => event.stopPropagation()}><strong>Connect a Solana wallet</strong><p>Install Phantom, Solflare, or Backpack in this browser, then refresh Tabs. Set the wallet to Devnet to test payments.</p><button type="button" onClick={close}>Close</button></div>
        : <><LoginModalTemplate theme={styles.theme ?? 'light'} accentColor={styles.accentColor ?? '#145a60'} logoUrl={styles.logoUrl ?? null} emailEnabled={false} embeddedWallets providers={{ google: false, discord: false, x: false, github: false, apple: false }} walletAdapters={walletAdapters} appName="Tabs" authState={authState} onWalletConnect={(provider) => login({ provider })} onBack={() => getClient().cancelLogin()} onCancel={close} onRetry={() => getClient().cancelLogin()} /><p className="wallet-login-note" onClick={(event) => event.stopPropagation()}>First time? Your wallet may ask twice: once to connect payments, once to open your private records.</p></>}
  </div>;
}

function TabsApp() {
  const { isAuthenticated, verified, wallets, network, configStatus, appConfig, getClient, sendPayment } = usePollar();
  const [session, setSession] = useState<Session | null>(null);
  const [wallet, setWallet] = useState('');
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [page, setPage] = useState<'home' | 'clients' | 'account'>('home');
  const [clientFilter, setClientFilter] = useState<'all' | 'owing' | 'overdue' | 'soon' | 'review'>('all');
  const [recordPickerOpen, setRecordPickerOpen] = useState(false);
  const [overviewCharges, setOverviewCharges] = useState<Charge[]>([]);
  const [overviewPayments, setOverviewPayments] = useState<Payment[]>([]);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [intents, setIntents] = useState<Intent[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [chargeAmount, setChargeAmount] = useState('');
  const [chargeDueDate, setChargeDueDate] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [manualSignature, setManualSignature] = useState('');
  const [activeIntent, setActiveIntent] = useState<Intent | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [storyStep, setStoryStep] = useState(0);
  const [showPollarLogin, setShowPollarLogin] = useState(false);
  const [showCreateTab, setShowCreateTab] = useState(false);
  const signInRequested = useRef(false);
  const focusRecordOnOpen = useRef(false);
  const pollarWallet = wallets.find((item) => item.chain === 'SOLANA')?.address ?? '';
  const walletMatched = Boolean(wallet && pollarWallet && wallet === pollarWallet);
  const pollarReady = network === 'testnet' && configStatus === 'ready' && appConfig.application.chains.includes('SOLANA');
  const selected = tabs.find((tab) => tab.id === selectedId) ?? null;
  const isSeller = Boolean(selected && session && selected.seller_user_id === session.user.id);
  const isBuyer = Boolean(selected && session && selected.buyer_user_id === session.user.id);
  const agreed = outstanding(charges, payments);
  const acceptedTotal = charges.filter((charge) => charge.status === 'accepted').reduce((sum, charge) => sum + BigInt(charge.amount_units), 0n);
  const paidTotal = payments.reduce((sum, payment) => sum + BigInt(payment.amount_units), 0n);
  const remainingCharges = useMemo(() => remainingByCharge(charges, payments), [charges, payments]);
  const unpaidCharges = charges.filter((charge) => charge.status === 'accepted' && (remainingCharges.get(charge.id) ?? 0n) > 0n)
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
  const enteredPayment = parseUsdc(payAmount);
  const paymentAfter = enteredPayment && BigInt(enteredPayment) <= agreed ? agreed - BigInt(enteredPayment) : null;
  const paymentInputError = payAmount.trim() ? !enteredPayment ? 'Enter a valid amount with up to six decimal places.'
    : BigInt(enteredPayment) > agreed ? 'This is more than the balance left to pay.' : '' : '';
  const today = localDay(new Date());
  const nextWeek = localDay(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
  const overdue = charges.filter((charge) => charge.due_date && charge.due_date < today && (remainingCharges.get(charge.id) ?? 0n) > 0n);
  const overdueAmount = overdue.reduce((sum, charge) => sum + (remainingCharges.get(charge.id) ?? 0n), 0n);
  const dueSoon = charges.filter((charge) => charge.due_date && charge.due_date >= today && charge.due_date <= nextWeek && (remainingCharges.get(charge.id) ?? 0n) > 0n);
  const dueSoonAmount = dueSoon.reduce((sum, charge) => sum + (remainingCharges.get(charge.id) ?? 0n), 0n);
  const inviteToken = new URL(location.href).searchParams.get('invite');
  const currentActive = activeIntent ? intents.find((intent) => intent.id === activeIntent.id) ?? activeIntent : null;
  const isOpenIntent = (intent: Intent) => intent.status === 'pending' && Date.parse(intent.expires_at) > Date.now();
  const pendingIntent = currentActive && isOpenIntent(currentActive) ? currentActive : intents.find(isOpenIntent) ?? null;
  const savedSignature = pendingIntent ? localStorage.getItem(`tabs:payment:${pendingIntent.id}`) : null;

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false); });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!signInRequested.current || loading || session || !isAuthenticated || !verified || !pollarWallet) return;
    signInRequested.current = false;
    void run(completeSignIn);
  }, [loading, session, isAuthenticated, verified, pollarWallet]);

  const loadTabs = useCallback(async () => {
    if (!supabase || !session) return;
    const { data, error } = await supabase.from('tabs').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    const visibleTabs = (data ?? []) as Tab[];
    setTabs(visibleTabs);
    const linkedTab = new URL(location.href).searchParams.get('tab');
    setSelectedId((current) => current && data?.some((tab) => tab.id === current) ? current
      : linkedTab && data?.some((tab) => tab.id === linkedTab) ? linkedTab : data?.[0]?.id ?? '');
    if (linkedTab && visibleTabs.some((tab) => tab.id === linkedTab)) setPage('account');
    if (visibleTabs.length === 0) { setOverviewCharges([]); setOverviewPayments([]); return; }
    const ids = visibleTabs.map((tab) => tab.id);
    const [chargeResult, paymentResult] = await Promise.all([
      supabase.from('tab_charges').select('*').in('tab_id', ids).order('created_at'),
      supabase.from('tab_payments').select('*').in('tab_id', ids).order('created_at'),
    ]);
    const overviewError = chargeResult.error ?? paymentResult.error;
    if (overviewError) throw overviewError;
    setOverviewCharges((chargeResult.data ?? []) as Charge[]);
    setOverviewPayments((paymentResult.data ?? []) as Payment[]);
  }, [session]);

  const loadDetails = useCallback(async (tabId: string) => {
    if (!supabase || !session || !tabId) return;
    const [chargeResult, paymentResult, intentResult] = await Promise.all([
      supabase.from('tab_charges').select('*').eq('tab_id', tabId).order('created_at'),
      supabase.from('tab_payments').select('*').eq('tab_id', tabId).order('created_at'),
      supabase.from('tab_payment_intents').select('*').eq('tab_id', tabId).order('created_at', { ascending: false }),
    ]);
    const error = chargeResult.error ?? paymentResult.error ?? intentResult.error;
    if (error) throw error;
    setCharges((chargeResult.data ?? []) as Charge[]);
    setPayments((paymentResult.data ?? []) as Payment[]);
    setIntents((intentResult.data ?? []) as Intent[]);
  }, [session]);

  useEffect(() => {
    if (!supabase || !session) { setWallet(''); setTabs([]); setSelectedId(''); setPage('home'); setCharges([]); setPayments([]); setOverviewCharges([]); setOverviewPayments([]); return; }
    void supabase.auth.getUser().then(({ data, error }) => {
      if (error) setNotice(`Wallet identity check: ${error.message}`);
      setWallet(walletFromUser(data.user));
    });
    void loadTabs().catch((error) => setNotice(`Could not load tabs: ${error.message}`));
  }, [session, loadTabs]);

  useEffect(() => {
    if (!selectedId || !session) { setCharges([]); setPayments([]); setIntents([]); return; }
    void loadDetails(selectedId).catch((error) => setNotice(`Could not load this tab: ${error.message}`));
    const timer = window.setInterval(() => {
      void loadDetails(selectedId).catch(() => {});
      void loadTabs().catch(() => {});
    }, 7000);
    return () => window.clearInterval(timer);
  }, [selectedId, session, loadDetails, loadTabs]);

  useEffect(() => {
    if (page !== 'account' || !selected || !focusRecordOnOpen.current) return;
    focusRecordOnOpen.current = false;
    requestAnimationFrame(() => {
      document.getElementById('actions')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      document.getElementById('charge-description')?.focus({ preventScroll: true });
    });
  }, [page, selected]);

  async function run(action: () => Promise<void>) {
    setBusy(true); setNotice('');
    try { await action(); }
    catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function completeSignIn() {
    if (!supabase || !pollarWallet || !verified) throw new Error('Connect a Solana wallet through Pollar first.');
    const client = getClient();
    const walletType = client.getWalletType();
    const adapter = walletType ? client.getWalletAdapter(walletType) as SolanaWalletStandardAdapter | undefined : undefined;
    if (!adapter || adapter.chain !== 'SOLANA') throw new Error('Choose a Solana wallet such as Phantom in Pollar. Social sign-in is not yet available for shared tabs.');
    const address = await adapter.getPublicKey();
    if (!address || address !== pollarWallet) throw new Error('The connected wallet changed. Reconnect it before opening Tabs.');
    const walletForSignIn = {
      signIn: async (input: Parameters<SolanaWalletStandardAdapter['signIn']>[0]) => {
        const signed = await adapter.signIn(input);
        if (signed.account.address !== address) throw new Error('The signing wallet changed. Reconnect it before opening Tabs.');
        return {
          account: { ...signed.account, chains: ['solana:devnet'] as const, features: ['solana:signIn'] as const },
          signedMessage: signed.signedMessage,
          signature: signed.signature,
        };
      },
    };
    const { error } = await supabase.auth.signInWithWeb3({
      chain: 'solana', wallet: walletForSignIn,
      statement: 'Sign in to Tabs to share and settle an agreed USDC balance.',
    });
    if (error) throw error;
    setNotice('Your wallet is ready. Opening your private tabs.');
  }

  async function signIn() {
    if (!isAuthenticated) {
      signInRequested.current = true;
      setShowPollarLogin(true);
      return;
    }
    signInRequested.current = false;
    await run(completeSignIn);
  }

  async function signOut() {
    await run(async () => {
      setShowPollarLogin(false);
      signInRequested.current = false;
      await getClient().logout();
      const { error } = await supabase!.auth.signOut();
      if (error) throw error;
    });
  }

  function openHome() {
    history.replaceState(null, '', appPath);
    setPage('home');
    setShowCreateTab(false);
    setRecordPickerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openClients() {
    history.replaceState(null, '', appPath);
    setPage('clients');
    setShowCreateTab(false);
    setRecordPickerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openAccount(tabId: string) {
    history.replaceState(null, '', `${appPath}?tab=${tabId}`);
    setSelectedId(tabId);
    setPage('account');
    setShowCreateTab(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function recordWork(tabId: string) {
    setRecordPickerOpen(false);
    focusRecordOnOpen.current = true;
    openAccount(tabId);
  }

  function startRecord() {
    if (!homeIsSeller) { openClients(); return; }
    if (sellerRows.length === 0) {
      setShowCreateTab(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (sellerRows.length === 1) { recordWork(sellerRows[0].tab.id); return; }
    setRecordPickerOpen((open) => !open);
  }

  async function createTab(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const { data, error } = await supabase!.rpc('create_tab', { p_title: title.trim() });
      if (error) throw error;
      setTitle('');
      setShowCreateTab(false);
      await loadTabs();
      recordWork(data.id);
      setNotice('Client account created. Record the first job, then invite your buyer.');
    });
  }

  async function joinTab() {
    if (!inviteToken) return;
    await run(async () => {
      const { data, error } = await supabase!.rpc('join_tab', { p_invite_token: inviteToken });
      if (error) throw error;
      history.replaceState(null, '', `${appPath}?tab=${data.id}`);
      await loadTabs();
      openAccount(data.id);
      setNotice('You joined this tab. Charges still need your approval.');
    });
  }

  async function shareInvite(tab: Tab) {
    if (!tab.invite_token) return;
    const url = `${location.origin}${appPath}?invite=${tab.invite_token}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `Join my ${tab.title} tab`, text: 'Review charges and USDC repayments together on Tabs.', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNotice('Invitation link copied. Send it to your buyer.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice('Could not share the invitation. Copy the link shown here instead.');
    }
  }

  async function shareReminder() {
    if (!selected || !selected.buyer_user_id || agreed <= 0n) return;
    const url = `${location.origin}${appPath}?tab=${selected.id}`;
    const text = `A quick reminder: ${formatUsdc(agreed)} is still outstanding for ${selected.title}. You can review the agreed work and pay securely here: ${url}`;
    try {
      if (navigator.share) await navigator.share({ title: `${selected.title} · Tabs`, text, url });
      else { await navigator.clipboard.writeText(text); setNotice('Reminder copied. Share it with your buyer when you are ready.'); }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice('Could not share the reminder. Try again from a secure browser.');
    }
  }

  async function proposeCharge(event: React.FormEvent) {
    event.preventDefault();
    const amount = parseUsdc(chargeAmount);
    if (!amount) { setNotice('Enter a positive USDC amount with up to six decimal places.'); return; }
    await run(async () => {
      const { error } = await supabase!.rpc('propose_charge_v2', {
        p_tab_id: selected!.id, p_description: description.trim(), p_amount_units: Number(amount), p_due_date: chargeDueDate || null,
      });
      if (error) throw error;
      setDescription(''); setChargeAmount(''); setChargeDueDate('');
      await loadDetails(selected!.id);
      await loadTabs();
      setNotice(selected!.buyer_user_id ? 'Work sent for buyer approval. It is not owed yet.' : 'Work saved. Share the invitation so your buyer can review it.');
    });
  }

  async function respond(charge: Charge, accept: boolean) {
    await run(async () => {
      const { error } = await supabase!.rpc('respond_charge', { p_charge_id: charge.id, p_accept: accept });
      if (error) throw error;
      await loadDetails(selected!.id);
      await loadTabs();
      setNotice(accept ? 'Charge accepted into the shared balance.' : 'Charge disputed and kept out of the balance.');
    });
  }

  async function openPayment(event: React.FormEvent) {
    event.preventDefault();
    const amount = parseUsdc(payAmount);
    if (!amount || BigInt(amount) > agreed) { setNotice('Choose an amount above zero and no more than the agreed balance.'); return; }
    if (!walletMatched || !pollarReady) { setNotice('Connect the same Devnet wallet through Pollar before paying.'); return; }
    await run(async () => {
      const result = await paymentFunction({ action: 'create', tabId: selected!.id, amountUnits: amount });
      setActiveIntent(result.intent as Intent);
      setManualSignature('');
      setNotice('Request opened. Review the destination and amount before approving in your wallet.');
      await loadDetails(selected!.id);
    });
  }

  async function verify(intent: Intent, signature: string) {
    const result = await paymentFunction({ action: 'verify', intentId: intent.id, signature });
    if (result.status === 'verified' || result.status === 'already_verified') {
      setActiveIntent(null); setManualSignature(''); setPayAmount('');
      await loadDetails(intent.tab_id);
      await loadTabs();
      setNotice('Payment verified on Solana. Both sides now see the updated balance.');
    } else {
      setNotice(result.message ?? 'Verification is pending. Retry this signature; do not pay again.');
    }
  }

  async function send() {
    if (!pendingIntent || !walletMatched || !pollarReady) return;
    if (savedSignature) { setNotice('This request already has a submitted transaction. Retry verification instead of sending again.'); return; }
    await run(async () => {
      const available = await availableDevnetUsdc(pollarWallet);
      if (available !== null && available < BigInt(pendingIntent.amount_units)) {
        throw new Error(`Your wallet has ${formatUsdc(available)} Devnet USDC, but this payment needs ${formatUsdc(pendingIntent.amount_units)}. Use the Devnet USDC faucet linked above, then try again. No payment was sent.`);
      }
      const result = await sendPayment({
        chain: 'SOLANA', destination: pendingIntent.seller_wallet,
        amount: String(pendingIntent.amount_units), mint: devnetUsdcMint,
      });
      if (result.status === 'cosign_pending') throw new Error('A co-signature is pending. Review Pollar before trying again.');
      if (result.status === 'error') {
        const reason = result.details || result.message || result.code || 'The transfer could not be submitted';
        if (result.hash) {
          setManualSignature(result.hash);
          localStorage.setItem(`tabs:payment:${pendingIntent.id}`, result.hash);
          throw new Error(`Payment status needs checking: ${reason}. Recheck this payment before trying again.`);
        }
        throw new Error(`Payment could not be sent: ${reason}. Your Tabs balance is unchanged.`);
      }
      setManualSignature(result.hash);
      localStorage.setItem(`tabs:payment:${pendingIntent.id}`, result.hash);
      await verify(pendingIntent, result.hash);
    });
  }

  async function retryVerification(event: React.FormEvent) {
    event.preventDefault();
    if (!pendingIntent) return;
    const signature = manualSignature.trim() || localStorage.getItem(`tabs:payment:${pendingIntent.id}`) || '';
    if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)) { setNotice('Paste a valid Solana transaction signature.'); return; }
    await run(async () => verify(pendingIntent, signature));
  }

  async function recheckReceipt(payment: Payment) {
    await run(async () => {
      const result = await paymentFunction({ action: 'verify', intentId: payment.intent_id, signature: payment.signature });
      if (result.status !== 'already_verified' && result.status !== 'verified') throw new Error('Receipt could not be rechecked yet.');
      await loadDetails(payment.tab_id);
      setNotice('This Solana receipt was already counted once. The balance is unchanged.');
    });
  }

  function downloadStatement() {
    if (!selected) return;
    const csv = statementCsv(selected, charges, payments);
    const blobUrl = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    const name = selected.title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tab';
    link.href = blobUrl;
    link.download = `tabs-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    setNotice('Statement downloaded. It is an editable snapshot; use Solana links to inspect payment receipts.');
  }

  const activity = useMemo(() => [
    ...charges.map((charge) => ({ kind: 'charge' as const, at: charge.created_at, charge })),
    ...payments.map((payment) => ({ kind: 'payment' as const, at: payment.created_at, payment })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), [charges, payments]);
  const accountRows = useMemo(() => tabs.map((tab) => {
    const accountCharges = overviewCharges.filter((charge) => charge.tab_id === tab.id);
    const accountPayments = overviewPayments.filter((payment) => payment.tab_id === tab.id);
    const remaining = remainingByCharge(accountCharges, accountPayments);
    const acceptedUnpaid = accountCharges.filter((charge) => charge.status === 'accepted' && (remaining.get(charge.id) ?? 0n) > 0n);
    return {
      tab,
      balance: outstanding(accountCharges, accountPayments),
      pending: accountCharges.filter((charge) => charge.status === 'proposed').length,
      overdue: acceptedUnpaid.filter((charge) => charge.due_date && charge.due_date < today)
        .reduce((sum, charge) => sum + (remaining.get(charge.id) ?? 0n), 0n),
      dueSoon: acceptedUnpaid.filter((charge) => charge.due_date && charge.due_date >= today && charge.due_date <= nextWeek)
        .reduce((sum, charge) => sum + (remaining.get(charge.id) ?? 0n), 0n),
      paid: accountPayments.reduce((sum, payment) => sum + BigInt(payment.amount_units), 0n),
    };
  }), [tabs, overviewCharges, overviewPayments, today, nextWeek]);
  const byAttention = (a: typeof accountRows[number], b: typeof accountRows[number]) => {
    const aUrgent = a.overdue > 0n ? 2 : a.pending > 0 ? 1 : 0;
    const bUrgent = b.overdue > 0n ? 2 : b.pending > 0 ? 1 : 0;
    return bUrgent - aUrgent || Number(a.balance < b.balance) - Number(a.balance > b.balance) || a.tab.title.localeCompare(b.tab.title);
  };
  const sellerRows = accountRows.filter((row) => row.tab.seller_user_id === session?.user.id).sort(byAttention);
  const buyerRows = accountRows.filter((row) => row.tab.buyer_user_id === session?.user.id).sort(byAttention);
  const homeIsSeller = sellerRows.length > 0 || buyerRows.length === 0;
  const homeRows = homeIsSeller ? sellerRows : buyerRows;
  const otherRows = homeIsSeller ? buyerRows : [];
  const homeBalance = homeRows.reduce((sum, row) => sum + row.balance, 0n);
  const homeOverdue = homeRows.reduce((sum, row) => sum + row.overdue, 0n);
  const homeDueSoon = homeRows.reduce((sum, row) => sum + row.dueSoon, 0n);
  const homePending = homeRows.reduce((sum, row) => sum + row.pending, 0);
  const homePaid = homeRows.reduce((sum, row) => sum + row.paid, 0n);
  const filteredRows = homeRows.filter((row) => clientFilter === 'all' || clientFilter === 'owing' && row.balance > 0n
    || clientFilter === 'overdue' && row.overdue > 0n || clientFilter === 'soon' && row.dueSoon > 0n
    || clientFilter === 'review' && row.pending > 0);
  const proposedCount = charges.filter((charge) => charge.status === 'proposed').length;
  const nextAction = !selected ? 'Start a tab for a repeat client, or open an invitation you received.'
    : isSeller && !selected.buyer_user_id && proposedCount > 0 ? 'Your work is saved. Invite your buyer to review it.'
    : isSeller && !selected.buyer_user_id ? 'Record the first piece of work, then invite your buyer.'
    : isSeller && proposedCount > 0 ? 'Your buyer has a charge to review. You will both see their decision here.'
    : isSeller && overdue.length > 0 ? `${formatUsdc(overdueAmount)} is overdue. You can send your buyer a reminder.`
    : isSeller && dueSoon.length > 0 ? `${formatUsdc(dueSoonAmount)} is due soon. You can share the agreed account with your buyer.`
    : isSeller && agreed > 0n ? `${formatUsdc(agreed)} is agreed and unpaid. Share the account when you want to follow up.`
    : isSeller ? 'Record the next piece of work or check what is due.'
    : proposedCount > 0 ? 'Review the proposed charge below. Accept it or dispute it before paying.'
    : agreed > 0n ? 'You can pay part or all of the agreed balance in Devnet USDC.'
    : 'Your seller can propose work here. Nothing is owed until you accept it.';
  const nextActionLink = isBuyer && proposedCount > 0 ? '#activity'
    : isSeller && !selected?.buyer_user_id && proposedCount > 0 ? '#invite-buyer'
    : isSeller && proposedCount > 0 ? '#activity'
    : isSeller && agreed > 0n ? '#follow-up'
    : isBuyer ? agreed <= 0n ? '#activity' : '#payment' : '#actions';
  const nextActionLabel = isBuyer && proposedCount > 0 ? 'Review the work'
    : isBuyer ? agreed > 0n ? 'Go to payment' : 'View work history'
    : isSeller && !selected?.buyer_user_id && proposedCount > 0 ? 'Invite your buyer'
    : isSeller && proposedCount > 0 ? 'See the work'
    : isSeller && agreed > 0n ? 'Share reminder' : 'Record work';

  if (loading) return <main className="loading-screen">Opening Tabs…</main>;
  if (!session) return <div className="site">
    <nav className="nav"><a className="brand" href={appPath}>tabs<span>.</span></a><div className="nav-right"><div className="landing-nav-links"><a href="#how-it-works">How it works</a><a href="#live-proof">Live proof</a></div><span className="network-pill">Solana Devnet</span></div></nav>
    <main className="landing">
      <div className="hero-copy"><p className="eyebrow">For repeat work and part payments</p>
        <h1>Know what’s owed. Know what’s due.</h1>
        <p className="hero-sub">When work and payments live in different chats, it is hard to know what a client still owes. Record each job, let your buyer approve it, then watch verified USDC payments reduce the shared balance.</p>
        <div className="hero-actions"><button className="primary large" onClick={() => void signIn()} disabled={busy}>{isAuthenticated ? 'Finish opening Tabs' : inviteToken ? 'Open invitation' : 'Start a tab'} <span aria-hidden>↗</span></button><a className="outline large" href="#how-it-works">See how it works</a></div>
        <p className="fine-print">Live on Solana Devnet. Connect a Solana wallet through Pollar to try it; no mainnet funds. <a href="#try-it">Test setup ↗</a></p>
      </div>
      <div className="hero-art">
        <img src={`${appPath}shared-tab-illustration.svg`} alt="Illustration of a seller and buyer seeing the same $35 balance after a verified $25 USDC repayment" />
        <div className="hero-art-caption"><span className="caption-dot" /> One shared balance · illustrative example</div>
      </div>
    </main>
    <section id="live-proof" className="live-proof"><div><span className="eyebrow">TESTED WITH REAL DEVNET USDC</span><strong>$1.00 agreed → $0.25 repaid → $0.75 left</strong><p>Two different wallets saw the same balance. Rechecking the finalized receipt could not count that payment twice.</p></div><a href={`https://explorer.solana.com/tx/${verifiedDemoSignature}?cluster=devnet`} target="_blank" rel="noreferrer">Inspect Solana receipt <span aria-hidden>↗</span></a></section>
    <section id="how-it-works" className="story-section"><div className="story-heading"><p className="eyebrow">ONE RELATIONSHIP. ONE CLEAR ACCOUNT.</p><h2>From work done to money received.</h2><p>Both sides see the same record. Only accepted work becomes an agreed balance.</p></div><div className="story-grid"><div className="story-tabs" role="tablist" aria-label="How Tabs works">{storySteps.map((step, index) => <button key={step.label} id={`story-tab-${index}`} role="tab" aria-selected={storyStep === index} aria-controls="story-panel" tabIndex={storyStep === index ? 0 : -1} className={storyStep === index ? 'active' : ''} onClick={() => setStoryStep(index)} onKeyDown={(event) => { if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return; event.preventDefault(); const next = (index + (event.key === 'ArrowRight' ? 1 : -1) + storySteps.length) % storySteps.length; setStoryStep(next); (event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next])?.focus(); }}><span>0{index + 1}</span><b>{step.label}</b><span aria-hidden>↗</span></button>)}</div><div id="story-panel" role="tabpanel" aria-labelledby={`story-tab-${storyStep}`} className="story-panel" key={storyStep}><div className="story-copy"><span className="eyebrow">ILLUSTRATIVE EXAMPLE · STEP 0{storyStep + 1}</span><h3>{storySteps[storyStep].title}</h3><p>{storySteps[storyStep].body}</p></div><div className="story-ui"><div className="story-ui-top"><span>tabs.</span><span>Shared account</span></div><div className="story-ui-balance"><small>Agreed balance</small><strong>{storySteps[storyStep].amount}</strong></div><div className="story-ui-line"><span className="story-rail-dot" /><span>{storySteps[storyStep].line}</span><em>{storySteps[storyStep].state}</em></div><div className="story-ui-action">{storySteps[storyStep].action} <span aria-hidden>→</span></div></div></div></div></section>
    <section id="try-it" className="try-section"><div className="try-intro"><span className="eyebrow">TRY THE REAL APP</span><h2>Start empty. Test it together.</h2><p>This hackathon build uses Devnet test tokens. The seller can create a tab without funding; the buyer needs test SOL for network fees and test USDC to repay.</p></div><ol><li><span>01</span><div><strong>Use two Solana wallets</strong><p>Set Phantom to Devnet. Sign in as the seller, then open the invitation with a different buyer wallet.</p></div></li><li><span>02</span><div><strong>Fund the buyer with test tokens</strong><p>Get <a href="https://faucet.solana.com/" target="_blank" rel="noreferrer">Devnet SOL ↗</a> and <a href="https://faucet.circle.com/?chain=SOL" target="_blank" rel="noreferrer">Devnet USDC ↗</a>. These have no real-world value.</p></div></li><li><span>03</span><div><strong>Agree, pay, inspect</strong><p>The buyer accepts a charge, reviews the seller address, and approves a Pollar payment. Both views update after Solana verification.</p></div></li></ol></section>
    <section className="landing-close"><div><p className="eyebrow">START WITH A FRESH TAB</p><h2>One balance. Both sides.</h2><p>No preloaded accounts. Record work, invite the other person, and agree on what is owed together.</p><button className="primary large" onClick={() => { window.scrollTo({ top: 0, behavior: 'smooth' }); void signIn(); }} disabled={busy}>Start a tab <span aria-hidden>↗</span></button></div><div className="close-mark" aria-hidden="true"><span>+</span><span>✓</span><span>−</span><strong>=</strong></div></section>
    <footer className="landing-footer"><span className="brand">tabs<span>.</span></span><span>Solana Devnet · Payments through Pollar</span><a href="https://github.com/Alike001/tabs" target="_blank" rel="noreferrer">Open source ↗</a></footer>
    {inviteToken && <p className="invite-note">Invitation ready. Connect a Solana wallet to review the work.</p>}
    {showPollarLogin && <PollarWalletLogin onClose={() => { signInRequested.current = false; setShowPollarLogin(false); }} onAuthenticated={() => setShowPollarLogin(false)} />}
    {notice && <p className="toast" role="status">{notice}</p>}
  </div>;

  return <div className="site workspace">
    <nav className="nav workspace-header"><a className="brand" href={appPath}>tabs<span>.</span></a><div className="workspace-menu" aria-label="Workspace pages"><button type="button" className={page === 'home' ? 'active' : ''} onClick={openHome}>Home</button><button type="button" className={page === 'clients' ? 'active' : ''} onClick={openClients}>Accounts <span>{tabs.length}</span></button>{page === 'account' && selected && <span className="workspace-menu-current">{selected.title}</span>}</div><div className="nav-right"><button className="header-create" type="button" onClick={() => { setShowCreateTab(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>+ New account</button><span className="network-pill">Devnet</span><span className="wallet-label">{shortWallet(wallet)}</span><button className="text-button" onClick={() => void signOut()}>Sign out</button></div></nav>
    <main className="app-shell">
      <div className="content">
        {showCreateTab && <section className="create-account-panel" id="new-account"><div><span className="eyebrow">START A SHARED ACCOUNT</span><h2>Who is the client?</h2><p>Give this client one account. Next, record the work and send an invitation when you are ready.</p></div><form onSubmit={(event) => void createTab(event)}><label htmlFor="tab-title">Client name</label><input id="tab-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. North Star Studio" minLength={2} maxLength={80} required autoFocus /><div><button type="button" className="outline" onClick={() => { setShowCreateTab(false); setTitle(''); }}>Cancel</button><button className="primary" disabled={busy}>Create and record work →</button></div></form></section>}
        {inviteToken && <section className="invite-banner"><div><span className="eyebrow">Buyer invitation</span><h2>Join a shared tab</h2><p>You will see proposed charges before deciding what you owe.</p></div><button className="primary" onClick={() => void joinTab()} disabled={busy}>Join tab</button></section>}
        {page === 'home' && <>
          <header className="home-heading"><div><span className="eyebrow">TODAY · {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span><h1>{homeIsSeller ? 'What clients owe you.' : 'What you still owe.'}</h1><p>{homeIsSeller ? 'See who owes you, what is late, and what to record next.' : 'See the work you agreed to and what is left to pay.'}</p></div></header>
          <section className="home-balance" aria-label="All account balances"><div><span className="eyebrow">{homeIsSeller ? 'OWED TO YOU · AGREED WORK' : 'YOU STILL OWE · AGREED WORK'}</span><strong>{formatUsdc(homeBalance)}</strong><p>Across {homeRows.length} {homeRows.length === 1 ? 'account' : 'accounts'}. Only buyer-approved work counts; verified payments are deducted.</p></div><span className="home-balance-symbol" aria-hidden>↗</span></section>
          <section className="home-record"><div className="home-record-icon" aria-hidden>＋</div><div className="home-record-copy"><strong>{homeIsSeller ? 'Record new work' : 'Review your shared accounts'}</strong><small>{homeIsSeller ? 'Add what you delivered and when it is due.' : 'Accept or dispute new work before paying.'}</small></div><button type="button" onClick={startRecord} aria-expanded={homeIsSeller && sellerRows.length > 1 ? recordPickerOpen : undefined}>{homeIsSeller ? 'Record work' : 'Open accounts'} <span aria-hidden>→</span></button></section>
          {recordPickerOpen && <div className="record-picker" aria-label="Choose a client"><strong>Which client is this for?</strong>{sellerRows.map((row) => <button type="button" key={row.tab.id} onClick={() => recordWork(row.tab.id)}>{row.tab.title}<span aria-hidden>→</span></button>)}</div>}
          <section className="home-metrics" aria-label="What needs attention"><div><span>Past due</span><strong>{formatUsdc(homeOverdue)}</strong><small>Agreed work after its due date</small></div><div><span>Due in 7 days</span><strong>{formatUsdc(homeDueSoon)}</strong><small>Agreed work coming due</small></div><div><span>{homeIsSeller ? 'Waiting on buyers' : 'Waiting for your review'}</span><strong>{homePending}</strong><small>Proposed work outside the balance</small></div><div><span>USDC {homeIsSeller ? 'received' : 'paid'}</span><strong>{formatUsdc(homePaid)}</strong><small>Verified on Solana</small></div></section>
          <section className="home-accounts" id="accounts"><div className="home-section-heading"><div><span className="eyebrow">{homeIsSeller ? 'YOUR CLIENTS' : 'YOUR SELLERS'}</span><h2>{homeIsSeller ? 'Client accounts' : 'Shared accounts'}</h2></div><button type="button" className="home-view-all" onClick={openClients}>See all accounts →</button></div>
            {homeRows.length === 0 ? <div className="home-empty"><div className="home-empty-mark" aria-hidden>＋</div><h3>{homeIsSeller ? 'Record the first job.' : 'No shared accounts yet.'}</h3><p>{homeIsSeller ? 'Create a client account, note the work and price, then invite the buyer to review it.' : 'Open an invitation from a seller to review work and keep payments clear.'}</p>{homeIsSeller && <button type="button" className="primary" onClick={() => { setShowCreateTab(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Create a client account ↗</button>}</div> : <div className="home-account-list">{homeRows.slice(0, 4).map((row) => <button type="button" className="home-account-row" key={row.tab.id} onClick={() => openAccount(row.tab.id)}><span className="home-account-avatar" aria-hidden>{row.tab.title.trim().charAt(0).toUpperCase()}</span><span className="home-account-name"><strong>{row.tab.title}</strong><small>{row.tab.buyer_user_id ? row.overdue > 0n ? `${formatUsdc(row.overdue)} past due` : row.pending > 0 ? `${row.pending} ${row.pending === 1 ? 'charge' : 'charges'} to review` : 'Shared account' : 'Buyer not invited yet'}</small></span><span className="home-account-amount"><strong>{formatUsdc(row.balance)}</strong><small>Agreed and unpaid</small></span><span className="home-account-arrow" aria-hidden>→</span></button>)}</div>}</section>
          {otherRows.length > 0 && <section className="home-accounts secondary"><div className="home-section-heading"><div><span className="eyebrow">WHERE YOU ARE THE BUYER</span><h2>Work to review and pay</h2></div></div><div className="home-account-list">{otherRows.map((row) => <button type="button" className="home-account-row" key={row.tab.id} onClick={() => openAccount(row.tab.id)}><span className="home-account-avatar" aria-hidden>{row.tab.title.trim().charAt(0).toUpperCase()}</span><span className="home-account-name"><strong>{row.tab.title}</strong><small>{row.pending > 0 ? `${row.pending} ${row.pending === 1 ? 'charge' : 'charges'} to review` : 'Shared account'}</small></span><span className="home-account-amount"><strong>{formatUsdc(row.balance)}</strong><small>Agreed and unpaid</small></span><span className="home-account-arrow" aria-hidden>→</span></button>)}</div></section>}
        </>}
        {page === 'clients' && <>
          <header className="clients-heading"><div><span className="eyebrow">YOUR PRIVATE RECORDS</span><h1>{homeIsSeller ? 'Client accounts' : 'Shared accounts'}</h1><p>{homeRows.length} {homeRows.length === 1 ? 'account' : 'accounts'} · {formatUsdc(homeBalance)} agreed and unpaid</p></div><button type="button" className="primary" onClick={() => { setShowCreateTab(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>+ New account</button></header>
          <nav className="client-filters" aria-label="Filter accounts">{([['all', 'All'], ['owing', 'Owing'], ['overdue', 'Past due'], ['soon', 'Due soon'], ['review', homeIsSeller ? 'Awaiting buyer' : 'Needs review']] as const).map(([key, label]) => <button type="button" key={key} className={clientFilter === key ? 'active' : ''} onClick={() => setClientFilter(key)} aria-pressed={clientFilter === key}>{label}</button>)}</nav>
          <section className="home-accounts clients-list" id="accounts"><div className="home-section-heading"><div><span className="eyebrow">{clientFilter === 'all' ? 'ALL RELATIONSHIPS' : 'MATCHING ACCOUNTS'}</span><h2>{filteredRows.length} {filteredRows.length === 1 ? 'account' : 'accounts'}</h2></div></div>
            {filteredRows.length === 0 ? <div className="home-empty"><div className="home-empty-mark" aria-hidden>＋</div><h3>No accounts in this view.</h3><p>{homeRows.length === 0 ? 'Create a client account or join one with an invitation.' : 'Choose another filter to see your accounts.'}</p></div> : <div className="home-account-list">{filteredRows.map((row) => <button type="button" className="home-account-row" key={row.tab.id} onClick={() => openAccount(row.tab.id)}><span className="home-account-avatar" aria-hidden>{row.tab.title.trim().charAt(0).toUpperCase()}</span><span className="home-account-name"><strong>{row.tab.title}</strong><small>{row.tab.buyer_user_id ? row.overdue > 0n ? `${formatUsdc(row.overdue)} past due` : row.pending > 0 ? `${row.pending} waiting for approval` : 'Shared with buyer' : 'Buyer not invited yet'}</small></span><span className="home-account-amount"><strong>{formatUsdc(row.balance)}</strong><small>Agreed and unpaid</small></span><span className="home-account-arrow" aria-hidden>→</span></button>)}</div>}</section>
          {otherRows.length > 0 && clientFilter === 'all' && <section className="home-accounts secondary"><div className="home-section-heading"><div><span className="eyebrow">WHERE YOU ARE THE BUYER</span><h2>Accounts you pay</h2></div></div><div className="home-account-list">{otherRows.map((row) => <button type="button" className="home-account-row" key={row.tab.id} onClick={() => openAccount(row.tab.id)}><span className="home-account-avatar" aria-hidden>{row.tab.title.trim().charAt(0).toUpperCase()}</span><span className="home-account-name"><strong>{row.tab.title}</strong><small>{row.pending > 0 ? `${row.pending} to review` : 'Shared account'}</small></span><span className="home-account-amount"><strong>{formatUsdc(row.balance)}</strong><small>Agreed and unpaid</small></span><span className="home-account-arrow" aria-hidden>→</span></button>)}</div></section>}
        </>}
        {page === 'account' && selected && <>
          <button className="back-home" type="button" onClick={openClients}>← All accounts</button>
          <header className="tab-header" id="overview"><div><p className="eyebrow">{isSeller ? 'SELLER VIEW' : 'BUYER VIEW'} · PRIVATE USDC TAB</p><h1>{selected.title}</h1><p className="tab-meta">Seller {shortWallet(selected.seller_wallet)} {selected.buyer_wallet ? ` · Buyer ${shortWallet(selected.buyer_wallet)}` : ' · Awaiting buyer'}</p></div><span className={`relationship-state ${selected.buyer_user_id ? 'shared' : ''}`}>{selected.buyer_user_id ? '● Shared with buyer' : '○ Waiting for buyer'}</span></header>
          <section className="balance-hero" id="next-action" aria-label="Balance and next step"><div className="balance-hero-total"><span className="eyebrow">AGREED AND UNPAID</span><strong>{formatUsdc(agreed)}</strong><p>Accepted work, less verified USDC payments.</p></div><div className="balance-hero-next"><span className="eyebrow">YOUR NEXT STEP</span><p>{nextAction}</p><a className="primary" href={nextActionLink}>{nextActionLabel} <span aria-hidden>↗</span></a></div></section>
          <section className="overview-strip" aria-label="Account at a glance"><div><span>Needs approval</span><strong>{proposedCount}</strong><small>{isSeller ? 'Waiting for your buyer' : 'Review before paying'}</small></div><div><span>{overdue.length ? 'Past due' : 'Due next 7 days'}</span><strong>{formatUsdc(overdue.length ? overdueAmount : dueSoonAmount)}</strong><small>{overdue.length ? `${overdue.length} accepted ${overdue.length === 1 ? 'charge' : 'charges'}` : dueSoon.length ? `${dueSoon.length} ${dueSoon.length === 1 ? 'charge' : 'charges'} coming due` : 'No upcoming due dates'}</small></div><div><span>USDC {isSeller ? 'received' : 'paid'}</span><strong>{formatUsdc(paidTotal)}</strong><small>Verified payments on Solana</small></div></section>
          {isSeller && selected.invite_token && <section className="invite-card" id="invite-buyer"><div><span className="eyebrow">WHEN YOU ARE READY</span><h2>Invite your buyer</h2><p>{proposedCount ? 'Your saved work will be ready for their review.' : 'You can record work first, then send the link.'} The link works once.</p><code>{`${location.origin}${appPath}?invite=${selected.invite_token}`}</code></div><button className="outline" onClick={() => void shareInvite(selected)}>Share invitation</button></section>}
          {isSeller && selected.buyer_user_id && agreed > 0n && <section className={`follow-up-card ${overdue.length ? 'late' : ''}`} id="follow-up"><div><span className="eyebrow">KEEP THE CONVERSATION CLEAR</span><h2>{overdue.length ? `${formatUsdc(overdueAmount)} past due` : dueSoon.length ? `${formatUsdc(dueSoonAmount)} due soon` : `${formatUsdc(agreed)} agreed and unpaid`}</h2><p>Share the agreed balance and a link to the same record your buyer sees.</p></div><button className="outline" onClick={() => void shareReminder()}>Share reminder</button></section>}
          {isBuyer && <section className="payment-workspace" id="payment" aria-labelledby="payment-title">
            <div className="payment-workspace-head"><div><span className="eyebrow">YOUR ACCOUNT WITH THIS SELLER</span><h2 id="payment-title">Pay what you agreed to.</h2><p>Accepted work adds up here. Verified USDC payments reduce this one balance.</p></div><span className="payment-network">Solana Devnet · USDC</span></div>
            <div className="payment-workspace-grid">
              <div className="payment-breakdown"><div className="payment-amount-due"><span>Still to pay</span><strong>{formatUsdc(agreed)}</strong><small>{unpaidCharges.length} unpaid {unpaidCharges.length === 1 ? 'bill' : 'bills'} in this account</small></div>
                {unpaidCharges.length > 0 ? <div className="payment-bills" aria-label="Unpaid accepted work">{unpaidCharges.map((charge) => <div className="payment-bill" key={charge.id}><div><strong>{charge.description}</strong><small>{charge.due_date ? `Due ${dateLabel(charge.due_date)}` : 'No due date set'} · Accepted</small></div><span>{formatUsdc(remainingCharges.get(charge.id) ?? 0n)}</span></div>)}</div>
                  : <p className="payment-empty">There is nothing agreed and unpaid yet. Review any proposed work in the shared history below.</p>}
                <div className="payment-math"><div><span>Accepted work</span><b>{formatUsdc(acceptedTotal)}</b></div><div><span>Verified payments</span><b>−{formatUsdc(paidTotal)}</b></div><div className="payment-math-total"><span>Balance left</span><b>{formatUsdc(agreed)}</b></div></div>
                <p className="payment-allocation">A part payment covers the oldest accepted work first. Proposed or disputed work never adds to this total.</p>
              </div>
              <div className="payment-checkout">
                {pendingIntent ? <><div className="payment-step"><span>02 / Review transfer</span><strong>Check the details before opening your wallet.</strong></div>
                  <div className="payment-checkout-amount"><span>You are paying</span><strong>{formatUsdc(pendingIntent.amount_units)}</strong><small>{BigInt(pendingIntent.amount_units) <= agreed ? `${formatUsdc(agreed - BigInt(pendingIntent.amount_units))} will remain after verification` : 'The balance changed. This request is no longer valid.'}</small></div>
                  <dl className="payment-checkout-details"><div><dt>Recipient</dt><dd>{shortWallet(pendingIntent.seller_wallet)}</dd></div><div><dt>Network</dt><dd>Solana Devnet</dd></div><div><dt>Token</dt><dd>USDC</dd></div></dl>
                  <div className="destination-box"><div><span>Full seller wallet address</span><button type="button" className="text-button" onClick={() => void navigator.clipboard.writeText(pendingIntent.seller_wallet).then(() => setNotice('Seller address copied.'))}>Copy</button></div><code className="break-word">{pendingIntent.seller_wallet}</code></div>
                  <p className="payment-safety">Check this address in your wallet. Network fees may apply. This transfer cannot be undone.</p>
                  <button className="primary full payment-submit" onClick={() => void send()} disabled={busy || !walletMatched || !pollarReady || Boolean(savedSignature) || BigInt(pendingIntent.amount_units) > agreed}>{savedSignature ? 'Payment sent · verify below' : 'Approve in your wallet'}</button>
                  <details className="payment-tech"><summary>Transaction details and recovery</summary><p>Circle Devnet USDC mint: <code className="break-word">{devnetUsdcMint}</code></p><p>Request expires {new Date(pendingIntent.expires_at).toLocaleTimeString()}.</p><form onSubmit={(event) => void retryVerification(event)}><label htmlFor="signature">Payment sent but balance unchanged?</label><input id="signature" value={manualSignature} onChange={(event) => setManualSignature(event.target.value)} placeholder={savedSignature ?? 'Solana transaction signature'} /><button className="outline full" disabled={busy}>Recheck this payment</button></form><small>Use the same signature. Do not send a second payment while verification is pending.</small></details>
                </> : <><div className="payment-step"><span>01 / Choose amount</span><strong>Pay all or part of this balance.</strong></div>
                  {!isAuthenticated ? <button className="outline full" onClick={() => void signIn()}>Connect wallet to pay</button> : !walletMatched ? <button className="outline full" onClick={() => void signOut()}>Different wallet connected · switch</button> : <p className="connected">✓ Paying from {shortWallet(pollarWallet)}</p>}
                  <form onSubmit={(event) => void openPayment(event)}><label htmlFor="pay-amount">Amount to pay in USDC</label><div className="amount-input payment-input"><span>$</span><input id="pay-amount" inputMode="decimal" value={payAmount} onChange={(event) => setPayAmount(event.target.value)} aria-invalid={Boolean(paymentInputError)} aria-describedby={paymentInputError ? 'payment-amount-error' : undefined} placeholder="0.00" required /></div>{paymentInputError && <p className="payment-input-error" id="payment-amount-error" role="alert">{paymentInputError}</p>}{agreed > 0n && <button type="button" className="amount-shortcut" onClick={() => setPayAmount(formatUsdc(agreed).slice(1).replaceAll(',', ''))}>Pay full balance · {formatUsdc(agreed)}</button>}{paymentAfter !== null && <p className="payment-after">After payment: <strong>{formatUsdc(paymentAfter)} left</strong></p>}<button className="primary full payment-submit" disabled={busy || agreed <= 0n || !enteredPayment || Boolean(paymentInputError) || !walletMatched || !pollarReady}>Review payment</button></form>
                  <p className="payment-powered">Payment through Pollar. Your wallet approves the transfer.</p><small>Need test tokens? <a href="https://faucet.solana.com/" target="_blank" rel="noreferrer">Devnet SOL</a> · <a href="https://faucet.circle.com/?chain=SOL" target="_blank" rel="noreferrer">Devnet USDC</a></small>{!pollarReady && <small>Pollar Testnet with Solana must be enabled for payments.</small>}
                </>}
              </div>
            </div>
          </section>}
          <div className={`workspace-grid ${isBuyer ? 'buyer-workspace-grid' : ''}`}><section className="ledger-panel" id="activity"><div className="section-heading"><div><span className="eyebrow">WHAT HAPPENED</span><h2>Shared history</h2></div><div className="section-tools"><span className="muted">{activity.length} entries</span>{activity.length > 0 && <button type="button" className="export-button" onClick={downloadStatement}>Download statement ↧</button>}</div></div>
            {activity.length === 0 && <div className="empty-state"><span className="empty-mark">↔</span><h3>Nothing agreed yet</h3><p>The seller proposes the first charge. It appears here for both people.</p></div>}
            <div className="activity-list">{activity.map((entry) => entry.kind === 'charge' ? <article className="activity-item" key={entry.charge.id}><span className={`rail-dot ${entry.charge.status}`} /><div><div className="activity-title"><strong>{entry.charge.description}</strong><span className={`status ${entry.charge.status}`}>{entry.charge.status === 'proposed' ? 'Needs approval' : entry.charge.status}</span></div><small>Work recorded · {new Date(entry.at).toLocaleDateString()}{entry.charge.due_date ? ` · Due ${dateLabel(entry.charge.due_date)}` : ''}</small>{entry.charge.status === 'accepted' && entry.charge.due_date && entry.charge.due_date < today && (remainingCharges.get(entry.charge.id) ?? 0n) > 0n && <span className="due-flag">Past due · {formatUsdc(remainingCharges.get(entry.charge.id) ?? 0n)} left</span>}{isBuyer && entry.charge.status === 'proposed' && <div className="decision-actions"><button className="primary small" onClick={() => void respond(entry.charge, true)} disabled={busy}>Accept work</button><button className="outline small" onClick={() => void respond(entry.charge, false)} disabled={busy}>Dispute</button></div>}</div><b className="activity-amount">+{formatUsdc(entry.charge.amount_units)}</b></article>
              : <article className="activity-item" key={entry.payment.id}><span className="rail-dot paid">✓</span><div><div className="activity-title"><strong>USDC repayment</strong><span className="status verified">Verified</span></div><small>Solana slot {entry.payment.slot} · {new Date(entry.at).toLocaleDateString()}</small><a className="receipt-link" href={`https://explorer.solana.com/tx/${entry.payment.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View on Solana ↗</a><button type="button" className="receipt-recheck" onClick={() => void recheckReceipt(entry.payment)} disabled={busy}>Recheck receipt</button></div><b className="activity-amount">−{formatUsdc(entry.payment.amount_units)}</b></article>)}</div>
          </section><div className="action-column" id="actions">
            {isSeller && <section className="action-card"><span className="eyebrow">FOR THE SELLER</span><h2>Record work</h2><p>Capture the job now. Your buyer decides whether it joins the shared balance.</p><form onSubmit={(event) => void proposeCharge(event)}><label htmlFor="charge-description">What was delivered?</label><input id="charge-description" value={description} onChange={(event) => setDescription(event.target.value)} minLength={2} maxLength={160} placeholder="e.g. Three edited videos" required /><label htmlFor="charge-amount">Amount in USDC</label><div className="amount-input"><span>$</span><input id="charge-amount" inputMode="decimal" value={chargeAmount} onChange={(event) => setChargeAmount(event.target.value)} placeholder="0.00" required /></div><label htmlFor="charge-due">Payment due date <span className="optional">optional</span></label><input id="charge-due" type="date" value={chargeDueDate} onChange={(event) => setChargeDueDate(event.target.value)} /><button className="primary full" disabled={busy}>{selected.buyer_user_id ? 'Send for review' : 'Save work for buyer'}</button></form>{!selected.buyer_user_id && <small>You can invite your buyer after saving this work.</small>}</section>}
          </div></div>
        </>}
      </div>
    </main>
    <nav className="mobile-workspace-nav" aria-label="Workspace shortcuts"><button type="button" onClick={openHome} className={page === 'home' ? 'active' : ''}><span aria-hidden>⌂</span>Home</button><button type="button" onClick={openClients} className={page === 'clients' ? 'active' : ''}><span aria-hidden>▤</span>Accounts</button>{page === 'account' && selected ? <a href={isSeller ? '#actions' : '#payment'}><span aria-hidden>＋</span>{isSeller ? 'Record' : 'Pay'}</a> : <button type="button" onClick={() => { setShowCreateTab(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><span aria-hidden>＋</span>New</button>}</nav>
    {showPollarLogin && <PollarWalletLogin onClose={() => { signInRequested.current = false; setShowPollarLogin(false); }} onAuthenticated={() => setShowPollarLogin(false)} />}
    {notice && <p className="toast" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></p>}
  </div>;
}

function App() {
  const missing = [!supabaseUrl && 'VITE_SUPABASE_URL', !supabaseKey && 'VITE_SUPABASE_PUBLISHABLE_KEY', !pollarKey && 'VITE_POLLAR_API_KEY'].filter(Boolean);
  if (missing.length) return <main className="loading-screen">Project setup needed: {missing.join(', ')}. Add public keys to .env.local only.</main>;
  return <PollarProvider client={{ apiKey: pollarKey!, walletAdapters: adapters }}><TabsApp /></PollarProvider>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
