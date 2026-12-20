-- Resto de las tablas del modelo relacional v2, con los permisos de la
-- "Matriz de permisos por rol" (carpeta Modelado).
--
-- Agregados respecto del relacional v2, ya planteados en la matriz (sección 8):
--   - congregacion_id en lugares_encuentro y publicadores, para poder aislarlos por congregación.
-- Todo lo demás sigue el relacional v2 tal cual.

-- ===========================================================================
-- Funciones de ayuda
-- ===========================================================================

-- La matriz las llama mi_congregacion() y es_encargado(). mi_congregacion() ya existe;
-- es_encargado() reemplaza a soy_encargado() de la migración anterior.
create function public.es_encargado() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.usuarios
    where id = auth.uid() and activo and rol = 'encargado'
  )
$$;

-- ===========================================================================
-- Tablas
-- ===========================================================================

create table public.grupos (
  id serial primary key,
  congregacion_id int not null references public.congregaciones (id),
  nombre varchar(80) not null
);

create table public.lugares_encuentro (
  id serial primary key,
  congregacion_id int not null references public.congregaciones (id),
  nombre varchar(120) not null,
  direccion varchar(200),
  ubicacion extensions.geometry(Point, 4326)
);

-- Catálogo común a todas las congregaciones; se carga por migración.
create table public.tipos_territorio (
  id serial primary key,
  nombre varchar(60) not null unique
);

insert into public.tipos_territorio (nombre)
values ('Casas'), ('Edificios'), ('Negocios'), ('Rural');

create table public.territorios (
  id serial primary key,
  congregacion_id int not null references public.congregaciones (id),
  tipo_id int references public.tipos_territorio (id),
  numero int not null,
  nombre varchar(120),
  limite extensions.geometry(Polygon, 4326),
  -- "Hace mucho que no se trabaja": 4 meses por ahora, y puede variar por territorio.
  plazo_aviso_dias int not null default 120 check (plazo_aviso_dias > 0),
  unique (congregacion_id, numero)
);

create table public.manzanas (
  id serial primary key,
  territorio_id int not null references public.territorios (id) on delete cascade,
  numero int not null,
  limite extensions.geometry(Polygon, 4326),
  unique (territorio_id, numero)
);

create table public.cuadras (
  id serial primary key,
  manzana_id int not null references public.manzanas (id) on delete cascade,
  calle varchar(120) not null,
  altura_desde int,
  altura_hasta int,
  check (altura_desde is null or altura_hasta is null or altura_desde <= altura_hasta)
);

create table public.salidas (
  id serial primary key,
  fecha date not null,
  hora time not null,
  conductor_id uuid not null references public.usuarios (id),
  grupo_id int references public.grupos (id),
  lugar_encuentro_id int references public.lugares_encuentro (id)
);

create table public.salida_territorios (
  salida_id int not null references public.salidas (id) on delete cascade,
  territorio_id int not null references public.territorios (id),
  primary key (salida_id, territorio_id)
);

create table public.cuadras_hechas (
  salida_id int not null references public.salidas (id) on delete cascade,
  cuadra_id int not null references public.cuadras (id) on delete cascade,
  fecha date not null default current_date,
  primary key (salida_id, cuadra_id)
);

create table public.publicadores (
  id serial primary key,
  congregacion_id int not null references public.congregaciones (id),
  nombre varchar(120) not null,
  telefono varchar(40)
);

create table public.asignaciones_personales (
  territorio_id int not null references public.territorios (id),
  publicador_id int not null references public.publicadores (id),
  fecha_entrega date not null default current_date,
  fecha_devolucion date,
  primary key (territorio_id, publicador_id, fecha_entrega),
  check (fecha_devolucion is null or fecha_devolucion >= fecha_entrega)
);

create type public.estado_pedido as enum ('pendiente', 'aprobado', 'rechazado');

create table public.pedidos_extra (
  id serial primary key,
  salida_id int not null references public.salidas (id) on delete cascade,
  territorio_id int not null references public.territorios (id),
  resuelto_por uuid references public.usuarios (id),
  fecha_pedido timestamptz not null default now(),
  estado public.estado_pedido not null default 'pendiente',
  fecha_resolucion timestamptz
);

create table public.no_visitar (
  id serial primary key,
  territorio_id int not null references public.territorios (id),
  cargado_por uuid not null default auth.uid() references public.usuarios (id),
  direccion varchar(200) not null,
  motivo varchar(200),
  fecha date not null default current_date
);

