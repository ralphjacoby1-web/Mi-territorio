-- Planilla semanal (RF08).
--
-- - Salidas fijas: los días y horarios que se repiten todas las semanas. El encargado los cambia.
-- - Una semana se guarda entera: si falta una salida fija, o a una le falta un dato, no se guarda nada.
-- - Las salidas de una semana van juntas: no se borran ni se cambian de semana por separado.
-- - Una salida puede ser para toda la congregación ("Cong") o por teléfono ("Zoom").

-- ===========================================================================
-- 1. Salidas fijas
-- ===========================================================================

create table public.salidas_fijas (
  id int generated always as identity primary key,
  congregacion_id int not null default public.mi_congregacion() references public.congregaciones (id) on delete cascade,
  -- 1 = lunes … 7 = domingo
  dia smallint not null check (dia between 1 and 7),
  hora time not null,
  toda_congregacion boolean not null default false,
  por_telefono boolean not null default false
);
create index salidas_fijas_congregacion_idx on public.salidas_fijas (congregacion_id);

-- Los grupos que suelen ir a esa salida (se pueden cambiar en cada semana).
create table public.salida_fija_grupos (
  salida_fija_id int not null references public.salidas_fijas (id) on delete cascade,
  grupo_id int not null references public.grupos (id) on delete cascade,
  primary key (salida_fija_id, grupo_id)
);
create index salida_fija_grupos_grupo_idx on public.salida_fija_grupos (grupo_id);

alter table public.salidas_fijas enable row level security;
alter table public.salida_fija_grupos enable row level security;

create policy "encargado maneja salidas fijas" on public.salidas_fijas for all to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion())
with check (public.es_encargado() and congregacion_id = public.mi_congregacion());

create policy "encargado maneja grupos de salidas fijas" on public.salida_fija_grupos for all to authenticated
using (exists (select 1 from public.salidas_fijas f where f.id = salida_fija_id))
with check (
  exists (select 1 from public.salidas_fijas f where f.id = salida_fija_id)
  and exists (select 1 from public.grupos g where g.id = grupo_id and g.congregacion_id = public.mi_congregacion())
);

grant select, insert, update, delete on public.salidas_fijas, public.salida_fija_grupos to authenticated;

-- ===========================================================================
-- 2. Semanas
-- ===========================================================================

create table public.semanas (
  id int generated always as identity primary key,
  congregacion_id int not null default public.mi_congregacion() references public.congregaciones (id) on delete cascade,
  lunes date not null check (extract(isodow from lunes) = 1),
  unique (congregacion_id, lunes)
);
alter table public.semanas enable row level security;
create policy "ver semanas" on public.semanas for select to authenticated
using (congregacion_id = public.mi_congregacion());
create policy "encargado crea semanas" on public.semanas for insert to authenticated
with check (public.es_encargado() and congregacion_id = public.mi_congregacion());
create policy "encargado borra semanas" on public.semanas for delete to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion());
grant select, insert, delete on public.semanas to authenticated;

alter table public.salidas
  add column semana_id int references public.semanas (id) on delete cascade,
  add column toda_congregacion boolean not null default false,
  add column por_telefono boolean not null default false;
create index salidas_semana_idx on public.salidas (semana_id);

-- Las salidas de una semana van todas juntas. Al borrar la semana entera la baja llega
-- en cascada (pg_trigger_depth > 1) y se permite.
create function public.cuidar_salida_de_semana() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_lunes date;
begin
  if tg_op = 'DELETE' then
    if old.semana_id is not null and pg_trigger_depth() = 1 then
      raise exception 'Esta salida es parte de una semana armada. Para sacarla hay que borrar la semana entera.' using errcode = '22023';
    end if;
    return old;
  end if;
  if new.semana_id is not null then
    select lunes into v_lunes from public.semanas where id = new.semana_id;
    if new.fecha not between v_lunes and v_lunes + 6 then
      raise exception 'Esta salida es parte de la semana del %: la fecha tiene que quedar en esa semana.', to_char(v_lunes, 'DD/MM')
        using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
create trigger salidas_cuidar_semana before insert or update or delete on public.salidas
for each row execute function public.cuidar_salida_de_semana();

