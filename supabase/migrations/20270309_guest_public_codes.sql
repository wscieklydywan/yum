-- Public promo codes (members_only = false) for guests checking out without an account.
-- Only the server (service_role) may call these, so anonymous visitors cannot burn code uses directly.

create or replace function public.checkout_code_preview_guest(p_code text)
returns json
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  promo public.promo_codes%rowtype;
begin
  select * into promo from public.promo_codes where code = upper(trim(coalesce(p_code, '')));
  perform private.checkout_validate_promo(promo, null);
  return private.checkout_promo_payload(promo);
end;
$$;

create or replace function public.checkout_claim_code_guest(p_code text)
returns json
language plpgsql
security definer
set search_path to ''
as $$
declare
  promo public.promo_codes%rowtype;
  use_id bigint;
begin
  select * into promo from public.promo_codes where code = upper(trim(coalesce(p_code, ''))) for update;
  perform private.checkout_validate_promo(promo, null);

  update public.promo_codes set uses_count = uses_count + 1 where id = promo.id;
  insert into public.promo_code_uses (promo_id, user_id) values (promo.id, null) returning id into use_id;

  return (private.checkout_promo_payload(promo)::jsonb || jsonb_build_object('restore', jsonb_build_object('promo_id', promo.id, 'use_id', use_id)))::json;
end;
$$;

revoke all on function public.checkout_code_preview_guest(text) from public, anon, authenticated;
revoke all on function public.checkout_claim_code_guest(text) from public, anon, authenticated;
grant execute on function public.checkout_code_preview_guest(text) to service_role;
grant execute on function public.checkout_claim_code_guest(text) to service_role;