create table public.notificaciones (
  id serial primary key,
  destinatario_id uuid not null references public.usuarios (id) on delete cascade,
  territorio_id int references public.territorios (id) on delete set null,
  tipo varchar(40) not null,
  mensaje text not null,
  fecha timestamptz not null default now(),
  resuelta boolean not null default false
);

-- Índices para las FK que más se consultan.
create index grupos_congregacion_idx on public.grupos (congregacion_id);
create index lugares_congregacion_idx on public.lugares_encuentro (congregacion_id);
create index territorios_congregacion_idx on public.territorios (congregacion_id);
create index territorios_limite_idx on public.territorios using gist (limite);
create index manzanas_territorio_idx on public.manzanas (territorio_id);
create index cuadras_manzana_idx on public.cuadras (manzana_id);
create index salidas_conductor_idx on public.salidas (conductor_id);
create index salidas_fecha_idx on public.salidas (fecha);
create index salida_territorios_territorio_idx on public.salida_territorios (territorio_id);
create index publicadores_congregacion_idx on public.publicadores (congregacion_id);
create index pedidos_salida_idx on public.pedidos_extra (salida_id);
create index no_visitar_territorio_idx on public.no_visitar (territorio_id);
create index notificaciones_destinatario_idx on public.notificaciones (destinatario_id) where not resuelta;

-- ===========================================================================
-- De qué congregación es cada fila (para las políticas)
-- ===========================================================================

create function public.congregacion_de_usuario(p_usuario uuid) returns int
language sql stable security definer set search_path = ''
as $$ select congregacion_id from public.usuarios where id = p_usuario $$;

create function public.congregacion_de_territorio(p_territorio int) returns int
language sql stable security definer set search_path = ''
as $$ select congregacion_id from public.territorios where id = p_territorio $$;

create function public.congregacion_de_salida(p_salida int) returns int
language sql stable security definer set search_path = ''
as $$
  select u.congregacion_id from public.salidas s
  join public.usuarios u on u.id = s.conductor_id
  where s.id = p_salida
$$;

create function public.congregacion_de_cuadra(p_cuadra int) returns int
language sql stable security definer set search_path = ''
as $$
  select t.congregacion_id from public.cuadras c
  join public.manzanas m on m.id = c.manzana_id
  join public.territorios t on t.id = m.territorio_id
  where c.id = p_cuadra
$$;

create function public.es_mi_salida(p_salida int) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.salidas where id = p_salida and conductor_id = auth.uid()) $$;

-- ===========================================================================
-- Notificaciones que crea el sistema
-- ===========================================================================

create function public.notificar_encargados(
  p_congregacion int, p_tipo text, p_mensaje text, p_territorio int default null
) returns void
language sql security definer set search_path = ''
as $$
  insert into public.notificaciones (destinatario_id, territorio_id, tipo, mensaje)
  select id, p_territorio, p_tipo, p_mensaje
  from public.usuarios
  where congregacion_id = p_congregacion and rol = 'encargado' and activo
$$;

revoke execute on function public.notificar_encargados(int, text, text, int) from public, anon, authenticated;

-- ===========================================================================
-- Triggers de la matriz (sección 5 y 6)
-- ===========================================================================

-- usuarios: el conductor solo edita su propia fila y sin cambiar rol ni activo.
create function public.controlar_edicion_usuario() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.es_encargado() then
    if new.id <> auth.uid() or new.rol <> old.rol or new.activo <> old.activo then
      raise exception 'Solo podés cambiar tu nombre.';
    end if;
  end if;
  return new;
end;
$$;

create trigger usuarios_controlar_edicion
before update on public.usuarios
for each row execute function public.controlar_edicion_usuario();

-- salidas: el conductor solo cambia el lugar de encuentro de sus salidas (RF10),
-- y cada cambio de lugar avisa a los encargados.
create function public.controlar_edicion_salida() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.es_encargado() then
    if old.conductor_id <> auth.uid()
       or (new.fecha, new.hora, new.conductor_id, new.grupo_id)
          is distinct from (old.fecha, old.hora, old.conductor_id, old.grupo_id)
    then
      raise exception 'En tus salidas solo podés cambiar el lugar de encuentro.';
    end if;
  end if;
  return new;
end;
$$;

create trigger salidas_controlar_edicion
before update on public.salidas
for each row execute function public.controlar_edicion_salida();

create function public.avisar_cambio_lugar() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_lugar text;
  v_conductor text;
begin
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

create trigger salidas_avisar_cambio_lugar
after update of lugar_encuentro_id on public.salidas
for each row
when (old.lugar_encuentro_id is distinct from new.lugar_encuentro_id)
execute function public.avisar_cambio_lugar();

