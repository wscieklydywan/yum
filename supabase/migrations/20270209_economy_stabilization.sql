-- Stabilizes the Stars economy: the Facebook share is only reviewed with a pasted post link, free Stars without a purchase drop to ~460, points payment is capped at 20%.

create or replace function public.christmas_share_submit()
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  return coalesce((select status from public.christmas_share_reviews where user_id = uid and post_url is not null), 'none');
end;
$$;

create or replace function public.christmas_share_decide(p_user uuid, p_approve boolean, p_reviewer uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  c public.christmas_challenges;
  current_status text;
  current_url text;
begin
  select status, post_url into current_status, current_url from public.christmas_share_reviews where user_id = p_user for update;
  if current_status is null then raise exception 'review_missing' using errcode = 'P0002'; end if;
  if current_status = 'approved' then return 'approved'; end if;

  if not p_approve then
    update public.christmas_share_reviews set status = 'rejected', reviewed_at = now(), reviewed_by = p_reviewer where user_id = p_user;
    return 'rejected';
  end if;

  if current_url is null then raise exception 'post_url_missing' using errcode = 'P0001'; end if;

  update public.christmas_share_reviews set status = 'approved', reviewed_at = now(), reviewed_by = p_reviewer where user_id = p_user;

  select * into c from public.christmas_challenges where key = 'share';
  if found and not exists (select 1 from public.christmas_challenge_claims where user_id = p_user and key = 'share') then
    insert into public.christmas_challenge_claims (user_id, key, stars, code) values (p_user, 'share', c.stars, null);
    if c.stars > 0 then
      update public.profiles set points = points + c.stars where id = p_user;
      insert into public.point_transactions (user_id, amount, kind, note) values (p_user, c.stars, 'challenge', 'Wyzwanie: ' || c.title);
    end if;
  end if;
  return 'approved';
end;
$$;

revoke all on function public.christmas_share_decide(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function public.christmas_share_decide(uuid, boolean, uuid) to service_role;

create or replace function public.christmas_share_review_list()
returns json
language sql
stable security definer
set search_path to ''
as $$
  select coalesce(json_agg(row_to_json(r) order by r.status <> 'pending', r.submitted_at desc), '[]'::json)
  from (
    select rv.user_id, rv.status, rv.submitted_at, rv.reviewed_at, rv.post_url,
      p.full_name, p.email,
      l.code,
      (select count(*) from public.christmas_share_visits v where v.code = l.code)::int as visits,
      (select count(*) from public.christmas_share_visits v where v.code = l.code and v.created_at >= rv.submitted_at)::int as visits_since
    from public.christmas_share_reviews rv
    join public.profiles p on p.id = rv.user_id
    left join public.christmas_share_links l on l.user_id = rv.user_id
    where rv.post_url is not null
      and (rv.status = 'pending' or rv.reviewed_at > now() - interval '14 days')
    limit 300
  ) r;
$$;

revoke all on function public.christmas_share_review_list() from public, anon, authenticated;
grant execute on function public.christmas_share_review_list() to service_role;

update public.christmas_challenges set stars = 150, description = 'Udostępnij post na Facebooku i wklej link do niego. Po sprawdzeniu dopiszemy Stars.' where key = 'share';
update public.christmas_challenges set stars = 30 where key in ('push', 'email', 'install');
update public.christmas_challenges set stars = 20 where key = 'advent_7';
update public.christmas_challenges set stars = 10 where key in ('game_10', 'gift_50');
update public.christmas_challenges set stars = 20 where key in ('game_25', 'gift_150');
update public.christmas_challenges set stars = 30 where key = 'game_50';
update public.christmas_challenges set stars = 50 where key = 'order_1';

update public.christmas_settings set runner_up_stars = 50, gift_runner_up_stars = 30 where id = 1 and finalized_at is null;

update public.restaurant_settings set points_payment_max_percent = 20 where points_payment_max_percent > 20;
