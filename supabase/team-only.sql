-- Not enabled. To turn team-only on: set VITE_TEAM_ONLY=true in Vercel AND enable this hook in Supabase → Authentication → Hooks.
-- Run this file once in the Supabase SQL editor, then pick "public.team_only_before_user_created" as the "Before User Created" hook.

create table if not exists public.team_invites (email text primary key);
alter table public.team_invites enable row level security; -- the hook runs as supabase_auth_admin, which does not bypass RLS, so it gets a select policy below

create or replace function public.team_only_before_user_created(event jsonb)
returns jsonb
language plpgsql
as $$
declare
  addr text := lower(trim(event->'user'->>'email'));
begin
  if addr like '%@ugenticai.com'
     or addr like '%@soaringmedia.in'
     or exists (select 1 from public.team_invites i where i.email = addr) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'This app is for the Agentix team.'));
end;
$$;

grant execute on function public.team_only_before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.team_only_before_user_created(jsonb) from authenticated, anon, public;
grant usage on schema public to supabase_auth_admin;
grant select on table public.team_invites to supabase_auth_admin;
create policy "auth admin reads invites" on public.team_invites for select to supabase_auth_admin using (true);
