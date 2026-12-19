-- ============================================================================
-- KH EXAM V5.0 — Closed-App Background Web Push Subscriptions Table & RPC
-- Run this in Supabase Dashboard > SQL Editor > New query > Run
-- ============================================================================

create table if not exists public.kh_push_subscriptions (
  endpoint text primary key,
  user_key text not null,
  subscription jsonb not null,
  muted_groups jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists idx_kh_push_user on public.kh_push_subscriptions(user_key);

alter table public.kh_push_subscriptions enable row level security;
revoke all on public.kh_push_subscriptions from anon, authenticated;

create or replace function public.kh_v5_save_push_sub(
  p_user_key text,
  p_subscription jsonb,
  p_muted_groups jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  ep text := coalesce(p_subscription->>'endpoint', '');
  k text := lower(trim(coalesce(p_user_key, '')));
begin
  if ep = '' or k = '' then
    return jsonb_build_object('ok', false, 'error', 'INVALID_SUB');
  end if;
  insert into public.kh_push_subscriptions(endpoint, user_key, subscription, muted_groups, updated_at)
  values (ep, k, p_subscription, coalesce(p_muted_groups, '{}'::jsonb), now())
  on conflict (endpoint) do update set
    user_key = excluded.user_key,
    subscription = excluded.subscription,
    muted_groups = excluded.muted_groups,
    updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.kh_v5_save_push_sub(text, jsonb, jsonb) to anon, authenticated;
