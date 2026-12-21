-- Historial de cada territorio (RF16) y datos para el aviso de territorios recientes (RF09).
--
-- - Una salida se cierra cuando terminó: ahí queda registrado qué territorios se trabajaron.
--   Un territorio hecho en parte cuenta como trabajado.
-- - El historial sale de las salidas cerradas. Una salida que ya pasó y nadie cerró también
--   aparece, marcada como "sin cerrar", para que un olvido no deje al territorio como libre.
-- - Lo cerrado no se cambia ni se borra; si hubo un error, la salida se reabre.
-- - El aviso (2 semanas en la misma franja, 1 semana en la otra) lo calcula la app: no bloquea.

alter table public.salidas add column cerrada_en timestamptz;
-- null: la salida no se cerró. false: al cerrarla se marcó que ese territorio no se trabajó.
alter table public.salida_territorios add column trabajado boolean;

-- ===========================================================================
-- 1. Lo cerrado queda quieto
-- ===========================================================================

create function public.cuidar_salida_cerrada() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.cerrada_en is not null then
      raise exception 'La salida del % ya está cerrada y es parte del historial. Para borrarla, primero reabrila.', to_char(old.fecha, 'DD/MM')
        using errcode = '22023';
    end if;
    return old;
  end if;
  if old.cerrada_en is not null and new.cerrada_en is not null
     and (new.fecha, new.hora, new.conductor_id, new.por_telefono)
         is distinct from (old.fecha, old.hora, old.conductor_id, old.por_telefono)
  then
    raise exception 'La salida del % ya está cerrada y es parte del historial. Para cambiarla, primero reabrila.', to_char(old.fecha, 'DD/MM')
      using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger salidas_cuidar_cerrada before update or delete on public.salidas
for each row execute function public.cuidar_salida_cerrada();

-- "after": guardar una semana vuelve a mandar los mismos territorios (on conflict do nothing),
-- y eso no tiene que fallar.
create function public.cuidar_territorios_cerrados() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fecha date;
begin
  select fecha into v_fecha from public.salidas
  where id = case when tg_op = 'DELETE' then old.salida_id else new.salida_id end and cerrada_en is not null;
  if found then
    raise exception 'La salida del % ya está cerrada. Para cambiar sus territorios, primero reabrila.', to_char(v_fecha, 'DD/MM')
      using errcode = '22023';
  end if;
  return null;
end;
$$;
create trigger salida_territorios_cuidar_cerrados after insert or delete on public.salida_territorios
for each row execute function public.cuidar_territorios_cerrados();

-- ===========================================================================
-- 2. Cerrar y reabrir
-- ===========================================================================

-- La cierra su conductor o el encargado. p_no_trabajados: los territorios que no se llegaron a tocar.
create function public.cerrar_salida(p_id int, p_no_trabajados int[] default '{}') returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_salida public.salidas;
  v_no int[] := coalesce(p_no_trabajados, '{}');
begin
  select * into v_salida from public.salidas where id = p_id for update;
  if v_salida.id is null or public.mi_congregacion() is null
     or public.congregacion_de_salida(p_id) is distinct from public.mi_congregacion() then
    raise exception 'Esa salida ya no existe.' using errcode = '22023';
  end if;
  if not public.es_encargado() and v_salida.conductor_id is distinct from auth.uid() then
    raise exception 'La salida la cierra su conductor o el encargado de territorios.' using errcode = '42501';
  end if;
  if v_salida.cerrada_en is not null then
    raise exception 'Esa salida ya está cerrada.' using errcode = '22023';
  end if;
  if v_salida.fecha > current_date then
    raise exception 'Esa salida todavía no se hizo.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_no) t
    where not exists (select 1 from public.salida_territorios where salida_id = p_id and territorio_id = t)
  ) then
    raise exception 'Uno de los territorios no es de esta salida.' using errcode = '22023';
  end if;
  update public.salida_territorios set trabajado = (territorio_id <> all (v_no)) where salida_id = p_id;
  update public.salidas set cerrada_en = now() where id = p_id;
end;
$$;

create function public.reabrir_salida(p_id int) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_conductor uuid;
begin
  select conductor_id into v_conductor from public.salidas where id = p_id and cerrada_en is not null for update;
  if v_conductor is null or public.mi_congregacion() is null
     or public.congregacion_de_salida(p_id) is distinct from public.mi_congregacion() then
    raise exception 'Esa salida no está cerrada.' using errcode = '22023';
  end if;
  if not public.es_encargado() and v_conductor is distinct from auth.uid() then
    raise exception 'La salida la reabre su conductor o el encargado de territorios.' using errcode = '42501';
  end if;
  update public.salidas set cerrada_en = null where id = p_id;
  update public.salida_territorios set trabajado = null where salida_id = p_id;
