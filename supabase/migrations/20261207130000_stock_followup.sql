begin;
alter table public.tesami_stock add column lat numeric(6,3) check(abs(lat)<=90),
 add column lng numeric(6,3) check(abs(lng)<=180);
create table public.tesami_cases(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.tesami_requests on delete cascade,
 reporter uuid not null, reason text not null check(length(reason) between 4 and 500),
 opened timestamptz not null default now(), closed timestamptz, moderator uuid,
 decision text, outcome text
);
create unique index tesami_active_case on public.tesami_cases(request_id) where closed is null;
create table public.tesami_mail(
 id uuid primary key default gen_random_uuid(),recipient uuid references auth.users on delete cascade,
 request_id uuid not null references public.tesami_requests on delete cascade,
 event text not null, attempts int not null default 0, due timestamptz default now()
);
alter table public.tesami_cases enable row level security;
alter table public.tesami_mail enable row level security;
revoke all on public.tesami_cases,public.tesami_mail from public,anon,authenticated;
grant all on public.tesami_cases,public.tesami_mail to service_role;

create function public.tesami_market(uid uuid)
returns table(id uuid,title text,reference text,category text,photo_url text,available bigint,location text,lat numeric,lng numeric,team boolean)
language sql stable set search_path=public,pg_temp as $$
 select v.id,v.title,v.reference,v.category,v.photo_url,v.available,v.location,s.lat,s.lng,
 exists(select from lead_team_memberships me join lead_team_memberships them on me.sponsor_code=them.sponsor_code
 where me.user_id=uid and them.user_id=v.owner_id and me.status='verified' and them.status='verified' and trim(me.sponsor_code)<>'')
 from tesami_inventory v join tesami_stock s on s.id=v.id
 where v.listed and v.owner_id<>uid and v.available>0 order by v.reference,v.id
$$;

alter function public.tesami_change(uuid,text,jsonb) rename to tesami_apply;
create function public.tesami_change(uid uuid, op text, payload jsonb) returns void
language plpgsql set search_path=public,pg_temp as $$
declare
 sid uuid:=(payload->>'stock')::uuid;
 owner_uid uuid;
 r tesami_requests;
begin
 if op='add' then perform tesami_apply(uid,op,payload); return; end if;
 select owner_id into strict owner_uid from tesami_stock where id=sid for update;
 if op='save' then
  perform tesami_apply(uid,op,payload);
  update tesami_stock set lat=nullif(payload->>'lat','')::numeric,lng=nullif(payload->>'lng','')::numeric where id=sid;
  return;
 end if;
 if op='request' then
  if exists(select from tesami_requests where stock=sid and buyer=uid and state='pending' and deadline>now()) then raise exception 'already pending'; end if;
  perform tesami_apply(uid,op,payload);
  select * into strict r from tesami_requests where stock=sid and buyer=uid and state='pending' and deadline>now();
 else
  select * into strict r from tesami_requests where id=(payload->>'request')::uuid and stock=sid for update;
  if uid is null or uid not in (owner_uid,r.buyer) or exists(select from tesami_cases where request_id=r.id and closed is null)
  then raise exception 'unavailable'; end if;
  if op='report' and r.state in ('ready','sent') then
   insert into tesami_cases(request_id,reporter,reason) values(r.id,uid,trim(payload->>'reason'));
  else
   perform tesami_apply(uid,op,payload);
  end if;
 end if;
 insert into tesami_mail(recipient,request_id,event) values(case when uid=owner_uid then r.buyer else owner_uid end,r.id,op);
end $$;

create function public.tesami_resolve(uid uuid, ticket uuid, action text, note text) returns void
language plpgsql set search_path=public,pg_temp as $$
declare
 rid uuid;
 sid uuid;
 seller uuid;
 customer uuid;
begin
 if not exists(select from profiles where id=uid and is_admin and account_status is distinct from 'suspended')
 or action is null or action not in ('release','resume') or not coalesce(length(trim(note)) between 4 and 500,false)
 then raise exception 'invalid'; end if;
 select r.id,r.stock,r.buyer into strict rid,sid,customer from tesami_cases c join tesami_requests r on c.request_id=r.id where c.id=ticket;
 select owner_id into strict seller from tesami_stock where id=sid for update;
 if uid in (seller,customer) then raise exception 'conflict'; end if;
 update tesami_cases set moderator=uid,closed=now(),decision=trim(note),outcome=action where id=ticket and closed is null;
 if not found then raise exception 'closed'; end if;
 if action='release' then
  update tesami_requests set state='cancelled',updated=now() where id=rid and state in ('ready','sent');
  if not found then raise exception 'invalid'; end if;
 end if;
 insert into tesami_mail(recipient,request_id,event) values(seller,rid,action),(customer,rid,action);
end $$;

create function public.tesami_claim_mail() returns table(id uuid,email text,event text)
language sql set search_path=public,pg_temp as $$
 with batch as (select m.id from tesami_mail m where m.due<=now() and m.attempts<5 order by m.due limit 10 for update skip locked),
 jobs as (update tesami_mail m set due=now()+interval '10 minutes',attempts=attempts+1 from batch b where m.id=b.id returning m.*)
 select j.id,u.email::text,j.event from jobs j join auth.users u on u.id=j.recipient where u.email_confirmed_at is not null
$$;
revoke all on function public.tesami_change(uuid,text,jsonb),public.tesami_market(uuid),public.tesami_resolve(uuid,uuid,text,text),public.tesami_claim_mail() from public,anon,authenticated;
grant execute on function public.tesami_change(uuid,text,jsonb),public.tesami_market(uuid),public.tesami_resolve(uuid,uuid,text,text),public.tesami_claim_mail() to service_role;
commit;
