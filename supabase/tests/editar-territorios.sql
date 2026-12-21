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

-- La carga inicial no pisa lo editado desde la app.
set client_min_messages = warning;
\i supabase/seeds/territorios-norte-pinamar.sql
set client_min_messages = notice;
select pruebas.ok(
  (select extensions.st_xmax(limite) from np where numero = 14) = -56.899,
  'volver a correr la carga no pisa un territorio editado a mano');
select pruebas.ok((select limite is null from np where numero = 135), 'volver a correr la carga no repone un territorio quitado a mano');

-- Copias: se exporta con territorios_mapa y se vuelve a cargar con restaurar_territorios.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
create temp table copia as
select json_build_object('type', 'FeatureCollection', 'features',
  json_agg(json_build_object('type', 'Feature', 'properties', json_build_object('numero', numero), 'geometry', limite))) as c
from territorios_mapa();
select guardar_limite_territorio(14, '{"type":"Polygon","coordinates":[[[-56.8,-37.1],[-56.799,-37.1],[-56.799,-37.101],[-56.8,-37.1]]]}');
select pruebas.ok(restaurar_territorios((select c from copia)) = 134, 'el encargado vuelve a cargar una copia de los 134');
select pruebas.ok(
  (select (limite -> 'coordinates' -> 0 -> 1 ->> 0)::float from territorios_mapa() where numero = 14) = -56.899,
  'la copia deja el territorio como estaba al exportarlo');

select pruebas.falla($$select restaurar_territorios('{"type":"FeatureCollection","features":[
  {"type":"Feature","properties":{"numero":14},"geometry":{"type":"Polygon","coordinates":[[[-56.8,-37.1],[-56.799,-37.1],[-56.799,-37.101],[-56.8,-37.1]]]}},
  {"type":"Feature","properties":{"numero":15},"geometry":{"type":"Point","coordinates":[-56.8,-37.1]}}]}')$$,
  'una copia con un territorio roto no se carga');
select pruebas.ok(
  (select (limite -> 'coordinates' -> 0 -> 1 ->> 0)::float from territorios_mapa() where numero = 14) = -56.899,
  'si la copia falla no se cambia ningún territorio');
select pruebas.falla($$select restaurar_territorios('{"hola":1}')$$, 'avisa si el archivo no es una copia de territorios');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.falla('select restaurar_territorios((select c from copia))', 'el conductor no puede cargar una copia');
reset role;

grant execute on function pruebas.falla(text, text) to anon;
set role anon;
select pruebas.falla('select quitar_limite_territorio(14)', 'anon no puede usar el modo edición');
select pruebas.falla($$select restaurar_territorios('{}')$$, 'anon no puede cargar una copia');
reset role;

\echo 'Todas las pruebas del modo edición pasaron.'
