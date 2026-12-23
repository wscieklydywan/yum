-- Facebook share / Google review submissions push a bare "refresh" signal on the private workshop:reviews topic.
-- Managers (admin, szef) refetch the review lists and the pending badges only when a submission actually changes,
-- instead of polling every minute.

drop trigger if exists share_reviews_workshop_broadcast on public.christmas_share_reviews;
create trigger share_reviews_workshop_broadcast
  after insert or update or delete on public.christmas_share_reviews
  for each statement execute function private.broadcast_workshop_refresh('workshop:reviews');

drop trigger if exists google_reviews_workshop_broadcast on public.christmas_google_reviews;
create trigger google_reviews_workshop_broadcast
  after insert or update or delete on public.christmas_google_reviews
  for each statement execute function private.broadcast_workshop_refresh('workshop:reviews');

drop policy if exists workshop_broadcast_read on realtime.messages;
create policy workshop_broadcast_read on realtime.messages
  for select to authenticated
  using (
    extension = 'broadcast'
    and (
      ((select realtime.topic()) = 'workshop:orders'
        and (select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner']))
      or ((select realtime.topic()) = 'workshop:delivery'
        and (select private.user_role()) = 'kierowca')
      or ((select realtime.topic()) = any (array['workshop:menu', 'workshop:settings'])
        and (select private.user_role()) = any (array['admin', 'szef', 'kuchnia', 'kelner', 'kierowca']))
      or ((select realtime.topic()) = 'workshop:points'
        and (select private.user_role()) = any (array['admin', 'szef', 'kelner']))
      or ((select realtime.topic()) = 'workshop:reviews'
        and (select private.user_role()) = any (array['admin', 'szef']))
    )
  );
