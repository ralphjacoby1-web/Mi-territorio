-- Pedido de territorio extra (RF15).
--
-- - El conductor pide un territorio desde su salida; el encargado lo aprueba o lo rechaza.
-- - Al aprobarlo, el territorio se suma a la salida (eso ya lo hacía aplicar_pedido_aprobado).
-- - Agrega el motivo del rechazo y une cada aviso con su pedido, para que se resuelvan juntos.
-- - Al cerrar una salida, sus pedidos sin responder se rechazan solos.

alter table public.pedidos_extra add column motivo_rechazo varchar(200);
grant update (motivo_rechazo) on public.pedidos_extra to authenticated;

-- El mismo territorio no se pide dos veces mientras espera respuesta.
create unique index pedidos_extra_pendiente_idx
  on public.pedidos_extra (salida_id, territorio_id) where estado = 'pendiente';

-- Si el conductor cancela el pedido, el aviso se va con él.
alter table public.notificaciones
  add column pedido_id int references public.pedidos_extra (id) on delete cascade;
create index notificaciones_pedido_idx on public.notificaciones (pedido_id) where pedido_id is not null;

create or replace function public.avisar_pedido_extra() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_mensaje text;
begin
  select format('%s pidió el territorio %s para la salida del %s a las %s.',
                u.nombre, t.numero, to_char(s.fecha, 'DD/MM'), to_char(s.hora, 'HH24:MI'))
  into v_mensaje
  from public.salidas s
  join public.usuarios u on u.id = s.conductor_id
  join public.territorios t on t.id = new.territorio_id
  where s.id = new.salida_id;
  insert into public.notificaciones (destinatario_id, territorio_id, tipo, mensaje, pedido_id)
  select id, new.territorio_id, 'pedido_extra', v_mensaje, new.id
  from public.usuarios
  where congregacion_id = public.congregacion_de_salida(new.salida_id) and rol = 'encargado' and activo;
  return new;
end;
$$;

-- Responder el pedido resuelve su aviso para todos los encargados.
create function public.resolver_avisos_de_pedido() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.notificaciones set resuelta = true where pedido_id = new.id and not resuelta;
  return new;
end;
$$;
create trigger pedidos_resolver_avisos
after update of estado on public.pedidos_extra
for each row when (new.estado <> 'pendiente')
execute function public.resolver_avisos_de_pedido();

create function public.rechazar_pedidos_al_cerrar() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.pedidos_extra
  set estado = 'rechazado', motivo_rechazo = 'La salida se cerró antes de la respuesta.'
  where salida_id = new.id and estado = 'pendiente';
  return new;
end;
$$;
create trigger salidas_rechazar_pedidos
after update of cerrada_en on public.salidas
for each row when (old.cerrada_en is null and new.cerrada_en is not null)
execute function public.rechazar_pedidos_al_cerrar();

-- ===========================================================================
-- Pedir y responder
-- ===========================================================================

-- Los territorios entregados en forma personal, sin decir a quién (eso solo lo ve el encargado).
create function public.territorios_entregados() returns setof int
language sql stable security definer set search_path = ''
as $$
  select a.territorio_id
  from public.asignaciones_personales a
  join public.territorios t on t.id = a.territorio_id
  where a.fecha_devolucion is null and t.congregacion_id = public.mi_congregacion()
$$;

create function public.pedir_territorio_extra(p_salida int, p_numero int) returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_salida public.salidas;
  v_territorio int;
  v_id int;
