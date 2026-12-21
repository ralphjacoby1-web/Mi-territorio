-- Pruebas de cuadras hechas (RF13) y "No visitar" (RF14). Se corren después de historial.sql.
\set QUIET on
-- permisos.sql cargó manzanas y cuadras con id a mano.
select setval('manzanas_id_seq', 1000), setval('cuadras_id_seq', 1000);
create temp view np as
  select t.* from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar';
grant select on np to authenticated;
create function pg_temp.manzana(p_clave text) returns jsonb language sql as $$
  select jsonb_build_object('clave', p_clave, 'cuadras', jsonb_build_array(
    jsonb_build_object('clave', 'a', 'calle', 'Totoras', 'linea', '[[-56.86,-37.1],[-56.859,-37.1]]'::jsonb),
    jsonb_build_object('clave', 'b', 'calle', null, 'linea', '[[-56.859,-37.1],[-56.859,-37.101]]'::jsonb)))
$$;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
-- a9 es el conductor de Norte Pinamar. Tres salidas al 110: dos pasadas y la de hoy (con el 111).
select set_config('pruebas.primera', guardar_salida(null, current_date - 40, '09:30', '00000000-0000-0000-0000-0000000000a9',
  null, null, array(select id from np where numero = 110))::text, false);
select set_config('pruebas.segunda', guardar_salida(null, current_date - 20, '09:30', '00000000-0000-0000-0000-0000000000a9',
  null, null, array(select id from np where numero = 110))::text, false);
select set_config('pruebas.hoy', guardar_salida(null, current_date, '09:30', '00000000-0000-0000-0000-0000000000a9',
  null, null, array(select id from np where numero in (110, 111)))::text, false);
select set_config('pruebas.despues', guardar_salida(null, current_date + 5, '09:30', '00000000-0000-0000-0000-0000000000a9',
  null, null, array(select id from np where numero = 110))::text, false);
select set_config('pruebas.deotro', guardar_salida(null, current_date, '09:30', '00000000-0000-0000-0000-0000000000a8',
  null, null, array(select id from np where numero = 112))::text, false);
select set_config('pruebas.t110', (select id from np where numero = 110)::text, false);
select set_config('pruebas.t111', (select id from np where numero = 111)::text, false);
select set_config('pruebas.t112', (select id from np where numero = 112)::text, false);
create temp view hoy110 as select * from avance_salida(current_setting('pruebas.hoy')::int) where territorio_id = current_setting('pruebas.t110')::int;

-- El conductor marca y desmarca.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok(pruebas.cuenta(format('select * from avance_salida(%s)', current_setting('pruebas.hoy'))) = 2
  and (select hechas::text = '[]' and json_array_length(anteriores) = 2 from hoy110), 'el avance trae cada territorio y las veces anteriores');
select marcar_cuadras(current_setting('pruebas.primera')::int, current_setting('pruebas.t110')::int, pg_temp.manzana('m1'), array['a'], true);
select marcar_cuadras(current_setting('pruebas.hoy')::int, current_setting('pruebas.t110')::int, pg_temp.manzana('m1'), array['a', 'b'], true);
select marcar_cuadras(current_setting('pruebas.hoy')::int, current_setting('pruebas.t110')::int, pg_temp.manzana('m2'), array['b'], true);
select marcar_cuadras(current_setting('pruebas.hoy')::int, current_setting('pruebas.t110')::int, pg_temp.manzana('m2'), array['b'], true);
select pruebas.ok((select hechas::jsonb = '["m1/a", "m1/b", "m2/b"]' from hoy110), 'marca una manzana entera o una cuadra, y repetirlo no falla');
select pruebas.ok((select anteriores -> 0 ->> 'hechas' = '["m1/a"]' and anteriores -> 1 ->> 'hechas' = '[]'
  and (anteriores -> 0 ->> 'fecha')::date = current_date - 40 from hoy110), 'dice qué se hizo cada vez anterior, en orden');
select pruebas.ok((select count(*) = 2 and count(distinct numero) = 2 from manzanas where territorio_id = current_setting('pruebas.t110')::int)
  and (select count(*) = 4 and bool_and(linea is not null) and bool_or(calle = 'Calle sin nombre') from cuadras c
       join manzanas m on m.id = c.manzana_id where m.territorio_id = current_setting('pruebas.t110')::int),
  'cada manzana se guarda una sola vez, con todas sus cuadras');
select marcar_cuadras(current_setting('pruebas.hoy')::int, current_setting('pruebas.t110')::int, pg_temp.manzana('m1'), array['a'], false);
select pruebas.ok((select hechas::jsonb = '["m1/b", "m2/b"]' and anteriores -> 0 ->> 'hechas' = '["m1/a"]' from hoy110),
  'desmarcar solo toca esta salida');