-- El conductor sigue pudiendo cambiar solo el lugar de encuentro.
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
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- 3. Funciones
-- ===========================================================================

create function public.salidas_fijas_lista()
returns table (id int, dia smallint, hora time, toda_congregacion boolean, por_telefono boolean, grupos json)
language sql stable security invoker set search_path = ''
as $$
  select f.id, f.dia, f.hora, f.toda_congregacion, f.por_telefono,
    coalesce((
      select json_agg(json_build_object('id', g.id, 'nombre', g.nombre) order by g.nombre)
      from public.salida_fija_grupos fg join public.grupos g on g.id = fg.grupo_id
      where fg.salida_fija_id = f.id), '[]'::json)
  from public.salidas_fijas f
  where f.congregacion_id = public.mi_congregacion()
  order by f.dia, f.hora, f.id
$$;

-- Crea una salida fija (p_id null) o la cambia. Devuelve el id.
create function public.guardar_salida_fija(
  p_id int, p_dia int, p_hora time, p_toda boolean, p_telefono boolean, p_grupos int[]
) returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_id int;
  v_grupos int[] := case when p_toda then '{}' else coalesce(p_grupos, '{}') end;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios cambia los horarios fijos.' using errcode = '42501';
  end if;
  if p_dia is null or p_dia not between 1 and 7 or p_hora is null then
    raise exception 'La salida fija necesita día y hora.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.salidas_fijas (dia, hora, toda_congregacion, por_telefono)
    values (p_dia, p_hora, coalesce(p_toda, false), coalesce(p_telefono, false))
    returning id into v_id;
  else
    update public.salidas_fijas
    set dia = p_dia, hora = p_hora, toda_congregacion = coalesce(p_toda, false), por_telefono = coalesce(p_telefono, false)
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Esa salida fija ya no existe.' using errcode = '22023';
    end if;
  end if;
  delete from public.salida_fija_grupos where salida_fija_id = v_id;
  insert into public.salida_fija_grupos (salida_fija_id, grupo_id)
  select distinct v_id, g from unnest(v_grupos) g;
  return v_id;
end;
$$;

