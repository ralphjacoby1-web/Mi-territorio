-- Fase 1: base de la base de datos.
-- Congregaciones y usuarios (encargado de territorios / conductor), con permisos por fila.
-- El resto de las tablas del modelo relacional v2 se agregan en las próximas entregas.

create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------

create table public.congregaciones (
  id serial primary key,
  nombre varchar(120) not null,
  ciudad varchar(120)
);

create type public.rol_usuario as enum ('encargado', 'conductor');

-- La contraseña la guarda Supabase Auth; por eso no hay contrasena_hash.
-- El id es el mismo que el del usuario en auth.users.
create table public.usuarios (
  id uuid primary key references auth.users (id) on delete cascade,
  congregacion_id int not null references public.congregaciones (id),
  nombre varchar(120) not null,
  usuario varchar(60) not null unique
    check (usuario = lower(usuario) and usuario ~ '^[a-z0-9._-]+$'),
  rol public.rol_usuario not null default 'conductor',
  activo boolean not null default true
);

create index usuarios_congregacion_idx on public.usuarios (congregacion_id);

-- ---------------------------------------------------------------------------
-- Funciones de ayuda para los permisos
-- (security definer para poder leer usuarios sin volver a pasar por RLS)
-- ---------------------------------------------------------------------------

create function public.mi_congregacion() returns int
language sql stable security definer set search_path = ''
as $$
  select congregacion_id from public.usuarios
  where id = auth.uid() and activo
$$;

create function public.soy_encargado() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.usuarios
    where id = auth.uid() and activo and rol = 'encargado'
  )
$$;

-- ---------------------------------------------------------------------------
-- Cada congregación tiene al menos un encargado activo
-- ---------------------------------------------------------------------------

create function public.controlar_ultimo_encargado() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.rol = 'encargado' and old.activo
     and (tg_op = 'DELETE' or new.rol <> 'encargado' or not new.activo
          or new.congregacion_id <> old.congregacion_id)
     and not exists (
       select 1 from public.usuarios
       where congregacion_id = old.congregacion_id
         and id <> old.id and rol = 'encargado' and activo
     )
  then
    raise exception 'La congregación tiene que tener al menos un encargado de territorios activo.';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger usuarios_ultimo_encargado
before update or delete on public.usuarios
for each row execute function public.controlar_ultimo_encargado();

-- ---------------------------------------------------------------------------
-- Permisos por fila (RLS)
-- Los usuarios se crean con el script scripts/crear-usuario.mjs (clave de servicio),
-- así que desde la app nadie inserta usuarios ni congregaciones.
-- ---------------------------------------------------------------------------

alter table public.congregaciones enable row level security;
alter table public.usuarios enable row level security;

-- Cada uno ve solo su congregación.
create policy "ver mi congregacion" on public.congregaciones
for select to authenticated
using (id = public.mi_congregacion());

-- Cada uno ve su propio usuario; el encargado ve a todos los de su congregación.
create policy "ver usuarios" on public.usuarios
for select to authenticated
using (
  id = auth.uid()
  or (public.soy_encargado() and congregacion_id = public.mi_congregacion())
);

-- El encargado edita los usuarios de su congregación (nombre, rol, activo),
-- sin pasarlos a otra congregación.
create policy "encargado edita usuarios" on public.usuarios
for update to authenticated
using (public.soy_encargado() and congregacion_id = public.mi_congregacion())
with check (congregacion_id = public.mi_congregacion());

-- Solo se pueden cambiar nombre, rol y activo desde la app.
revoke update on public.usuarios from authenticated;
grant update (nombre, rol, activo) on public.usuarios to authenticated;