-- pedidos_extra: al crearse avisa a los encargados; al resolverse completa quién y cuándo,
-- y si se aprueba suma el territorio a la salida.
create function public.avisar_pedido_extra() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_conductor text;
  v_numero int;
begin
  select u.nombre into v_conductor
  from public.salidas s join public.usuarios u on u.id = s.conductor_id
  where s.id = new.salida_id;
  select numero into v_numero from public.territorios where id = new.territorio_id;
  perform public.notificar_encargados(
    public.congregacion_de_salida(new.salida_id),
    'pedido_extra',
    format('%s pidió el territorio %s.', v_conductor, v_numero),
    new.territorio_id
  );
  return new;
end;
$$;

create trigger pedidos_avisar
after insert on public.pedidos_extra
for each row execute function public.avisar_pedido_extra();

create function public.resolver_pedido_extra() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.estado <> 'pendiente' then
    raise exception 'El pedido ya está resuelto.';
  end if;
  if new.estado = 'pendiente' then
    raise exception 'Para resolver un pedido hay que aprobarlo o rechazarlo.';
  end if;
  if (new.salida_id, new.territorio_id, new.fecha_pedido)
     is distinct from (old.salida_id, old.territorio_id, old.fecha_pedido) then
    raise exception 'Solo se puede cambiar el estado del pedido.';
  end if;
  new.resuelto_por := auth.uid();
  new.fecha_resolucion := now();
  return new;
end;
$$;

create trigger pedidos_resolver
before update on public.pedidos_extra
for each row execute function public.resolver_pedido_extra();

create function public.aplicar_pedido_aprobado() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.salida_territorios (salida_id, territorio_id)
  values (new.salida_id, new.territorio_id)
  on conflict do nothing;
  return new;
end;
$$;

create trigger pedidos_aplicar_aprobado
after update of estado on public.pedidos_extra
for each row when (new.estado = 'aprobado')
execute function public.aplicar_pedido_aprobado();

-- ===========================================================================
-- Permisos por fila (RLS)
-- ===========================================================================

alter table public.grupos enable row level security;
alter table public.lugares_encuentro enable row level security;
alter table public.tipos_territorio enable row level security;
alter table public.territorios enable row level security;
alter table public.manzanas enable row level security;
alter table public.cuadras enable row level security;
alter table public.salidas enable row level security;
alter table public.salida_territorios enable row level security;
alter table public.cuadras_hechas enable row level security;
alter table public.publicadores enable row level security;
alter table public.asignaciones_personales enable row level security;
alter table public.pedidos_extra enable row level security;
alter table public.no_visitar enable row level security;
alter table public.notificaciones enable row level security;

-- --- congregaciones: el encargado edita nombre y ciudad de la suya -------------
create policy "encargado edita su congregacion" on public.congregaciones
for update to authenticated
using (public.es_encargado() and id = public.mi_congregacion())
with check (id = public.mi_congregacion());

revoke update on public.congregaciones from authenticated;
grant update (nombre, ciudad) on public.congregaciones to authenticated;

-- --- usuarios: todos ven a los de su congregación (para la planilla) -----------
drop policy "ver usuarios" on public.usuarios;
drop policy "encargado edita usuarios" on public.usuarios;

create policy "ver usuarios de mi congregacion" on public.usuarios
for select to authenticated
using (id = auth.uid() or congregacion_id = public.mi_congregacion());

create policy "editar usuarios" on public.usuarios
for update to authenticated
using (
  congregacion_id = public.mi_congregacion()
  and (public.es_encargado() or id = auth.uid())
)
with check (congregacion_id = public.mi_congregacion());

-- El alta la hace el script o una Edge Function; la baja, el encargado (no a sí mismo).
create policy "encargado borra usuarios" on public.usuarios
for delete to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion() and id <> auth.uid());

drop function public.soy_encargado();

-- --- grupos ---------------------------------------------------------------
create policy "ver grupos" on public.grupos for select to authenticated
using (congregacion_id = public.mi_congregacion());
create policy "encargado crea grupos" on public.grupos for insert to authenticated
with check (public.es_encargado() and congregacion_id = public.mi_congregacion());
create policy "encargado edita grupos" on public.grupos for update to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion())
with check (congregacion_id = public.mi_congregacion());
create policy "encargado borra grupos" on public.grupos for delete to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion());

