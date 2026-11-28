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
