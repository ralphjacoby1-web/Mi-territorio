-- Pruebas de la matriz de permisos. Se corren en un Postgres local con PostGIS:
--   psql -v ON_ERROR_STOP=1 -f supabase/tests/preparar-local.sql
--   psql -v ON_ERROR_STOP=1 -f supabase/migrations/<cada migración, en orden>
--   psql -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/permisos.sql
-- Si algo no cumple la matriz, se corta con "FALLÓ: ...".
\set QUIET on
set client_min_messages = notice;

create schema pruebas;
grant usage on schema pruebas to authenticated;

create function pruebas.ok(condicion boolean, nombre text) returns void language plpgsql as $$
begin
  if condicion is not true then raise exception 'FALLÓ: %', nombre; end if;
  raise notice 'ok - %', nombre;
end $$;

-- Ejecuta una sentencia y devuelve cuántas filas tocó.
create function pruebas.filas(sentencia text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute sentencia;
  get diagnostics n = row_count;
  return n;
end $$;

create function pruebas.cuenta(consulta text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from (%s) q', consulta) into n;
  return n;
end $$;

create function pruebas.falla(sentencia text, nombre text) returns void language plpgsql as $$
begin
  begin
    execute sentencia;
  exception when others then
    raise notice 'ok - % (%)', nombre, sqlerrm;
    return;
  end;
  raise exception 'FALLÓ: % (no dio error)', nombre;
end $$;

grant execute on all functions in schema pruebas to authenticated;

-- ---------------------------------------------------------------------------
-- Datos: dos congregaciones; en la 1 un encargado y dos conductores, en la 2 un encargado.
-- ---------------------------------------------------------------------------
insert into congregaciones (id, nombre) values (1, 'Centro'), (2, 'Norte');
insert into auth.users values
  ('00000000-0000-0000-0000-0000000000e1'), ('00000000-0000-0000-0000-0000000000c1'),
  ('00000000-0000-0000-0000-0000000000c2'), ('00000000-0000-0000-0000-0000000000e2');
insert into usuarios (id, congregacion_id, nombre, usuario, rol) values
  ('00000000-0000-0000-0000-0000000000e1', 1, 'Encargado Centro', 'enc1', 'encargado'),
  ('00000000-0000-0000-0000-0000000000c1', 1, 'Conductor Uno', 'cond1', 'conductor'),
  ('00000000-0000-0000-0000-0000000000c2', 1, 'Conductor Dos', 'cond2', 'conductor'),
  ('00000000-0000-0000-0000-0000000000e2', 2, 'Encargado Norte', 'enc2', 'encargado');

insert into grupos (id, congregacion_id, nombre) values (1, 1, 'Grupo 1'), (2, 2, 'Grupo Norte');
insert into lugares_encuentro (id, congregacion_id, nombre, ubicacion) values
  (1, 1, 'Salón del Reino', extensions.st_setsrid(extensions.st_makepoint(-56.86, -37.1), 4326)),
  (2, 1, 'Plaza', null), (3, 2, 'Lugar Norte', null);
insert into tipos_territorio (id, congregacion_id, nombre) values (1, 1, 'Casas'), (2, 1, 'Edificios'), (3, 2, 'Casas');
insert into territorios (id, congregacion_id, tipo_id, numero, limite) values
  (1, 1, 1, 1, extensions.st_geomfromtext('POLYGON((-56.87 -37.11,-56.86 -37.11,-56.86 -37.10,-56.87 -37.10,-56.87 -37.11))', 4326)),
  (2, 1, 1, 2, null), (3, 2, 3, 1, null);
insert into manzanas (id, territorio_id, numero) values (1, 1, 1), (2, 2, 1), (3, 3, 1);
insert into cuadras (id, manzana_id, calle) values (1, 1, 'Calle 1'), (2, 2, 'Calle 2'), (3, 3, 'Calle Norte');
insert into salidas (id, fecha, hora, conductor_id, lugar_encuentro_id) values
  (1, '2026-12-26', '09:30', '00000000-0000-0000-0000-0000000000c1', 1),
  (2, '2026-12-26', '17:00', '00000000-0000-0000-0000-0000000000c2', 1),
  (3, '2026-12-26', '09:30', '00000000-0000-0000-0000-0000000000e2', 3);
insert into salida_grupos values (1, 1), (2, 1), (3, 2);
insert into salida_territorios values (1, 1), (2, 2), (3, 3);
insert into publicadores (id, congregacion_id, nombre) values (1, 1, 'Publicador'), (2, 2, 'Publicador Norte');
select setval('grupos_id_seq', 10), setval('lugares_encuentro_id_seq', 10), setval('territorios_id_seq', 10),
       setval('salidas_id_seq', 10), setval('publicadores_id_seq', 10), setval('congregaciones_id_seq', 10), setval('tipos_territorio_id_seq', 10);

-- ===========================================================================
-- Conductor Uno
-- ===========================================================================
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);

select pruebas.ok(pruebas.cuenta('select id from usuarios') = 3, 'conductor ve a los 3 usuarios de su congregación');
select pruebas.ok(pruebas.cuenta('select * from congregaciones') = 1, 'conductor ve solo su congregación');
select pruebas.ok(pruebas.cuenta('select * from territorios') = 2, 'conductor ve los territorios de su congregación');
select pruebas.ok(pruebas.cuenta('select * from cuadras') = 2, 'conductor ve las cuadras de su congregación');
select pruebas.ok(pruebas.cuenta('select * from salidas') = 2, 'conductor ve las salidas de su congregación');
select pruebas.ok(pruebas.cuenta('select * from tipos_territorio') = 2, 'cada uno ve solo los tipos de su congregación');
select pruebas.ok(pruebas.cuenta('select * from publicadores') = 0, 'conductor no ve publicadores');
select pruebas.ok(pruebas.cuenta('select * from asignaciones_personales') = 0, 'conductor no ve asignaciones personales');

select pruebas.ok(pruebas.filas($$update usuarios set nombre = 'Conductor 1' where id = '00000000-0000-0000-0000-0000000000c1'$$) = 1, 'conductor cambia su nombre');
select pruebas.falla($$update usuarios set rol = 'encargado' where id = '00000000-0000-0000-0000-0000000000c1'$$, 'conductor no se pasa a encargado');
select pruebas.ok(pruebas.filas($$update usuarios set nombre = 'x' where id = '00000000-0000-0000-0000-0000000000c2'$$) = 0, 'conductor no edita a otro');
select pruebas.ok(pruebas.filas($$update congregaciones set nombre = 'x'$$) = 0, 'conductor no edita la congregación');

select pruebas.ok(pruebas.filas('update salidas set lugar_encuentro_id = 2 where id = 1') = 1, 'conductor cambia el lugar de su salida (RF10)');
select pruebas.falla($$update salidas set hora = '10:00' where id = 1$$, 'conductor no cambia la hora');
select pruebas.ok(pruebas.filas('update salidas set lugar_encuentro_id = 2 where id = 2') = 0, 'conductor no toca la salida de otro');
select pruebas.falla('update salidas set lugar_encuentro_id = 3 where id = 1', 'conductor no usa un lugar de otra congregación');
select pruebas.falla($$insert into salidas (fecha, hora, conductor_id) values ('2026-12-27', '09:00', '00000000-0000-0000-0000-0000000000c1')$$, 'conductor no crea salidas');
select pruebas.ok(pruebas.filas($$insert into lugares_encuentro (congregacion_id, nombre) values (1, 'Esquina nueva')$$) = 1, 'conductor crea un lugar de encuentro');
select pruebas.falla($$insert into lugares_encuentro (congregacion_id, nombre) values (2, 'Ajeno')$$, 'conductor no crea lugares en otra congregación');
select pruebas.falla('insert into salida_territorios values (1, 2)', 'conductor no asigna territorios');

select pruebas.ok(pruebas.filas('insert into cuadras_hechas (salida_id, cuadra_id) values (1, 1)') = 1, 'conductor marca una cuadra de su territorio');
select pruebas.falla('insert into cuadras_hechas (salida_id, cuadra_id) values (1, 2)', 'conductor no marca cuadras de un territorio que no tiene');
select pruebas.falla('insert into cuadras_hechas (salida_id, cuadra_id) values (2, 2)', 'conductor no marca en la salida de otro');
select pruebas.ok(pruebas.filas('delete from cuadras_hechas where salida_id = 1 and cuadra_id = 1') = 1, 'conductor desmarca su cuadra');
select pruebas.ok(pruebas.filas('insert into cuadras_hechas (salida_id, cuadra_id) values (1, 1)') = 1, 'conductor vuelve a marcarla');

select pruebas.ok(pruebas.filas('insert into pedidos_extra (salida_id, territorio_id) values (1, 2)') = 1, 'conductor pide un territorio extra');
select pruebas.falla('insert into pedidos_extra (salida_id, territorio_id) values (1, 1)', 'conductor no pide un territorio que ya tiene');
select pruebas.falla('insert into pedidos_extra (salida_id, territorio_id) values (2, 1)', 'conductor no pide para la salida de otro');
select pruebas.falla('insert into pedidos_extra (salida_id, territorio_id) values (1, 3)', 'conductor no pide territorios de otra congregación');
select pruebas.falla($$insert into pedidos_extra (salida_id, territorio_id, estado) values (1, 2, 'aprobado')$$, 'conductor no crea un pedido ya aprobado');
select pruebas.ok(pruebas.filas($$update pedidos_extra set estado = 'aprobado'$$) = 0, 'conductor no resuelve pedidos');

select pruebas.ok(pruebas.filas($$insert into no_visitar (territorio_id, direccion) values (1, 'Calle 1 123')$$) = 1, 'conductor carga un No visitar');
select pruebas.falla($$insert into no_visitar (territorio_id, direccion, cargado_por) values (1, 'x', '00000000-0000-0000-0000-0000000000c2')$$, 'conductor no carga a nombre de otro');
select pruebas.falla($$insert into no_visitar (territorio_id, direccion) values (3, 'x')$$, 'conductor no carga en otra congregación');
select pruebas.ok(pruebas.filas($$update no_visitar set motivo = 'Pidió no volver' where direccion = 'Calle 1 123'$$) = 1, 'conductor edita lo que cargó');
select pruebas.ok(pruebas.filas('delete from no_visitar') = 0, 'conductor no borra No visitar');

select pruebas.ok(pruebas.cuenta('select * from notificaciones') = 0, 'conductor no ve las notificaciones de otros');
select pruebas.falla($$insert into notificaciones (destinatario_id, tipo, mensaje) values ('00000000-0000-0000-0000-0000000000c1', 'x', 'x')$$, 'nadie crea notificaciones a mano');

-- Conductor Dos ve el pedido del Uno? No.
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
select pruebas.ok(pruebas.cuenta('select * from pedidos_extra') = 0, 'conductor no ve pedidos de otros');
select pruebas.ok(pruebas.filas($$update no_visitar set motivo = 'x'$$) = 0, 'conductor no edita lo que cargó otro');

-- ===========================================================================
-- Encargado de la congregación Centro
-- ===========================================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);

