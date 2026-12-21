// Genera el SQL que carga los territorios de una congregación a partir de un GeoJSON.
// Uso:
//   node scripts/generar-seed-territorios.mjs supabase/datos/territorios-norte-pinamar.geojson "Norte Pinamar" "Pinamar" > supabase/seeds/territorios-norte-pinamar.sql
// Cada feature tiene que ser un Polygon con la propiedad "numero" (y opcional "nombre").
import { readFileSync } from 'node:fs'

const [archivo, congregacion, ciudad = ''] = process.argv.slice(2)
if (!archivo || !congregacion) {
  console.error('Uso: node scripts/generar-seed-territorios.mjs <archivo.geojson> "<congregación>" ["<ciudad>"]')
  process.exit(1)
}

const datos = JSON.parse(readFileSync(archivo, 'utf8'))
const texto = (s) => `'${String(s).replaceAll("'", "''")}'`
const numeros = new Set()
const filas = datos.features.map((f) => {
  const { numero, nombre } = f.properties ?? {}
  if (!Number.isInteger(numero)) throw new Error('Hay un territorio sin "numero"')
  if (numeros.has(numero)) throw new Error(`El territorio ${numero} está repetido`)
  if (f.geometry?.type !== 'Polygon') throw new Error(`El territorio ${numero} no es un Polygon`)
  numeros.add(numero)
  const geo = JSON.stringify({ type: 'Polygon', coordinates: f.geometry.coordinates })
  return `  (${numero}, ${nombre ? texto(nombre) : 'null'}, ${texto(geo)})`
})

console.log(`-- Generado con scripts/generar-seed-territorios.mjs a partir de ${archivo}. No editar a mano.
-- Carga los ${filas.length} territorios de la congregación ${congregacion}. Si la congregación no existe, la crea.
-- Se puede correr más de una vez: actualiza solo los territorios que nunca se editaron desde la app.
do $$
declare
  cong int;
begin
  select id into cong from public.congregaciones where nombre = ${texto(congregacion)} order by id limit 1;
  if cong is null then
    insert into public.congregaciones (nombre, ciudad) values (${texto(congregacion)}, ${ciudad ? texto(ciudad) : 'null'})
    returning id into cong;
  end if;

  insert into public.territorios (congregacion_id, numero, nombre, limite)
  select cong, t.numero, t.nombre, extensions.st_setsrid(extensions.st_geomfromgeojson(t.geo), 4326)
  from (values
${filas.join(',\n')}
  ) as t (numero, nombre, geo)
  on conflict (congregacion_id, numero) do update set limite = excluded.limite
  where public.territorios.limite_editado_en is null;
end $$;`)
