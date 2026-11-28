-- Adds optional due dates and lets a seller record work before a buyer opens the invitation.
-- Apply once after 202611280001_tabs.sql. Existing charges and payment receipts are retained.

begin;

alter table public.tab_charges add column due_date date;

create function public.propose_charge_v2(
  p_tab_id uuid, p_description text, p_amount_units bigint, p_due_date date
) returns public.tab_charges
language plpgsql security definer set search_path = '' as $$
declare v_tab public.tabs; v_charge public.tab_charges;
begin
  select * into v_tab from public.tabs where id = p_tab_id;
  if not found or v_tab.seller_user_id is distinct from auth.uid()
    then raise exception 'Only this tab seller can record work'; end if;
  if char_length(btrim(p_description)) not between 2 and 160
    then raise exception 'Description must be 2 to 160 characters'; end if;
  if p_amount_units is null or p_amount_units < 1 or p_amount_units > 1000000000000000
    then raise exception 'Invalid USDC amount'; end if;
  insert into public.tab_charges(tab_id, description, amount_units, due_date)
    values (p_tab_id, btrim(p_description), p_amount_units, p_due_date)
    returning * into v_charge;
  return v_charge;
end;
$$;

revoke all on function public.propose_charge_v2(uuid,text,bigint,date) from public, anon;
grant execute on function public.propose_charge_v2(uuid,text,bigint,date) to authenticated;

commit;