select pruebas.ok(pruebas.cuenta($$select * from notificaciones where tipo = 'cambio_lugar'$$) = 1, 'el cambio de lugar le avisa al encargado');
select pruebas.ok(pruebas.cuenta($$select * from notificaciones where tipo = 'pedido_extra'$$) = 1, 'el pedido extra le avisa al encargado');
select pruebas.ok(pruebas.cuenta('select * from publicadores') = 1, 'encargado ve los publicadores de su congregación');
select pruebas.ok(pruebas.cuenta('select * from pedidos_extra') = 1, 'encargado ve los pedidos de su congregación');
select pruebas.ok(pruebas.cuenta('select * from salidas') = 2, 'encargado no ve salidas de otra congregación');

select pruebas.ok(pruebas.filas($$update pedidos_extra set estado = 'aprobado'$$) = 1, 'encargado aprueba el pedido');
select pruebas.ok(pruebas.cuenta('select * from salida_territorios where salida_id = 1 and territorio_id = 2') = 1, 'el pedido aprobado suma el territorio a la salida');
select pruebas.ok(pruebas.cuenta($$select * from pedidos_extra where resuelto_por = '00000000-0000-0000-0000-0000000000e1' and fecha_resolucion is not null$$) = 1, 'el pedido guarda quién y cuándo lo resolvió');
select pruebas.falla($$update pedidos_extra set estado = 'rechazado'$$, 'un pedido resuelto no se vuelve a resolver');
select pruebas.falla('update pedidos_extra set territorio_id = 1', 'del pedido solo se cambia el estado');

