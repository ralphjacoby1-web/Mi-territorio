#!/usr/bin/env bash
# Corre todas las migraciones, las pruebas de permisos y la carga de territorios en un Postgres con PostGIS.
# Uso: DATABASE_URL=postgres://usuario:clave@localhost:5432/base scripts/probar-db.sh
set -euo pipefail
: "${DATABASE_URL:?Falta DATABASE_URL}"
cd "$(dirname "$0")/.."
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f supabase/tests/preparar-local.sql
for migracion in supabase/migrations/*.sql; do
  echo "Migración: $migracion"
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -f "$migracion"
done
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/permisos.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/territorios.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/editar-territorios.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/tipos-territorio.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/salidas.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/planilla.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/historial.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/pedidos.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/avisos.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/avance.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/permisos-usuarios.sql
psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -o /dev/null -f supabase/tests/seguridad.sql