begin
  select * into v_salida from public.salidas where id = p_salida and conductor_id = auth.uid();
  if v_salida.id is null then
    raise exception 'El territorio extra lo pide el conductor de la salida.' using errcode = '42501';
  end if;
  -- Un día de margen: el servidor está en UTC y a la noche ya es mañana.
  if v_salida.cerrada_en is not null or v_salida.fecha < current_date - 1 then
    raise exception 'Esa salida ya terminó.' using errcode = '22023';
  end if;
  if v_salida.por_telefono then
    raise exception 'Una salida por teléfono no lleva territorios.' using errcode = '22023';
  end if;
  select id into v_territorio from public.territorios
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if v_territorio is null then
    raise exception 'No hay un territorio %.', p_numero using errcode = '22023';
  end if;
  if exists (select 1 from public.salida_territorios where salida_id = p_salida and territorio_id = v_territorio) then
    raise exception 'El territorio % ya está en tu salida.', p_numero using errcode = '22023';
  end if;
  if exists (select 1 from public.pedidos_extra where salida_id = p_salida and territorio_id = v_territorio and estado = 'pendiente') then
    raise exception 'Ya pediste el territorio %. Falta que te respondan.', p_numero using errcode = '22023';
  end if;
  if v_territorio in (select public.territorios_entregados()) then
    raise exception 'El territorio % lo tiene un hermano en forma personal. Elegí otro.', p_numero using errcode = '22023';
  end if;
  insert into public.pedidos_extra (salida_id, territorio_id) values (p_salida, v_territorio) returning id into v_id;
  return v_id;
end;
$$;

create function public.responder_pedido_extra(p_id int, p_aprobar boolean, p_motivo text default null) returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_pedido public.pedidos_extra;
  v_quien text;
begin
  if not public.es_encargado() then
    raise exception 'Los pedidos los responde el encargado de territorios.' using errcode = '42501';
  end if;
  select * into v_pedido from public.pedidos_extra where id = p_id;
  if v_pedido.id is null then
    raise exception 'Ese pedido ya no existe: el conductor lo canceló.' using errcode = '22023';
  end if;
  if p_aprobar then
    select p.nombre into v_quien
    from public.asignaciones_personales a join public.publicadores p on p.id = a.publicador_id
    where a.territorio_id = v_pedido.territorio_id and a.fecha_devolucion is null;
    if v_quien is not null then
      raise exception 'No se puede aprobar: el territorio lo tiene % en forma personal.', v_quien using errcode = '22023';
    end if;
  end if;
  update public.pedidos_extra
  set estado = case when p_aprobar then 'aprobado' else 'rechazado' end::public.estado_pedido,
      motivo_rechazo = case when p_aprobar then null else nullif(trim(p_motivo), '') end
  where id = p_id;
end;
$$;

-- El encargado ve los de su congregación; el conductor, los de sus salidas (por las políticas).
-- p_salida null: todos los pendientes y los respondidos en las últimas dos semanas.
create function public.pedidos_extra_lista(p_salida int default null)
returns table (
  id int, salida_id int, fecha date, hora time, conductor varchar, territorio_id int, numero int,
  estado public.estado_pedido, motivo_rechazo varchar, fecha_pedido timestamptz, fecha_resolucion timestamptz
)
language sql stable security invoker set search_path = ''
as $$
  select p.id, p.salida_id, s.fecha, s.hora, u.nombre, t.id, t.numero,
    p.estado, p.motivo_rechazo, p.fecha_pedido, p.fecha_resolucion
  from public.pedidos_extra p
  join public.salidas s on s.id = p.salida_id
  join public.usuarios u on u.id = s.conductor_id
  join public.territorios t on t.id = p.territorio_id
  where case when p_salida is null
    then p.estado = 'pendiente' or p.fecha_resolucion > now() - interval '14 days'
    else p.salida_id = p_salida end
  order by p.fecha_pedido desc, p.id desc
$$;

revoke execute on function public.territorios_entregados() from public, anon;
revoke execute on function public.pedir_territorio_extra(int, int) from public, anon;
revoke execute on function public.responder_pedido_extra(int, boolean, text) from public, anon;
revoke execute on function public.pedidos_extra_lista(int) from public, anon;
grant execute on function public.territorios_entregados() to authenticated;
grant execute on function public.pedir_territorio_extra(int, int) to authenticated;
grant execute on function public.responder_pedido_extra(int, boolean, text) to authenticated;
grant execute on function public.pedidos_extra_lista(int) to authenticated;
