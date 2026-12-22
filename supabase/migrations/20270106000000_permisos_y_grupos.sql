-- Quién maneja a los usuarios, y a qué grupo pertenece cada uno.
--
--   1. Administrador: el único que crea encargados, les cambia el rol o los activa y desactiva.
--      El encargado maneja solo a los conductores. Se marca a mano desde el SQL Editor (ver README, "Usuarios").
--   2. Cada usuario puede pertenecer a un grupo de la congregación.
--   3. Un grupo que ya se usó no se borra: se llevaría los grupos de las salidas viejas.
--
-- Correrla ANTES de publicar la app con este cambio y antes de volver a pegar la función "usuarios":
-- las dos leen las columnas nuevas. La versión anterior de la app sigue andando con esta migración.

-- ===========================================================================
-- 1. Columnas
-- ===========================================================================

alter table public.grupos add constraint grupos_id_congregacion_unico unique (id, congregacion_id);

alter table public.usuarios
  add column administrador boolean not null default false,
  add column grupo_id int,
  -- Un administrador es siempre un encargado activo: nadie se lo puede sacar desde la app.
  add constraint usuarios_administrador_encargado check (not administrador or (rol = 'encargado' and activo)),
  -- El grupo tiene que ser de la misma congregación.
  add constraint usuarios_grupo_fk foreign key (grupo_id, congregacion_id)
    references public.grupos (id, congregacion_id) on delete set null (grupo_id);

create index usuarios_grupo_idx on public.usuarios (grupo_id);

-- administrador se puede leer, pero no cambiar desde la app.
grant select (administrador, grupo_id) on public.usuarios to authenticated;
grant update (grupo_id) on public.usuarios to authenticated;

-- ===========================================================================
-- 2. Quién cambia qué
-- ===========================================================================

create function public.es_administrador() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.usuarios
    where id = auth.uid() and activo and rol = 'encargado' and administrador
  )
$$;
revoke execute on function public.es_administrador() from public, anon;
grant execute on function public.es_administrador() to authenticated;

create or replace function public.controlar_edicion_usuario() returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Sin sesión es el SQL Editor o la clave secreta.
  if auth.uid() is null or public.es_administrador() then
    return new;
  end if;
  if not public.es_encargado() then
    if new.id <> auth.uid()
       or (new.rol, new.activo, new.grupo_id) is distinct from (old.rol, old.activo, old.grupo_id)
    then
      raise exception 'Solo podés cambiar tu nombre.' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.rol <> old.rol then
    raise exception 'Solo el administrador puede nombrar o sacar encargados.' using errcode = '42501';
  end if;
  -- El grupo se lo puede poner a cualquiera; lo demás, solo a los conductores y a sí mismo.
  if old.rol = 'encargado'
     and (new.activo <> old.activo or (new.nombre <> old.nombre and old.id <> auth.uid()))
  then
    raise exception 'A los encargados los maneja solo el administrador.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop policy "encargado borra usuarios" on public.usuarios;
create policy "encargado borra usuarios" on public.usuarios
for delete to authenticated
using (
  public.es_encargado() and congregacion_id = public.mi_congregacion() and id <> auth.uid()
  and (rol = 'conductor' or public.es_administrador())
);

-- ===========================================================================
-- 3. Borrar grupos
-- ===========================================================================

create function public.controlar_borrado_grupo() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and (
    exists (select 1 from public.salida_grupos where grupo_id = old.id)
    or exists (select 1 from public.salida_fija_grupos where grupo_id = old.id)
  ) then
    raise exception 'Este grupo está en salidas o en los horarios fijos, así que no se puede borrar. Sí le podés cambiar el nombre.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;
revoke execute on function public.controlar_borrado_grupo() from public, anon;

create trigger grupos_controlar_borrado
before delete on public.grupos
for each row execute function public.controlar_borrado_grupo();
