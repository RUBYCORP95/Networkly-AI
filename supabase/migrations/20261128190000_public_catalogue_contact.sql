begin;

alter table public.public_catalogues
  add column contact_business text check (char_length(contact_business) <= 120),
  add column contact_email text check (
    char_length(contact_email) <= 254 and contact_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  add column contact_phone text check (char_length(contact_phone) <= 40);

grant update (contact_business, contact_email, contact_phone) on public.public_catalogues to service_role;

commit;
