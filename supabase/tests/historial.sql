-- Pruebas del historial de territorios y el cierre de salidas (RF16). Se corren después de planilla.sql.
\set QUIET on
create temp view np as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
grant select on np to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
-- a9 es el conductor de Norte Pinamar.
select set_config('pruebas.pasada', guardar_salida(null, current_date - 3, '09:30', '00000000-0000-0000-0000-0000000000a9',
  (select id from lugares_encuentro_mapa() where nombre = 'Casa de los Gómez'),
  array(select id from grupos where nombre = 'Grupo 1'), array(select id from np where numero in (50, 51)))::text, false);
select set_config('pruebas.futura', guardar_salida(null, current_date + 3, '09:30', '00000000-0000-0000-0000-0000000000a9',
  null, null, array(select id from np where numero = 52))::text, false);
select set_config('pruebas.ajena', guardar_salida(null, current_date - 2, '09:30', '00000000-0000-0000-0000-0000000000a8',
  null, null, array(select id from np where numero = 53))::text, false);
create temp view hist50 as select * from historial_territorio((select id from np where numero = 50));
create temp view hist51 as select * from historial_territorio((select id from np where numero = 51));

select pruebas.ok((select count(*) = 1 and not bool_or(cerrada) and max(conductor) = 'Conductor Norte Pinamar' and max(lugar) = 'Casa de los Gómez' from hist50),
  'una salida que ya pasó está en el historial como sin cerrar, con su conductor y lugar');
select pruebas.ok(pruebas.cuenta('select * from historial_territorio((select id from np where numero = 52))') = 0,
  'una salida que todavía no se hizo no está en el historial');

-- El conductor cierra la suya: el 51 no se llegó a trabajar.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.falla(format('select cerrar_salida(%s)', current_setting('pruebas.futura')), 'no se cierra una salida que no se hizo');
select pruebas.falla(format('select cerrar_salida(%s)', current_setting('pruebas.ajena')), 'el conductor no cierra la salida de otro');
select pruebas.falla(format('select cerrar_salida(%s, array(select id from np where numero = 60))', current_setting('pruebas.pasada')),
  'no se marca un territorio que no es de la salida');
select cerrar_salida(current_setting('pruebas.pasada')::int, array(select id from np where numero = 51));
select pruebas.ok((select count(*) = 1 and bool_and(cerrada) from hist50), 'al cerrarla queda en el historial');
select pruebas.ok(pruebas.cuenta('select * from hist51') = 0, 'el territorio que no se trabajó no queda en el historial');
select pruebas.ok((select ultima_vez = current_date - 3 from territorios_mapa() where numero = 50)
  and (select ultima_vez is null from territorios_mapa() where numero = 51), 'la última vez sigue al historial');
select pruebas.ok((select cerrada and (territorios -> 0 ->> 'trabajado')::boolean and not (territorios -> 1 ->> 'trabajado')::boolean
  from salidas_lista(null) where id = current_setting('pruebas.pasada')::int), 'la lista dice qué se trabajó');
select pruebas.falla(format('select cerrar_salida(%s)', current_setting('pruebas.pasada')), 'no se cierra dos veces');
select pruebas.ok(pruebas.filas(format('update salida_territorios set trabajado = false where salida_id = %s', current_setting('pruebas.pasada'))) = 0,
  'lo trabajado solo se marca al cerrar');

-- Otra congregación no ve ni toca nada.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(pruebas.cuenta('select * from hist50') = 0, 'otra congregación no ve el historial');
select pruebas.falla(format('select cerrar_salida(%s)', current_setting('pruebas.ajena')), 'otra congregación no cierra la salida');
select pruebas.falla(format('select reabrir_salida(%s)', current_setting('pruebas.pasada')), 'otra congregación no la reabre');

-- Lo cerrado no se cambia ni se borra hasta reabrirlo.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.falla(format('delete from salidas where id = %s', current_setting('pruebas.pasada')), 'no se borra una salida cerrada');
select pruebas.falla(format('update salidas set fecha = fecha - 1 where id = %s', current_setting('pruebas.pasada')), 'no se cambia la fecha de una cerrada');
select pruebas.falla(format('delete from salida_territorios where salida_id = %s', current_setting('pruebas.pasada')), 'no se le sacan territorios');
select pruebas.falla(format('insert into salida_territorios (salida_id, territorio_id) select %s, id from np where numero = 60', current_setting('pruebas.pasada')),
  'no se le suman territorios');
select guardar_salida(current_setting('pruebas.pasada')::int, current_date - 3, '09:30', '00000000-0000-0000-0000-0000000000a9', null,
  array(select id from grupos where nombre = 'Grupo 2'), array(select id from np where numero in (50, 51)));
select pruebas.ok((select count(*) = 1 from hist50), 'guardarla sin cambiar lo trabajado (como al guardar la semana) no falla');
select cerrar_salida(current_setting('pruebas.ajena')::int);
select pruebas.ok((select cerrada from salidas_lista(null) where id = current_setting('pruebas.ajena')::int), 'el encargado cierra cualquiera de su congregación');
select reabrir_salida(current_setting('pruebas.pasada')::int);
select pruebas.ok((select not cerrada and territorios -> 1 ->> 'trabajado' is null from salidas_lista(null) where id = current_setting('pruebas.pasada')::int),
  'al reabrirla vuelve a quedar sin marcar');
select pruebas.ok(pruebas.filas(format('delete from salidas where id = %s', current_setting('pruebas.pasada'))) = 1, 'reabierta se puede borrar');
reset role;

\echo 'Todas las pruebas del historial pasaron.'
