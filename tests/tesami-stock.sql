-- Disposable fixture database only. Requires a visible verified product with id 1.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
 sid uuid; first_req uuid; second_req uuid; args jsonb;
begin
 insert into auth.users(id) values(a),(b),(c);
 insert into profiles(id,is_admin) values(a,true);
 perform tesami_change(a,'add','{"product":1,"qty":1}');
 select id into strict sid from tesami_inventory where owner_id=a and not listed;
 args:=jsonb_build_object('stock',sid,'revision',1,'qty',1,'threshold',0,'location','Paris','shared','on','mode','Don','delivery','Sur place','contact','test');
 perform tesami_change(a,'save',args);
 perform tesami_change(b,'request',args);
 perform tesami_change(c,'request',args);
 select id into first_req from tesami_requests where buyer=b;
 select id into second_req from tesami_requests where buyer=c;
 args:=args||jsonb_build_object('request',first_req);
 perform tesami_change(a,'accepted',args);
 begin
 perform tesami_change(a,'accepted',args||jsonb_build_object('request',second_req));
 raise exception 'overbooked' using errcode='23514';
 exception when raise_exception then null; end;
 perform tesami_change(b,'cancelled',args);
 args:=args||jsonb_build_object('request',second_req);
 perform tesami_change(a,'accepted',args);
 perform tesami_change(a,'ready',args);
 begin
 perform tesami_change(b,'done',args);
 raise exception 'wrong buyer' using errcode='23514';
 exception when raise_exception then null; end;
 perform tesami_change(c,'done',args);
 begin
 perform tesami_change(c,'done',args);
 raise exception 'double transfer' using errcode='23514';
 exception when raise_exception then null; end;
 assert (select available=0 from tesami_inventory where id=sid);
 assert (select available=1 and not shared from tesami_inventory where owner_id=c);
 assert not has_function_privilege('authenticated','public.tesami_change(uuid,text,jsonb)','execute');
end $$;
rollback;
