-- Tipos de territorio propios de cada congregación y datos para la ficha del territorio.
--
-- Hasta ahora los tipos eran un catálogo común (Casas, Edificios, Negocios, Rural) que nadie
-- podía cambiar. Desde acá cada congregación arma los suyos: el encargado de territorios los
-- crea, les cambia el nombre o el color, los borra y se los asigna a cada territorio.

-- 1. Cada tipo es de una congregación y tiene un color para pintarlo en el mapa.
alter table public.tipos_territorio
  add column congregacion_id int references public.congregaciones (id) on delete cascade,
  add column color varchar(7) not null default '#6b7280' check (color ~ '^#[0-9a-fA-F]{6}$'),
  drop constraint tipos_territorio_nombre_key;

-- Los tipos comunes que ya usa algún territorio pasan a la congregación de ese territorio;
-- los que no usa nadie se borran (cada congregación crea los suyos).
insert into public.tipos_territorio (nombre, congregacion_id, color)
select distinct tt.nombre, t.congregacion_id, tt.color
from public.tipos_territorio tt join public.territorios t on t.tipo_id = tt.id
where tt.congregacion_id is null;

update public.territorios t set tipo_id = nuevo.id
from public.tipos_territorio viejo, public.tipos_territorio nuevo
where t.tipo_id = viejo.id and viejo.congregacion_id is null
  and nuevo.congregacion_id = t.congregacion_id and nuevo.nombre = viejo.nombre;

delete from public.tipos_territorio where congregacion_id is null;

alter table public.tipos_territorio
  alter column congregacion_id set not null,
  alter column congregacion_id set default public.mi_congregacion(),
  add constraint tipos_territorio_nombre_unico unique (congregacion_id, nombre),
  add constraint tipos_territorio_nombre_no_vacio check (length(trim(nombre)) > 0);

create index tipos_territorio_congregacion_idx on public.tipos_territorio (congregacion_id);

-- Si se borra un tipo, sus territorios quedan sin tipo.
alter table public.territorios
  drop constraint territorios_tipo_id_fkey,
  add constraint territorios_tipo_id_fkey foreign key (tipo_id) references public.tipos_territorio (id) on delete set null;

-- 2. Permisos: todos ven los tipos de su congregación; solo el encargado los cambia.
drop policy "ver tipos" on public.tipos_territorio;
create policy "ver tipos" on public.tipos_territorio for select to authenticated
using (congregacion_id = public.mi_congregacion());
create policy "encargado crea tipos" on public.tipos_territorio for insert to authenticated
with check (public.es_encargado() and congregacion_id = public.mi_congregacion());
create policy "encargado edita tipos" on public.tipos_territorio for update to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion())
with check (congregacion_id = public.mi_congregacion());
create policy "encargado borra tipos" on public.tipos_territorio for delete to authenticated
using (public.es_encargado() and congregacion_id = public.mi_congregacion());

grant select, insert, update, delete on public.tipos_territorio to authenticated;
grant usage on sequence public.tipos_territorio_id_seq to authenticated;

-- 3. Asignar un tipo a un territorio (o sacárselo con null). Solo el encargado.
create function public.asignar_tipo_territorio(p_numero int, p_tipo_id int)
returns void
language plpgsql volatile security invoker set search_path = ''
as $$
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios puede asignar tipos.' using errcode = '42501';
  end if;
  if p_tipo_id is not null and not exists (
    select 1 from public.tipos_territorio where id = p_tipo_id and congregacion_id = public.mi_congregacion()
  ) then
    raise exception 'Ese tipo no existe.' using errcode = '22023';
  end if;
  update public.territorios set tipo_id = p_tipo_id
  where congregacion_id = public.mi_congregacion() and numero = p_numero;
  if not found then
    raise exception 'No hay un territorio %.', p_numero using errcode = '22023';
  end if;
end;
$$;

revoke execute on function public.asignar_tipo_territorio(int, int) from public, anon;
grant execute on function public.asignar_tipo_territorio(int, int) to authenticated;

-- 4. El mapa ahora trae también el tipo (id y color), la última vez que se trabajó cada
--    territorio y cada cuánto se considera que "hace mucho" (para la ficha).
--    Una salida cuenta como trabajada desde su fecha, aunque haya quedado alguna cuadra sin hacer.
drop function public.territorios_mapa();
create function public.territorios_mapa()
returns table (
  id int, numero int, nombre varchar, tipo varchar, tipo_id int, tipo_color varchar,
  ultima_vez date, plazo_aviso_dias int, limite json
)
language sql stable security invoker set search_path = ''
as $$
  select t.id, t.numero, t.nombre, tt.nombre, tt.id, tt.color,
    (select max(s.fecha) from public.salida_territorios st join public.salidas s on s.id = st.salida_id
     where st.territorio_id = t.id and s.fecha <= current_date),
    t.plazo_aviso_dias,
    extensions.st_asgeojson(t.limite, 6)::json
  from public.territorios t
  left join public.tipos_territorio tt on tt.id = t.tipo_id
  where t.congregacion_id = public.mi_congregacion() and t.limite is not null
  order by t.numero
$$;

revoke execute on function public.territorios_mapa() from public, anon;
grant execute on function public.territorios_mapa() to authenticated;

-- 5. La copia de seguridad ahora guarda el tipo (nombre y color). Al cargarla, si trae tipo,
--    se le asigna al territorio; si el tipo no existe todavía, se crea.
create or replace function public.restaurar_territorios(p_copia json)
returns int
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_feature json;
  v_numero int;
  v_tipo text;
  v_color text;
  v_tipo_id int;
  v_total int := 0;
begin
  if not public.es_encargado() then
    raise exception 'Solo el encargado de territorios puede cargar una copia.' using errcode = '42501';
  end if;
  if p_copia ->> 'type' is distinct from 'FeatureCollection' or json_typeof(p_copia -> 'features') is distinct from 'array' then
    raise exception 'El archivo no es una copia de territorios (falta la lista de territorios).' using errcode = '22023';
  end if;
  for v_feature in select * from json_array_elements(p_copia -> 'features') loop
    begin
      v_numero := (v_feature -> 'properties' ->> 'numero')::int;
    exception when others then
      v_numero := null;
    end;
    if v_numero is null then
      raise exception 'Hay un territorio sin número en el archivo.' using errcode = '22023';
    end if;
    begin
      perform public.guardar_limite_territorio(v_numero, v_feature -> 'geometry');
    exception when others then
      raise exception 'Territorio %: %', v_numero, sqlerrm using errcode = '22023';
    end;
    -- Las copias viejas no traen "tipo": en ese caso el tipo del territorio no se toca.
    if (v_feature -> 'properties')::jsonb ? 'tipo' then
      v_tipo := nullif(trim(v_feature -> 'properties' ->> 'tipo'), '');
      v_tipo_id := null;
      if v_tipo is not null then
        v_color := v_feature -> 'properties' ->> 'tipo_color';
        if v_color is null or v_color !~ '^#[0-9a-fA-F]{6}$' then v_color := '#6b7280'; end if;
        insert into public.tipos_territorio (nombre, color, congregacion_id)
        values (v_tipo, v_color, public.mi_congregacion())
        on conflict (congregacion_id, nombre) do nothing;
        select id into v_tipo_id from public.tipos_territorio
        where congregacion_id = public.mi_congregacion() and nombre = v_tipo;
      end if;
      perform public.asignar_tipo_territorio(v_numero, v_tipo_id);
    end if;
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;