-- --- lugares_encuentro: el conductor también puede crear uno nuevo ---------------
create policy "ver lugares" on public.lugares_encuentro for select to authenticated
using (congregacion_id = public.mi_congregacion());
create policy "crear lugares" on public.lugares_encuentro for insert to authenticated
with check (congregacion_id = public.mi_congregacion());
create policy "encargado edita lugares" on public.lugares_encuentro for update to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion())
with check (congregacion_id = public.mi_congregacion());
create policy "encargado borra lugares" on public.lugares_encuentro for delete to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion());

-- --- tipos_territorio: catálogo común, solo lectura ---------------------------
create policy "ver tipos" on public.tipos_territorio for select to authenticated using (true);

-- --- territorios, manzanas y cuadras ------------------------------------------
create policy "ver territorios" on public.territorios for select to authenticated
using (congregacion_id = public.mi_congregacion());
create policy "encargado crea territorios" on public.territorios for insert to authenticated
with check (public.es_encargado() and congregacion_id = public.mi_congregacion());
create policy "encargado edita territorios" on public.territorios for update to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion())
with check (congregacion_id = public.mi_congregacion());
-- Si el territorio tiene historial, las FK rechazan el borrado.
create policy "encargado borra territorios" on public.territorios for delete to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion());

create policy "ver manzanas" on public.manzanas for select to authenticated
using (public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());
create policy "encargado crea manzanas" on public.manzanas for insert to authenticated
with check (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());
create policy "encargado edita manzanas" on public.manzanas for update to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion())
with check (public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());
create policy "encargado borra manzanas" on public.manzanas for delete to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());

create policy "ver cuadras" on public.cuadras for select to authenticated
using (public.congregacion_de_cuadra(id) = public.mi_congregacion());
create policy "encargado crea cuadras" on public.cuadras for insert to authenticated
with check (
  public.es_encargado()
  and exists (
    select 1 from public.manzanas m
    where m.id = manzana_id and public.congregacion_de_territorio(m.territorio_id) = public.mi_congregacion()
  )
);
create policy "encargado edita cuadras" on public.cuadras for update to authenticated
using (public.es_encargado() and public.congregacion_de_cuadra(id) = public.mi_congregacion())
with check (
  exists (
    select 1 from public.manzanas m
    where m.id = manzana_id and public.congregacion_de_territorio(m.territorio_id) = public.mi_congregacion()
  )
);
create policy "encargado borra cuadras" on public.cuadras for delete to authenticated
using (public.es_encargado() and public.congregacion_de_cuadra(id) = public.mi_congregacion());

-- --- salidas ----------------------------------------------------------------
create policy "ver salidas" on public.salidas for select to authenticated
using (public.congregacion_de_usuario(conductor_id) = public.mi_congregacion());
create policy "encargado crea salidas" on public.salidas for insert to authenticated
with check (
  public.es_encargado()
  and public.congregacion_de_usuario(conductor_id) = public.mi_congregacion()
  and (grupo_id is null or exists (
    select 1 from public.grupos g where g.id = grupo_id and g.congregacion_id = public.mi_congregacion()))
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
  and (grupo_id is null or exists (
    select 1 from public.grupos g where g.id = grupo_id and g.congregacion_id = public.mi_congregacion()))
  and (lugar_encuentro_id is null or exists (
    select 1 from public.lugares_encuentro l where l.id = lugar_encuentro_id and l.congregacion_id = public.mi_congregacion()))
);
create policy "encargado borra salidas" on public.salidas for delete to authenticated
using (public.es_encargado() and public.congregacion_de_usuario(conductor_id) = public.mi_congregacion());

-- --- salida_territorios: la regla de 2 semanas / 1 semana (RF09) la avisa la app ---
create policy "ver territorios de salidas" on public.salida_territorios for select to authenticated
using (public.congregacion_de_salida(salida_id) = public.mi_congregacion());
create policy "encargado asigna territorios" on public.salida_territorios for insert to authenticated
with check (
  public.es_encargado()
  and public.congregacion_de_salida(salida_id) = public.mi_congregacion()
  and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
);
create policy "encargado quita territorios" on public.salida_territorios for delete to authenticated
using (public.es_encargado() and public.congregacion_de_salida(salida_id) = public.mi_congregacion());