select pruebas.ok(pruebas.filas($$update notificaciones set resuelta = true where tipo = 'cambio_lugar'$$) = 1, 'encargado marca una notificación como resuelta');
select pruebas.falla($$update notificaciones set mensaje = 'x'$$, 'de la notificación solo se cambia resuelta');

select pruebas.ok(pruebas.filas($$insert into salidas (fecha, hora, conductor_id, lugar_encuentro_id) values ('2026-12-27', '09:00', '00000000-0000-0000-0000-0000000000c2', 2)$$) = 1, 'encargado crea una salida');
select pruebas.falla($$insert into salidas (fecha, hora, conductor_id) values ('2026-12-27', '09:00', '00000000-0000-0000-0000-0000000000e2')$$, 'encargado no crea salidas para otra congregación');
select pruebas.ok(pruebas.filas($$insert into grupos (id, nombre) values (4, 'Grupo 4')$$) = 1, 'encargado crea un grupo en su congregación');
select pruebas.ok(pruebas.filas('insert into salida_grupos values (2, 4)') = 1, 'encargado pone un segundo grupo a una salida');
select pruebas.falla('insert into salida_grupos values (1, 2)', 'encargado no usa un grupo de otra congregación');
select pruebas.ok(pruebas.filas('insert into salida_territorios values (2, 1)') = 1, 'encargado asigna un territorio');
select pruebas.falla('insert into salida_territorios values (2, 3)', 'encargado no asigna territorios de otra congregación');
select pruebas.ok(pruebas.filas($$update salidas set hora = '10:00' where id = 2$$) = 1, 'encargado cambia la hora de una salida');