-- Guarda la semana entera, o nada.
-- p_salidas: [{ fija_id, salida_id, hora, conductor_id, lugar_id, toda, telefono, grupos: [], territorios: [] }]
-- Semana nueva: tiene que venir cada salida fija (por fija_id).
-- Semana que ya existe: tiene que venir cada una de sus salidas (por salida_id).
create function public.guardar_semana(p_lunes date, p_salidas jsonb) returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_semana int;
  v_nueva boolean;
  v_fila record;
  v_dato jsonb;
  v_cual text;
  v_toda boolean;
  v_telefono boolean;
  v_grupos int[];
  v_territorios int[];
  v_salida int;
  v_cuantas int := 0;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios arma la semana.' using errcode = '42501';
  end if;
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana tiene que empezar un lunes.' using errcode = '22023';
  end if;
  if p_salidas is null or jsonb_typeof(p_salidas) <> 'array' then
    raise exception 'Faltan las salidas de la semana.' using errcode = '22023';
  end if;

  select id into v_semana from public.semanas
  where congregacion_id = public.mi_congregacion() and lunes = p_lunes;
  v_nueva := v_semana is null;
  if v_nueva then
    insert into public.semanas (lunes) values (p_lunes) returning id into v_semana;
  end if;

  for v_fila in
    select f.id as clave, p_lunes + (f.dia - 1) as fecha, f.hora
    from public.salidas_fijas f
    where v_nueva and f.congregacion_id = public.mi_congregacion()
    union all
    select s.id, s.fecha, s.hora from public.salidas s where not v_nueva and s.semana_id = v_semana
    order by 2, 3, 1
  loop
    v_cuantas := v_cuantas + 1;
    v_cual := format('%s de las %s',
      (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from v_fila.fecha)::int],
      to_char(v_fila.hora, 'HH24:MI'));
    select d into v_dato from jsonb_array_elements(p_salidas) d
    where (d ->> case when v_nueva then 'fija_id' else 'salida_id' end)::int = v_fila.clave
    limit 1;
    if v_dato is null then
      raise exception 'Falta la salida del %. La semana se guarda con todas las salidas juntas.', v_cual using errcode = '22023';
    end if;

    v_toda := coalesce((v_dato ->> 'toda')::boolean, false);
    v_telefono := coalesce((v_dato ->> 'telefono')::boolean, false);
    v_grupos := array(select distinct x::int from jsonb_array_elements_text(coalesce(v_dato -> 'grupos', '[]')) x);
    v_territorios := array(select distinct x::int from jsonb_array_elements_text(coalesce(v_dato -> 'territorios', '[]')) x);
    if v_toda then v_grupos := '{}'; end if;
    if v_telefono then v_territorios := '{}'; end if;

    if v_dato ->> 'hora' is null then
      raise exception 'Falta la hora en la salida del %.', v_cual using errcode = '22023';
    end if;
    if v_dato ->> 'conductor_id' is null then
      raise exception 'Falta el conductor en la salida del %.', v_cual using errcode = '22023';
    end if;
    if not v_toda and cardinality(v_grupos) = 0 then
      raise exception 'Faltan los grupos en la salida del %.', v_cual using errcode = '22023';
    end if;
    if not v_telefono and v_dato ->> 'lugar_id' is null then
      raise exception 'Falta el lugar de encuentro en la salida del %.', v_cual using errcode = '22023';
    end if;
    if not v_telefono and cardinality(v_territorios) = 0 then
      raise exception 'Faltan los territorios en la salida del %.', v_cual using errcode = '22023';
    end if;

    v_salida := public.guardar_salida(
      case when v_nueva then null else v_fila.clave end,
      v_fila.fecha,
      (v_dato ->> 'hora')::time,
      (v_dato ->> 'conductor_id')::uuid,
      case when v_telefono then null else (v_dato ->> 'lugar_id')::int end,
      v_grupos,
      v_territorios
    );
    update public.salidas
    set semana_id = v_semana, toda_congregacion = v_toda, por_telefono = v_telefono
    where id = v_salida;
  end loop;

  if v_cuantas = 0 then
    raise exception 'Primero cargá los horarios fijos de la semana.' using errcode = '22023';
  end if;
  return v_semana;
end;
$$;

-- La lista de salidas trae además la semana y si es para toda la congregación o por teléfono.
drop function public.salidas_lista(date, date, boolean);
create function public.salidas_lista(
  p_desde date default current_date,
  p_hasta date default null,
  p_solo_mias boolean default false
)
returns table (
  id int, fecha date, hora time, conductor_id uuid, conductor varchar,
  lugar json, grupos json, territorios json,
  semana_id int, toda_congregacion boolean, por_telefono boolean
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
      select json_agg(json_build_object('id', t.id, 'numero', t.numero) order by t.numero)
      from public.salida_territorios st join public.territorios t on t.id = st.territorio_id
      where st.salida_id = s.id), '[]'::json),
    s.semana_id, s.toda_congregacion, s.por_telefono
  from public.salidas s
  join public.usuarios u on u.id = s.conductor_id
  left join public.lugares_encuentro l on l.id = s.lugar_encuentro_id
  where u.congregacion_id = public.mi_congregacion()
    and (p_desde is null or s.fecha >= p_desde)
    and (p_hasta is null or s.fecha <= p_hasta)
    and (not p_solo_mias or s.conductor_id = auth.uid())
  order by s.fecha, s.hora, s.id
$$;

revoke execute on function public.salidas_fijas_lista() from public, anon;
revoke execute on function public.guardar_salida_fija(int, int, time, boolean, boolean, int[]) from public, anon;
revoke execute on function public.guardar_semana(date, jsonb) from public, anon;
revoke execute on function public.salidas_lista(date, date, boolean) from public, anon;
grant execute on function public.salidas_fijas_lista() to authenticated;
grant execute on function public.guardar_salida_fija(int, int, time, boolean, boolean, int[]) to authenticated;
grant execute on function public.guardar_semana(date, jsonb) to authenticated;
grant execute on function public.salidas_lista(date, date, boolean) to authenticated;
