-- Salidas y asignación de territorios (RF06 y RF07).
--
-- - Una salida puede llevar varios grupos (antes tenía uno solo).
-- - Lugares de encuentro marcados en el mapa (con su punto).
-- - El encargado arma, cambia y borra una salida entera de una vez, con sus grupos y territorios.
-- - Lista de salidas para el encargado y para "Mis salidas" del conductor.
-- - Territorios entregados en forma personal a un publicador, y su devolución.

-- ===========================================================================
-- 1. Varios grupos por salida
-- ===========================================================================

create table public.salida_grupos (
  salida_id int not null references public.salidas (id) on delete cascade,
  grupo_id int not null references public.grupos (id) on delete cascade,
  primary key (salida_id, grupo_id)
);
create index salida_grupos_grupo_idx on public.salida_grupos (grupo_id);

insert into public.salida_grupos (salida_id, grupo_id)
select id, grupo_id from public.salidas where grupo_id is not null;

-- Las políticas viejas miran salidas.grupo_id: se rehacen sin esa columna.
drop policy "encargado crea salidas" on public.salidas;
drop policy "editar salidas" on public.salidas;
alter table public.salidas drop column grupo_id;

create policy "encargado crea salidas" on public.salidas for insert to authenticated
with check (
  public.es_encargado()
  and public.congregacion_de_usuario(conductor_id) = public.mi_congregacion()
  and (lugar_encuentro_id is null or exists (
    select 1 from public.lugares_encuentro l where l.id = lugar_encuentro_id and l.congregacion_id = public.mi_congregacion()))
);
-- El trigger salidas_controlar_edicion limita qué columnas cambia el conductor.
create policy "editar salidas" on public.salidas for update to authenticated
using (
  public.congregacion_de_usuario(conductor_id) = public.mi_congregacion()
  and (public.es_encargado() or conductor_id = auth.uid())
)
with check (
  public.congregacion_de_usuario(conductor_id) = public.mi_congregacion()
  and (lugar_encuentro_id is null or exists (
    select 1 from public.lugares_encuentro l where l.id = lugar_encuentro_id and l.congregacion_id = public.mi_congregacion()))
);

create or replace function public.controlar_edicion_salida() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.es_encargado() then
    if old.conductor_id <> auth.uid()
       or (new.fecha, new.hora, new.conductor_id) is distinct from (old.fecha, old.hora, old.conductor_id)
    then
      raise exception 'En tus salidas solo podés cambiar el lugar de encuentro.';
    end if;
  end if;
  return new;
end;
$$;

-- Si el lugar lo cambia el mismo encargado, no hace falta avisarle a él.
create or replace function public.avisar_cambio_lugar() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_lugar text;
  v_conductor text;
begin
  if public.es_encargado() then
    return new;
  end if;
  select nombre into v_lugar from public.lugares_encuentro where id = new.lugar_encuentro_id;
  select nombre into v_conductor from public.usuarios where id = new.conductor_id;
  perform public.notificar_encargados(
    public.congregacion_de_usuario(new.conductor_id),
    'cambio_lugar',
    format('%s cambió el lugar de encuentro de la salida del %s a las %s: %s.',
           v_conductor, to_char(new.fecha, 'DD/MM'), to_char(new.hora, 'HH24:MI'),
           coalesce(v_lugar, 'sin lugar'))
  );
  return new;
end;
$$;

alter table public.salida_grupos enable row level security;
create policy "ver grupos de salidas" on public.salida_grupos for select to authenticated
using (public.congregacion_de_salida(salida_id) = public.mi_congregacion());
create policy "encargado pone grupos" on public.salida_grupos for insert to authenticated
with check (
  public.es_encargado()
  and public.congregacion_de_salida(salida_id) = public.mi_congregacion()
  and exists (select 1 from public.grupos g where g.id = grupo_id and g.congregacion_id = public.mi_congregacion())
);
create policy "encargado saca grupos" on public.salida_grupos for delete to authenticated
using (public.es_encargado() and public.congregacion_de_salida(salida_id) = public.mi_congregacion());

grant select, insert, delete on public.salida_grupos to authenticated;

-- Los grupos de una congregación no se repiten y tienen nombre.
alter table public.grupos
  alter column congregacion_id set default public.mi_congregacion(),
  add constraint grupos_nombre_unico unique (congregacion_id, nombre),
  add constraint grupos_nombre_no_vacio check (length(trim(nombre)) > 0);

-- ===========================================================================
-- 2. Lugares de encuentro con su punto en el mapa
-- ===========================================================================

create function public.lugares_encuentro_mapa()
returns table (id int, nombre varchar, direccion varchar, lat double precision, lng double precision)
language sql stable security invoker set search_path = ''
as $$
  select l.id, l.nombre, l.direccion,
    extensions.st_y(l.ubicacion), extensions.st_x(l.ubicacion)
  from public.lugares_encuentro l
  where l.congregacion_id = public.mi_congregacion()
  order by l.nombre
