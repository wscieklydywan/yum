-- Workshop decisions for the Facebook share task. Approval awards the Stars immediately, so the customer does not claim it.

create or replace function public.christmas_share_review_list()
returns json
language sql
stable security definer
set search_path to ''
as $$
  select coalesce(json_agg(row_to_json(r) order by r.status <> 'pending', r.submitted_at desc), '[]'::json)
  from (
    select rv.user_id, rv.status, rv.submitted_at, rv.reviewed_at,
      p.full_name, p.email,
      l.code,
      (select count(*) from public.christmas_share_visits v where v.code = l.code)::int as visits,
      (select count(*) from public.christmas_share_visits v where v.code = l.code and v.created_at >= rv.submitted_at)::int as visits_since
    from public.christmas_share_reviews rv
    join public.profiles p on p.id = rv.user_id
    left join public.christmas_share_links l on l.user_id = rv.user_id
    where rv.status = 'pending' or rv.reviewed_at > now() - interval '14 days'
    limit 300
  ) r;
$$;

revoke all on function public.christmas_share_review_list() from public, anon, authenticated;
grant execute on function public.christmas_share_review_list() to service_role;

create or replace function public.christmas_share_decide(p_user uuid, p_approve boolean, p_reviewer uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  c public.christmas_challenges;
  current_status text;
begin
  select status into current_status from public.christmas_share_reviews where user_id = p_user for update;
  if current_status is null then raise exception 'review_missing' using errcode = 'P0002'; end if;
  if current_status = 'approved' then return 'approved'; end if;

  if not p_approve then
    update public.christmas_share_reviews set status = 'rejected', reviewed_at = now(), reviewed_by = p_reviewer where user_id = p_user;
    return 'rejected';
  end if;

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

update public.christmas_challenges
set description = 'Udostępnij swój link na Facebooku.'
where key = 'share';
