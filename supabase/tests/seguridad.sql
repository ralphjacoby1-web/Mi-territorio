-- Revisión general de seguridad (RNF05). Se corre al final, con todas las tablas cargadas.
-- Las primeras pruebas recorren TODAS las tablas y funciones: si mañana se agrega una sin permisos, fallan.
\set QUIET on

-- ---------------------------------------------------------------------------
-- 1. Todas las tablas y funciones
-- ---------------------------------------------------------------------------
select pruebas.ok(not exists (
  select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and not c.relrowsecurity
), 'todas las tablas tienen permisos por fila');
select pruebas.ok(not exists (
  select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
    and has_any_column_privilege('anon', c.oid, 'select, insert, update')
), 'sin sesión no se llega a ninguna tabla');
select pruebas.ok(not exists (
  select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
), 'sin sesión no se llama a ninguna función');
select pruebas.ok(not exists (
  select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
    and not coalesce(p.proconfig, '{}') @> array['search_path=""']
), 'las funciones con permisos de dueño tienen el search_path fijo');
select pruebas.ok(not exists (
  select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and has_table_privilege('authenticated', c.oid, 'truncate')
), 'nadie vacía tablas desde la app');

-- Cuántas filas ve el que está conectado, por tabla. Solo las tablas donde ve algo.
create function pruebas.lo_que_ve() returns table (tabla text, filas bigint) language plpgsql as $$
begin
  for tabla in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1 loop
    execute format('select count(*) from public.%I', tabla) into filas;
    if filas > 0 then return next; end if;
  end loop;
end $$;
grant execute on function pruebas.lo_que_ve() to authenticated;

-- Una congregación recién creada, y una cuenta de Supabase Auth sin fila en usuarios.
insert into congregaciones (id, nombre) values (900, 'Recién creada');
insert into auth.users values ('00000000-0000-0000-0000-000000000901'), ('00000000-0000-0000-0000-000000000902'), ('00000000-0000-0000-0000-000000000999');
insert into usuarios (id, congregacion_id, nombre, usuario, rol) values
  ('00000000-0000-0000-0000-000000000901', 900, 'Encargado nuevo', 'enc.nuevo', 'encargado'),
  ('00000000-0000-0000-0000-000000000902', 900, 'Conductor nuevo', 'cond.nuevo', 'conductor');
insert into semanas (congregacion_id, lunes) values (1, '2025-01-06');
-- Que ninguna tabla esté vacía: si no, la prueba de abajo no probaría nada.
create function pg_temp.vacias() returns text language plpgsql as $$
declare t text; hay boolean; r text := '';
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('select exists (select 1 from public.%I)', t) into hay;
    if not hay then r := r || t || ' '; end if;
  end loop;
  return r;
end $$;
select pruebas.ok(pg_temp.vacias() = '', 'hay datos en todas las tablas: ' || pg_temp.vacias());

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000999', false);
select pruebas.ok(pruebas.cuenta('select * from pruebas.lo_que_ve()') = 0, 'una cuenta sin fila en usuarios no ve nada');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000901', false);
select pruebas.ok((select jsonb_object_agg(tabla, filas) = '{"congregaciones": 1, "usuarios": 2}' from pruebas.lo_que_ve()),
  'el encargado de otra congregación no ve ni una fila ajena, en ninguna tabla');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000902', false);
select pruebas.ok((select jsonb_object_agg(tabla, filas) = '{"congregaciones": 1, "usuarios": 2}' from pruebas.lo_que_ve()),
  'el conductor de otra congregación tampoco');

-- ---------------------------------------------------------------------------
-- 2. Lo que se corrigió
-- ---------------------------------------------------------------------------
reset role;
-- a8 es el encargado y a9 el conductor de Norte Pinamar (los crean las pruebas anteriores).
insert into notificaciones (destinatario_id, tipo, mensaje) values
  ('00000000-0000-0000-0000-0000000000a9', 'personal_vencido', 'De cuando era encargado');
select set_config('pruebas.aviso', max(id)::text, false) from notificaciones;
insert into salidas (id, fecha, hora, conductor_id) values
  (9001, current_date + 3, '09:00', '00000000-0000-0000-0000-0000000000a9'),
  (9002, current_date - 1, '09:00', '00000000-0000-0000-0000-0000000000a9');
insert into salida_territorios (salida_id, territorio_id)
  select s, t.id from territorios t join congregaciones c on c.id = t.congregacion_id, unnest(array[9001, 9002]) s
  where c.nombre = 'Norte Pinamar' and t.numero = 90;
insert into pedidos_extra (salida_id, territorio_id)
  select 9001, t.id from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar' and t.numero = 91;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.falla('select usuario from usuarios', 'el conductor no ve con qué usuario entran los demás');
select pruebas.ok(pruebas.cuenta('select id, nombre, rol, activo from usuarios') > 1, 'pero sí los nombres, para la planilla');
select pruebas.ok(pruebas.cuenta('select * from notificaciones') = 0, 'quien dejó de ser encargado no lee sus avisos viejos');
select pruebas.falla(format('select resolver_aviso(%s)', current_setting('pruebas.aviso')), 'ni los resuelve');
select pruebas.falla('update salidas set cerrada_en = now() where id = 9001', 'el conductor no cierra a mano una salida que no se hizo');
select pruebas.falla('select cerrar_salida(9001)', 'ni con la función');
select cerrar_salida(9002);
select pruebas.falla('update salidas set cerrada_en = null where id = 9002', 'no la reabre a mano');
select pruebas.falla($$update salidas set lugar_encuentro_id = (select min(id) from lugares_encuentro) where id = 9002$$, 'no le cambia el lugar a una salida cerrada');
select reabrir_salida(9002);
select pruebas.falla('update salida_territorios set trabajado = false where salida_id = 9002', 'no cambia a mano qué se trabajó');

-- Desactivado: el pedido sigue pendiente, pero ya no lo puede tocar.
reset role;
select set_config('request.jwt.claim.sub', '', false);
update usuarios set activo = false where id = '00000000-0000-0000-0000-0000000000a9';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a9', false);
select pruebas.ok(pruebas.filas('delete from pedidos_extra where salida_id = 9001') = 0, 'un desactivado no cancela pedidos');
select pruebas.ok((select jsonb_object_agg(tabla, filas) = '{"usuarios": 1}' from pruebas.lo_que_ve()), 'un desactivado solo ve su propia fila');
reset role;
select set_config('request.jwt.claim.sub', '', false);
update usuarios set activo = true where id = '00000000-0000-0000-0000-0000000000a9';

-- e1 es el encargado de Centro.
select set_config('pruebas.ajeno', (select min(t.id)::text from territorios t join congregaciones c on c.id = t.congregacion_id where c.nombre = 'Norte Pinamar'), false);
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', false);
select pruebas.falla(format('update asignaciones_personales set territorio_id = %s', current_setting('pruebas.ajeno')), 'una entrega no pasa a un territorio de otra congregación');
reset role;
delete from salidas where id in (9001, 9002);

\echo 'Todas las pruebas de seguridad pasaron.'