select pruebas.ok(pruebas.filas($$insert into territorios (congregacion_id, numero) values (1, 99)$$) = 1, 'encargado crea un territorio');
select pruebas.falla($$insert into territorios (congregacion_id, numero) values (2, 99)$$, 'encargado no crea territorios en otra congregación');
select pruebas.falla('delete from territorios where id = 1', 'no se borra un territorio con historial');
select pruebas.ok(pruebas.filas('delete from territorios where numero = 99') = 1, 'se borra un territorio sin historial');

select pruebas.ok(pruebas.filas($$insert into asignaciones_personales (territorio_id, publicador_id) values (2, 1)$$) = 1, 'encargado entrega un territorio personal');
select pruebas.falla($$insert into asignaciones_personales (territorio_id, publicador_id) values (2, 2)$$, 'encargado no usa publicadores de otra congregación');

select pruebas.ok(pruebas.filas($$update congregaciones set ciudad = 'Pinamar'$$) = 1, 'encargado edita nombre y ciudad de su congregación');
select pruebas.falla('update congregaciones set id = 5', 'encargado no cambia el id de la congregación');
select pruebas.ok(pruebas.filas($$update usuarios set activo = false where id = '00000000-0000-0000-0000-0000000000c2'$$) = 1, 'encargado desactiva a un conductor');
select pruebas.ok(pruebas.filas($$delete from usuarios where id = '00000000-0000-0000-0000-0000000000e1'$$) = 0, 'encargado no se borra a sí mismo');
select pruebas.falla($$update usuarios set rol = 'conductor' where id = '00000000-0000-0000-0000-0000000000e1'$$, 'no queda la congregación sin encargado');
select pruebas.ok(pruebas.filas($$update usuarios set nombre = 'x' where id = '00000000-0000-0000-0000-0000000000e2'$$) = 0, 'encargado no edita usuarios de otra congregación');

-- ===========================================================================
-- Usuario desactivado y sin sesión
-- ===========================================================================
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
select pruebas.ok(pruebas.cuenta('select * from territorios') = 0, 'un usuario desactivado no ve territorios');

select set_config('request.jwt.claim.sub', '', false);
select pruebas.ok(pruebas.cuenta('select * from territorios') = 0, 'sin sesión no se ve nada');
reset role;

\echo 'Todas las pruebas de permisos pasaron.'
