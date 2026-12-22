-- Pruebas de la planilla semanal (RF08). Se corren después de salidas.sql.
\set QUIET on
\ir ../seeds/salidas-fijas-norte-pinamar.sql
\ir ../seeds/salidas-fijas-norte-pinamar.sql
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);

select pruebas.ok(pruebas.cuenta('select * from salidas_fijas_lista()') = 17, 'la carga deja los 17 horarios y no los duplica');
select pruebas.ok((select count(*) = 8 from grupos), 'la carga usa los grupos que hay y crea los que faltan');
select pruebas.ok((select count(*) = 1 from salidas_fijas_lista() where dia = 3 and hora = '19:30' and por_telefono and toda_congregacion),
  'el miércoles 19:30 es por teléfono y para toda la congregación');

-- Cambiar un horario fijo.
select guardar_salida_fija((select id from salidas_fijas_lista() where dia = 4), 4, '10:00', true, false, null);
select pruebas.ok((select hora = '10:00' from salidas_fijas_lista() where dia = 4), 'el encargado cambia un horario fijo');
select pruebas.falla($$select guardar_salida_fija(null, 8, '10:00', true, false, null)$$, 'el día va de lunes a domingo');

-- La semana completa.
create temp view completa as
  select jsonb_agg(jsonb_build_object(
    'fija_id', f.id, 'hora', f.hora, 'conductor_id', '00000000-0000-0000-0000-0000000000a9',
    'lugar_id', (select id from lugares_encuentro_mapa() where nombre = 'Casa de los Gómez'),
    'toda', f.toda_congregacion, 'telefono', f.por_telefono,
    'grupos', (select coalesce(jsonb_agg(g ->> 'id'), '[]') from json_array_elements(f.grupos) g),
    'territorios', jsonb_build_array((select id from territorios_mapa() where numero = 40))) order by f.dia, f.hora, f.id) as datos
  from salidas_fijas_lista() f;

select pruebas.falla($$select guardar_semana('2027-02-01', (select datos - 0 from completa))$$, 'si falta una salida no se crea la semana');
select pruebas.falla($$select guardar_semana('2027-02-01', (select jsonb_set(datos, '{5,conductor_id}', 'null') from completa))$$, 'sin conductor no se crea');
select pruebas.falla($$select guardar_semana('2027-02-01', (select jsonb_set(datos, '{5,lugar_id}', 'null') from completa))$$, 'sin lugar no se crea');
select pruebas.falla($$select guardar_semana('2027-02-01', (select jsonb_set(datos, '{5,territorios}', '[]') from completa))$$, 'sin territorios no se crea');
select pruebas.falla($$select guardar_semana('2027-02-01', (select jsonb_set(datos, '{5,grupos}', '[]') from completa))$$, 'sin grupos no se crea');
select pruebas.falla($$select guardar_semana('2027-02-02', (select datos from completa))$$, 'la semana empieza un lunes');
select pruebas.ok(pruebas.cuenta('select * from semanas') = 0
  and pruebas.cuenta($$select * from salidas_lista('2027-02-01', '2027-02-07')$$) = 0, 'cuando falla no queda nada a medias');

select guardar_semana('2027-02-01', (select datos from completa));
select pruebas.ok(pruebas.cuenta($$select * from salidas_lista('2027-02-01', '2027-02-07') where semana_id is not null$$) = 17,
  'la semana completa crea las 17 salidas juntas');
select pruebas.ok((select lugar is null and json_array_length(territorios) = 0 and por_telefono and toda_congregacion
  from salidas_lista('2027-02-03', '2027-02-03') where hora = '19:30'), 'la salida por teléfono va sin lugar ni territorio');

-- Van todas juntas.
select pruebas.falla($$delete from salidas where fecha = '2027-02-02'$$, 'no se borra una salida suelta de la semana');
select pruebas.falla($$update salidas set fecha = '2027-02-10' where fecha = '2027-02-02'$$, 'no se pasa una salida a otra semana');

-- Cambiar la semana: el horario de esa semana no toca el fijo.
create temp view guardada as
  select jsonb_agg(jsonb_build_object(
    'salida_id', s.id, 'hora', case when s.fecha = '2027-02-01' and s.hora = '17:15' then time '16:00' else s.hora end,
    'conductor_id', s.conductor_id, 'lugar_id', s.lugar ->> 'id', 'toda', s.toda_congregacion, 'telefono', s.por_telefono,
    'grupos', (select coalesce(jsonb_agg(g ->> 'id'), '[]') from json_array_elements(s.grupos) g),
    'territorios', (select coalesce(jsonb_agg(t ->> 'id'), '[]') from json_array_elements(s.territorios) t))) as datos
  from salidas_lista('2027-02-01', '2027-02-07') s;
