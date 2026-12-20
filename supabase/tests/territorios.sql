-- Pruebas de la carga de territorios de Norte Pinamar y de la función del mapa.
-- Se corren después de permisos.sql (usa sus funciones de prueba y sus datos).
\set QUIET on
set client_min_messages = warning;
\i supabase/seeds/territorios-norte-pinamar.sql
\i supabase/seeds/territorios-norte-pinamar.sql
set client_min_messages = notice;

create temp view np as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
grant select on np to authenticated;

select pruebas.ok((select count(*) from congregaciones where nombre = 'Norte Pinamar') = 1, 'la carga crea la congregación una sola vez');
select pruebas.ok((select count(*) from np) = 134, 'se cargan los 134 territorios aunque la carga se corra dos veces');
select pruebas.ok((select array_agg(numero order by numero) from np) = (select array_agg(n) from generate_series(1, 134) n), 'están los números del 1 al 134');
select pruebas.ok((select bool_and(extensions.st_isvalid(limite)) from np), 'todos los límites son polígonos válidos');
select pruebas.ok(
  (select bool_and(extensions.st_within(limite, extensions.st_makeenvelope(-56.93, -37.15, -56.81, -37.05, 4326))) from np),
  'todos los territorios caen en Pinamar y Ostende');
select pruebas.ok(
  (select bool_and(extensions.st_area(limite::extensions.geography) between 10000 and 1000000) from np),
  'cada territorio mide entre 1 y 100 hectáreas');
select pruebas.ok(
  (select sum(extensions.st_area(extensions.st_intersection(a.limite, b.limite)::extensions.geography))
     / (select sum(extensions.st_area(limite::extensions.geography)) from np)
   from np a join np b on a.numero < b.numero and extensions.st_intersects(a.limite, b.limite)) < 0.01,
  'los territorios casi no se pisan entre sí (menos del 1 %)');

insert into auth.users values ('00000000-0000-0000-0000-0000000000a9');
insert into usuarios (id, congregacion_id, nombre, usuario, rol)
select '00000000-0000-0000-0000-0000000000a9', id, 'Conductor Norte Pinamar', 'np1', 'conductor'
from congregaciones where nombre = 'Norte Pinamar';

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok(pruebas.cuenta('select * from territorios_mapa()') = 134, 'un conductor de Norte Pinamar ve sus 134 territorios en el mapa');
select pruebas.ok((select limite ->> 'type' from territorios_mapa() where numero = 14) = 'Polygon', 'el límite llega como GeoJSON');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select pruebas.ok(pruebas.cuenta('select * from territorios_mapa()') = 1, 'otra congregación ve solo sus territorios con límite');

select set_config('request.jwt.claim.sub', '', false);
select pruebas.ok(pruebas.cuenta('select * from territorios_mapa()') = 0, 'sin sesión el mapa viene vacío');
reset role;

grant usage on schema pruebas to anon;
grant execute on function pruebas.falla(text, text) to anon;
set role anon;
select pruebas.falla('select * from territorios_mapa()', 'anon no puede usar la función del mapa');
reset role;

\echo 'Todas las pruebas de territorios pasaron.'
