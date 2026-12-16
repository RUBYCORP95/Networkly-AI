begin;

-- Source IDs are from the French product pages on chogangroupspa.com.
-- Keep these entries independent of retail pricing and storefront visibility.
create table public.stock_chogan_products (
  chogan_id bigint primary key check (chogan_id > 0),
  reference text not null unique check (reference ~ '^[A-Z0-9]{1,80}$'),
  title text not null check (char_length(title) between 1 and 120),
  format text not null,
  category text not null,
  photo_url text not null check (photo_url like 'https://cdn.chogangroupspa.com/images/prodotti/%'),
  source_url text generated always as ('https://www.chogangroupspa.com/chogangroup/productDetail/' || chogan_id::text) stored
);
alter table public.stock_chogan_products enable row level security;
revoke all on public.stock_chogan_products from public, anon, authenticated;
grant select on public.stock_chogan_products to service_role;

insert into public.stock_chogan_products(chogan_id,reference,title,format,category,photo_url) values
  (7920, 'AN01B', 'Shampoing pour chiens', '250 ml', 'Animaux', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR16938981270.jpg'),
  (7875, 'AN02B', 'Spray répulsif anti-tiques pour les chiens', '150 ml', 'Animaux', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR16890876180.png'),
  (15546, 'COPC001', 'Roséa – bougie parfumée Cooperativa Profumieri', '400 g', 'Bougies', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR178913046801_ROSEA.jpg'),
  (15551, 'COPC003', 'Muské – bougie parfumée Cooperativa Profumieri', '400 g', 'Bougies', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR178913104501_muske.jpg'),
  (15566, 'COPC005', 'Lavéa – bougie parfumée Cooperativa Profumieri', '400 g', 'Bougies', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR178913145301_LAVEA.jpg'),
  (15576, 'COPC006', 'Lavéa – bougie parfumée Cooperativa Profumieri', '190 g', 'Bougies', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR178913145311_LAVEA.jpg'),
  (15571, 'COPC007', 'Mélia – bougie parfumée', '400 g', 'Bougies', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR178913190901_MELIA.jpg'),
  (15591, 'COPC009', 'Noiré – bougie parfumée', '400 g', 'Bougies', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR178913286301_noire.jpg'),
  (15596, 'COPC010', 'Noiré – bougie parfumée', '190 g', 'Bougies', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR178913286311_noire.jpg'),
  (8230, 'CR11B', 'Nettoyant dermo-purifiant anti-acné à l’acide salicylique', '260 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17195830480cr11b.jpg'),
  (7672, 'CR13B', 'Lait nettoyant', '150 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17153237310.jpg'),
  (7671, 'CR14B', 'Lotion tonique visage pour les peaux délicates et sensibles', '150 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17065405630.jpg'),
  (7913, 'CR17B', 'Gel aloe vera 98% bio', '150 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17228624080CR17B_copia_2.jpg'),
  (7874, 'CR23B', 'Spray de premiers secours à 98 % d’aloe vera', '150 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/16892493600.jpg'),
  (7673, 'CR26B', 'Lotion tonique pour les peaux impures et acnéiques', '150 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17065408580.jpg'),
  (8447, 'CR28B', 'Crème mains à la camomille', '75 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17098949000.jpg'),
  (7970, 'CR30B', 'Crème corps à l’aloe vera', '150 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17495557510CR30B_copia_2.jpg'),
  (8487, 'CR31B', 'Crème mains à l’aloe vera', '75 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17127538890.jpg'),
  (7914, 'CR34B', 'Crème corporelle à la noix de coco', '150 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17228623750CR34B_copia_2.jpg'),
  (8846, 'LO001', 'Clarizent™ - mélange expectorant', '10 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17308112380LO001.jpg'),
  (8847, 'LO002', 'Armozent™ - mélange calmant', '10 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17308112550LO002.jpg'),
  (8848, 'LO003', 'Dynazent™ - mélange énergisant', '10 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17308112720LO003.jpg'),
  (8849, 'LO004', 'Munozent™ - mélange immunostimulant', '10 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17308112870LO004.jpg'),
  (8851, 'LO005', 'Lyphazent™ - mélange drainant', '10 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17308113020LO005.jpg'),
  (8850, 'LO006', 'Revizent™ – mélange multifonctionnel', '50 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17623326110PR17308113190LO006.jpg'),
  (8840, 'LO007', 'Ultra oil™ – mélange d’huiles végétales à l’action apaisante et adoucissante', '50 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR1730821651024-11-04_LO007_IMG-PRODOTTO.jpg'),
  (8841, 'LO008', 'Ultra oil™ – mélange d’huiles végétales à l’action assouplissante et régénératrice', '50 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17623323830PR1730821711024-11-04_LO008_-IMG-PRODOTTO.jpg'),
  (8842, 'LO009', 'Ultra oil™ – mélange d’huiles végétales à l’action antioxydante et illuminatrice', '50 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17623324420PR1730821749024-11-04_LO009_IMG-PRODOTTO.jpg'),
  (8843, 'LO010', 'Ultra oil™ – mélange d’huiles végétales à l’action repulpante et hydratante', '50 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17623325000PR1730821787024-11-04_LO010_IMG-PRODOTTO.jpg'),
  (8844, 'LO011', 'Ultra oil™ – mélange de beurres et d''huiles végétales à l''action nourrissante et restructurante', '80 g', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17623325600PR1730811402024-11-04_LO011_IMG-PRODOTTO.jpg'),
  (8845, 'LO012', 'Ultra oil™ – mélange d’huiles végétales à l’action antibactérienne et antiseptique', '50 ml', 'Huiles et mélanges', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR1730885615024-11-04_LO012_IMG-PRODOTTO.jpg'),
  (9178, 'MD01B', 'Pommade à l''ichtyol 9,8%', '30 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17430913870MD01B_copia_2.jpg'),
  (8471, 'MD03B', 'Gel apaisant pour les coups de soleil', '50 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17110210390.jpg'),
  (7811, 'MD04B', 'Gel apaisant anti-démangeaison', '75 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR16879621360.jpg'),
  (8622, 'MD05B', 'Pommade balsamique', '50 ml', 'Soins', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17174120770MD05B_RENDER.jpg'),
  (8073, 'RSP02B', 'Crème de savon au thé vert', '1 L', 'Hygiène', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17192356771RSP02B.jpg'),
  (8015, 'TCOV004', 'Étui à parfum de poche – Monogram rope - rouge et vert', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR16990006700.jpg'),
  (8016, 'TCOV005', 'Étui à parfum de poche – Monogram rope – blanc et turquoise', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR16990006840.jpg'),
  (8017, 'TCOV006', 'Étui à parfum de poche – Hypnotic rhombus – vert et jaune', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR16990007000.jpg'),
  (10728, 'TCOV008', 'Étui à parfum de poche Timeless – Bordeaux', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17575095230Cover-Elegant-Red.jpg'),
  (10733, 'TCOV009', 'Étui à parfum de poche Timeless – Noir', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17575101800Cover-Elegant-Black.jpg'),
  (10738, 'TCOV010', 'Étui à parfum de poche Modern – Taupe', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17575110920Cover-Colorful-White.jpg'),
  (10743, 'TCOV011', 'Étui à parfum de poche Modern – Lilas', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17575114290Cover-Colorful-Lilac.jpg'),
  (10748, 'TCOV012', 'Étui à parfum de poche Modern – Vert', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17575119740Cover-Colorful-Green.jpg'),
  (13516, 'TCOV014', 'Étui à parfum de poche Modern – Rose', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17848179840TCOV014.jpg'),
  (13511, 'TCOV015', 'Étui à parfum de poche Modern – Mocha Mousse', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR17848181620TCOV15_MOCHA-MOUSSE.jpg'),
  (15266, 'TCOV016', 'Étui à parfum de poche Modern – Bleu et Violet', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR179250253701_TCOV16.jpg'),
  (15271, 'TCOV017', 'Étui à parfum de poche Modern – Rose et Marron', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR179250267201_TCOV17.jpg'),
  (15276, 'TCOV018', 'Étui à parfum de poche Modern – Fuchsia et Rouge', 'Étui', 'Accessoires parfum', 'https://cdn.chogangroupspa.com/images/prodotti/big/PR179250270601_.jpg');

create or replace view public.stock_import_products with (security_invoker = true) as
select id, reference, title, format, category, photo_url
from public.public_catalogue_products
where (visible and verified)
   or (reference in ('SBM001','SBM002','SBM003','SBM004','SBM005') and title ilike 'LUSH CLOUD%')
union all
select -s.chogan_id, s.reference, s.title, s.format, s.category, s.photo_url
from public.stock_chogan_products s
where not exists (
  select from public.public_catalogue_products p
  where lower(btrim(p.reference)) = lower(s.reference)
);
revoke all on public.stock_import_products from public, anon, authenticated;
grant select on public.stock_import_products to service_role;

commit;
