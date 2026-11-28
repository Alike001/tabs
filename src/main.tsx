import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient, FunctionsHttpError, type Session } from '@supabase/supabase-js';
import { PollarProvider, usePollar } from '@pollar/react';
import { solanaWalletStandardAdapters } from '@pollar/solana-wallet-standard-adapter';
import { formatUsdc, outstanding, parseUsdc, shortWallet } from './money';
import '@pollar/react/styles.css';
import './style.css';

declare global {
  interface Window { phantom?: { solana?: any }; solana?: any }
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const pollarKey = import.meta.env.VITE_POLLAR_API_KEY as string | undefined;
const paymentFunctionName = (import.meta.env.VITE_TABS_PAYMENT_FUNCTION as string | undefined) || 'tabs-payments';
const appPath = import.meta.env.BASE_URL;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const adapters = solanaWalletStandardAdapters();
const devnetUsdcMint = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';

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
type Charge = { id: string; tab_id: string; description: string; amount_units: number | string; status: 'proposed' | 'accepted' | 'disputed'; created_at: string };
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

function TabsApp() {
  const { isAuthenticated, wallets, network, configStatus, appConfig, openLoginModal, logout, sendPayment } = usePollar();
  const [session, setSession] = useState<Session | null>(null);
  const [wallet, setWallet] = useState('');
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [charges, setCharges] = useState<Charge[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [intents, setIntents] = useState<Intent[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [chargeAmount, setChargeAmount] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [manualSignature, setManualSignature] = useState('');
  const [activeIntent, setActiveIntent] = useState<Intent | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const pollarWallet = wallets.find((item) => item.chain === 'SOLANA')?.address ?? '';
  const walletMatched = Boolean(wallet && pollarWallet && wallet === pollarWallet);
  const pollarReady = network === 'testnet' && configStatus === 'ready' && appConfig.application.chains.includes('SOLANA');
  const selected = tabs.find((tab) => tab.id === selectedId) ?? null;
  const isSeller = Boolean(selected && session && selected.seller_user_id === session.user.id);
  const isBuyer = Boolean(selected && session && selected.buyer_user_id === session.user.id);
  const agreed = outstanding(charges, payments);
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

  const loadTabs = useCallback(async () => {
    if (!supabase || !session) return;
    const { data, error } = await supabase.from('tabs').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    setTabs((data ?? []) as Tab[]);
    setSelectedId((current) => current && data?.some((tab) => tab.id === current) ? current : data?.[0]?.id ?? '');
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
    if (!supabase || !session) { setWallet(''); setTabs([]); setSelectedId(''); setCharges([]); setPayments([]); return; }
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

  async function run(action: () => Promise<void>) {
    setBusy(true); setNotice('');
    try { await action(); }
    catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }

  async function signIn() {
    await run(async () => {
      if (!supabase) throw new Error('Supabase is not configured.');
      const provider = window.phantom?.solana ?? window.solana;
      if (!provider) throw new Error('Open Tabs in a browser with Phantom. Set Phantom to Solana Devnet.');
      await provider.connect();
      const { error } = await supabase.auth.signInWithWeb3({
        chain: 'solana', wallet: provider,
        statement: 'Sign in to Tabs to share and settle an agreed USDC balance.',
      });
      if (error) throw error;
      setNotice('Wallet verified. Your private tabs are loading.');
    });
  }

  async function createTab(event: React.FormEvent) {
    event.preventDefault();
    await run(async () => {
      const { data, error } = await supabase!.rpc('create_tab', { p_title: title.trim() });
      if (error) throw error;
      setTitle('');
      await loadTabs();
      setSelectedId(data.id);
      setNotice('Tab created. Send the invitation link to your buyer.');
    });
  }

  async function joinTab() {
    if (!inviteToken) return;
    await run(async () => {
      const { data, error } = await supabase!.rpc('join_tab', { p_invite_token: inviteToken });
      if (error) throw error;
      history.replaceState(null, '', appPath);
      await loadTabs();
      setSelectedId(data.id);
      setNotice('You joined this tab. Charges still need your approval.');
    });
  }

  async function proposeCharge(event: React.FormEvent) {
    event.preventDefault();
    const amount = parseUsdc(chargeAmount);
    if (!amount) { setNotice('Enter a positive USDC amount with up to six decimal places.'); return; }
    await run(async () => {
      const { error } = await supabase!.rpc('propose_charge', {
        p_tab_id: selected!.id, p_description: description.trim(), p_amount_units: Number(amount),
      });
      if (error) throw error;
      setDescription(''); setChargeAmount('');
      await loadDetails(selected!.id);
      setNotice('Charge proposed. It will count only if the buyer accepts.');
    });
  }

  async function respond(charge: Charge, accept: boolean) {
    await run(async () => {
      const { error } = await supabase!.rpc('respond_charge', { p_charge_id: charge.id, p_accept: accept });
      if (error) throw error;
      await loadDetails(selected!.id);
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
      setNotice('Payment verified on Solana. Both sides now see the updated balance.');
    } else {
      setNotice(result.message ?? 'Verification is pending. Retry this signature; do not pay again.');
    }
  }

  async function send() {
    if (!pendingIntent || !walletMatched || !pollarReady) return;
    if (savedSignature) { setNotice('This request already has a submitted transaction. Retry verification instead of sending again.'); return; }
    await run(async () => {
      const result = await sendPayment({
        chain: 'SOLANA', destination: pendingIntent.seller_wallet,
        amount: String(pendingIntent.amount_units), mint: devnetUsdcMint,
      });
      if (result.status === 'cosign_pending') throw new Error('A co-signature is pending. Review Pollar before trying again.');
      if (result.status === 'error') {
        if (result.hash) {
          setManualSignature(result.hash);
          localStorage.setItem(`tabs:payment:${pendingIntent.id}`, result.hash);
        }
        throw new Error(`Payment needs review: ${result.message ?? result.code}. Check the signature before paying again.`);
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

  const activity = useMemo(() => [
    ...charges.map((charge) => ({ kind: 'charge' as const, at: charge.created_at, charge })),
    ...payments.map((payment) => ({ kind: 'payment' as const, at: payment.created_at, payment })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)), [charges, payments]);

  if (loading) return <main className="loading-screen">Opening Tabs…</main>;
  if (!session) return <div className="site">
    <nav className="nav"><a className="brand" href={appPath}>tabs<span>.</span></a><span className="network-pill">Solana Devnet</span></nav>
    <main className="landing">
      <div className="hero-copy"><p className="eyebrow">A shared record for repeat work</p>
        <h1>The balance you both agree on.</h1>
        <p className="hero-sub">Keep a running tab with a repeat buyer or seller. Approve each charge together. When USDC is repaid on Solana, both sides see the verified balance.</p>
        <button className="primary large" onClick={() => void signIn()} disabled={busy}>Continue with Phantom <span aria-hidden>↗</span></button>
        <p className="fine-print">For this Devnet build, use Phantom on Solana Devnet. No mainnet funds.</p>
      </div>
      <div className="product-proof" aria-label="How one shared tab works">
        <div className="proof-head"><span>ONE SHARED TAB</span><span>USDC</span></div>
        <div className="proof-balance"><small>Agreed balance</small><strong>$35.00</strong><span>after a verified $25 repayment</span></div>
        <div className="proof-row"><span className="proof-symbol">+</span><div><b>Three clips delivered</b><small>Buyer accepted the charge</small></div><b>$60.00</b></div>
        <div className="proof-row"><span className="proof-symbol confirmed">✓</span><div><b>Solana USDC payment</b><small>Verified on Devnet</small></div><b>−$25.00</b></div>
        <div className="proof-foot">A simple example. Your own tab starts empty.</div>
      </div>
    </main>
    <section className="landing-steps"><div><span>01</span><h2>Open a tab</h2><p>The seller invites one buyer. Only they can see the private record.</p></div><div><span>02</span><h2>Agree on charges</h2><p>A proposed charge counts only after the buyer accepts it.</p></div><div><span>03</span><h2>Settle in USDC</h2><p>Pollar sends the payment; Tabs checks Solana before reducing the balance.</p></div></section>
    {inviteToken && <p className="invite-note">Invitation ready. Sign in with Phantom to join.</p>}
    {notice && <p className="toast" role="status">{notice}</p>}
  </div>;

  return <div className="site workspace">
    <nav className="nav"><a className="brand" href={appPath}>tabs<span>.</span></a><div className="nav-right"><span className="network-pill">Devnet</span><span className="wallet-label">{shortWallet(wallet)}</span><button className="text-button" onClick={() => void supabase?.auth.signOut()}>Sign out</button></div></nav>
    <main className="app-shell">
      <aside className="sidebar"><div className="sidebar-title"><span>YOUR SHARED TABS</span><small>{tabs.length}</small></div>
        {tabs.length === 0 && <p className="empty-sidebar">Start as a seller or join with an invitation link.</p>}
        <div className="tab-list">{tabs.map((tab) => <button key={tab.id} className={`tab-list-item ${selectedId === tab.id ? 'active' : ''}`} onClick={() => setSelectedId(tab.id)}><strong>{tab.title}</strong><small>{tab.buyer_user_id ? 'Shared with buyer' : 'Waiting for buyer'}</small></button>)}</div>
        <form className="sidebar-create" onSubmit={(event) => void createTab(event)}><label htmlFor="tab-title">Start a seller tab</label><input id="tab-title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Editing work" minLength={2} maxLength={80} required /><button className="primary" disabled={busy}>Create tab</button></form>
      </aside>
      <div className="content">
        {inviteToken && <section className="invite-banner"><div><span className="eyebrow">Buyer invitation</span><h2>Join a shared tab</h2><p>You will see proposed charges before deciding what you owe.</p></div><button className="primary" onClick={() => void joinTab()} disabled={busy}>Join tab</button></section>}
        {!selected && <section className="welcome"><span className="eyebrow">START HERE</span><h1>One clear balance, together.</h1><p>Create a tab for a repeat buyer or open the invitation link they sent you. No records are preloaded.</p></section>}
        {selected && <>
          <header className="tab-header"><div><p className="eyebrow">{isSeller ? 'SELLER VIEW' : 'BUYER VIEW'} · PRIVATE USDC TAB</p><h1>{selected.title}</h1><p className="tab-meta">Seller {shortWallet(selected.seller_wallet)} {selected.buyer_wallet ? ` · Buyer ${shortWallet(selected.buyer_wallet)}` : ' · Awaiting buyer'}</p></div><div className="balance-card"><span>Agreed balance</span><strong>{formatUsdc(agreed)}</strong><small>{charges.filter((charge) => charge.status === 'proposed').length} awaiting decision</small></div></header>
          {isSeller && selected.invite_token && <section className="invite-card"><div><span className="eyebrow">NEXT STEP</span><h2>Invite your buyer</h2><p>The buyer signs in with a different Solana wallet. The link works once.</p><code>{`${location.origin}${appPath}?invite=${selected.invite_token}`}</code></div><button className="outline" onClick={() => void navigator.clipboard.writeText(`${location.origin}${appPath}?invite=${selected.invite_token}`).then(() => setNotice('Invitation link copied.'))}>Copy link</button></section>}
          <div className="workspace-grid"><section className="ledger-panel"><div className="section-heading"><div><span className="eyebrow">AGREEMENT RAIL</span><h2>Activity</h2></div><span className="muted">{activity.length} entries</span></div>
            {activity.length === 0 && <div className="empty-state"><span className="empty-mark">↔</span><h3>Nothing agreed yet</h3><p>The seller proposes the first charge. It appears here for both people.</p></div>}
            <div className="activity-list">{activity.map((entry) => entry.kind === 'charge' ? <article className="activity-item" key={entry.charge.id}><span className={`rail-dot ${entry.charge.status}`} /><div><div className="activity-title"><strong>{entry.charge.description}</strong><span className={`status ${entry.charge.status}`}>{entry.charge.status}</span></div><small>Seller charge · {new Date(entry.at).toLocaleDateString()}</small>{isBuyer && entry.charge.status === 'proposed' && <div className="decision-actions"><button className="primary small" onClick={() => void respond(entry.charge, true)} disabled={busy}>Accept charge</button><button className="outline small" onClick={() => void respond(entry.charge, false)} disabled={busy}>Dispute</button></div>}</div><b className="activity-amount">+{formatUsdc(entry.charge.amount_units)}</b></article>
              : <article className="activity-item" key={entry.payment.id}><span className="rail-dot paid">✓</span><div><div className="activity-title"><strong>USDC repayment</strong><span className="status verified">Verified</span></div><small>Solana slot {entry.payment.slot} · {new Date(entry.at).toLocaleDateString()}</small><a className="receipt-link" href={`https://explorer.solana.com/tx/${entry.payment.signature}?cluster=devnet`} target="_blank" rel="noreferrer">View on Solana ↗</a><button type="button" className="receipt-recheck" onClick={() => void recheckReceipt(entry.payment)} disabled={busy}>Recheck receipt</button></div><b className="activity-amount">−{formatUsdc(entry.payment.amount_units)}</b></article>)}</div>
          </section><div className="action-column">
            {isSeller && <section className="action-card"><span className="eyebrow">SELLER ACTION</span><h2>Propose a charge</h2><p>The buyer must accept before this amount is owed.</p><form onSubmit={(event) => void proposeCharge(event)}><label htmlFor="charge-description">What was delivered?</label><input id="charge-description" value={description} onChange={(event) => setDescription(event.target.value)} minLength={2} maxLength={160} placeholder="e.g. Three edited videos" required /><label htmlFor="charge-amount">Amount in USDC</label><div className="amount-input"><span>$</span><input id="charge-amount" inputMode="decimal" value={chargeAmount} onChange={(event) => setChargeAmount(event.target.value)} placeholder="0.00" required /></div><button className="primary full" disabled={!selected.buyer_user_id || busy}>Send for buyer approval</button></form>{!selected.buyer_user_id && <small>Available after your buyer joins.</small>}</section>}
            {isBuyer && <section className="action-card"><span className="eyebrow">BUYER ACTION</span><h2>Settle part or all</h2><p>Only accepted charges count. Your payment goes directly to the seller’s Solana wallet.</p><div className="wallet-check"><span>Supabase wallet <b>{shortWallet(wallet)}</b></span><span>Pollar wallet <b>{pollarWallet ? shortWallet(pollarWallet) : 'Not connected'}</b></span></div>{!isAuthenticated ? <button className="outline full" onClick={openLoginModal}>Connect wallet through Pollar</button> : !walletMatched ? <button className="outline full" onClick={logout}>Different wallet connected · switch</button> : <p className="connected">✓ Same wallet confirmed through both services</p>}
              <form onSubmit={(event) => void openPayment(event)}><label htmlFor="pay-amount">Repay in USDC</label><div className="amount-input"><span>$</span><input id="pay-amount" inputMode="decimal" value={payAmount} onChange={(event) => setPayAmount(event.target.value)} placeholder="0.00" required /></div><button className="primary full" disabled={busy || agreed <= 0n || !walletMatched || !pollarReady || Boolean(pendingIntent)}>Review payment</button></form>{!pollarReady && <small>Pollar Testnet with Solana must be enabled for payments.</small>}</section>}
    {pendingIntent && <section className="action-card payment-review"><span className="eyebrow">DEVNET USDC · REVIEW</span><h2>Payment request</h2><dl><div><dt>To seller</dt><dd>{shortWallet(pendingIntent.seller_wallet)}</dd></div><div><dt>Amount</dt><dd>{formatUsdc(pendingIntent.amount_units)}</dd></div><div><dt>Network</dt><dd>Solana Devnet</dd></div><div><dt>Mint</dt><dd>{shortWallet(devnetUsdcMint)}</dd></div><div><dt>Request expires</dt><dd>{new Date(pendingIntent.expires_at).toLocaleTimeString()}</dd></div></dl><div className="destination-box"><div><span>Full seller address</span><button type="button" className="text-button" onClick={() => void navigator.clipboard.writeText(pendingIntent.seller_wallet).then(() => setNotice('Seller address copied.'))}>Copy</button></div><code className="break-word">{pendingIntent.seller_wallet}</code></div><p className="fine-print">Your wallet will show network fees. USDC transfers cannot be undone. Check the seller address before approving.</p>{isBuyer && <button className="primary full" onClick={() => void send()} disabled={busy || !walletMatched || !pollarReady || Boolean(savedSignature)}>{savedSignature ? 'Transaction sent · verify below' : 'Approve in Phantom'}</button>}<form onSubmit={(event) => void retryVerification(event)}><label htmlFor="signature">Already sent? Verify the signature</label><input id="signature" value={manualSignature} onChange={(event) => setManualSignature(event.target.value)} placeholder={savedSignature ?? 'Solana transaction signature'} /><button className="outline full" disabled={busy}>Retry verification</button></form><small>Never send twice while a verification is pending.</small></section>}
          </div></div>
        </>}
      </div>
    </main>
    {notice && <p className="toast" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></p>}
  </div>;
}

function App() {
  const missing = [!supabaseUrl && 'VITE_SUPABASE_URL', !supabaseKey && 'VITE_SUPABASE_PUBLISHABLE_KEY', !pollarKey && 'VITE_POLLAR_API_KEY'].filter(Boolean);
  if (missing.length) return <main className="loading-screen">Project setup needed: {missing.join(', ')}. Add public keys to .env.local only.</main>;
  return <PollarProvider client={{ apiKey: pollarKey!, walletAdapters: adapters }}><TabsApp /></PollarProvider>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
