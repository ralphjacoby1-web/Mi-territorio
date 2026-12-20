-- Pruebas del modo edición del mapa. Se corren después de territorios.sql
-- (usa la congregación Norte Pinamar y su conductor np1).
\set QUIET on
set client_min_messages = warning;
create temp view np as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
grant select on np to authenticated;
set client_min_messages = notice;

insert into auth.users values ('00000000-0000-0000-0000-0000000000a8');
insert into usuarios (id, congregacion_id, nombre, usuario, rol)
select '00000000-0000-0000-0000-0000000000a8', id, 'Encargado Norte Pinamar', 'np-enc', 'encargado'
from congregaciones where nombre = 'Norte Pinamar';

set role authenticated;

-- El conductor no puede tocar límites.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.falla($$select guardar_limite_territorio(14, '{"type":"Polygon","coordinates":[[[-56.9,-37.1],[-56.899,-37.1],[-56.899,-37.101],[-56.9,-37.1]]]}')$$,
  'el conductor no puede cambiar un límite');
select pruebas.falla('select quitar_limite_territorio(14)', 'el conductor no puede quitar un territorio del mapa');

-- El encargado sí.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select guardar_limite_territorio(14, '{"type":"Polygon","coordinates":[[[-56.9,-37.1],[-56.899,-37.1],[-56.899,-37.101],[-56.9,-37.1]]]}');
select pruebas.ok(
  (select (limite -> 'coordinates' -> 0 -> 1 ->> 0)::float from territorios_mapa() where numero = 14) = -56.899,
  'el encargado mueve los vértices de un territorio y el mapa lo muestra');
select pruebas.ok(pruebas.cuenta('select * from territorios_mapa()') = 134, 'guardar un límite no duplica el territorio');

select pruebas.falla($$select guardar_limite_territorio(14, '{"type":"Polygon","coordinates":[[[-56.9,-37.1],[-56.899,-37.101],[-56.899,-37.1],[-56.9,-37.101],[-56.9,-37.1]]]}')$$,
  'no se guarda un límite que se cruza con sí mismo');
select pruebas.falla($$select guardar_limite_territorio(14, '{"type":"MultiPolygon","coordinates":[[[[-56.9,-37.1],[-56.899,-37.1],[-56.899,-37.101],[-56.9,-37.1]]]]}')$$,
  'no se guarda un límite de varias partes');
select pruebas.falla($$select guardar_limite_territorio(14, 'esto no es geojson')$$, 'no se guarda algo que no es GeoJSON');

select guardar_limite_territorio(135, '{"type":"Polygon","coordinates":[[[-56.85,-37.1],[-56.849,-37.1],[-56.849,-37.101],[-56.85,-37.1]]]}');
select pruebas.ok(pruebas.cuenta('select * from territorios_mapa()') = 135, 'el encargado dibuja un territorio nuevo');

select quitar_limite_territorio(135);
select pruebas.ok(pruebas.cuenta('select * from territorios_mapa()') = 134, 'el encargado quita un territorio del mapa');
select pruebas.ok((select count(*) from np where numero = 135) = 1, 'quitarlo del mapa no borra el territorio');
select pruebas.falla('select quitar_limite_territorio(999)', 'avisa si el territorio no existe');

-- Un encargado de otra congregación no toca los de Norte Pinamar.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.falla('select quitar_limite_territorio(14)', 'el encargado de otra congregación no quita territorios ajenos');
reset role;
select pruebas.ok((select limite is not null from np where numero = 14), 'el territorio 14 de Norte Pinamar sigue en el mapa');

grant execute on function pruebas.falla(text, text) to anon;
set role anon;
select pruebas.falla('select quitar_limite_territorio(14)', 'anon no puede usar el modo edición');
reset role;

\echo 'Todas las pruebas del modo edición pasaron.'
