import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const db = new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table profiles(id uuid,account_status text,is_admin boolean);
create table lead_team_memberships(user_id uuid,status text,sponsor_code text);
create table public_catalogue_products(id bigint primary key,title text,reference text,category text,photo_url text,visible boolean,verified boolean);
insert into public_catalogue_products values(1,'Test','A','test','',true,true);`);
await db.exec(
  fs.readFileSync(
    "supabase/migrations/20261207120000_community_stock.sql",
    "utf8",
  ),
);
await db.exec(
  fs.readFileSync(
    "supabase/migrations/20261207130000_stock_followup.sql",
    "utf8",
  ),
);
await db.exec(fs.readFileSync("tests/tesami-stock.sql", "utf8"));
console.log("OK");
await db.close();
