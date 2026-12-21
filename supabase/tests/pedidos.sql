-- Pruebas del pedido de territorio extra (RF15). Se corren después de historial.sql.
\set QUIET on
create temp view np_ped as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
grant select on np_ped to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select set_config('pruebas.mia', guardar_salida(null, current_date, '00:01', '00000000-0000-0000-0000-0000000000a9',
  null, null, array(select id from np_ped where numero = 70))::text, false);
select set_config('pruebas.ajena', guardar_salida(null, current_date, '09:30', '00000000-0000-0000-0000-0000000000a8',
  null, null, array(select id from np_ped where numero = 71))::text, false);
insert into publicadores (nombre) values ('Hermano Pedidos');
select entregar_territorio_personal(72, (select id from publicadores where nombre = 'Hermano Pedidos'), current_date);

-- El conductor pide.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok((select id from np_ped where numero = 72) in (select territorios_entregados()),
  'el conductor sabe qué territorios están entregados, sin ver a quién');
select pruebas.ok(pruebas.cuenta('select * from asignaciones_personales') = 0, 'pero no ve las asignaciones');
select pruebas.falla(format('select pedir_territorio_extra(%s, 70)', current_setting('pruebas.mia')), 'no pide uno que ya tiene');
select pruebas.falla(format('select pedir_territorio_extra(%s, 72)', current_setting('pruebas.mia')), 'no pide uno entregado en forma personal');
select pruebas.falla(format('select pedir_territorio_extra(%s, 9999)', current_setting('pruebas.mia')), 'no pide uno que no existe');
select pruebas.falla(format('select pedir_territorio_extra(%s, 73)', current_setting('pruebas.ajena')), 'no pide para la salida de otro');
select set_config('pruebas.pedido', pedir_territorio_extra(current_setting('pruebas.mia')::int, 73)::text, false);
select pruebas.falla(format('select pedir_territorio_extra(%s, 73)', current_setting('pruebas.mia')), 'no pide dos veces el mismo');
select pruebas.falla(format('select responder_pedido_extra(%s, true)', current_setting('pruebas.pedido')), 'el conductor no se aprueba solo');

-- El encargado recibe el aviso y aprueba.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.ok((select count(*) = 1 and bool_and(mensaje like 'Conductor Norte Pinamar pidió el territorio 73 para la salida del %')
  from notificaciones where pedido_id = current_setting('pruebas.pedido')::int and not resuelta), 'el pedido le avisa al encargado');
select responder_pedido_extra(current_setting('pruebas.pedido')::int, true);
select pruebas.ok((select json_array_length(territorios) = 2 from salidas_lista(null) where id = current_setting('pruebas.mia')::int),
  'al aprobarlo se suma a la salida');
select pruebas.ok(pruebas.cuenta(format('select * from notificaciones where pedido_id = %s and not resuelta', current_setting('pruebas.pedido'))) = 0,
  'al responder se resuelve el aviso');
select pruebas.falla(format('select responder_pedido_extra(%s, false)', current_setting('pruebas.pedido')), 'no se responde dos veces');

-- Rechazo con motivo, cancelación y cierre.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select set_config('pruebas.pedido', pedir_territorio_extra(current_setting('pruebas.mia')::int, 74)::text, false);
select set_config('pruebas.cancelado', pedir_territorio_extra(current_setting('pruebas.mia')::int, 75)::text, false);
select pruebas.ok(pruebas.filas(format('delete from pedidos_extra where id = %s', current_setting('pruebas.cancelado'))) = 1, 'el conductor cancela su pedido');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.ok(pruebas.cuenta($$select * from notificaciones where mensaje like '%territorio 75 %'$$) = 0, 'al cancelarlo se va el aviso');
select responder_pedido_extra(current_setting('pruebas.pedido')::int, false, ' Ya lo tiene otro grupo ');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok((select estado = 'rechazado' and motivo_rechazo = 'Ya lo tiene otro grupo' from pedidos_extra_lista(current_setting('pruebas.mia')::int) where numero = 74),
  'el conductor ve el rechazo con su motivo');
select set_config('pruebas.pedido', pedir_territorio_extra(current_setting('pruebas.mia')::int, 74)::text, false);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select entregar_territorio_personal(74, (select id from publicadores where nombre = 'Hermano Pedidos'), current_date);
select pruebas.falla(format('select responder_pedido_extra(%s, true)', current_setting('pruebas.pedido')), 'no se aprueba uno que se entregó mientras tanto');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select cerrar_salida(current_setting('pruebas.mia')::int);
select pruebas.ok((select estado = 'rechazado' and motivo_rechazo like 'La salida se cerró%' from pedidos_extra_lista(current_setting('pruebas.mia')::int) limit 1),
  'al cerrar la salida se rechazan los pedidos sin responder');
select pruebas.falla(format('select pedir_territorio_extra(%s, 76)', current_setting('pruebas.mia')), 'no se pide para una salida cerrada');

-- Otra congregación no ve ni responde nada.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(pruebas.cuenta(format('select * from pedidos_extra_lista(%s)', current_setting('pruebas.mia'))) = 0, 'otra congregación no ve los pedidos');
select pruebas.falla(format('select responder_pedido_extra(%s, false)', current_setting('pruebas.pedido')), 'otra congregación no los responde');
reset role;

\echo 'Todas las pruebas de los pedidos pasaron.'
