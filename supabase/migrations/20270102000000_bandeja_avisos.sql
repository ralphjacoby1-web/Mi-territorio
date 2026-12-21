-- Bandeja de avisos del encargado (RF17 y RF18).
--
-- - RF17: territorios que pasaron su plazo sin trabajarse (120 días, se cambia por territorio).
-- - RF18: territorios personales con 2 meses o más; a los 3 meses, urgentes.
-- - La revisión corre todos los días a las 6 de la mañana (cron de Supabase) y también al abrir la bandeja.
-- - Un aviso cuyo motivo ya pasó (se trabajó, se devolvió, está en una salida que viene) se borra solo.
-- - Uno marcado como resuelto no vuelve por 30 días; si el motivo sigue, después avisa de nuevo.

-- Desde cuándo se cuenta un territorio que todavía no tiene ninguna salida registrada.
-- Sin esto, el primer día avisaría por todos los territorios juntos.
alter table public.territorios add column seguimiento_desde date not null default current_date;

alter table public.notificaciones
  add column urgente boolean not null default false,
  -- Qué motivo avisa: evita repetir el mismo aviso todos los días. Null en los avisos de un hecho puntual.
  add column clave varchar(120),
  add column fecha_resolucion timestamptz;

create unique index notificaciones_clave_idx
  on public.notificaciones (destinatario_id, clave) where not resuelta and clave is not null;

create function public.fechar_resolucion() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.fecha_resolucion := case when new.resuelta then now() end;
  return new;
end;
$$;
create trigger notificaciones_fechar_resolucion
before update of resuelta on public.notificaciones
for each row when (old.resuelta is distinct from new.resuelta)
execute function public.fechar_resolucion();

-- ===========================================================================
-- 1. La revisión
-- ===========================================================================

-- Todo lo que hoy merece un aviso en una congregación.
create function public.avisos_que_corresponden(p_congregacion int, p_hoy date)
returns table (clave text, tipo text, territorio_id int, urgente boolean, mensaje text)
language sql stable security definer set search_path = ''
as $$
  with estado as (
    select t.id, t.numero, t.plazo_aviso_dias, t.seguimiento_desde,
      -- La misma regla que el historial: cerrada, o pasada y sin cerrar.
      (select max(s.fecha) from public.salida_territorios st join public.salidas s on s.id = st.salida_id
       where st.territorio_id = t.id and st.trabajado is distinct from false
         and (s.cerrada_en is not null or s.fecha < p_hoy)) as trabajado,
      (select max(a.fecha_devolucion) from public.asignaciones_personales a where a.territorio_id = t.id) as devuelto
    from public.territorios t
    where t.congregacion_id = p_congregacion
      and not exists (select 1 from public.asignaciones_personales a where a.territorio_id = t.id and a.fecha_devolucion is null)
      and not exists (
        select 1 from public.salida_territorios st join public.salidas s on s.id = st.salida_id
        where st.territorio_id = t.id and s.cerrada_en is null and s.fecha >= p_hoy)
  ), contado as (
    -- greatest ignora los null.
    select e.*, case when trabajado is null and devuelto is null then seguimiento_desde else greatest(trabajado, devuelto) end as desde
    from estado e
  )
  select format('sin_trabajar:%s:%s', id, desde), 'sin_trabajar', id, false,
    case
      when trabajado is null and devuelto is null
        then format('El territorio %s no tiene ninguna salida registrada desde el %s (%s días).', numero, to_char(desde, 'DD/MM/YYYY'), p_hoy - desde)
      when devuelto is not null and (trabajado is null or devuelto > trabajado)
        then format('El territorio %s se devolvió el %s y no se trabaja desde entonces (%s días).', numero, to_char(desde, 'DD/MM/YYYY'), p_hoy - desde)
      else format('El territorio %s no se trabaja desde el %s (%s días).', numero, to_char(desde, 'DD/MM/YYYY'), p_hoy - desde)
    end
  from contado
  where p_hoy - desde > plazo_aviso_dias
  union all
  select format('personal:%s:%s:%s:%s', t.id, p.id, a.fecha_entrega, case when u.urgente then 'urgente' else 'aviso' end),
    'personal_vencido', t.id, u.urgente,
    format('%s tiene el territorio %s desde el %s (%s días).', p.nombre, t.numero, to_char(a.fecha_entrega, 'DD/MM/YYYY'), p_hoy - a.fecha_entrega)
  from public.asignaciones_personales a
  join public.territorios t on t.id = a.territorio_id
  join public.publicadores p on p.id = a.publicador_id
  cross join lateral (select a.fecha_entrega + interval '3 months' <= p_hoy as urgente) u
  where t.congregacion_id = p_congregacion and a.fecha_devolucion is null
    and a.fecha_entrega + interval '2 months' <= p_hoy
$$;

create function public.revisar_avisos_congregacion(p_congregacion int, p_hoy date) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.notificaciones n
  using public.usuarios u
  where u.id = n.destinatario_id and u.congregacion_id = p_congregacion
    and n.clave is not null and not n.resuelta
    and not exists (select 1 from public.avisos_que_corresponden(p_congregacion, p_hoy) c where c.clave = n.clave);

  insert into public.notificaciones as n (destinatario_id, territorio_id, tipo, mensaje, urgente, clave)
  select u.id, c.territorio_id, c.tipo, c.mensaje, c.urgente, c.clave
  from public.avisos_que_corresponden(p_congregacion, p_hoy) c
  cross join public.usuarios u
  where u.congregacion_id = p_congregacion and u.rol = 'encargado' and u.activo
    and not exists (
      select 1 from public.notificaciones r
      where r.destinatario_id = u.id and r.clave = c.clave and r.resuelta
        and r.fecha_resolucion > p_hoy - interval '30 days')
  on conflict (destinatario_id, clave) where not resuelta and clave is not null
  -- Los días que pasaron cambian todos los días.
  do update set mensaje = excluded.mensaje where n.mensaje is distinct from excluded.mensaje;
