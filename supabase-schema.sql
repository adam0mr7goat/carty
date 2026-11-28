-- Run once in Supabase Dashboard → SQL Editor → New query.
-- Row Level Security makes each signed-in user see and change only their own records.

create table if not exists public.carty_binders (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null
);

create table if not exists public.carty_cards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null
);

create index if not exists carty_binders_user_id_idx on public.carty_binders(user_id);
create index if not exists carty_cards_user_id_idx on public.carty_cards(user_id);

alter table public.carty_binders enable row level security;
alter table public.carty_cards enable row level security;

revoke all on table public.carty_binders from anon, authenticated;
revoke all on table public.carty_cards from anon, authenticated;
grant select, insert, update, delete on table public.carty_binders to authenticated;
grant select, insert, update, delete on table public.carty_cards to authenticated;

drop policy if exists "Users manage their own binders" on public.carty_binders;
create policy "Users manage their own binders"
  on public.carty_binders for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users manage their own cards" on public.carty_cards;
create policy "Users manage their own cards"
  on public.carty_cards for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- A friend connection is private until the recipient accepts it.
create table if not exists public.carty_friend_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint carty_friend_requests_not_self check (requester_id <> recipient_id),
  constraint carty_friend_requests_unique_pair unique (requester_id, recipient_id)
);

create index if not exists carty_friend_requests_recipient_idx
  on public.carty_friend_requests(recipient_id, accepted_at);
create index if not exists carty_friend_requests_requester_idx
  on public.carty_friend_requests(requester_id, accepted_at);

alter table public.carty_friend_requests enable row level security;
revoke all on table public.carty_friend_requests from anon, authenticated;
grant select, insert, delete on table public.carty_friend_requests to authenticated;

drop policy if exists "Users view their own friend requests" on public.carty_friend_requests;
create policy "Users view their own friend requests"
  on public.carty_friend_requests for select to authenticated
  using (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()));

drop policy if exists "Users send friend requests" on public.carty_friend_requests;
create policy "Users send friend requests"
  on public.carty_friend_requests for insert to authenticated
  with check (requester_id = (select auth.uid()) and accepted_at is null);

drop policy if exists "Users cancel or remove a friend request" on public.carty_friend_requests;
create policy "Users cancel or remove a friend request"
  on public.carty_friend_requests for delete to authenticated
  using (requester_id = (select auth.uid()) or recipient_id = (select auth.uid()));

create or replace function public.carty_request_friend(p_email text)
returns text
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_me uuid := auth.uid();
  v_friend uuid;
  v_existing public.carty_friend_requests%rowtype;
begin
  if v_me is null then raise exception 'Please sign in first.'; end if;
  select id into v_friend from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v_friend is null then raise exception 'No Carty account found for that email.'; end if;
  if v_friend = v_me then raise exception 'You cannot add yourself.'; end if;

  select * into v_existing from public.carty_friend_requests
    where (requester_id = v_me and recipient_id = v_friend)
       or (requester_id = v_friend and recipient_id = v_me)
    order by (accepted_at is not null) desc limit 1;
  if found then
    if v_existing.accepted_at is not null then return 'already_connected'; end if;
    if v_existing.requester_id = v_friend then
      update public.carty_friend_requests set accepted_at = now() where id = v_existing.id;
      return 'connected';
    end if;
    return 'request_exists';
  end if;

  insert into public.carty_friend_requests(requester_id, recipient_id) values (v_me, v_friend);
  return 'request_sent';
end;
$$;

create or replace function public.carty_friend_requests_for_me()
returns table(id uuid, direction text, friend_id uuid, display_name text)
language sql
security definer
set search_path = public, auth, pg_temp
as $$
  select r.id, 'incoming'::text, u.id,
    coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1))
  from public.carty_friend_requests r join auth.users u on u.id = r.requester_id
  where r.recipient_id = auth.uid() and r.accepted_at is null
  union all
  select r.id, 'outgoing'::text, u.id,
    coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1))
  from public.carty_friend_requests r join auth.users u on u.id = r.recipient_id
  where r.requester_id = auth.uid() and r.accepted_at is null;
$$;

create or replace function public.carty_accept_friend_request(p_request_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare v_rows integer;
begin
  update public.carty_friend_requests set accepted_at = now()
    where id = p_request_id and recipient_id = auth.uid() and accepted_at is null;
  get diagnostics v_rows = row_count;
  return v_rows = 1;
end;
$$;

create or replace function public.carty_friend_counts()
returns table(friend_id uuid, display_name text, card_count bigint)
language sql
security definer
set search_path = public, auth, pg_temp
as $$
  with peers as (
    select case when requester_id = auth.uid() then recipient_id else requester_id end as peer_id
    from public.carty_friend_requests
    where accepted_at is not null and (requester_id = auth.uid() or recipient_id = auth.uid())
  ), unique_peers as (select distinct peer_id from peers)
  select u.id,
    coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1)),
    (select count(*) from public.carty_cards c where c.user_id = u.id)
  from unique_peers p join auth.users u on u.id = p.peer_id;
$$;

create or replace function public.carty_remove_friend(p_friend_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare v_rows integer;
begin
  delete from public.carty_friend_requests
    where accepted_at is not null
      and ((requester_id = auth.uid() and recipient_id = p_friend_id)
        or (requester_id = p_friend_id and recipient_id = auth.uid()));
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

revoke all on function public.carty_request_friend(text) from public, anon;
revoke all on function public.carty_friend_requests_for_me() from public, anon;
revoke all on function public.carty_accept_friend_request(uuid) from public, anon;
revoke all on function public.carty_friend_counts() from public, anon;
revoke all on function public.carty_remove_friend(uuid) from public, anon;
grant execute on function public.carty_request_friend(text) to authenticated;
grant execute on function public.carty_friend_requests_for_me() to authenticated;
grant execute on function public.carty_accept_friend_request(uuid) to authenticated;
grant execute on function public.carty_friend_counts() to authenticated;
grant execute on function public.carty_remove_friend(uuid) to authenticated;
