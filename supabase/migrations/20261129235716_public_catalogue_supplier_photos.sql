begin;

set local lock_timeout = '5s';

alter table public.public_catalogue_products
  drop constraint public_catalogue_products_check,
  add constraint public_catalogue_products_check check (
    not visible or (
      verified and photo_url like 'https://%' and source_note <> '' and (
        category <> 'parfums'
        or (bottle is not null and notes <> '')
        or (
          source_note ~ '(?m)^Tarif et disponibilité · https://parfum-inspiration[.]com/products/[a-z0-9-]+$'
          and coalesce(
            photo_url = substring(source_note from '(?m)^Visuel source · (https://cdn[.]shopify[.]com/[^[:space:]]+)$'),
            false
          )
        )
      )
    )
  );

commit;
