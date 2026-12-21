-- Copias de seguridad de los territorios y carga inicial que no pisa lo editado a mano.

-- Cuándo se cambió el límite desde la app. La carga inicial (seeds) solo toca los territorios
-- que nunca se editaron. Todo lo que ya está cargado hoy se toma como corregido a mano.
alter table public.territorios add column limite_editado_en timestamptz;
update public.territorios set limite_editado_en = now() where limite is not null;

create or replace function public.guardar_limite_territorio(p_numero int, p_limite json)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_geom extensions.geometry;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios puede cambiar los límites.' using errcode = '42501';
  end if;
  if p_numero is null or p_numero < 1 then
    raise exception 'El número de territorio no es válido.' using errcode = '22023';
  end if;
  begin
    v_geom := extensions.st_setsrid(extensions.st_geomfromgeojson(p_limite::text), 4326);
  exception when others then
    raise exception 'El límite no es un GeoJSON válido.' using errcode = '22023';
  end;
  if extensions.geometrytype(v_geom) <> 'POLYGON' or extensions.st_npoints(v_geom) < 4 then
    raise exception 'El límite tiene que ser un solo polígono con al menos tres vértices.' using errcode = '22023';
  end if;
  if not extensions.st_isvalid(v_geom) then
    raise exception 'El límite se cruza con sí mismo. Mové los vértices para que los bordes no se crucen.' using errcode = '22023';
  end if;

  update public.territorios set limite = v_geom, limite_editado_en = now()
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if not found then
    insert into public.territorios (congregacion_id, numero, limite, limite_editado_en)
    values (public.mi_congregacion(), p_numero, v_geom, now());
  end if;
end;
$$;

create or replace function public.quitar_limite_territorio(p_numero int)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios puede cambiar los límites.' using errcode = '42501';
  end if;
  update public.territorios set limite = null, limite_editado_en = now()
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if not found then
    raise exception 'No hay un territorio %.', p_numero using errcode = 'P0002';
  end if;
end;
$$;

-- Vuelve a cargar una copia (un GeoJSON exportado desde la app). Reemplaza los límites de los
-- territorios que vienen en el archivo; los demás quedan como están. Si uno falla, no se guarda ninguno.
create function public.restaurar_territorios(p_copia json)
returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_feature json;
  v_numero int;
  v_total int := 0;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios puede cargar una copia.' using errcode = '42501';
  end if;
  if p_copia ->> 'type' is distinct from 'FeatureCollection' or json_typeof(p_copia -> 'features') is distinct from 'array' then
    raise exception 'El archivo no es una copia de territorios (falta la lista de territorios).' using errcode = '22023';
  end if;
  for v_feature in select * from json_array_elements(p_copia -> 'features') loop
    begin
      v_numero := (v_feature -> 'properties' ->> 'numero')::int;
    exception when others then
      v_numero := null;
    end;
    if v_numero is null then
      raise exception 'Hay un territorio sin número en el archivo.' using errcode = '22023';
    end if;
    begin
      perform public.guardar_limite_territorio(v_numero, v_feature -> 'geometry');
    exception when others then
      raise exception 'Territorio %: %', v_numero, sqlerrm using errcode = '22023';
    end;
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

revoke execute on function public.restaurar_territorios(json) from public, anon;
grant execute on function public.restaurar_territorios(json) to authenticated;
