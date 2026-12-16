begin;
create table public.tesami_stock (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users on delete cascade,
 product bigint not null references public.public_catalogue_products(id),
 qty integer not null check(qty>=0),
 threshold integer not null default 0 check(threshold>=0),
 cost numeric(10,2) check(cost>=0),
 shared boolean not null default false,
 location text not null default '' check(length(location)<=80),
 revision integer not null default 1,
 unique(owner_id,product)
);
create table public.tesami_requests (
 id uuid primary key default gen_random_uuid(),
 stock uuid not null references public.tesami_stock on delete cascade,
 buyer uuid not null references auth.users on delete cascade,
 amount integer not null check(amount>0),
 state text not null default 'pending' check(state in ('pending','accepted','ready','sent','done','cancelled','refused')),
 mode text not null check(mode in ('Don','Échange','Cession')),
 delivery text not null check(delivery in ('Sur place','Expédition')),
 contact text not null check(length(contact) between 1 and 120),
 updated timestamptz not null default now(),
 deadline timestamptz default now()+interval '48 hours'
);
create index on public.tesami_requests(stock,state);
create index on public.tesami_requests(buyer);
create table public.tesami_log (
 id bigint generated always as identity primary key,
 stock uuid not null references public.tesami_stock on delete cascade,
 previous integer not null, current_qty integer not null,
 actor uuid, reason text not null, created timestamptz not null default now()
);
alter table public.tesami_stock enable row level security;
alter table public.tesami_requests enable row level security;
alter table public.tesami_log enable row level security;
revoke all on public.tesami_stock,public.tesami_requests,public.tesami_log from public,anon,authenticated;
grant all on public.tesami_stock,public.tesami_requests,public.tesami_log to service_role;

create view public.tesami_inventory with (security_invoker=true) as
 select s.*,p.title,p.reference,p.category,p.photo_url,
 p.visible and p.verified and s.shared and exists(
 select from public.profiles u where u.id=s.owner_id and u.account_status is distinct from 'suspended'
 and (u.is_admin or exists(select from public.lead_team_memberships m where m.user_id=u.id and m.status='verified'))
 ) as listed,
 s.qty-coalesce((select sum(amount) from public.tesami_requests r where r.stock=s.id
 and (r.state in ('ready','sent') or (r.state='accepted' and deadline>now()))),0) as available
 from public.tesami_stock s join public.public_catalogue_products p on p.id=s.product;
revoke all on public.tesami_inventory from public,anon,authenticated;
grant select on public.tesami_inventory to service_role;

-- Called exclusively by the authenticated server action. Lock before checking availability.
create function public.tesami_change(uid uuid, op text, payload jsonb) returns void
language plpgsql set search_path=public,pg_temp as $$
declare
 s tesami_stock;
 r tesami_requests;
 dest tesami_stock;
 sid uuid := (payload->>'stock')::uuid;
 n integer := (payload->>'qty')::integer;
 free bigint;
begin
 if uid is null or op is null then raise exception 'invalid'; end if;
 if op='add' then
 insert into tesami_stock(owner_id,product,qty)
 select uid,id,n from public_catalogue_products where id=(payload->>'product')::bigint and visible and verified
 returning * into strict s;
 insert into tesami_log(stock,previous,current_qty,actor,reason) values(s.id,0,n,uid,'Ajout');
 return;
 end if;
 select * into strict s from tesami_stock where id=sid for update;
 select available into strict free from tesami_inventory where id=sid;
 if op='save' and uid=s.owner_id and s.revision=(payload->>'revision')::int and n>=s.qty-free then
 update tesami_stock set qty=n,revision=revision+1,threshold=(payload->>'threshold')::int,
 cost=nullif(payload->>'cost','')::numeric,shared=coalesce((payload->>'shared')='on',false),
 location=trim(payload->>'location') where id=sid;
 insert into tesami_log(stock,previous,current_qty,actor,reason) values(sid,s.qty,n,uid,'Inventaire');
 return;
 elsif op='request' and uid<>s.owner_id and n<=free and exists(select from tesami_inventory where id=sid and listed) then
 insert into tesami_requests(stock,buyer,amount,mode,delivery,contact)
 values(sid,uid,n,payload->>'mode',payload->>'delivery',trim(payload->>'contact'));
 return;
 end if;
 select * into strict r from tesami_requests where id=(payload->>'request')::uuid and stock=sid for update;
 if r.deadline<=now() then raise exception 'expired'; end if;
 if op='done' and uid=r.buyer and r.state in ('ready','sent') then
 update tesami_stock set qty=qty-r.amount,revision=revision+1 where id=sid;
 insert into tesami_stock(owner_id,product,qty) values(uid,s.product,r.amount)
 on conflict(owner_id,product) do update set qty=tesami_stock.qty+excluded.qty,revision=tesami_stock.revision+1
 returning * into dest;
 insert into tesami_log(stock,previous,current_qty,actor,reason) values
 (sid,s.qty,s.qty-r.amount,uid,'Sortie'),(dest.id,dest.qty-r.amount,dest.qty,uid,'Réception');
 elsif not coalesce((
 (op='cancelled' and uid in (s.owner_id,r.buyer) and r.state in ('pending','accepted'))
 or (uid=s.owner_id and (
 (op='refused' and r.state='pending') or
 (op='accepted' and r.state='pending' and s.shared and free>=r.amount) or
 (op='ready' and r.state='accepted' and r.delivery='Sur place') or
 (op='sent' and r.state='accepted' and r.delivery='Expédition')
 ))),false) then raise exception 'invalid transition';
 end if;
 update tesami_requests set state=op,updated=now(),deadline=case when op='accepted' then now()+interval '48 hours' end where id=r.id;
end $$;
revoke all on function public.tesami_change(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.tesami_change(uuid,text,jsonb) to service_role;
commit;
