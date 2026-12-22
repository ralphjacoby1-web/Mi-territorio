-- Pruebas de salidas, lugares de encuentro y territorios personales (RF06 y RF07).
-- Se corren después de tipos-territorio.sql (usa Norte Pinamar, su encargado np-enc y su conductor np1).
\set QUIET on
set client_min_messages = warning;
create temp view np as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
grant select on np to authenticated;
set client_min_messages = notice;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);

-- Grupos y lugares de encuentro.
select pruebas.ok(pruebas.filas($$insert into grupos (nombre) values ('Grupo 1'), ('Grupo 2'), ('Grupo 3')$$) = 3,
  'el encargado crea los grupos de su congregación');
select pruebas.falla($$insert into grupos (nombre) values ('Grupo 1')$$, 'no se repite el nombre de un grupo');
select pruebas.ok(guardar_lugar_encuentro(null, 'Casa de los Gómez', 'Av. Bunge 1200', -37.1, -56.85) > 0,
  'el encargado marca un lugar de encuentro en el mapa');
select pruebas.ok((select abs(lat + 37.1) < 1e-9 and abs(lng + 56.85) < 1e-9 from lugares_encuentro_mapa() where nombre = 'Casa de los Gómez'),
  'el lugar vuelve con su punto');
select pruebas.falla($$select guardar_lugar_encuentro(null, 'Sin punto', null, null, null)$$, 'un lugar necesita su punto en el mapa');
select pruebas.falla($$select guardar_lugar_encuentro(null, '  ', null, -37.1, -56.85)$$, 'un lugar necesita nombre');

-- (El territorio 1 es de la congregación Centro, de permisos.sql.)
-- Crear una salida con dos grupos y dos territorios.
select set_config('pruebas.salida', guardar_salida(
  null, current_date + 3, '09:30', '00000000-0000-0000-0000-0000000000a9',
  (select id from lugares_encuentro_mapa() where nombre = 'Casa de los Gómez'),
  array(select id from grupos where nombre in ('Grupo 1', 'Grupo 2')),
  array(select id from np where numero in (20, 21))
)::text, false);
select pruebas.ok(
  (select conductor = 'Conductor Norte Pinamar' and json_array_length(grupos) = 2 and json_array_length(territorios) = 2
     and lugar ->> 'nombre' = 'Casa de los Gómez'
   from salidas_lista() where id = current_setting('pruebas.salida')::int),
  'el encargado crea una salida con lugar, conductor, grupos y territorios');

-- Cambiarla: otra hora, un solo grupo, otro territorio.
select guardar_salida(
  current_setting('pruebas.salida')::int, current_date + 3, '17:00', '00000000-0000-0000-0000-0000000000a9', null,
  array(select id from grupos where nombre = 'Grupo 3'),
  array(select id from np where numero in (21, 22))
);
select pruebas.ok(
  (select hora = '17:00' and lugar is null and grupos -> 0 ->> 'nombre' = 'Grupo 3' and json_array_length(grupos) = 1
     and (territorios -> 0 ->> 'numero')::int = 21 and (territorios -> 1 ->> 'numero')::int = 22
   from salidas_lista() where id = current_setting('pruebas.salida')::int),
  'el encargado cambia la salida: hora, lugar, grupos y territorios');

select pruebas.falla($$select guardar_salida(null, current_date, '09:00', null, null, null, null)$$, 'una salida necesita conductor');
select pruebas.falla($$select guardar_salida(null, current_date, null, '00000000-0000-0000-0000-0000000000a9', null, null, null)$$,
  'una salida necesita hora');
select pruebas.falla($$select guardar_salida(null, current_date, '09:00', '00000000-0000-0000-0000-0000000000e1', null, null, null)$$,
  'el conductor tiene que ser de la congregación');
select pruebas.falla($$select guardar_salida(null, current_date, '09:00', '00000000-0000-0000-0000-0000000000a9', null, null,
  array[1])$$,
  'no se asigna un territorio de otra congregación');

-- El conductor ve sus salidas pero no las arma.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok(pruebas.cuenta('select * from salidas_lista(null, null, true)') >= 1
  and not exists (select 1 from salidas_lista(null, null, true) where conductor_id <> '00000000-0000-0000-0000-0000000000a9'),
  '"Mis salidas" trae solo las del conductor');
select pruebas.ok(exists (select 1 from salidas_lista() where id = current_setting('pruebas.salida')::int),
  'el conductor ve la salida que le armaron');
select pruebas.falla($$select guardar_salida(null, current_date, '09:00', '00000000-0000-0000-0000-0000000000a9', null, null, null)$$,
  'el conductor no arma salidas');
select pruebas.ok(guardar_lugar_encuentro(null, 'Plaza', null, -37.11, -56.86) > 0, 'el conductor puede marcar un lugar nuevo');
select pruebas.falla(format($$select guardar_lugar_encuentro(%s, 'Otro nombre', null, -37.1, -56.85)$$,
  (select id from lugares_encuentro_mapa() where nombre = 'Casa de los Gómez')), 'el conductor no cambia un lugar que ya existe');