select pruebas.falla(format('select marcar_cuadras(%s, %s, pg_temp.manzana(''m1''), array[''a''], true)', current_setting('pruebas.despues'), current_setting('pruebas.t110')),
  'no se marca en una salida que todavía no llegó');
select pruebas.falla(format('select marcar_cuadras(%s, %s, pg_temp.manzana(''m1''), array[''a''], true)', current_setting('pruebas.deotro'), current_setting('pruebas.t112')),
  'el conductor no marca en la salida de otro');
select pruebas.falla(format('select marcar_cuadras(%s, %s, pg_temp.manzana(''m1''), array[''a''], true)', current_setting('pruebas.hoy'), current_setting('pruebas.t112')),
  'no se marca en un territorio que no es de la salida');
select pruebas.falla(format('select marcar_cuadras(%s, %s, ''{}'', array[''a''], true)', current_setting('pruebas.hoy'), current_setting('pruebas.t110')),
  'la manzana tiene que venir completa');

-- El encargado lo ve y también puede marcar; otra congregación no.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select marcar_cuadras(current_setting('pruebas.hoy')::int, current_setting('pruebas.t111')::int, pg_temp.manzana('m1'), array['a'], true);
select pruebas.ok((select hechas::jsonb = '["m1/b", "m2/b"]' from hoy110), 'el encargado ve lo que marcó el conductor');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(pruebas.cuenta(format('select * from avance_salida(%s)', current_setting('pruebas.hoy'))) = 0, 'otra congregación no ve el avance');
select pruebas.falla(format('select marcar_cuadras(%s, %s, pg_temp.manzana(''m1''), array[''a''], true)', current_setting('pruebas.hoy'), current_setting('pruebas.t110')),
  'otra congregación no marca');

-- Cerrada, no se cambia.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select cerrar_salida(current_setting('pruebas.hoy')::int);
select pruebas.falla(format('select marcar_cuadras(%s, %s, pg_temp.manzana(''m1''), array[''a''], true)', current_setting('pruebas.hoy'), current_setting('pruebas.t110')),
  'no se marca en una salida cerrada');
select pruebas.falla(format('delete from cuadras_hechas where salida_id = %s', current_setting('pruebas.hoy')), 'tampoco se desmarca por otro lado');
select reabrir_salida(current_setting('pruebas.hoy')::int);
select marcar_cuadras(current_setting('pruebas.hoy')::int, current_setting('pruebas.t110')::int, pg_temp.manzana('m1'), array['a'], true);
select pruebas.ok((select json_array_length(hechas) = 3 from hoy110), 'al reabrirla se puede seguir');

-- No visitar.
select set_config('pruebas.nv', guardar_no_visitar(null, current_setting('pruebas.t110')::int, ' Totoras 123 ', 'Pidió no volver', -37.1, -56.86)::text, false);
select pruebas.ok((select direccion = 'Totoras 123' and nota = 'Pidió no volver' and abs(lat + 37.1) < 1e-9 and abs(lng + 56.86) < 1e-9
  and autor = 'Conductor Norte Pinamar' from no_visitar_lista(array[current_setting('pruebas.t110')::int])), 'el conductor carga una dirección con su punto y nota');
select pruebas.falla(format('select guardar_no_visitar(null, %s, ''  '', null, -37.1, -56.86)', current_setting('pruebas.t110')), 'necesita dirección');
select pruebas.falla(format('select guardar_no_visitar(null, %s, ''Totoras 5'', null, null, null)', current_setting('pruebas.t110')), 'necesita su punto');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a8', false);
select set_config('pruebas.nvenc', guardar_no_visitar(null, current_setting('pruebas.t110')::int, 'Totoras 200', null, -37.1, -56.86)::text, false);
select guardar_no_visitar(current_setting('pruebas.nv')::int, current_setting('pruebas.t110')::int, 'Totoras 125', null, -37.1, -56.86);
select pruebas.ok((select count(*) = 2 and bool_or(direccion = 'Totoras 125') from no_visitar_lista(array[current_setting('pruebas.t110')::int])),
  'el encargado corrige la que cargó el conductor');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.falla(format('select guardar_no_visitar(%s, %s, ''Otra'', null, -37.1, -56.86)', current_setting('pruebas.nvenc'), current_setting('pruebas.t110')),
  'el conductor no cambia la que cargó otro');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.ok(pruebas.cuenta(format('select * from no_visitar_lista(array[%s])', current_setting('pruebas.t110'))) = 0, 'otra congregación no ve las direcciones');
select pruebas.falla(format('select guardar_no_visitar(null, %s, ''x'', null, -37.1, -56.86)', current_setting('pruebas.t110')), 'ni carga en un territorio ajeno');
reset role;

\echo 'Todas las pruebas de cuadras hechas y No visitar pasaron.'
