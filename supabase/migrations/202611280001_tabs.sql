-- Tabs: one private, agreed USDC running balance for a seller and buyer.
-- Apply in the Supabase SQL editor as the project owner. All money is integer micro-USDC.

begin;

create table public.tabs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 2 and 80),
  seller_user_id uuid not null references auth.users(id),
  seller_wallet text not null,
  buyer_user_id uuid references auth.users(id),
  buyer_wallet text,
  invite_token uuid unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  constraint buyer_fields_together check ((buyer_user_id is null) = (buyer_wallet is null)),
  constraint distinct_participants check (buyer_user_id is null or buyer_user_id <> seller_user_id),
  constraint invite_until_joined check ((buyer_user_id is null) = (invite_token is not null))
);

create table public.tab_charges (
  id uuid primary key default gen_random_uuid(),
  tab_id uuid not null references public.tabs(id),
  description text not null check (char_length(btrim(description)) between 2 and 160),
  amount_units bigint not null check (amount_units > 0 and amount_units <= 1000000000000000),
  status text not null default 'proposed' check (status in ('proposed', 'accepted', 'disputed')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

create table public.tab_payment_intents (
  id uuid primary key default gen_random_uuid(),
  tab_id uuid not null references public.tabs(id),
  buyer_user_id uuid not null references auth.users(id),
  buyer_wallet text not null,
  seller_wallet text not null,
  amount_units bigint not null check (amount_units > 0),
  start_slot bigint not null check (start_slot > 0),
  status text not null default 'pending' check (status in ('pending', 'expired', 'verified')),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  signature text unique,
  created_at timestamptz not null default now()
);

create table public.tab_payments (
  id uuid primary key default gen_random_uuid(),
  tab_id uuid not null references public.tabs(id),
  intent_id uuid not null unique references public.tab_payment_intents(id),
  signature text not null unique,
  amount_units bigint not null check (amount_units > 0),
  slot bigint not null check (slot > 0),
  created_at timestamptz not null default now()
);

create index tabs_seller_idx on public.tabs(seller_user_id, created_at desc);
create index tabs_buyer_idx on public.tabs(buyer_user_id, created_at desc);
create index tab_charges_tab_idx on public.tab_charges(tab_id, created_at);
create index tab_payment_intents_tab_idx on public.tab_payment_intents(tab_id, created_at);
create unique index one_pending_intent_per_tab on public.tab_payment_intents(tab_id) where status = 'pending';
create index tab_payments_tab_idx on public.tab_payments(tab_id, created_at);

alter table public.tabs enable row level security;
alter table public.tab_charges enable row level security;
alter table public.tab_payment_intents enable row level security;
alter table public.tab_payments enable row level security;

create policy "participants read tabs" on public.tabs for select to authenticated
  using ((select auth.uid()) = seller_user_id or (select auth.uid()) = buyer_user_id);
create policy "participants read charges" on public.tab_charges for select to authenticated
  using (exists (select 1 from public.tabs t where t.id = tab_id
    and ((select auth.uid()) = t.seller_user_id or (select auth.uid()) = t.buyer_user_id)));
create policy "participants read intents" on public.tab_payment_intents for select to authenticated
  using (exists (select 1 from public.tabs t where t.id = tab_id
    and ((select auth.uid()) = t.seller_user_id or (select auth.uid()) = t.buyer_user_id)));
create policy "participants read payments" on public.tab_payments for select to authenticated
  using (exists (select 1 from public.tabs t where t.id = tab_id
    and ((select auth.uid()) = t.seller_user_id or (select auth.uid()) = t.buyer_user_id)));

revoke all on public.tabs, public.tab_charges, public.tab_payment_intents, public.tab_payments from anon, authenticated;
grant select on public.tabs, public.tab_charges, public.tab_payment_intents, public.tab_payments to authenticated;

-- auth.identities.provider_id is server-created after Supabase verifies SIWS. Never use editable user_metadata.
create function public.my_solana_wallet() returns text
language sql stable security definer set search_path = '' as $$
  select split_part(min(i.provider_id), ':', 3)
  from auth.identities i
  where i.user_id = (select auth.uid()) and i.provider = 'web3'
    and i.provider_id ~ '^web3:solana:[1-9A-HJ-NP-Za-km-z]{32,44}$'
  having count(*) = 1;
$$;
revoke all on function public.my_solana_wallet() from public, anon;
grant execute on function public.my_solana_wallet() to authenticated;

create function public.create_tab(p_title text) returns public.tabs
language plpgsql security definer set search_path = '' as $$
declare v_wallet text; v_tab public.tabs;
begin
  v_wallet := public.my_solana_wallet();
  if auth.uid() is null or v_wallet is null then raise exception 'Sign in with one Solana wallet first'; end if;
  if char_length(btrim(p_title)) not between 2 and 80 then raise exception 'Tab title must be 2 to 80 characters'; end if;
  insert into public.tabs(title, seller_user_id, seller_wallet)
  values (btrim(p_title), auth.uid(), v_wallet) returning * into v_tab;
  return v_tab;
end;
$$;
revoke all on function public.create_tab(text) from public, anon;
grant execute on function public.create_tab(text) to authenticated;

create function public.join_tab(p_invite_token uuid) returns public.tabs
language plpgsql security definer set search_path = '' as $$
declare v_wallet text; v_tab public.tabs;
begin
  v_wallet := public.my_solana_wallet();
  if auth.uid() is null or v_wallet is null then raise exception 'Sign in with one Solana wallet first'; end if;
  select * into v_tab from public.tabs where invite_token = p_invite_token for update;
  if not found then raise exception 'Invitation is invalid or already used'; end if;
  if v_tab.seller_user_id = auth.uid() then raise exception 'Seller cannot join as buyer'; end if;
  update public.tabs set buyer_user_id = auth.uid(), buyer_wallet = v_wallet,
    invite_token = null, joined_at = now() where id = v_tab.id returning * into v_tab;
  return v_tab;
end;
$$;
revoke all on function public.join_tab(uuid) from public, anon;
grant execute on function public.join_tab(uuid) to authenticated;

create function public.propose_charge(p_tab_id uuid, p_description text, p_amount_units bigint)
returns public.tab_charges language plpgsql security definer set search_path = '' as $$
declare v_tab public.tabs; v_charge public.tab_charges;
begin
  select * into v_tab from public.tabs where id = p_tab_id;
  if not found or v_tab.seller_user_id is distinct from auth.uid() or v_tab.buyer_user_id is null
    then raise exception 'Only the seller can propose a charge after the buyer joins'; end if;
  if char_length(btrim(p_description)) not between 2 and 160
    then raise exception 'Description must be 2 to 160 characters'; end if;
  if p_amount_units is null or p_amount_units < 1 or p_amount_units > 1000000000000000
    then raise exception 'Invalid USDC amount'; end if;
  insert into public.tab_charges(tab_id, description, amount_units)
    values (p_tab_id, btrim(p_description), p_amount_units) returning * into v_charge;
  return v_charge;
end;
$$;
revoke all on function public.propose_charge(uuid,text,bigint) from public, anon;
grant execute on function public.propose_charge(uuid,text,bigint) to authenticated;

create function public.respond_charge(p_charge_id uuid, p_accept boolean)
returns public.tab_charges language plpgsql security definer set search_path = '' as $$
declare v_charge public.tab_charges; v_buyer uuid;
begin
  select * into v_charge from public.tab_charges where id = p_charge_id for update;
  if not found or v_charge.status <> 'proposed' then raise exception 'Charge is no longer open'; end if;
  select buyer_user_id into v_buyer from public.tabs where id = v_charge.tab_id;
  if v_buyer is distinct from auth.uid() then raise exception 'Only the buyer can respond'; end if;
  update public.tab_charges set status = case when p_accept then 'accepted' else 'disputed' end,
    responded_at = now() where id = p_charge_id returning * into v_charge;
  return v_charge;
end;
$$;
revoke all on function public.respond_charge(uuid,boolean) from public, anon;
grant execute on function public.respond_charge(uuid,boolean) to authenticated;

-- These two functions are called by the trusted payment Edge Function only.
create function public.open_payment_intent(p_tab_id uuid, p_buyer_user_id uuid,
  p_amount_units bigint, p_start_slot bigint) returns public.tab_payment_intents
language plpgsql security definer set search_path = '' as $$
declare v_tab public.tabs; v_owed bigint; v_intent public.tab_payment_intents;
begin
  update public.tab_payment_intents set status = 'expired'
    where status = 'pending' and expires_at <= now();
  select * into v_tab from public.tabs where id = p_tab_id for update;
  if not found or v_tab.buyer_user_id is distinct from p_buyer_user_id
    then raise exception 'Buyer is not on this tab'; end if;
  select coalesce((select sum(amount_units) from public.tab_charges
    where tab_id = p_tab_id and status = 'accepted'),0)
    - coalesce((select sum(amount_units) from public.tab_payments where tab_id = p_tab_id),0)
    into v_owed;
  if p_amount_units is null or p_amount_units < 1 or p_amount_units > v_owed
    then raise exception 'Payment must be within the agreed outstanding balance'; end if;
  if p_start_slot is null or p_start_slot < 1 then raise exception 'Invalid start slot'; end if;
  insert into public.tab_payment_intents(tab_id, buyer_user_id, buyer_wallet,
    seller_wallet, amount_units, start_slot)
    values (p_tab_id, p_buyer_user_id, v_tab.buyer_wallet, v_tab.seller_wallet,
    p_amount_units, p_start_slot) returning * into v_intent;
  return v_intent;
end;
$$;
revoke all on function public.open_payment_intent(uuid,uuid,bigint,bigint) from public, anon, authenticated;
grant execute on function public.open_payment_intent(uuid,uuid,bigint,bigint) to service_role;

create function public.apply_verified_payment(p_intent_id uuid, p_signature text, p_slot bigint)
returns public.tab_payments language plpgsql security definer set search_path = '' as $$
declare v_intent public.tab_payment_intents; v_owed bigint; v_payment public.tab_payments;
begin
  select * into v_intent from public.tab_payment_intents where id = p_intent_id for update;
  if not found then raise exception 'Payment request does not exist'; end if;
  if v_intent.status = 'verified' and v_intent.signature = p_signature then
    select * into v_payment from public.tab_payments where intent_id = p_intent_id;
    return v_payment;
  end if;
  if v_intent.status <> 'pending' or v_intent.expires_at <= now()
    then raise exception 'Payment request expired or was already used'; end if;
  if p_signature !~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$' or p_slot <= v_intent.start_slot
    then raise exception 'Invalid transaction evidence'; end if;
  select coalesce((select sum(amount_units) from public.tab_charges
    where tab_id = v_intent.tab_id and status = 'accepted'),0)
    - coalesce((select sum(amount_units) from public.tab_payments where tab_id = v_intent.tab_id),0)
    into v_owed;
  if v_intent.amount_units > v_owed then raise exception 'Payment exceeds current agreed balance'; end if;
  insert into public.tab_payments(tab_id, intent_id, signature, amount_units, slot)
    values (v_intent.tab_id, p_intent_id, p_signature, v_intent.amount_units, p_slot)
    returning * into v_payment;
  update public.tab_payment_intents set status = 'verified', signature = p_signature
    where id = p_intent_id;
  return v_payment;
end;
$$;
revoke all on function public.apply_verified_payment(uuid,text,bigint) from public, anon, authenticated;
grant execute on function public.apply_verified_payment(uuid,text,bigint) to service_role;

commit;
