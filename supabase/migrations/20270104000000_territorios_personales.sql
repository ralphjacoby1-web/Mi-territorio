-- Territorios personales: solo el nombre, y bloqueados para las salidas.
--
-- - Ya no hay una lista de publicadores: cada entrega guarda el nombre como texto. Los nombres
--   que ya estaban se copian antes de borrar la lista.
-- - Toda la congregación ve en el mapa qué territorios son personales y de quién. Los que ya se
--   devolvieron los ve solo el encargado, en el historial.
-- - Un territorio personal no entra en ninguna salida, y uno que ya está en una salida que viene
--   no se entrega.
--
-- Se corre DESPUÉS de publicar la app con este cambio: la versión anterior lee la lista de publicadores.

begin;

-- ===========================================================================
-- 1. El nombre en la entrega
-- ===========================================================================

alter table public.asignaciones_personales add column nombre varchar(120);
update public.asignaciones_personales a set nombre = trim(p.nombre)
from public.publicadores p where p.id = a.publicador_id;
alter table public.asignaciones_personales
  alter column nombre set not null,
  add constraint asignaciones_nombre_no_vacio check (length(trim(nombre)) > 0),
  add column id int generated always as identity;

-- La clave de los avisos llevaba el id del publicador; pasa a llevar el de la entrega, para que
-- no vuelvan los que ya se resolvieron.
update public.notificaciones n
set clave = format('personal:%s:%s:%s:%s', a.territorio_id, a.id, a.fecha_entrega, split_part(n.clave, ':', 5))
from public.asignaciones_personales a
where n.tipo = 'personal_vencido'
  and n.clave like format('personal:%s:%s:%s:%%', a.territorio_id, a.publicador_id, a.fecha_entrega);

drop policy "encargado ve asignaciones" on public.asignaciones_personales;
drop policy "encargado crea asignaciones" on public.asignaciones_personales;
drop policy "encargado edita asignaciones" on public.asignaciones_personales;
drop function public.territorios_personales(boolean);
drop function public.entregar_territorio_personal(int, int, date);

alter table public.asignaciones_personales
  drop constraint asignaciones_personales_pkey,
  drop column publicador_id,
  add primary key (id);
create index asignaciones_personales_territorio_idx on public.asignaciones_personales (territorio_id);
drop table public.publicadores;

create policy "ver territorios personales" on public.asignaciones_personales for select to authenticated
using (
  public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
  and (fecha_devolucion is null or public.es_encargado())
);
create policy "encargado crea asignaciones" on public.asignaciones_personales for insert to authenticated
with check (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());
create policy "encargado edita asignaciones" on public.asignaciones_personales for update to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion())
with check (public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());

-- "publicador" es el nombre: se llama así para que la app ande igual antes y después de esta migración.
create function public.territorios_personales(p_con_devueltos boolean default false)
returns table (territorio_id int, numero int, publicador varchar, fecha_entrega date, fecha_devolucion date)
language sql stable security invoker set search_path = ''
as $$
  select t.id, t.numero, a.nombre, a.fecha_entrega, a.fecha_devolucion
  from public.asignaciones_personales a
  join public.territorios t on t.id = a.territorio_id
  where t.congregacion_id = public.mi_congregacion()
    and (p_con_devueltos or a.fecha_devolucion is null)
  order by a.fecha_devolucion nulls first, a.fecha_entrega, t.numero
$$;

create function public.entregar_territorio_personal(p_numero int, p_nombre text, p_fecha date default current_date)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_territorio int;
  v_quien text;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios entrega territorios personales.' using errcode = '42501';
  end if;
  if p_nombre is null or length(trim(p_nombre)) = 0 then
    raise exception 'Escribí el nombre de quien lo recibe.' using errcode = '22023';
  end if;
  if length(trim(p_nombre)) > 120 then
    raise exception 'El nombre es demasiado largo.' using errcode = '22023';
  end if;
  select id into v_territorio from public.territorios
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if v_territorio is null then
    raise exception 'No hay un territorio %.', p_numero using errcode = '22023';
  end if;
  select a.nombre into v_quien from public.asignaciones_personales a
  where a.territorio_id = v_territorio and a.fecha_devolucion is null;
  if v_quien is not null then
    raise exception 'El territorio % ya lo tiene %. Marcalo como devuelto antes de entregarlo de nuevo.', p_numero, v_quien
      using errcode = '23505';
  end if;
  insert into public.asignaciones_personales (territorio_id, nombre, fecha_entrega)
  values (v_territorio, trim(p_nombre), coalesce(p_fecha, current_date));
end;
$$;

-- ===========================================================================
-- 2. Personal y en una salida, las dos cosas no
-- ===========================================================================

-- "after": guardar una semana vuelve a mandar los territorios que ya tenía (on conflict do nothing),
-- y eso no tiene que fallar. También frena un pedido extra que se apruebe tarde.
create function public.cuidar_territorio_personal() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_numero int;
  v_quien text;
begin
  select t.numero, a.nombre into v_numero, v_quien
  from public.asignaciones_personales a join public.territorios t on t.id = a.territorio_id
  where a.territorio_id = new.territorio_id and a.fecha_devolucion is null;
  if found then
    raise exception 'El territorio % es el territorio personal de %: no se puede usar en una salida.', v_numero, v_quien
      using errcode = '22023';
  end if;
  return null;
end;
$$;
create trigger salida_territorios_cuidar_personal after insert on public.salida_territorios
for each row execute function public.cuidar_territorio_personal();

