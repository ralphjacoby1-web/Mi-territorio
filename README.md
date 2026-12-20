# Mi territorio

Sistema para ver territorios de predicación.

## Tecnología

- React 19 + Vite + TypeScript
- Tailwind CSS
- PWA (se instala en el celular y guarda la app para usarla sin internet)
- Login: [`ralph-login`](https://github.com/ralphjacoby1-web/ralph-login), con nombre de usuario
- Hosting: Vercel (`vercel.json` ya está listo)

## Correr en la compu

Se usa [pnpm](https://pnpm.io). Si no lo tenés: `npm install -g pnpm` (o `corepack enable`).

```bash
pnpm install
pnpm dev      # abre http://localhost:5173
pnpm build    # chequea los tipos y arma dist/
pnpm lint
```

## Supabase (una sola vez)

1. Creá un proyecto en [supabase.com](https://supabase.com) (región São Paulo, que es la más cercana).
2. En **SQL Editor**, pegá y corré cada archivo de `supabase/migrations/`, en orden (por la fecha del nombre):
   - `20261221000000_base_usuarios.sql`: PostGIS, `congregaciones` y `usuarios`.
   - `20261222000000_tablas_modelo_v2.sql`: el resto de las tablas del modelo relacional v2,
     con los permisos de la matriz de permisos por rol.
3. En **SQL Editor**, cargá la congregación:
   ```sql
   insert into congregaciones (nombre, ciudad) values ('Mi congregación', 'Mi ciudad') returning id;
   ```
4. Copiá `.env.example` como `.env.local` y completalo con **Project Settings > API Keys**.
5. Creá los usuarios de prueba (el primero de cada congregación tiene que ser encargado):
   ```bash
   node --env-file=.env.local scripts/crear-usuario.mjs --usuario encargado.prueba --nombre "Encargado de prueba" --rol encargado --congregacion 1 --contrasena "..."
   node --env-file=.env.local scripts/crear-usuario.mjs --usuario conductor.prueba --nombre "Conductor de prueba" --rol conductor --congregacion 1 --contrasena "..."
   ```
6. En Vercel, **Settings > Environment Variables**: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
   La clave secreta (`SUPABASE_SECRET_KEY`) no va nunca en Vercel.

Quién ve qué: sigue la "Matriz de permisos por rol" (carpeta Modelado). Nadie ve datos de otra
congregación, y siempre queda al menos un encargado activo por congregación.

### Probar los permisos

Las migraciones y 72 pruebas de la matriz de permisos corren solas en GitHub en cada PR que toca
`supabase/`. Para correrlas en tu compu hace falta un Postgres con PostGIS:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/prueba scripts/probar-db.sh
```

## Estado

Fases 2 y 3: el login está conectado a Supabase (con nombre de usuario), la sesión queda guardada
y sigue andando sin internet, y cada rol ve su menú. Las pantallas del menú dicen en qué entrega llegan.
Si faltan las variables de Supabase, la app muestra una pantalla que explica qué configurar.

Pruebas: `pnpm test` (usa un Supabase simulado, no hace falta uno de verdad).
