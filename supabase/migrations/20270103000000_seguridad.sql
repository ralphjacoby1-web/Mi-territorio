-- Revisión de permisos (RNF05).
--
-- Las políticas por fila ya separaban congregaciones y roles. Esta migración cierra lo que quedaba suelto:
--   1. Sin sesión no se llega a nada, ni siquiera a las funciones de ayuda.
--   2. Un conductor no ve el nombre de usuario con el que entran los demás (matriz: "sin datos de acceso").
--   3. Los avisos nombran publicadores: los lee solo quien es encargado hoy, no quien lo fue.
--   4. Un usuario desactivado no puede tocar nada de sus salidas viejas.
--   5. Una salida se cierra y se reabre solo con cerrar_salida y reabrir_salida.
--   6. Un territorio personal no se puede pasar a un publicador de otra congregación.
--
-- Correrla después de publicar la app con este cambio: la versión anterior lee usuarios.usuario al entrar.

-- ===========================================================================
-- 1. Sin sesión (rol anon) no hay nada para ver
-- ===========================================================================

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;

-- Las políticas usan estas funciones con los permisos de quien consulta.
grant execute on function
  public.mi_congregacion(), public.es_encargado(), public.es_mi_salida(int),
  public.congregacion_de_usuario(uuid), public.congregacion_de_territorio(int),
  public.congregacion_de_salida(int), public.congregacion_de_cuadra(int)
to authenticated;

-- La app no los usa, y vaciar una tabla (truncate) no pasa por los permisos por fila.
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- ===========================================================================
-- 2. usuarios: sin el nombre de usuario
-- ===========================================================================

revoke select on public.usuarios from authenticated;
grant select (id, congregacion_id, nombre, rol, activo) on public.usuarios to authenticated;

-- ===========================================================================
-- 3. Avisos: solo del encargado
-- ===========================================================================

-- Hoy todos los avisos son para encargados. Si se suma uno para conductores, hay que abrirlo acá por tipo.
drop policy "ver mis notificaciones" on public.notificaciones;
drop policy "resolver mis notificaciones" on public.notificaciones;
create policy "ver mis notificaciones" on public.notificaciones for select to authenticated
using (destinatario_id = auth.uid() and public.es_encargado());
create policy "resolver mis notificaciones" on public.notificaciones for update to authenticated
using (destinatario_id = auth.uid() and public.es_encargado())
with check (destinatario_id = auth.uid());

create or replace function public.resolver_aviso(p_id int, p_resuelto boolean default true) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_aviso public.notificaciones;
begin
  if not public.es_encargado() then
    raise exception 'Los avisos son del encargado de territorios.' using errcode = '42501';
  end if;
  select * into v_aviso from public.notificaciones where id = p_id and destinatario_id = auth.uid();
  if v_aviso.id is null then
    raise exception 'Ese aviso ya no existe.' using errcode = '22023';
  end if;
  if p_resuelto and exists (select 1 from public.pedidos_extra where id = v_aviso.pedido_id and estado = 'pendiente') then
    raise exception 'Para resolver este aviso hay que responder el pedido.' using errcode = '22023';
  end if;
  update public.notificaciones n set resuelta = p_resuelto
  where n.resuelta is distinct from p_resuelto
    and (n.id = p_id or (
      p_resuelto and n.clave = v_aviso.clave
      and public.congregacion_de_usuario(n.destinatario_id) = public.mi_congregacion()));
end;
$$;

-- ===========================================================================
-- 4. Un usuario desactivado no tiene salidas propias
-- ===========================================================================

create or replace function public.es_mi_salida(p_salida int) returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.mi_congregacion() is not null
    and exists (select 1 from public.salidas where id = p_salida and conductor_id = auth.uid())
$$;

-- ===========================================================================
-- 5. Salidas cerradas
-- ===========================================================================

-- cerrada_en y trabajado no se escriben a mano: sin esto, un conductor podía dar por cerrada
-- (o reabrir) su salida salteándose los controles de cerrar_salida.
revoke insert, update on public.salidas from authenticated;
grant insert (fecha, hora, conductor_id, lugar_encuentro_id, semana_id, toda_congregacion, por_telefono),
      update (fecha, hora, conductor_id, lugar_encuentro_id, semana_id, toda_congregacion, por_telefono)
on public.salidas to authenticated;
revoke insert, update on public.salida_territorios from authenticated;
grant insert (salida_id, territorio_id) on public.salida_territorios to authenticated;

create or replace function public.controlar_edicion_salida() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.es_encargado() then
    if old.conductor_id <> auth.uid()
       or (new.fecha, new.hora, new.conductor_id, new.semana_id, new.toda_congregacion, new.por_telefono)
          is distinct from (old.fecha, old.hora, old.conductor_id, old.semana_id, old.toda_congregacion, old.por_telefono)
    then
      raise exception 'En tus salidas solo podés cambiar el lugar de encuentro.';
    end if;
    if old.cerrada_en is not null and new.lugar_encuentro_id is distinct from old.lugar_encuentro_id then
      raise exception 'La salida ya está cerrada. Para cambiar el lugar, primero reabrila.' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- 6. Territorios personales: publicadores de la misma congregación
-- ===========================================================================

drop policy "encargado edita asignaciones" on public.asignaciones_personales;
create policy "encargado edita asignaciones" on public.asignaciones_personales for update to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion())
with check (
  public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
  and exists (
    select 1 from public.publicadores p
    where p.id = publicador_id and p.congregacion_id = public.mi_congregacion()
  )
);