create function public.cuidar_entrega_personal() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_numero int;
  v_fecha date;
begin
  select t.numero, s.fecha into v_numero, v_fecha
  from public.salida_territorios st
  join public.salidas s on s.id = st.salida_id
  join public.territorios t on t.id = st.territorio_id
  where st.territorio_id = new.territorio_id and s.cerrada_en is null
    and s.fecha >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
  order by s.fecha limit 1;
  if found then
    raise exception 'El territorio % está en la salida del %. Sacalo de esa salida antes de entregarlo.', v_numero, to_char(v_fecha, 'DD/MM')
      using errcode = '22023';
  end if;
  return null;
end;
$$;
create trigger asignaciones_personales_cuidar_salidas after insert on public.asignaciones_personales
for each row when (new.fecha_devolucion is null)
execute function public.cuidar_entrega_personal();

-- ===========================================================================
-- 3. Las funciones que leían la lista de publicadores
-- ===========================================================================

create or replace function public.responder_pedido_extra(p_id int, p_aprobar boolean, p_motivo text default null) returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_pedido public.pedidos_extra;
  v_quien text;
begin
  if not public.es_encargado() then
    raise exception 'Los pedidos los responde el encargado de territorios.' using errcode = '42501';
  end if;
  select * into v_pedido from public.pedidos_extra where id = p_id;
  if v_pedido.id is null then
    raise exception 'Ese pedido ya no existe: el conductor lo canceló.' using errcode = '22023';
  end if;
  if p_aprobar then
    select a.nombre into v_quien
    from public.asignaciones_personales a
    where a.territorio_id = v_pedido.territorio_id and a.fecha_devolucion is null;
    if v_quien is not null then
      raise exception 'No se puede aprobar: el territorio lo tiene % en forma personal.', v_quien using errcode = '22023';
    end if;
  end if;
  update public.pedidos_extra
  set estado = case when p_aprobar then 'aprobado' else 'rechazado' end::public.estado_pedido,
      motivo_rechazo = case when p_aprobar then null else nullif(trim(p_motivo), '') end
  where id = p_id;
end;
$$;

create or replace function public.avisos_que_corresponden(p_congregacion int, p_hoy date)
returns table (clave text, tipo text, territorio_id int, urgente boolean, mensaje text)
language sql stable security definer set search_path = ''
as $$
  with estado as (
    select t.id, t.numero, t.plazo_aviso_dias, t.seguimiento_desde,
      -- La misma regla que el historial: cerrada, o pasada y sin cerrar.
      (select max(s.fecha) from public.salida_territorios st join public.salidas s on s.id = st.salida_id
       where st.territorio_id = t.id and st.trabajado is distinct from false
         and (s.cerrada_en is not null or s.fecha < p_hoy)) as trabajado,
      (select max(a.fecha_devolucion) from public.asignaciones_personales a where a.territorio_id = t.id) as devuelto
    from public.territorios t
    where t.congregacion_id = p_congregacion
      and not exists (select 1 from public.asignaciones_personales a where a.territorio_id = t.id and a.fecha_devolucion is null)
      and not exists (
        select 1 from public.salida_territorios st join public.salidas s on s.id = st.salida_id
        where st.territorio_id = t.id and s.cerrada_en is null and s.fecha >= p_hoy)
  ), contado as (
    -- greatest ignora los null.
    select e.*, case when trabajado is null and devuelto is null then seguimiento_desde else greatest(trabajado, devuelto) end as desde
    from estado e
  )
  select format('sin_trabajar:%s:%s', id, desde), 'sin_trabajar', id, false,
    case
      when trabajado is null and devuelto is null
        then format('El territorio %s no tiene ninguna salida registrada desde el %s (%s días).', numero, to_char(desde, 'DD/MM/YYYY'), p_hoy - desde)
      when devuelto is not null and (trabajado is null or devuelto > trabajado)
        then format('El territorio %s se devolvió el %s y no se trabaja desde entonces (%s días).', numero, to_char(desde, 'DD/MM/YYYY'), p_hoy - desde)
      else format('El territorio %s no se trabaja desde el %s (%s días).', numero, to_char(desde, 'DD/MM/YYYY'), p_hoy - desde)
    end
  from contado
  where p_hoy - desde > plazo_aviso_dias
  union all
  select format('personal:%s:%s:%s:%s', t.id, a.id, a.fecha_entrega, case when u.urgente then 'urgente' else 'aviso' end),
    'personal_vencido', t.id, u.urgente,
    format('%s tiene el territorio %s desde el %s (%s días).', a.nombre, t.numero, to_char(a.fecha_entrega, 'DD/MM/YYYY'), p_hoy - a.fecha_entrega)
  from public.asignaciones_personales a
  join public.territorios t on t.id = a.territorio_id
  cross join lateral (select a.fecha_entrega + interval '3 months' <= p_hoy as urgente) u
  where t.congregacion_id = p_congregacion and a.fecha_devolucion is null
    and a.fecha_entrega + interval '2 months' <= p_hoy
$$;

revoke execute on function public.territorios_personales(boolean) from public, anon;
revoke execute on function public.entregar_territorio_personal(int, text, date) from public, anon;
revoke execute on function public.cuidar_territorio_personal() from public, anon;
revoke execute on function public.cuidar_entrega_personal() from public, anon;
grant execute on function public.territorios_personales(boolean) to authenticated;
grant execute on function public.entregar_territorio_personal(int, text, date) to authenticated;

commit;
