-- Cuadras hechas durante la salida (RF13) y direcciones "No visitar" con su punto (RF14).
--
-- - Las manzanas y sus cuadras las calcula la app con las calles de la zona y el límite vigente del
--   territorio. Acá se guarda cada manzana recién cuando se marca algo en ella: no hay que cargar nada.
-- - "clave" identifica a la manzana o cuadra por su lugar en el mapa, así que no cambia si se corrige
--   el límite del territorio.
-- - Lo marcado en una salida cerrada no se cambia, igual que sus territorios.

alter table public.manzanas
  add column clave varchar(60),
  add constraint manzanas_clave_unica unique (territorio_id, clave);
alter table public.cuadras
  add column clave varchar(60),
  add column linea extensions.geometry(LineString, 4326),
  add constraint cuadras_clave_unica unique (manzana_id, clave);
create index cuadras_hechas_cuadra_idx on public.cuadras_hechas (cuadra_id);

create trigger cuadras_hechas_cuidar_cerradas after insert or delete on public.cuadras_hechas
for each row execute function public.cuidar_territorios_cerrados();

-- ===========================================================================
-- 1. Marcar y desmarcar
-- ===========================================================================

-- p_manzana: {"clave", "cuadras": [{"clave", "calle", "linea": [[lng, lat], ...]}]}, con todas sus cuadras.
-- p_cuadras: las claves que se marcan (p_hechas) o se desmarcan.
-- Se puede repetir sin problema: la app reintenta si se corta internet.
create function public.marcar_cuadras(p_salida int, p_territorio int, p_manzana jsonb, p_cuadras text[], p_hechas boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_salida public.salidas;
  v_manzana int;
  v_clave text := p_manzana ->> 'clave';
begin
  select * into v_salida from public.salidas where id = p_salida for share;
  if v_salida.id is null or public.mi_congregacion() is null
     or public.congregacion_de_salida(p_salida) is distinct from public.mi_congregacion() then
    raise exception 'Esa salida ya no existe.' using errcode = '22023';
  end if;
  if not public.es_encargado() and v_salida.conductor_id is distinct from auth.uid() then
    raise exception 'Las cuadras las marca el conductor de la salida o el encargado de territorios.' using errcode = '42501';
  end if;
  if v_salida.cerrada_en is not null then
    raise exception 'La salida del % ya está cerrada. Para cambiar las cuadras, primero reabrila.', to_char(v_salida.fecha, 'DD/MM')
      using errcode = '22023';
  end if;
  if v_salida.fecha > current_date then
    raise exception 'Las cuadras se marcan desde el día de la salida.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.salida_territorios where salida_id = p_salida and territorio_id = p_territorio) then
    raise exception 'Ese territorio ya no es de esta salida.' using errcode = '22023';
  end if;
  if coalesce(v_clave, '') = '' or jsonb_typeof(p_manzana -> 'cuadras') is distinct from 'array'
     or jsonb_array_length(p_manzana -> 'cuadras') not between 1 and 200 then
    raise exception 'La manzana no es válida.' using errcode = '22023';
  end if;

  if not p_hechas then
    delete from public.cuadras_hechas h
    using public.cuadras c, public.manzanas m
    where h.salida_id = p_salida and c.id = h.cuadra_id and m.id = c.manzana_id
      and m.territorio_id = p_territorio and m.clave = v_clave and c.clave = any (p_cuadras);
    return;
  end if;

  select id into v_manzana from public.manzanas where territorio_id = p_territorio and clave = v_clave;
  if v_manzana is null then
    -- De a una por territorio, para que dos celulares no usen el mismo número.
    perform 1 from public.territorios where id = p_territorio for update;
    insert into public.manzanas (territorio_id, numero, clave)
    select p_territorio, coalesce(max(numero), 0) + 1, v_clave from public.manzanas where territorio_id = p_territorio
    on conflict (territorio_id, clave) do nothing;
    select id into v_manzana from public.manzanas where territorio_id = p_territorio and clave = v_clave;
  end if;
  insert into public.cuadras (manzana_id, clave, calle, linea)
  select v_manzana, c ->> 'clave', left(coalesce(nullif(trim(c ->> 'calle'), ''), 'Calle sin nombre'), 120),
    extensions.st_setsrid(extensions.st_geomfromgeojson(jsonb_build_object('type', 'LineString', 'coordinates', c -> 'linea')::text), 4326)
  from jsonb_array_elements(p_manzana -> 'cuadras') c
  where coalesce(c ->> 'clave', '') <> ''
  on conflict (manzana_id, clave) do nothing;

  insert into public.cuadras_hechas (salida_id, cuadra_id, fecha)
  select p_salida, c.id, v_salida.fecha from public.cuadras c
  where c.manzana_id = v_manzana and c.clave = any (p_cuadras)
  on conflict do nothing;
end;
$$;

-- ===========================================================================
-- 2. Cómo va una salida, y qué quedó de las anteriores
-- ===========================================================================

-- hechas: las cuadras marcadas en esta salida, como "manzana/cuadra".
-- anteriores: las últimas veces que se trabajó el territorio antes de esta, de la más vieja a la más
-- nueva, con lo que se marcó en cada una. La app calcula con eso qué cuadras faltaron.
create function public.avance_salida(p_salida int)
returns table (territorio_id int, hechas json, anteriores json)
language sql stable security invoker set search_path = ''
as $$
  with marcadas as (
    select h.salida_id, m.territorio_id, json_agg(m.clave || '/' || c.clave order by c.id) as claves
    from public.cuadras_hechas h
    join public.cuadras c on c.id = h.cuadra_id
    join public.manzanas m on m.id = c.manzana_id
    where m.clave is not null and c.clave is not null
      and m.territorio_id in (select st.territorio_id from public.salida_territorios st where st.salida_id = p_salida)
    group by h.salida_id, m.territorio_id
  )
  select st.territorio_id,
    coalesce((select x.claves from marcadas x where x.salida_id = p_salida and x.territorio_id = st.territorio_id), '[]'::json),
    coalesce((
      select json_agg(json_build_object('fecha', a.fecha, 'hechas', coalesce(a.claves, '[]'::json)) order by a.fecha, a.hora, a.id)
      from (
        select s.id, s.fecha, s.hora, x.claves
        from public.salida_territorios sa
        join public.salidas s on s.id = sa.salida_id
        left join marcadas x on x.salida_id = s.id and x.territorio_id = sa.territorio_id
        where sa.territorio_id = st.territorio_id and sa.trabajado is distinct from false
          and (s.fecha, s.hora, s.id) < (actual.fecha, actual.hora, actual.id)
        order by s.fecha desc, s.hora desc, s.id desc
        limit 12
      ) a), '[]'::json)
  from public.salida_territorios st
  join public.salidas actual on actual.id = st.salida_id
  where st.salida_id = p_salida
$$;

-- ===========================================================================
-- 3. "No visitar"
-- ===========================================================================

-- Las de antes pueden no tener punto.
alter table public.no_visitar add column ubicacion extensions.geometry(Point, 4326);

create function public.no_visitar_lista(p_territorios int[])
returns table (
  id int, territorio_id int, direccion varchar, nota varchar, fecha date,
  cargado_por uuid, autor varchar, lat double precision, lng double precision
)
language sql stable security invoker set search_path = ''
as $$
  select n.id, n.territorio_id, n.direccion, n.motivo, n.fecha, n.cargado_por, u.nombre,
    extensions.st_y(n.ubicacion), extensions.st_x(n.ubicacion)
  from public.no_visitar n
  left join public.usuarios u on u.id = n.cargado_por
  where n.territorio_id = any (p_territorios)
  order by n.direccion, n.id
$$;

-- Carga una dirección (p_id null) o la cambia. Quién puede: las políticas de no_visitar
-- (el conductor cambia las que cargó él; el encargado, todas).
create function public.guardar_no_visitar(
  p_id int, p_territorio int, p_direccion text, p_nota text, p_lat double precision, p_lng double precision, p_fecha date default current_date
) returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_id int;
  v_punto extensions.geometry;
begin
  if coalesce(trim(p_direccion), '') = '' then
    raise exception 'Escribí la dirección.' using errcode = '22023';
  end if;
  if length(trim(p_direccion)) > 200 or length(trim(p_nota)) > 200 then
    raise exception 'La dirección y la nota pueden tener hasta 200 letras.' using errcode = '22023';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Marcá la casa en el mapa.' using errcode = '22023';
  end if;
  v_punto := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326);
  if p_id is null then
    insert into public.no_visitar (territorio_id, direccion, motivo, ubicacion, fecha)
    values (p_territorio, trim(p_direccion), nullif(trim(p_nota), ''), v_punto, coalesce(p_fecha, current_date))
    returning id into v_id;
  else
    update public.no_visitar
    set territorio_id = p_territorio, direccion = trim(p_direccion), motivo = nullif(trim(p_nota), ''), ubicacion = v_punto
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Solo la puede cambiar quien la cargó o el encargado de territorios.' using errcode = '42501';
    end if;
  end if;
  return v_id;
end;
$$;

revoke execute on function public.marcar_cuadras(int, int, jsonb, text[], boolean) from public, anon;
revoke execute on function public.avance_salida(int) from public, anon;
revoke execute on function public.no_visitar_lista(int[]) from public, anon;
revoke execute on function public.guardar_no_visitar(int, int, text, text, double precision, double precision, date) from public, anon;
grant execute on function public.marcar_cuadras(int, int, jsonb, text[], boolean) to authenticated;
grant execute on function public.avance_salida(int) to authenticated;
grant execute on function public.no_visitar_lista(int[]) to authenticated;
grant execute on function public.guardar_no_visitar(int, int, text, text, double precision, double precision, date) to authenticated;