$$;

-- Crea un lugar (p_id null) o lo cambia (solo el encargado, por las políticas). Devuelve el id.
create function public.guardar_lugar_encuentro(
  p_id int, p_nombre text, p_direccion text, p_lat double precision, p_lng double precision
) returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_id int;
  v_punto extensions.geometry;
begin
  if p_nombre is null or length(trim(p_nombre)) = 0 then
    raise exception 'Escribí un nombre para el lugar de encuentro.' using errcode = '22023';
  end if;
  if p_lat is null or p_lng is null then
    raise exception 'Marcá el lugar de encuentro en el mapa.' using errcode = '22023';
  end if;
  if p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'El punto del lugar de encuentro no es válido.' using errcode = '22023';
  end if;
  v_punto := extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326);
  if p_id is null then
    insert into public.lugares_encuentro (congregacion_id, nombre, direccion, ubicacion)
    values (public.mi_congregacion(), trim(p_nombre), nullif(trim(p_direccion), ''), v_punto)
    returning id into v_id;
  else
    update public.lugares_encuentro
    set nombre = trim(p_nombre), direccion = nullif(trim(p_direccion), ''), ubicacion = v_punto
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Solo el encargado de territorios puede cambiar un lugar de encuentro.' using errcode = '42501';
    end if;
  end if;
  return v_id;
end;
$$;

-- ===========================================================================
-- 3. Guardar una salida entera (crear o cambiar) y borrarla
-- ===========================================================================

create function public.guardar_salida(
  p_id int,
  p_fecha date,
  p_hora time,
  p_conductor uuid,
  p_lugar int,
  p_grupos int[],
  p_territorios int[]
) returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_id int;
  v_grupos int[] := coalesce(p_grupos, '{}');
  v_territorios int[] := coalesce(p_territorios, '{}');
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios arma las salidas.' using errcode = '42501';
  end if;
  if p_fecha is null or p_hora is null then
    raise exception 'La salida necesita fecha y hora.' using errcode = '22023';
  end if;
  if p_conductor is null or not exists (
    select 1 from public.usuarios u
    where u.id = p_conductor and u.congregacion_id = public.mi_congregacion() and u.activo
  ) then
    raise exception 'Elegí quién conduce la salida.' using errcode = '22023';
  end if;
  if p_lugar is not null and not exists (
    select 1 from public.lugares_encuentro where id = p_lugar and congregacion_id = public.mi_congregacion()
  ) then
    raise exception 'Ese lugar de encuentro no existe.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_grupos) g
    where not exists (select 1 from public.grupos where id = g and congregacion_id = public.mi_congregacion())
  ) then
    raise exception 'Uno de los grupos no existe.' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(v_territorios) t
    where not exists (select 1 from public.territorios where id = t and congregacion_id = public.mi_congregacion())
  ) then
    raise exception 'Uno de los territorios no existe.' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.salidas (fecha, hora, conductor_id, lugar_encuentro_id)
    values (p_fecha, p_hora, p_conductor, p_lugar)
    returning id into v_id;
  else
    update public.salidas
    set fecha = p_fecha, hora = p_hora, conductor_id = p_conductor, lugar_encuentro_id = p_lugar
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Esa salida ya no existe.' using errcode = '22023';
    end if;
  end if;

  delete from public.salida_grupos where salida_id = v_id and grupo_id <> all (v_grupos);
  insert into public.salida_grupos (salida_id, grupo_id)
  select v_id, g from unnest(v_grupos) g
  on conflict do nothing;

  delete from public.salida_territorios where salida_id = v_id and territorio_id <> all (v_territorios);
  insert into public.salida_territorios (salida_id, territorio_id)
  select v_id, t from unnest(v_territorios) t
  on conflict do nothing;

  return v_id;
end;
$$;

-- ===========================================================================
-- 4. Lista de salidas (para el encargado y para "Mis salidas")
-- ===========================================================================

create function public.salidas_lista(
  p_desde date default current_date,
  p_hasta date default null,
  p_solo_mias boolean default false
)
returns table (
  id int, fecha date, hora time, conductor_id uuid, conductor varchar,
  lugar json, grupos json, territorios json
)
language sql stable security invoker set search_path = ''
as $$
  select s.id, s.fecha, s.hora, s.conductor_id, u.nombre,
    case when l.id is null then null else json_build_object(
      'id', l.id, 'nombre', l.nombre, 'direccion', l.direccion,
      'lat', extensions.st_y(l.ubicacion), 'lng', extensions.st_x(l.ubicacion)) end,
    coalesce((
      select json_agg(json_build_object('id', g.id, 'nombre', g.nombre) order by g.nombre)
      from public.salida_grupos sg join public.grupos g on g.id = sg.grupo_id
      where sg.salida_id = s.id), '[]'::json),
    coalesce((
      select json_agg(json_build_object('id', t.id, 'numero', t.numero) order by t.numero)
      from public.salida_territorios st join public.territorios t on t.id = st.territorio_id
      where st.salida_id = s.id), '[]'::json)
  from public.salidas s
  join public.usuarios u on u.id = s.conductor_id
  left join public.lugares_encuentro l on l.id = s.lugar_encuentro_id
  where u.congregacion_id = public.mi_congregacion()
    and (p_desde is null or s.fecha >= p_desde)
    and (p_hasta is null or s.fecha <= p_hasta)
    and (not p_solo_mias or s.conductor_id = auth.uid())
  order by s.fecha, s.hora, s.id
