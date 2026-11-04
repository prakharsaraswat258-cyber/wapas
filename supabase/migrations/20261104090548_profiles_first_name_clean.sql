-- Users can rename themselves straight through the API, which skips the app's
-- name check. The database now refuses blank, padded or multi-line names too.
alter table public.profiles
  drop constraint profiles_first_name_check,
  add constraint profiles_first_name_check
    check (
      first_name is null
      or (
        first_name = btrim(first_name)
        and char_length(first_name) between 1 and 30
        and first_name !~ '[[:cntrl:]]'
      )
    );
