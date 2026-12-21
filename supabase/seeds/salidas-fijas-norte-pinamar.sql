-- Carga los 17 horarios fijos de la planilla de Norte Pinamar (semana del 14 al 20 de diciembre).
-- Se corre una vez en el SQL Editor. Si la congregación ya tiene horarios fijos, no toca nada.
-- Usa los grupos que ya existan (por su número) y crea "Grupo N" si falta alguno.
do $$
declare
  v_congregacion int;
  v_fila record;
  v_fija int;
  v_numero int;
  v_grupo int;
begin
  select id into v_congregacion from public.congregaciones where nombre = 'Norte Pinamar';
  if v_congregacion is null then
    raise exception 'No existe la congregación Norte Pinamar: corré antes la carga de territorios.';
  end if;
  if exists (select 1 from public.salidas_fijas where congregacion_id = v_congregacion) then
    raise notice 'Ya hay horarios fijos cargados: no se cambió nada.';
    return;
  end if;
  for v_fila in
    -- día, hora, grupos (vacío = toda la congregación), por teléfono
    select * from (values
      (1, 1, time '17:15', array[8], false),
      (2, 1, time '18:00', array[1], false),
      (3, 2, time '09:00', array[]::int[], false),
      (4, 2, time '17:30', array[4], false),
      (5, 2, time '18:00', array[7], false),
      (6, 3, time '09:00', array[2], false),
      (7, 3, time '18:00', array[3], false),
      (8, 3, time '18:00', array[5], false),
      (9, 3, time '19:30', array[]::int[], true),
      (10, 4, time '09:00', array[]::int[], false),
      (11, 5, time '09:00', array[]::int[], false),
      (12, 5, time '18:00', array[1], false),
      (13, 5, time '18:00', array[6], false),
      (14, 6, time '09:30', array[1, 2, 4, 6], false),
      (15, 6, time '09:30', array[3, 5, 7, 8], false),
      (16, 7, time '09:30', array[1, 3, 4, 6], false),
      (17, 7, time '09:30', array[2, 5, 7, 8], false)
    ) as t (orden, dia, hora, grupos, telefono)
    order by orden
  loop
    insert into public.salidas_fijas (congregacion_id, dia, hora, toda_congregacion, por_telefono)
    values (v_congregacion, v_fila.dia, v_fila.hora, cardinality(v_fila.grupos) = 0, v_fila.telefono)
    returning id into v_fija;
    foreach v_numero in array v_fila.grupos loop
      select id into v_grupo from public.grupos
      where congregacion_id = v_congregacion and regexp_replace(nombre, '\D', '', 'g') = v_numero::text
      order by id limit 1;
      if v_grupo is null then
        insert into public.grupos (congregacion_id, nombre) values (v_congregacion, 'Grupo ' || v_numero)
        returning id into v_grupo;
      end if;
      insert into public.salida_fija_grupos (salida_fija_id, grupo_id) values (v_fija, v_grupo);
    end loop;
  end loop;
end;
$$;