end;
$$;

-- ===========================================================================
-- 3. Historial de un territorio
-- ===========================================================================

create function public.historial_territorio(p_territorio int)
returns table (salida_id int, fecha date, hora time, conductor varchar, lugar varchar, grupos json, toda_congregacion boolean, cerrada boolean)
language sql stable security invoker set search_path = ''
as $$
  select s.id, s.fecha, s.hora, u.nombre, l.nombre,
    coalesce((
      select json_agg(g.nombre order by g.nombre)
      from public.salida_grupos sg join public.grupos g on g.id = sg.grupo_id
      where sg.salida_id = s.id), '[]'::json),
    s.toda_congregacion, s.cerrada_en is not null
  from public.salida_territorios st
  join public.salidas s on s.id = st.salida_id
  join public.usuarios u on u.id = s.conductor_id
  left join public.lugares_encuentro l on l.id = s.lugar_encuentro_id
  where st.territorio_id = p_territorio
    and st.trabajado is distinct from false
    and (s.cerrada_en is not null or s.fecha < current_date)
  order by s.fecha desc, s.hora desc, s.id desc
$$;

-- La "última vez" usa la misma regla que el historial.
create or replace function public.territorios_mapa()
returns table (
  id int, numero int, nombre varchar, tipo varchar, tipo_id int, tipo_color varchar,
  ultima_vez date, plazo_aviso_dias int, limite json
)
language sql stable security invoker set search_path = ''
as $$
  select t.id, t.numero, t.nombre, tt.nombre, tt.id, tt.color,
    (select max(s.fecha) from public.salida_territorios st join public.salidas s on s.id = st.salida_id
     where st.territorio_id = t.id and st.trabajado is distinct from false
       and (s.cerrada_en is not null or s.fecha < current_date)),
    t.plazo_aviso_dias,
    extensions.st_asgeojson(t.limite, 6)::json
  from public.territorios t
  left join public.tipos_territorio tt on tt.id = t.tipo_id
  where t.congregacion_id = public.mi_congregacion() and t.limite is not null
  order by t.numero
$$;

-- La lista de salidas trae además si está cerrada y qué territorios se trabajaron.
drop function public.salidas_lista(date, date, boolean);
create function public.salidas_lista(
  p_desde date default current_date,
  p_hasta date default null,
  p_solo_mias boolean default false
)
returns table (
  id int, fecha date, hora time, conductor_id uuid, conductor varchar,
  lugar json, grupos json, territorios json,
  semana_id int, toda_congregacion boolean, por_telefono boolean, cerrada boolean
)
language sql stable security invoker set search_path = ''
as $$
  select s.id, s.fecha, s.hora, s.conductor_id, u.nombre,
    case when l.id is null then null else json_build_object(
      'id', l.id, 'nombre', l.nombre, 'direccion', l.direccion,
      'lat', extensions.st_y(l.ubicacion), 'lng', extensions.st_x(l.ubicacion)) end,
    coalesce((
      select json_agg(json_build_object('id', g.id, 'nombre', g.nombre) order by g.nombre)
      from public.salida_grupos sg join public.grupos g on g.id = sg.grupo_id
      where sg.salida_id = s.id), '[]'::json),
    coalesce((
      select json_agg(json_build_object('id', t.id, 'numero', t.numero, 'trabajado', st.trabajado) order by t.numero)
      from public.salida_territorios st join public.territorios t on t.id = st.territorio_id
      where st.salida_id = s.id), '[]'::json),
    s.semana_id, s.toda_congregacion, s.por_telefono, s.cerrada_en is not null
  from public.salidas s
  join public.usuarios u on u.id = s.conductor_id
  left join public.lugares_encuentro l on l.id = s.lugar_encuentro_id
  where u.congregacion_id = public.mi_congregacion()
    and (p_desde is null or s.fecha >= p_desde)
    and (p_hasta is null or s.fecha <= p_hasta)
    and (not p_solo_mias or s.conductor_id = auth.uid())
  order by s.fecha, s.hora, s.id
$$;

revoke execute on function public.cerrar_salida(int, int[]) from public, anon;
revoke execute on function public.reabrir_salida(int) from public, anon;
revoke execute on function public.historial_territorio(int) from public, anon;
revoke execute on function public.salidas_lista(date, date, boolean) from public, anon;
grant execute on function public.cerrar_salida(int, int[]) to authenticated;
grant execute on function public.reabrir_salida(int) to authenticated;
grant execute on function public.historial_territorio(int) to authenticated;
grant execute on function public.salidas_lista(date, date, boolean) to authenticated;