end;
$$;

-- La que corre el cron.
create function public.revisar_avisos_todas() returns void
language sql volatile security definer set search_path = ''
as $$
  select public.revisar_avisos_congregacion(id, (now() at time zone 'America/Argentina/Buenos_Aires')::date)
  from public.congregaciones
$$;

-- La que corre al abrir la bandeja.
create function public.revisar_avisos() returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.es_encargado() then
    raise exception 'Los avisos son del encargado de territorios.' using errcode = '42501';
  end if;
  perform public.revisar_avisos_congregacion(public.mi_congregacion(), (now() at time zone 'America/Argentina/Buenos_Aires')::date);
end;
$$;

-- ===========================================================================
-- 2. La bandeja
-- ===========================================================================

-- p_resueltos: los que se resolvieron en los últimos 30 días, en lugar de los pendientes.
create function public.avisos_lista(p_resueltos boolean default false)
returns table (
  id int, tipo varchar, mensaje text, urgente boolean, fecha timestamptz, fecha_resolucion timestamptz,
  territorio_id int, numero int, plazo_aviso_dias int, pedido_id int
)
language sql stable security invoker set search_path = ''
as $$
  select n.id, n.tipo, n.mensaje, n.urgente, n.fecha, n.fecha_resolucion,
    n.territorio_id, t.numero, t.plazo_aviso_dias, n.pedido_id
  from public.notificaciones n
  left join public.territorios t on t.id = n.territorio_id
  where n.destinatario_id = auth.uid() and n.resuelta = p_resueltos
    and (not p_resueltos or n.fecha_resolucion > now() - interval '30 days')
  order by n.fecha_resolucion desc nulls last, n.urgente desc, n.fecha desc, t.numero, n.id
$$;

create function public.avisos_pendientes() returns int
language sql stable security invoker set search_path = ''
as $$
  select count(*)::int from public.notificaciones where destinatario_id = auth.uid() and not resuelta
$$;

-- Marca un aviso como resuelto (o lo vuelve a dejar pendiente). Si es de un territorio,
-- vale para todos los encargados de la congregación: alcanza con que se ocupe uno.
create function public.resolver_aviso(p_id int, p_resuelto boolean default true) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_aviso public.notificaciones;
begin
  select * into v_aviso from public.notificaciones where id = p_id and destinatario_id = auth.uid();
  if v_aviso.id is null then
    raise exception 'Ese aviso ya no existe.' using errcode = '22023';
  end if;
  if p_resuelto and exists (select 1 from public.pedidos_extra where id = v_aviso.pedido_id and estado = 'pendiente') then
    raise exception 'Para resolver este aviso hay que responder el pedido.' using errcode = '22023';
  end if;
  update public.notificaciones n set resuelta = p_resuelto
  where n.resuelta is distinct from p_resuelto
    and (n.id = p_id or (
      p_resuelto and n.clave = v_aviso.clave
      and public.congregacion_de_usuario(n.destinatario_id) = public.mi_congregacion()));
end;
$$;

create function public.cambiar_plazo_territorio(p_territorio int, p_dias int) returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if p_dias is null or p_dias not between 1 and 730 then
    raise exception 'El plazo tiene que ser de hasta dos años.' using errcode = '22023';
  end if;
  update public.territorios set plazo_aviso_dias = p_dias where id = p_territorio;
  if not found then
    raise exception 'Solo el encargado de territorios cambia el plazo.' using errcode = '42501';
  end if;
  perform public.revisar_avisos();
end;
$$;

revoke execute on function public.avisos_que_corresponden(int, date) from public, anon, authenticated;
revoke execute on function public.revisar_avisos_congregacion(int, date) from public, anon, authenticated;
revoke execute on function public.revisar_avisos_todas() from public, anon, authenticated;
revoke execute on function public.revisar_avisos() from public, anon;
revoke execute on function public.avisos_lista(boolean) from public, anon;
revoke execute on function public.avisos_pendientes() from public, anon;
revoke execute on function public.resolver_aviso(int, boolean) from public, anon;
revoke execute on function public.cambiar_plazo_territorio(int, int) from public, anon;
grant execute on function public.revisar_avisos() to authenticated;
grant execute on function public.avisos_lista(boolean) to authenticated;
grant execute on function public.avisos_pendientes() to authenticated;
grant execute on function public.resolver_aviso(int, boolean) to authenticated;
grant execute on function public.cambiar_plazo_territorio(int, int) to authenticated;

-- ===========================================================================
-- 3. Todos los días a las 6 de la mañana de Argentina (9 UTC)
-- ===========================================================================

-- El Postgres de las pruebas puede no traer pg_cron; Supabase sí lo trae.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('revisar-avisos', '0 9 * * *', 'select public.revisar_avisos_todas()');
  else
    raise notice 'Sin pg_cron: los avisos se revisan solo al abrir la bandeja.';
  end if;
end;
$$;
