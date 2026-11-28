begin;

alter table public.public_catalogues
  add column name text not null default 'TESAMI'
  check (char_length(name) between 1 and 40 and name = btrim(name) and name !~ '[[:cntrl:]]');

grant insert (name), update (name) on public.public_catalogues to service_role;

commit;
