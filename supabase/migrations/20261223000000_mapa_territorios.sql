-- Mapa de territorios: devuelve los territorios de la congregación del usuario con su límite en GeoJSON,
-- listo para dibujar con Leaflet. Es security invoker: respeta los permisos por fila de territorios.
create function public.territorios_mapa()
returns table (id int, numero int, nombre varchar, tipo varchar, limite json)
language sql stable security invoker set search_path = ''
as $$
  select t.id, t.numero, t.nombre, tt.nombre, extensions.st_asgeojson(t.limite, 6)::json
  from public.territorios t
  left join public.tipos_territorio tt on tt.id = t.tipo_id
  where t.congregacion_id = public.mi_congregacion() and t.limite is not null
  order by t.numero
$$;

revoke execute on function public.territorios_mapa() from public, anon;
grant execute on function public.territorios_mapa() to authenticated;
