begin;

alter table public.public_catalogue_products
  add column draft_photo_path text check (draft_photo_path ~ '^[0-9]{1,18}/[a-f0-9]{64}\.webp$'),
  drop constraint public_catalogue_products_bottle_check,
  drop constraint public_catalogue_products_check,
  add constraint public_catalogue_products_bottle_check check (bottle in ('noir','blanc','mixte')),
  add constraint public_catalogue_products_check check (
    not visible or (
      verified and photo_url like 'https://%' and source_note <> '' and
      (category <> 'parfums' or (bottle is not null and notes <> ''))
    )
  );


insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalogue-draft-visuals', 'catalogue-draft-visuals', false, 1048576, array['image/webp']);

commit;
