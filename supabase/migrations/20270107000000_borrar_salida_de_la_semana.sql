-- Borrar una salida de una semana, al armarla o después, sin tocar el horario fijo.
-- La semana se sigue guardando toda junta: la salida que no se hace viene igual, marcada con "sacada": true.
-- Si una salida falta sin esa marca, no se guarda nada, como hasta ahora.

create or replace function public.guardar_semana(p_lunes date, p_salidas jsonb) returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_semana int;
  v_nueva boolean;
  v_fila record;
  v_dato jsonb;
  v_cual text;
  v_toda boolean;
  v_telefono boolean;
  v_grupos int[];
  v_territorios int[];
  v_salida int;
  v_cuantas int := 0;
  v_sacadas int := 0;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios arma la semana.' using errcode = '42501';
  end if;
  if p_lunes is null or extract(isodow from p_lunes) <> 1 then
    raise exception 'La semana tiene que empezar un lunes.' using errcode = '22023';
  end if;
  if p_salidas is null or jsonb_typeof(p_salidas) <> 'array' then
    raise exception 'Faltan las salidas de la semana.' using errcode = '22023';
  end if;

  select id into v_semana from public.semanas
  where congregacion_id = public.mi_congregacion() and lunes = p_lunes;
  v_nueva := v_semana is null;
  if v_nueva then
    insert into public.semanas (lunes) values (p_lunes) returning id into v_semana;
  end if;

  for v_fila in
    select f.id as clave, p_lunes + (f.dia - 1) as fecha, f.hora
    from public.salidas_fijas f
    where v_nueva and f.congregacion_id = public.mi_congregacion()
    union all
    select s.id, s.fecha, s.hora from public.salidas s where not v_nueva and s.semana_id = v_semana
    order by 2, 3, 1
  loop
    v_cual := format('%s de las %s',
      (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from v_fila.fecha)::int],
      to_char(v_fila.hora, 'HH24:MI'));
    select d into v_dato from jsonb_array_elements(p_salidas) d
    where (d ->> case when v_nueva then 'fija_id' else 'salida_id' end)::int = v_fila.clave
    limit 1;
    if v_dato is null then
      raise exception 'Falta la salida del %. La semana se guarda con todas las salidas juntas.', v_cual using errcode = '22023';
    end if;

    if coalesce((v_dato ->> 'sacada')::boolean, false) then
      if not v_nueva then
        -- Primero deja de ser de la semana: una salida de la semana no se borra suelta.
        update public.salidas set semana_id = null where id = v_fila.clave;
        delete from public.salidas where id = v_fila.clave;
      end if;
      v_sacadas := v_sacadas + 1;
      continue;
    end if;
    v_cuantas := v_cuantas + 1;

    v_toda := coalesce((v_dato ->> 'toda')::boolean, false);
    v_telefono := coalesce((v_dato ->> 'telefono')::boolean, false);
    v_grupos := array(select distinct x::int from jsonb_array_elements_text(coalesce(v_dato -> 'grupos', '[]')) x);
    v_territorios := array(select distinct x::int from jsonb_array_elements_text(coalesce(v_dato -> 'territorios', '[]')) x);
    if v_toda then v_grupos := '{}'; end if;
    if v_telefono then v_territorios := '{}'; end if;

    if v_dato ->> 'hora' is null then
      raise exception 'Falta la hora en la salida del %.', v_cual using errcode = '22023';
    end if;
    if v_dato ->> 'conductor_id' is null then
      raise exception 'Falta el conductor en la salida del %.', v_cual using errcode = '22023';
    end if;
    if not v_toda and cardinality(v_grupos) = 0 then
      raise exception 'Faltan los grupos en la salida del %.', v_cual using errcode = '22023';
    end if;
    if not v_telefono and v_dato ->> 'lugar_id' is null then
      raise exception 'Falta el lugar de encuentro en la salida del %.', v_cual using errcode = '22023';
    end if;
    if not v_telefono and cardinality(v_territorios) = 0 then
      raise exception 'Faltan los territorios en la salida del %.', v_cual using errcode = '22023';
    end if;

    v_salida := public.guardar_salida(
      case when v_nueva then null else v_fila.clave end,
      v_fila.fecha,
      (v_dato ->> 'hora')::time,
      (v_dato ->> 'conductor_id')::uuid,
      case when v_telefono then null else (v_dato ->> 'lugar_id')::int end,
      v_grupos,
      v_territorios
    );
    update public.salidas
    set semana_id = v_semana, toda_congregacion = v_toda, por_telefono = v_telefono
    where id = v_salida;
  end loop;

  if v_cuantas = 0 and v_sacadas > 0 then
    raise exception 'Tiene que quedar al menos una salida. Para sacarlas todas, borrá la semana entera.' using errcode = '22023';
  end if;
  if v_cuantas = 0 then
    raise exception 'Primero cargá los horarios fijos de la semana.' using errcode = '22023';
  end if;
  return v_semana;
end;
$$;
