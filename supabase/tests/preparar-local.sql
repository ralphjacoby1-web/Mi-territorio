-- Solo para probar las migraciones en un Postgres local (no se corre en Supabase).
-- Imita lo que Supabase ya trae: el esquema auth, auth.uid(), los roles y los permisos por defecto.
create schema if not exists auth;
create schema if not exists extensions;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
do $$ begin
  create role authenticated; exception when duplicate_object then null;
end $$;
do $$ begin
  create role anon; exception when duplicate_object then null;
end $$;
grant usage on schema public, auth, extensions to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
alter default privileges in schema public grant all on tables to authenticated, anon;
alter default privileges in schema public grant all on sequences to authenticated, anon;
alter default privileges in schema public grant execute on functions to authenticated, anon;