-- --- cuadras_hechas ------------------------------------------------------------
create policy "ver cuadras hechas" on public.cuadras_hechas for select to authenticated
using (public.congregacion_de_salida(salida_id) = public.mi_congregacion());
create policy "marcar cuadras hechas" on public.cuadras_hechas for insert to authenticated
with check (
  public.congregacion_de_salida(salida_id) = public.mi_congregacion()
  and public.congregacion_de_cuadra(cuadra_id) = public.mi_congregacion()
  and (
    public.es_encargado()
    or (
      public.es_mi_salida(salida_id)
      and exists (
        select 1 from public.cuadras c
        join public.manzanas m on m.id = c.manzana_id
        join public.salida_territorios st on st.territorio_id = m.territorio_id
        where c.id = cuadra_id and st.salida_id = cuadras_hechas.salida_id
      )
    )
  )
);
create policy "encargado edita cuadras hechas" on public.cuadras_hechas for update to authenticated
using (public.es_encargado() and public.congregacion_de_salida(salida_id) = public.mi_congregacion())
with check (public.congregacion_de_salida(salida_id) = public.mi_congregacion());
create policy "desmarcar cuadras hechas" on public.cuadras_hechas for delete to authenticated
using (
  public.congregacion_de_salida(salida_id) = public.mi_congregacion()
  and (public.es_encargado() or public.es_mi_salida(salida_id))
);

-- --- pedidos_extra -------------------------------------------------------------
create policy "ver pedidos" on public.pedidos_extra for select to authenticated
using (
  public.congregacion_de_salida(salida_id) = public.mi_congregacion()
  and (public.es_encargado() or public.es_mi_salida(salida_id))
);
create policy "conductor pide territorio" on public.pedidos_extra for insert to authenticated
with check (
  public.es_mi_salida(salida_id)
  and estado = 'pendiente'
  and resuelto_por is null
  and fecha_resolucion is null
  and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
  and not exists (
    select 1 from public.salida_territorios st
    where st.salida_id = pedidos_extra.salida_id and st.territorio_id = pedidos_extra.territorio_id
  )
);
-- El trigger pedidos_resolver completa quién y cuándo, y no deja volver atrás.
create policy "encargado resuelve pedidos" on public.pedidos_extra for update to authenticated
using (public.es_encargado() and public.congregacion_de_salida(salida_id) = public.mi_congregacion())
with check (public.congregacion_de_salida(salida_id) = public.mi_congregacion());
create policy "conductor cancela pedido" on public.pedidos_extra for delete to authenticated
using (public.es_mi_salida(salida_id) and estado = 'pendiente');

revoke update on public.pedidos_extra from authenticated;
grant update (estado) on public.pedidos_extra to authenticated;

-- --- no_visitar ----------------------------------------------------------------
create policy "ver no visitar" on public.no_visitar for select to authenticated
using (public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());
create policy "cargar no visitar" on public.no_visitar for insert to authenticated
with check (
  public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
  and (public.es_encargado() or cargado_por = auth.uid())
);
create policy "editar no visitar" on public.no_visitar for update to authenticated
using (
  public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
  and (public.es_encargado() or cargado_por = auth.uid())
)
with check (
  public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
  and (public.es_encargado() or cargado_por = auth.uid())
);
create policy "encargado borra no visitar" on public.no_visitar for delete to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());

-- --- publicadores y asignaciones personales: solo el encargado -----------------
create policy "encargado ve publicadores" on public.publicadores for select to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion());
create policy "encargado crea publicadores" on public.publicadores for insert to authenticated
with check (public.es_encargado() and congregacion_id = public.mi_congregacion());
create policy "encargado edita publicadores" on public.publicadores for update to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion())
with check (congregacion_id = public.mi_congregacion());
create policy "encargado borra publicadores" on public.publicadores for delete to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion());

create policy "encargado ve asignaciones" on public.asignaciones_personales for select to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());
create policy "encargado crea asignaciones" on public.asignaciones_personales for insert to authenticated
with check (
  public.es_encargado()
  and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion()
  and exists (
    select 1 from public.publicadores p
    where p.id = publicador_id and p.congregacion_id = public.mi_congregacion()
  )
);
create policy "encargado edita asignaciones" on public.asignaciones_personales for update to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion())
with check (public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());
create policy "encargado borra asignaciones" on public.asignaciones_personales for delete to authenticated
using (public.es_encargado() and public.congregacion_de_territorio(territorio_id) = public.mi_congregacion());

-- --- notificaciones: cada uno ve las suyas y solo las marca resueltas -----------
create policy "ver mis notificaciones" on public.notificaciones for select to authenticated
using (destinatario_id = auth.uid());
create policy "resolver mis notificaciones" on public.notificaciones for update to authenticated
using (destinatario_id = auth.uid())
with check (destinatario_id = auth.uid());

revoke update on public.notificaciones from authenticated;
grant update (resuelta) on public.notificaciones to authenticated;
