-- Pruebas de la bandeja de avisos (RF17 y RF18). Se corren después de pedidos.sql.
\set QUIET on
create temp view np_av as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
grant select on np_av to authenticated;
create function pruebas.revisar(p_dias int) returns void language sql security definer as $$
  select public.revisar_avisos_congregacion((select id from public.congregaciones where nombre = 'Norte Pinamar'), current_date + p_dias)
$$;
-- Un segundo encargado, para ver que lo resuelto vale para los dos.
insert into auth.users values ('00000000-0000-0000-0000-0000000000a7');
insert into usuarios (id, congregacion_id, nombre, usuario, rol)
select '00000000-0000-0000-0000-0000000000a7', id, 'Otro encargado', 'np-enc2', 'encargado' from congregaciones where nombre = 'Norte Pinamar';
delete from notificaciones;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select guardar_salida(null, current_date - 120, '09:30', '00000000-0000-0000-0000-0000000000a9', null, null, array(select id from np_av where numero = 80));
select guardar_salida(null, current_date - 121, '09:30', '00000000-0000-0000-0000-0000000000a9', null, null, array(select id from np_av where numero in (81, 82, 83)));
select set_config('pruebas.futura', guardar_salida(null, current_date + 2, '09:30', '00000000-0000-0000-0000-0000000000a9', null, null,
  array(select id from np_av where numero = 82))::text, false);
insert into publicadores (nombre) values ('Marta Avisos');
select entregar_territorio_personal(83, (select id from publicadores where nombre = 'Marta Avisos'), (current_date - interval '2 months')::date);
select entregar_territorio_personal(84, (select id from publicadores where nombre = 'Marta Avisos'), (current_date - interval '3 months')::date);
select entregar_territorio_personal(85, (select id from publicadores where nombre = 'Marta Avisos'), (current_date - interval '2 months')::date + 1);

select pruebas.revisar(0);
select pruebas.ok((select array_agg(numero order by numero) = array[81] from avisos_lista() where tipo = 'sin_trabajar'),
  'avisa el que pasó 4 meses; no el de 120 días justos, el que ya está en una salida, el personal ni los que no tienen registro');
select pruebas.ok((select mensaje = format('El territorio 81 no se trabaja desde el %s (121 días).', to_char(current_date - 121, 'DD/MM/YYYY'))
  from avisos_lista() where numero = 81), 'dice número, última fecha y días');
select pruebas.ok((select array_agg(numero || ':' || urgente order by numero) = array['83:false', '84:true'] from avisos_lista() where tipo = 'personal_vencido'),
  'avisa los personales con 2 meses, y urgente a los 3');
select pruebas.ok((select numero = 84 and mensaje like 'Marta Avisos tiene el territorio 84 desde el %' from avisos_lista() limit 1), 'los urgentes van primero, con el nombre');
select pruebas.revisar(0);
select pruebas.ok(avisos_pendientes() = 3, 'revisar de nuevo no repite avisos');
select pruebas.revisar(1);
select pruebas.ok((select mensaje like '%(122 días).' from avisos_lista() where numero = 81), 'los días se actualizan');

-- Resolver.
select resolver_aviso((select id from avisos_lista() where numero = 81));
select resolver_aviso((select id from avisos_lista() where numero = 83));
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a7', false);
select pruebas.ok(pruebas.cuenta('select * from avisos_lista() where numero in (81, 83)') = 0, 'lo que resuelve un encargado queda resuelto para el otro');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.revisar(2);
select pruebas.ok(pruebas.cuenta('select * from avisos_lista() where numero in (81, 83)') = 0, 'lo resuelto no vuelve al otro día');
select pruebas.ok(pruebas.cuenta('select * from avisos_lista(true)') = 2, 'lo resuelto se puede ver');
select pruebas.revisar(32);
select pruebas.ok((select bool_and(urgente) and count(*) = 1 from avisos_lista() where numero = 83), 'al cumplir 3 meses avisa como urgente aunque se haya resuelto antes');
select pruebas.ok(pruebas.cuenta('select * from avisos_lista() where numero = 81') = 1, 'si a los 30 días sigue sin trabajarse, avisa de nuevo');
select pruebas.revisar(0);

-- Deja de avisar cuando el motivo pasó.
select devolver_territorio_personal(84, current_date);
select revisar_avisos();
select pruebas.ok(pruebas.cuenta('select * from avisos_lista() where numero = 84') = 0, 'al devolverlo se va el aviso');
select pruebas.revisar(121);
select pruebas.ok((select mensaje like 'El territorio 84 se devolvió el %' from avisos_lista() where numero = 84 and tipo = 'sin_trabajar'), 'el plazo de uno devuelto corre desde la devolución');
select pruebas.ok((select mensaje like 'El territorio 90 no tiene ninguna salida registrada desde el %' from avisos_lista() where numero = 90), 'los que no tienen registro avisan 4 meses después de empezar');
select pruebas.revisar(0);

-- El plazo por territorio.
select cambiar_plazo_territorio((select id from np_av where numero = 80), 90);
select pruebas.ok(pruebas.cuenta('select * from avisos_lista() where numero = 80') = 1, 'con un plazo más corto avisa enseguida');
select cambiar_plazo_territorio((select id from np_av where numero = 80), 180);
select pruebas.ok(pruebas.cuenta('select * from avisos_lista() where numero = 80') = 0, 'con uno más largo deja de avisar');
select pruebas.falla('select cambiar_plazo_territorio((select id from np_av where numero = 80), 0)', 'el plazo tiene que ser válido');

-- Permisos.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.falla('select revisar_avisos()', 'el conductor no revisa avisos');
select pruebas.falla('select revisar_avisos_todas()', 'nadie corre la revisión del cron desde la app');
select pruebas.falla('select cambiar_plazo_territorio((select id from np_av where numero = 80), 90)', 'el conductor no cambia el plazo');
select pruebas.ok(pruebas.cuenta('select * from avisos_lista()') = 0, 'el conductor no ve los avisos');
select set_config('pruebas.pedido', pedir_territorio_extra(current_setting('pruebas.futura')::int, 86)::text, false);
reset role;
select set_config('pruebas.aviso', (select max(id) from notificaciones where destinatario_id = '00000000-0000-0000-0000-0000000000a8')::text, false);
set role authenticated;
select pruebas.falla(format('select resolver_aviso(%s)', current_setting('pruebas.aviso')), 'nadie resuelve el aviso de otro');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select pruebas.falla(format('select resolver_aviso(%s)', current_setting('pruebas.aviso')), 'el aviso de un pedido se resuelve respondiéndolo');
select responder_pedido_extra(current_setting('pruebas.pedido')::int, false);
select pruebas.ok(pruebas.cuenta($$select * from avisos_lista(true) where tipo = 'pedido_extra'$$) = 1, 'al responder el pedido queda resuelto');
reset role;
select revisar_avisos_todas();

\echo 'Todas las pruebas de los avisos pasaron.'
