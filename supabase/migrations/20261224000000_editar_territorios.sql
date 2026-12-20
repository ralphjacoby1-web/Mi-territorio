-- Modo edición del mapa: el encargado de territorios corrige, dibuja o quita el límite
-- de un territorio de su congregación. Las políticas de territorios ya limitan quién
-- puede escribir; estas funciones además validan la geometría y dan mensajes claros.

create function public.guardar_limite_territorio(p_numero int, p_limite json)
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

  update public.territorios set limite = v_geom
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if not found then
    insert into public.territorios (congregacion_id, numero, limite)
    values (public.mi_congregacion(), p_numero, v_geom);
  end if;
end;
$$;

-- Saca el territorio del mapa sin borrarlo, para no perder su historial de salidas.
create function public.quitar_limite_territorio(p_numero int)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios puede cambiar los límites.' using errcode = '42501';
  end if;
  update public.territorios set limite = null
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if not found then
    raise exception 'No hay un territorio %.', p_numero using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.guardar_limite_territorio(int, json) from public, anon;
revoke execute on function public.quitar_limite_territorio(int) from public, anon;
grant execute on function public.guardar_limite_territorio(int, json) to authenticated;
grant execute on function public.quitar_limite_territorio(int) to authenticated;