-- Otra congregación no ve la salida.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(not exists (select 1 from salidas_lista(null) where id = current_setting('pruebas.salida')::int),
  'otra congregación no ve las salidas de Norte Pinamar');

-- Territorios personales.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select entregar_territorio_personal(30, ' Marta Ruiz ', current_date - 10);
select pruebas.ok(
  (select publicador = 'Marta Ruiz' and fecha_entrega = current_date - 10 from territorios_personales() where numero = 30),
  'el encargado entrega un territorio a un publicador con fecha de entrega');
select pruebas.falla($$select entregar_territorio_personal(30, 'Luis Díaz')$$,
  'un territorio entregado no se entrega a otro hasta que se devuelve');
select devolver_territorio_personal(30);
select pruebas.ok(pruebas.cuenta('select * from territorios_personales() where numero = 30') = 0
  and pruebas.cuenta('select * from territorios_personales(true) where numero = 30 and fecha_devolucion = current_date') = 1,
  'al devolverlo queda en el historial con la fecha de devolución');
select entregar_territorio_personal(30, 'Luis Díaz');
select pruebas.ok((select publicador = 'Luis Díaz' from territorios_personales() where numero = 30), 'devuelto, se puede entregar a otro');
select pruebas.falla($$select entregar_territorio_personal(31, '  ')$$, 'la entrega necesita un nombre');

-- Personal y en una salida, las dos cosas no.
select pruebas.falla($$select guardar_salida(null, current_date + 5, '09:30', '00000000-0000-0000-0000-0000000000a9', null, null,
  array(select t.id from territorios t where t.numero = 30 and t.congregacion_id = mi_congregacion()))$$, 'un territorio personal no entra en una salida');
select pruebas.ok(not exists (select 1 from salidas_lista() where fecha = current_date + 5 and hora = '09:30'), 'y la salida no queda a medio guardar');
select set_config('pruebas.con_personal', guardar_salida(null, current_date + 5, '09:30', '00000000-0000-0000-0000-0000000000a9', null, null,
  array(select t.id from territorios t where t.numero = 33 and t.congregacion_id = mi_congregacion()))::text, false);
select pruebas.falla($$select entregar_territorio_personal(33, 'Luis Díaz')$$, 'uno que está en una salida que viene no se entrega');
delete from salidas where id = current_setting('pruebas.con_personal')::int;
select entregar_territorio_personal(33, 'Luis Díaz');
select devolver_territorio_personal(33);
select set_config('pruebas.con_personal', guardar_salida(null, current_date + 5, '09:30', '00000000-0000-0000-0000-0000000000a9', null, null,
  array(select t.id from territorios t where t.numero = 33 and t.congregacion_id = mi_congregacion()))::text, false);
select pruebas.ok(current_setting('pruebas.con_personal')::int > 0, 'devuelto, vuelve a entrar en las salidas');
delete from salidas where id = current_setting('pruebas.con_personal')::int;
-- Una salida ya hecha no se rompe si después el territorio pasa a ser personal.
select set_config('pruebas.con_personal', guardar_salida(null, current_date - 5, '09:30', '00000000-0000-0000-0000-0000000000a9', null, null,
  array(select t.id from territorios t where t.numero = 34 and t.congregacion_id = mi_congregacion()))::text, false);
select entregar_territorio_personal(34, 'Luis Díaz');
select pruebas.ok(guardar_salida(current_setting('pruebas.con_personal')::int, current_date - 5, '10:00', '00000000-0000-0000-0000-0000000000a9', null, null,
  array(select t.id from territorios t where t.numero = 34 and t.congregacion_id = mi_congregacion())) > 0, 'una salida vieja se puede volver a guardar');
delete from salidas where id = current_setting('pruebas.con_personal')::int;
select devolver_territorio_personal(34);

-- Quién los ve.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok((select array_agg(numero || ' ' || publicador) = array['30 Luis Díaz'] from territorios_personales(true)),
  'el conductor ve de quién es cada territorio personal, pero no los que ya se devolvieron');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(not exists (select 1 from territorios_personales() where publicador = 'Luis Díaz'), 'otra congregación no');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.falla('select devolver_territorio_personal(31)', 'no se devuelve un territorio que no está entregado');
select pruebas.falla($$select entregar_territorio_personal(9999, 'Luis Díaz')$$, 'avisa si el territorio no existe');

-- Borrar la salida se lleva sus grupos y territorios.
select pruebas.ok(pruebas.filas(format('delete from salidas where id = %s', current_setting('pruebas.salida'))) = 1,
  'el encargado borra una salida');
select pruebas.ok(pruebas.cuenta(format('select * from salida_territorios where salida_id = %s', current_setting('pruebas.salida'))) = 0
  and pruebas.cuenta(format('select * from salida_grupos where salida_id = %s', current_setting('pruebas.salida'))) = 0,
  'al borrar la salida se van sus grupos y territorios');
reset role;

\echo 'Todas las pruebas de salidas pasaron.'