$$;

-- ===========================================================================
-- 5. Territorios personales: entregar y devolver
-- ===========================================================================

-- Un territorio está en manos de un solo publicador a la vez.
create unique index asignaciones_personales_abierta_idx
  on public.asignaciones_personales (territorio_id) where fecha_devolucion is null;

alter table public.publicadores
  alter column congregacion_id set default public.mi_congregacion(),
  add constraint publicadores_nombre_no_vacio check (length(trim(nombre)) > 0);

create function public.territorios_personales(p_con_devueltos boolean default false)
returns table (
  territorio_id int, numero int, publicador_id int, publicador varchar,
  fecha_entrega date, fecha_devolucion date
)
language sql stable security invoker set search_path = ''
as $$
  select t.id, t.numero, p.id, p.nombre, a.fecha_entrega, a.fecha_devolucion
  from public.asignaciones_personales a
  join public.territorios t on t.id = a.territorio_id
  join public.publicadores p on p.id = a.publicador_id
  where t.congregacion_id = public.mi_congregacion()
    and (p_con_devueltos or a.fecha_devolucion is null)
  order by a.fecha_devolucion nulls first, a.fecha_entrega, t.numero
$$;

create function public.entregar_territorio_personal(p_numero int, p_publicador int, p_fecha date default current_date)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_territorio int;
  v_quien text;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios entrega territorios personales.' using errcode = '42501';
  end if;
  select id into v_territorio from public.territorios
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if v_territorio is null then
    raise exception 'No hay un territorio %.', p_numero using errcode = '22023';
  end if;
  if not exists (select 1 from public.publicadores where id = p_publicador and congregacion_id = public.mi_congregacion()) then
    raise exception 'Elegí a quién se lo entregás.' using errcode = '22023';
  end if;
  select p.nombre into v_quien from public.asignaciones_personales a join public.publicadores p on p.id = a.publicador_id
  where a.territorio_id = v_territorio and a.fecha_devolucion is null;
  if v_quien is not null then
    raise exception 'El territorio % ya lo tiene %. Marcalo como devuelto antes de entregarlo de nuevo.', p_numero, v_quien
      using errcode = '23505';
  end if;
  insert into public.asignaciones_personales (territorio_id, publicador_id, fecha_entrega)
  values (v_territorio, p_publicador, coalesce(p_fecha, current_date));
end;
$$;

create function public.devolver_territorio_personal(p_numero int, p_fecha date default current_date)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios marca las devoluciones.' using errcode = '42501';
  end if;
  update public.asignaciones_personales a set fecha_devolucion = coalesce(p_fecha, current_date)
  from public.territorios t
  where t.id = a.territorio_id and t.congregacion_id = public.mi_congregacion()
    and t.numero = p_numero and a.fecha_devolucion is null;
  if not found then
    raise exception 'El territorio % no está entregado a nadie.', p_numero using errcode = '22023';
  end if;
end;
$$;

-- ===========================================================================
-- Permisos de las funciones
-- ===========================================================================

revoke execute on function public.lugares_encuentro_mapa() from public, anon;
revoke execute on function public.guardar_lugar_encuentro(int, text, text, double precision, double precision) from public, anon;
revoke execute on function public.guardar_salida(int, date, time, uuid, int, int[], int[]) from public, anon;
revoke execute on function public.salidas_lista(date, date, boolean) from public, anon;
revoke execute on function public.territorios_personales(boolean) from public, anon;
revoke execute on function public.entregar_territorio_personal(int, int, date) from public, anon;
revoke execute on function public.devolver_territorio_personal(int, date) from public, anon;

grant execute on function public.lugares_encuentro_mapa() to authenticated;
grant execute on function public.guardar_lugar_encuentro(int, text, text, double precision, double precision) to authenticated;
grant execute on function public.guardar_salida(int, date, time, uuid, int, int[], int[]) to authenticated;
grant execute on function public.salidas_lista(date, date, boolean) to authenticated;
grant execute on function public.territorios_personales(boolean) to authenticated;
grant execute on function public.entregar_territorio_personal(int, int, date) to authenticated;
grant execute on function public.devolver_territorio_personal(int, date) to authenticated;
