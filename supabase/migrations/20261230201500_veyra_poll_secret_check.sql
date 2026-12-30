-- Scheduler secret is generated and kept in Vault; it is never displayed or committed.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'veyra_poll_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'veyra_poll_secret');
  end if;
end $$;

create or replace function public.veyra_verify_poll_secret(p_secret text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets
                 where name = 'veyra_poll_secret' and decrypted_secret = p_secret);
$$;
revoke all on function public.veyra_verify_poll_secret(text) from public, anon, authenticated;
grant execute on function public.veyra_verify_poll_secret(text) to service_role;
