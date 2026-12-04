-- Ochrona przed multikontami: blokada tymczasowych skrzynek i aliasów tego samego maila
-- (jan.kowalski+1@gmail.com, j.a.n.kowalski@gmail.com = jankowalski@gmail.com).
-- Numer telefonu jest już unikalny (profiles_phone_key), sam e-mail pilnuje Supabase Auth.

create table if not exists private.disposable_email_domains (domain text primary key);

insert into private.disposable_email_domains (domain) values
  ('10minutemail.com'),('10minutemail.net'),('10minemail.com'),('20minutemail.com'),('33mail.com'),('anonbox.net'),('anonaddy.me'),
  ('burnermail.io'),('byom.de'),('cock.li'),('crazymailing.com'),('cs.email'),('deadaddress.com'),('discard.email'),('discardmail.com'),
  ('disposablemail.com'),('dispostable.com'),('dropmail.me'),('duck.com'),('emailondeck.com'),('emailfake.com'),('emailtemporanea.net'),
  ('email-temp.com'),('emltmp.com'),('fakeinbox.com'),('fakemail.net'),('fakemailgenerator.com'),('firemailbox.club'),('getairmail.com'),
  ('getnada.com'),('guerrillamail.biz'),('guerrillamail.com'),('guerrillamail.de'),('guerrillamail.info'),('guerrillamail.net'),
  ('guerrillamail.org'),('guerrillamailblock.com'),('grr.la'),('harakirimail.com'),('inboxbear.com'),('inboxkitten.com'),('incognitomail.org'),
  ('jetable.org'),('kurzepost.de'),('lroid.com'),('mail.tm'),('mail-temp.com'),('mail7.io'),('maildrop.cc'),('mailcatch.com'),('maildim.com'),
  ('mailinator.com'),('mailinator.net'),('mailinator2.com'),('mailnesia.com'),('mailpoof.com'),('mailsac.com'),('mailtemp.info'),('mailtothis.com'),
  ('mintemail.com'),('mohmal.com'),('moakt.com'),('mytemp.email'),('mytrashmail.com'),('nada.email'),('nowmymail.com'),('one-time.email'),
  ('pokemail.net'),('proxymail.eu'),('rcpt.at'),('rootfest.net'),('sharklasers.com'),('simplelogin.com'),('simplelogin.co'),('slipry.net'),
  ('spam4.me'),('spambog.com'),('spamgourmet.com'),('spamex.com'),('spaml.com'),('tafmail.com'),('temp-mail.io'),('temp-mail.org'),('tempail.com'),
  ('tempinbox.com'),('tempmail.com'),('tempmail.dev'),('tempmail.net'),('tempmail.plus'),('tempmailo.com'),('tempmailaddress.com'),('tempr.email'),
  ('tempumail.com'),('throwawaymail.com'),('throwam.com'),('tmail.ws'),('tmpmail.net'),('tmpmail.org'),('tmpbox.net'),('trash-mail.com'),
  ('trashmail.com'),('trashmail.de'),('trashmail.net'),('trashmail.ws'),('trbvm.com'),('vomoto.com'),('wegwerfmail.de'),('wegwerfmail.net'),
  ('yopmail.com'),('yopmail.fr'),('yopmail.net'),('zetmail.com'),('emailnax.com'),('fexpost.com'),('fexbox.org'),('mailbox.in.ua'),
  ('minuteinbox.com'),('linshiyouxiang.net'),('chacuo.net'),('tempmailbox.com'),('spamdecoy.net'),('tempemail.co'),('etempmail.net'),
  ('1secmail.com'),('1secmail.net'),('1secmail.org'),('esiix.com'),('wwjmp.com'),('xojxe.com'),('yoggm.com'),('kzccv.com'),('qiott.com'),
  ('vjuum.com'),('laafd.com'),('txcct.com'),('dpptd.com'),('rteet.com'),('dcctb.com'),('icznn.com'),('ezztt.com'),('tmmbt.com'),('mailto.plus'),
  ('fextemp.com'),('any.pink'),('merepost.com'),('emlpro.com'),('emlhub.com'),('freeml.net'),('tempmail.us.com'),('mail.gw'),('somoj.com'),
  ('sofrge.com'),('cyclelove.cc'),('bheps.com'),('dygovil.com'),('ruutukf.com'),('wuuvo.com'),('jxpomup.com'),('mailshan.com'),('nqmo.com'),
  ('tmails.net'),('tmail.gg'),('cuvox.de'),('dayrep.com'),('einrot.com'),('fleckens.hu'),('gustr.com'),('jourrapide.com'),('rhyta.com'),
  ('superrito.com'),('teleworm.us'),('armyspy.com')
on conflict do nothing;

create or replace function private.email_canonical(p_email text)
returns text language sql immutable set search_path = '' as $$
  with parts as (
    select split_part(lower(trim(p_email)), '@', 1) as local_part, split_part(lower(trim(p_email)), '@', 2) as domain
  ), cleaned as (
    select
      case when domain in ('gmail.com', 'googlemail.com')
        then replace(split_part(local_part, '+', 1), '.', '')
        else split_part(local_part, '+', 1) end as local_part,
      case when domain = 'googlemail.com' then 'gmail.com' else domain end as domain
    from parts
  )
  select local_part || '@' || domain from cleaned;
$$;

-- 'ok' | 'invalid' | 'disposable' | 'alias_taken'
create or replace function private.email_problem(p_email text, p_user uuid default null)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_domain text := split_part(lower(trim(coalesce(p_email, ''))), '@', 2);
begin
  if v_domain = '' or position('.' in v_domain) = 0 then return 'invalid'; end if;
  if exists (
    select 1 from private.disposable_email_domains d
    where v_domain = d.domain or v_domain like '%.' || d.domain
  ) then return 'disposable'; end if;
  if exists (
    select 1 from auth.users u
    where (p_user is null or u.id <> p_user) and u.email is not null
      and lower(u.email) <> lower(trim(p_email))
      and private.email_canonical(u.email) = private.email_canonical(p_email)
  ) then return 'alias_taken'; end if;
  return 'ok';
end;
$$;

-- Sprawdzenie przed rejestracją, żeby pokazać czytelny komunikat. Prawdziwa blokada jest w triggerze niżej.
create or replace function public.club_email_check(p_email text)
returns text language sql stable security definer set search_path = '' as $$
  select private.email_problem(left(p_email, 254));
$$;
revoke all on function public.club_email_check(text) from public;
grant execute on function public.club_email_check(text) to anon, authenticated;

create or replace function private.guard_signup_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  problem text;
begin
  if new.email is null then return new; end if;
  problem := private.email_problem(new.email, new.id);
  if problem in ('disposable', 'alias_taken') then
    raise exception 'signup_email_%', problem using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_signup_email on auth.users;
create trigger guard_signup_email before insert on auth.users
  for each row execute function private.guard_signup_email();

-- Zadanie „Poleć znajomym” → udostępnienie na Facebooku.
update public.christmas_challenges
set title = 'Udostępnij na Facebooku',
    description = 'Udostępnij świąteczną akcję Yummy na swoim Facebooku.'
where key = 'share';
