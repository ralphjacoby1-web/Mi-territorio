-- Pruebas de los tipos de territorio y de los datos de la ficha. Se corren después de
-- editar-territorios.sql (usa Norte Pinamar, su encargado np-enc y su conductor np1).
\set QUIET on
set client_min_messages = warning;
create temp view np as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
set client_min_messages = notice;

set role authenticated;

-- El encargado crea los tipos de su congregación.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.ok(pruebas.cuenta('select * from tipos_territorio') = 0, 'Norte Pinamar arranca sin tipos');
select pruebas.ok(pruebas.filas($$insert into tipos_territorio (nombre, color) values ('Casas', '#16a34a'), ('Edificios', '#2563eb')$$) = 2,
  'el encargado crea tipos');
select pruebas.falla($$insert into tipos_territorio (nombre) values ('Casas')$$, 'no se repite el nombre de un tipo');
select pruebas.falla($$insert into tipos_territorio (nombre) values ('  ')$$, 'un tipo necesita nombre');
select pruebas.falla($$insert into tipos_territorio (nombre, color) values ('Rural', 'verde')$$, 'el color tiene que ser #rrggbb');
select pruebas.ok(pruebas.filas($$update tipos_territorio set nombre = 'Casas bajas' where nombre = 'Casas'$$) = 1,
  'el encargado le cambia el nombre a un tipo');

-- Y se los asigna a los territorios.
select asignar_tipo_territorio(14, (select id from tipos_territorio where nombre = 'Casas bajas'));
select asignar_tipo_territorio(15, (select id from tipos_territorio where nombre = 'Edificios'));
select pruebas.ok(
  (select tipo = 'Casas bajas' and tipo_color = '#16a34a' from territorios_mapa() where numero = 14),
  'el mapa trae el tipo y el color de cada territorio');
select pruebas.falla('select asignar_tipo_territorio(999, null)', 'avisa si el territorio no existe');
select asignar_tipo_territorio(15, null);
select pruebas.ok((select tipo is null from territorios_mapa() where numero = 15), 'el encargado le saca el tipo a un territorio');

-- El conductor ve los tipos pero no los toca.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok(pruebas.cuenta('select * from tipos_territorio') = 2, 'el conductor ve los tipos de su congregación');
select pruebas.falla($$insert into tipos_territorio (nombre) values ('Negocios')$$, 'el conductor no crea tipos');
select pruebas.ok(pruebas.filas($$update tipos_territorio set nombre = 'x'$$) = 0, 'el conductor no cambia tipos');
select pruebas.ok(pruebas.filas('delete from tipos_territorio') = 0, 'el conductor no borra tipos');
select pruebas.falla('select asignar_tipo_territorio(14, null)', 'el conductor no asigna tipos');

-- Otra congregación no ve ni usa los tipos de Norte Pinamar.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(pruebas.cuenta($$select * from tipos_territorio where nombre = 'Edificios' and color = '#2563eb'$$) = 0,
  'el encargado de otra congregación no ve los tipos ajenos');
select pruebas.ok(pruebas.filas($$delete from tipos_territorio where color = '#2563eb'$$) = 0,
  'el encargado de otra congregación no borra tipos ajenos');
reset role;
select pruebas.falla(
  format('set role authenticated; select set_config(''request.jwt.claim.sub'', ''00000000-0000-0000-0000-0000000000e1'', true); select asignar_tipo_territorio(1, %s)',
    (select id from tipos_territorio where color = '#2563eb')),
  'no se asigna un tipo de otra congregación');
reset role;

-- La copia guarda el tipo y lo repone (y crea el tipo si no existe).
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select restaurar_territorios(json_build_object('type', 'FeatureCollection', 'features', json_build_array(
  json_build_object('type', 'Feature', 'properties', json_build_object('numero', 16, 'tipo', 'Negocios', 'tipo_color', '#dc2626'),
    'geometry', (select limite from territorios_mapa() where numero = 16)),
  json_build_object('type', 'Feature', 'properties', json_build_object('numero', 14),
    'geometry', (select limite from territorios_mapa() where numero = 14)))));
select pruebas.ok((select tipo = 'Negocios' and tipo_color = '#dc2626' from territorios_mapa() where numero = 16),
  'al cargar una copia se repone el tipo, y se crea si no existía');
select pruebas.ok((select tipo = 'Casas bajas' from territorios_mapa() where numero = 14),
  'una copia vieja, sin tipo, no le saca el tipo al territorio');

-- Borrar un tipo deja sus territorios sin tipo.
select pruebas.ok(pruebas.filas($$delete from tipos_territorio where nombre = 'Casas bajas'$$) = 1, 'el encargado borra un tipo');
select pruebas.ok((select tipo is null from territorios_mapa() where numero = 14), 'el territorio de un tipo borrado queda sin tipo');
reset role;

-- Ficha: la última vez que se trabajó (solo cuentan las salidas que ya pasaron).
insert into salidas (id, fecha, hora, conductor_id) values
  (900, current_date - 30, '09:30', '00000000-0000-0000-0000-0000000000a9'),
  (901, current_date - 200, '09:30', '00000000-0000-0000-0000-0000000000a9'),
  (902, current_date + 3, '09:30', '00000000-0000-0000-0000-0000000000a9');
insert into salida_territorios (salida_id, territorio_id)
select s, (select id from np where numero = 14) from unnest(array[900, 901, 902]) s;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok((select ultima_vez = current_date - 30 from territorios_mapa() where numero = 14),
  'la ficha muestra la última salida que ya pasó, no la que viene');
select pruebas.ok((select ultima_vez is null and plazo_aviso_dias = 120 from territorios_mapa() where numero = 17),
  'un territorio sin salidas no tiene última vez y su plazo es de 4 meses');
reset role;

\echo 'Todas las pruebas de tipos y ficha pasaron.'
