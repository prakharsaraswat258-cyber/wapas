-- Phase 04 review fixes.
-- 1. Only ID cards carry a name initial, so an initial can't stand in for the
--    hidden question on other items (rule PO1, also for direct API writes).
-- 2. Once a post has a hidden question it can't be changed: the answer can't
--    be changed either, and phase 05 compares claims against both.

create or replace function private.found_posts_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  category_slug text;
begin
  if tg_op = 'INSERT' then
    while new.short_id is null
      or exists (select 1 from public.found_posts fp where fp.short_id = new.short_id) loop
      new.short_id := private.new_short_id();
    end loop;

    if new.closes_at is null then
      -- Open window: 60 days, or 3 days when left where found.
      new.closes_at := new.created_at
        + case when new.status = 'left_in_place' then interval '3 days' else interval '60 days' end;
    end if;
  else
    if old.hidden_question is not null and new.hidden_question is distinct from old.hidden_question then
      raise exception 'The hidden question can''t be changed after posting'
        using errcode = 'check_violation';
    end if;
    if new.status is distinct from old.status and new.closes_at is not distinct from old.closes_at then
      if new.status = 'left_in_place' then
        new.closes_at := least(old.closes_at, now() + interval '3 days');
      elsif old.status = 'left_in_place' and new.status in ('with_finder', 'at_desk') then
        new.closes_at := greatest(old.closes_at, new.created_at + interval '60 days');
      end if;
    end if;
  end if;

  select c.slug into category_slug from public.categories c where c.id = new.category_id;
  if category_slug = 'id-card' and (not new.photo_is_private or new.id_initial is null) then
    raise exception 'ID-card posts need a private photo and a name initial'
      using errcode = 'check_violation';
  end if;
  if category_slug is distinct from 'id-card' and new.id_initial is not null then
    raise exception 'Only ID cards have a name initial'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

-- Keeping the item needs a hidden question, unless it's an ID card.
drop policy "Finders post found items" on public.found_posts;
create policy "Finders post found items"
on public.found_posts for insert
to authenticated
with check (
  finder_id = (select auth.uid())
  and not seeded_by_founder
  and not is_sample
  and status in ('with_finder', 'at_desk', 'left_in_place')
  and photo_path = (select auth.uid())::text || '/' || id::text || '.jpg'
  and thumb_path = (select auth.uid())::text || '/' || id::text || '-thumb.jpg'
  and (
    status <> 'with_finder'
    or hidden_question is not null
    or exists (select 1 from public.categories c where c.id = category_id and c.slug = 'id-card')
  )
  and (select private.is_active_member())
);

drop policy "Finders update their own open posts" on public.found_posts;
create policy "Finders update their own open posts"
on public.found_posts for update
to authenticated
using (
  finder_id = (select auth.uid())
  and status in ('with_finder', 'at_desk', 'left_in_place')
  and (select private.is_active_member())
)
with check (
  finder_id = (select auth.uid())
  and status in ('with_finder', 'at_desk', 'left_in_place', 'unclaimed_closed')
  and (
    status <> 'with_finder'
    or hidden_question is not null
    or exists (select 1 from public.categories c where c.id = category_id and c.slug = 'id-card')
  )
  and (select private.is_active_member())
);