select pruebas.falla($$select guardar_semana('2027-02-01', (select datos - 0 from guardada))$$, 'al cambiar la semana también van todas');
select guardar_semana('2027-02-01', (select datos from guardada));
select pruebas.ok((select count(*) = 17 and bool_or(hora = '16:00') from salidas_lista('2027-02-01', '2027-02-07')),
  'se cambia el horario de una semana sin duplicar salidas');
select pruebas.ok(exists (select 1 from salidas_fijas_lista() where dia = 1 and hora = '17:15'), 'el horario fijo queda como estaba');

-- Borrar una salida de la semana: viene marcada, y el horario fijo queda.
select set_config('pruebas.sacada', (select id::text from salidas_lista('2027-02-02', '2027-02-02') limit 1), false);
create temp view con_sacada as
  select jsonb_agg(case when d ->> 'salida_id' = current_setting('pruebas.sacada') then d || '{"sacada": true}' else d end) as datos
  from guardada, jsonb_array_elements(datos) d;
select guardar_semana('2027-02-01', (select datos from con_sacada));
select pruebas.ok(pruebas.cuenta($$select * from salidas_lista('2027-02-01', '2027-02-07')$$) = 16
  and not exists (select 1 from salidas where id = current_setting('pruebas.sacada')::int), 'se borra una salida de la semana y quedan las otras 16');
select pruebas.ok(pruebas.cuenta('select * from salidas_fijas_lista()') = 17, 'los horarios fijos quedan los 17');
select pruebas.falla($$select guardar_semana('2027-02-01', (select jsonb_agg(d || '{"sacada": true}') from guardada, jsonb_array_elements(datos) d))$$,
  'no se borran todas: para eso se borra la semana');
select pruebas.ok(pruebas.cuenta($$select * from salidas_lista('2027-02-01', '2027-02-07')$$) = 16, 'si falla, no se borra ninguna');
select guardar_semana('2027-02-15', (select jsonb_set(jsonb_set(datos, '{5,sacada}', 'true'), '{5,conductor_id}', 'null') from completa));
select pruebas.ok(pruebas.cuenta($$select * from salidas_lista('2027-02-15', '2027-02-21')$$) = 16, 'una semana nueva se crea sin la salida que no se hace');
delete from semanas where lunes = '2027-02-15';

-- El conductor mira, pero no arma.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.falla($$select guardar_semana('2027-02-08', '[]')$$, 'el conductor no arma la semana');
select pruebas.falla($$select guardar_salida_fija(null, 1, '10:00', true, false, null)$$, 'el conductor no cambia los horarios fijos');
select pruebas.ok(pruebas.cuenta('select * from salidas_fijas') = 0, 'el conductor no ve los horarios fijos');
select pruebas.ok(pruebas.filas('delete from semanas') = 0, 'el conductor no borra semanas');

-- El conductor cambia el lugar de encuentro de una salida suya de la semana, y el encargado recibe el aviso (RF10).
select set_config('pruebas.salida_semana', (select min(id)::text from salidas_lista('2027-02-01', '2027-02-07', true) where not por_telefono), false);
select pruebas.ok(pruebas.filas(format($$update salidas set lugar_encuentro_id = (select id from lugares_encuentro_mapa() where nombre = 'Plaza') where id = %s$$,
  current_setting('pruebas.salida_semana'))) = 1, 'el conductor cambia el lugar de una salida de la semana');
select pruebas.ok((select lugar ->> 'nombre' = 'Plaza' from salidas_lista('2027-02-01', '2027-02-07', true) where id = current_setting('pruebas.salida_semana')::int),
  'la salida queda con el lugar nuevo');
select pruebas.ok(pruebas.cuenta($$select * from notificaciones where tipo = 'cambio_lugar'$$) = 0, 'el conductor no ve el aviso');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.ok(pruebas.cuenta($$select * from notificaciones where tipo = 'cambio_lugar' and not resuelta and mensaje like '%: Plaza.'$$) = 1,
  'el aviso le llega al encargado');

-- Otra congregación no ve nada.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(pruebas.cuenta('select * from semanas') = 0 and pruebas.cuenta('select * from salidas_fijas') = 0,
  'otra congregación no ve las semanas ni los horarios de Norte Pinamar');

-- Borrar la semana entera.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.ok(pruebas.filas($$delete from semanas where lunes = '2027-02-01'$$) = 1
  and pruebas.cuenta($$select * from salidas_lista('2027-02-01', '2027-02-07')$$) = 0, 'al borrar la semana se van sus salidas');
reset role;

\echo 'Todas las pruebas de la planilla pasaron.'
