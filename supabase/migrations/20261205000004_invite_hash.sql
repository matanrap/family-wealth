-- accept_invitation used pgcrypto's digest(), which on Supabase lives in the
-- `extensions` schema and is not on this function's search_path, so every invite
-- failed. Postgres' built-in sha256() gives the same hex hash with no extension.
create or replace function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.household_invitations;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into inv from public.household_invitations
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and accepted_at is null and expires_at > now();
  if inv.id is null then raise exception 'invalid or expired invitation' using errcode = '42501'; end if;
  if lower(inv.email) <> lower((select email from auth.users where id = auth.uid())) then
    raise exception 'invitation was sent to another email' using errcode = '42501';
  end if;
  insert into public.household_members(household_id, user_id, role) values (inv.household_id, auth.uid(), 'member') on conflict do nothing;
  if inv.owner_id is not null then update public.owners set user_id = auth.uid() where id = inv.owner_id and household_id = inv.household_id; end if;
  update public.household_invitations set accepted_at = now() where id = inv.id;
  return inv.household_id;
end $$;
