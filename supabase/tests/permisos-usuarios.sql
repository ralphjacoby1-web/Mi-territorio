-- Administrador, encargado y conductor: quién maneja a quién, y los grupos de cada uno.
\set QUIET on
insert into congregaciones (id, nombre) values (910, 'Usuarios'), (911, 'Usuarios vecina');
insert into auth.users select ('00000000-0000-0000-0000-00000000091' || n)::uuid from generate_series(1, 6) n;
insert into usuarios (id, congregacion_id, nombre, usuario, rol, administrador) values
  ('00000000-0000-0000-0000-000000000911', 910, 'Admin', 'u.admin', 'encargado', true),
  ('00000000-0000-0000-0000-000000000912', 910, 'Encargado', 'u.enc', 'encargado', false),
  ('00000000-0000-0000-0000-000000000913', 910, 'Encargado 2', 'u.enc2', 'encargado', false),
  ('00000000-0000-0000-0000-000000000914', 910, 'Conductor', 'u.cond', 'conductor', false),
  ('00000000-0000-0000-0000-000000000915', 910, 'Conductor 2', 'u.cond2', 'conductor', false),
  ('00000000-0000-0000-0000-000000000916', 911, 'Vecino', 'u.vecino', 'conductor', false);
insert into grupos (id, congregacion_id, nombre) values (910, 910, 'Grupo 1'), (911, 910, 'Grupo 2'), (912, 911, 'Grupo 1');
insert into salidas (id, fecha, hora, conductor_id) values (9100, '2026-01-05', '10:00', '00000000-0000-0000-0000-000000000914');
insert into salida_grupos values (9100, 911);

-- ---------------------------------------------------------------------------
-- Encargado: maneja a los conductores, no a los encargados
-- ---------------------------------------------------------------------------
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000912', false);
select pruebas.ok(not es_administrador(), 'el encargado no es administrador');
select pruebas.falla($$update usuarios set rol = 'encargado' where id = '00000000-0000-0000-0000-000000000914'$$, 'el encargado no nombra encargados');
select pruebas.falla($$update usuarios set administrador = true where id = '00000000-0000-0000-0000-000000000912'$$, 'ni se hace administrador');
select pruebas.falla($$insert into usuarios (id, congregacion_id, nombre, usuario, rol) values ('00000000-0000-0000-0000-000000000999', 910, 'x', 'u.x', 'encargado')$$, 'ni inserta usuarios a mano');
select pruebas.falla($$update usuarios set rol = 'conductor' where id = '00000000-0000-0000-0000-000000000913'$$, 'ni le saca el rol a otro');
select pruebas.falla($$update usuarios set activo = false where id = '00000000-0000-0000-0000-000000000913'$$, 'ni lo desactiva');
select pruebas.falla($$update usuarios set nombre = 'x' where id = '00000000-0000-0000-0000-000000000911'$$, 'ni le cambia el nombre al administrador');
select pruebas.ok(pruebas.filas($$delete from usuarios where id = '00000000-0000-0000-0000-000000000913'$$) = 0, 'ni borra a otro encargado');
select pruebas.ok(pruebas.filas($$update usuarios set nombre = 'Yo' where id = '00000000-0000-0000-0000-000000000912'$$) = 1, 'sí cambia su propio nombre');
select pruebas.ok(pruebas.filas($$update usuarios set nombre = 'Otro', activo = false where id = '00000000-0000-0000-0000-000000000915'$$) = 1, 'sí edita y desactiva a un conductor');
select pruebas.ok(pruebas.filas($$update usuarios set activo = true where id = '00000000-0000-0000-0000-000000000915'$$) = 1, 'y lo vuelve a activar');

-- Grupos
select pruebas.ok(pruebas.filas($$update usuarios set grupo_id = 910 where id in ('00000000-0000-0000-0000-000000000914', '00000000-0000-0000-0000-000000000913')$$) = 2, 'pone en un grupo a un conductor y a otro encargado');
select pruebas.falla($$update usuarios set grupo_id = 912 where id = '00000000-0000-0000-0000-000000000914'$$, 'no en un grupo de otra congregación');
select pruebas.ok(pruebas.filas($$update usuarios set grupo_id = 910 where id = '00000000-0000-0000-0000-000000000916'$$) = 0, 'no toca usuarios de otra congregación');
select pruebas.ok(pruebas.filas($$update grupos set nombre = 'Grupo Centro' where id = 911$$) = 1, 'le cambia el nombre a un grupo');
select pruebas.falla('delete from grupos where id = 911', 'no borra un grupo con salidas');
select pruebas.ok(pruebas.filas('delete from grupos where id = 910') = 1, 'borra un grupo sin usar');
select pruebas.ok(pruebas.cuenta('select 1 from usuarios where grupo_id is not null') = 0, 'y sus conductores quedan sin grupo');

-- ---------------------------------------------------------------------------
-- Conductor: solo su nombre
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000914', false);
select pruebas.falla($$update usuarios set grupo_id = 911 where id = '00000000-0000-0000-0000-000000000914'$$, 'el conductor no se cambia de grupo');
select pruebas.falla($$update usuarios set rol = 'encargado' where id = '00000000-0000-0000-0000-000000000914'$$, 'ni se hace encargado');
select pruebas.ok(pruebas.filas($$delete from grupos where id = 911$$) = 0, 'ni borra grupos');

-- ---------------------------------------------------------------------------
-- Administrador
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000911', false);
select pruebas.ok(es_administrador(), 'el administrador lo es');
select pruebas.ok(pruebas.filas($$update usuarios set rol = 'encargado' where id = '00000000-0000-0000-0000-000000000914'$$) = 1, 'nombra a un encargado');
select pruebas.ok(pruebas.filas($$update usuarios set rol = 'conductor' where id = '00000000-0000-0000-0000-000000000914'$$) = 1, 'y le saca el rol');
select pruebas.ok(pruebas.filas($$update usuarios set activo = false where id = '00000000-0000-0000-0000-000000000913'$$) = 1, 'desactiva a un encargado');
select pruebas.falla($$update usuarios set activo = false where id = '00000000-0000-0000-0000-000000000911'$$, 'no se puede quedar afuera a sí mismo');
select pruebas.ok(pruebas.filas($$update usuarios set rol = 'encargado' where id = '00000000-0000-0000-0000-000000000916'$$) = 0, 'no toca otra congregación');

reset role;
select set_config('request.jwt.claim.sub', '', false);
delete from salidas where id = 9100;
\echo 'Todas las pruebas de usuarios y grupos pasaron.'
