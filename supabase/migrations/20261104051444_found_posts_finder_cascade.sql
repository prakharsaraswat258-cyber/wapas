-- Rule P3: when a user deletes their account, their found posts are deleted too.
-- (The first migration used "on delete set null", which would have left them
-- public and looking like founder-seeded posts.)
alter table public.found_posts
  drop constraint found_posts_finder_id_fkey,
  add constraint found_posts_finder_id_fkey
    foreign key (finder_id) references public.profiles (id) on delete cascade;
