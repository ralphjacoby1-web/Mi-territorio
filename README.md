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
   - `20261223000000_mapa_territorios.sql`: la función que usa el mapa de territorios.
   - `20261224000000_editar_territorios.sql`: las funciones del modo edición del mapa.
   - `20261225000000_respaldo_territorios.sql`: copias de los territorios y carga que no pisa lo editado.
   - `20261226000000_tipos_y_ficha.sql`: tipos de territorio propios de cada congregación y datos de la ficha.
   - `20261227000000_salidas_y_asignaciones.sql`: varios grupos por salida, lugares de encuentro con su punto, armar salidas enteras, "Mis salidas" y territorios personales (entregar y devolver).
   - `20261228000000_planilla_semanal.sql`: horarios fijos, semanas que se guardan completas y planilla.
   - `20261229000000_historial_y_avisos.sql`: cerrar salidas, historial de cada territorio y datos para el aviso de territorios recientes.
   - `20261230000000_avance_y_no_visitar.sql`: cuadras hechas en cada salida y direcciones "No visitar" con su punto.
   - `20270101000000_pedidos_extra.sql`: pedir, aprobar y rechazar territorios extra.
   - `20270102000000_bandeja_avisos.sql`: bandeja de avisos, plazo por territorio y la revisión diaria (activa `pg_cron`).
   - `20270103000000_seguridad.sql`: revisión de permisos. **Correrla después de publicar la app con este cambio**: la versión anterior no puede entrar una vez corrida.
   - `20270104000000_territorios_personales.sql`: los territorios personales guardan solo un nombre (sin lista de publicadores) y quedan bloqueados para las salidas. **Correrla después de publicar la app con este cambio.**
   - `20270106000000_permisos_y_grupos.sql`: administrador y grupo de cada usuario. **Correrla antes de publicar la app con
     este cambio** y antes de volver a pegar la función `usuarios`; después, marcar al administrador (ver [Usuarios](#usuarios)).
   - `20270107000000_borrar_salida_de_la_semana.sql`: borrar una salida de una semana sin tocar el horario fijo.
3. En **SQL Editor**, pegá y corré `supabase/seeds/territorios-norte-pinamar.sql`: crea la congregación
   "Norte Pinamar" (si no existe) con sus 134 territorios. Para ver su id:
   ```sql
   select id from congregaciones where nombre = 'Norte Pinamar';
   ```
   Después, `supabase/seeds/salidas-fijas-norte-pinamar.sql` carga los 17 horarios que se repiten todas
   las semanas (se pueden cambiar desde la app; si ya hay horarios cargados no toca nada).
4. Copiá `.env.example` como `.env.local` y completalo con **Project Settings > API Keys**.
5. Creá los usuarios de prueba (el primero de cada congregación tiene que ser encargado):
   ```bash
   node --env-file=.env.local scripts/crear-usuario.mjs --usuario encargado.prueba --nombre "Encargado de prueba" --rol encargado --congregacion 1 --contrasena "..."
   node --env-file=.env.local scripts/crear-usuario.mjs --usuario conductor.prueba --nombre "Conductor de prueba" --rol conductor --congregacion 1 --contrasena "..."
   ```
6. En Vercel, **Settings > Environment Variables**: `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`.
   La clave secreta (`SUPABASE_SECRET_KEY`) no va nunca en Vercel.
7. Publicá la función `usuarios` (ver [Usuarios](#usuarios)), para agregar al resto desde la app.

Quién ve qué: sigue la "Matriz de permisos por rol" (carpeta Modelado). Nadie ve datos de otra
congregación, y siempre queda al menos un encargado activo por congregación.

### Usuarios

En **Usuarios**, el encargado agrega a los conductores, les cambia la contraseña, corrige el nombre y los desactiva. A los
encargados los maneja solo el **administrador**: los crea, les cambia el rol o la contraseña y los desactiva. Lo controlan
la base y la función, no solo la pantalla. No se borran: así queda su historial, y se pueden volver a activar. Al crear uno, la app
muestra el mensaje para pasarle, porque la contraseña no se puede volver a ver.

El administrador es un encargado con la marca `administrador`, que se pone una sola vez en el **SQL Editor** de Supabase:

```sql
update public.usuarios set rol = 'encargado', administrador = true where usuario = 'TU-USUARIO';
```

En **Congregación** están los grupos y a cuál pertenece cada uno. Un grupo que ya tuvo salidas no se borra, para no
perder ese dato del historial, pero se le puede cambiar el nombre.

Crear usuarios y cambiar contraseñas necesita la clave secreta, que no puede llegar al navegador. Por eso lo hace una
Edge Function, `supabase/functions/usuarios/index.ts`, que recibe la clave sola de Supabase y le responde nada más que a
un encargado activo, sobre su congregación. Para publicarla (una sola vez, y de nuevo si cambia el archivo):

1. En Supabase, **Edge Functions > Deploy a new function > Via Editor**.
2. Nombre de la función: `usuarios` (tal cual: es la dirección que usa la app).
3. Borrá el código de ejemplo, pegá el de `supabase/functions/usuarios/index.ts` y tocá **Deploy function**.
   La verificación de JWT se deja prendida, como viene.

Si se cambió `VITE_USUARIOS_DOMINIO`, cargá el mismo valor como secreto `USUARIOS_DOMINIO` en **Edge Functions > Secrets**.

`scripts/crear-usuario.mjs` queda para el primer encargado de cada congregación.

### Territorios

Los límites de Norte Pinamar están en `supabase/datos/territorios-norte-pinamar.geojson`. Cada
territorio es un grupo de manzanas enteras: las manzanas salen de las calles de OpenStreetMap (vía
Overture Maps) y cada borde va por el eje de una calle real. Qué manzana va en qué territorio se sacó
del plano de septiembre 2025, así que conviene que el encargado de territorios revise cada uno. Para
corregir uno a mano, abrí el GeoJSON en [geojson.io](https://geojson.io), cambiá los puntos,
guardalo y regenerá la carga:

```bash
node scripts/generar-seed-territorios.mjs supabase/datos/territorios-norte-pinamar.geojson "Norte Pinamar" "Pinamar" > supabase/seeds/territorios-norte-pinamar.sql
```

La carga se puede correr de nuevo: actualiza los límites sin duplicar territorios.

También se pueden corregir desde la app: el encargado entra a **Mapa**, toca **Editar mapa** y elige
un territorio. Puede mover, agregar y borrar vértices, mover o borrar lados, dibujar un territorio
nuevo o quitar uno del mapa (sin perder su historial). Los cambios se guardan en Supabase con
`guardar_limite_territorio` y `quitar_limite_territorio`, que validan que el límite sea un polígono
que no se cruce con sí mismo. La carga inicial no pisa los territorios editados
desde la app: solo completa los que faltan o los que nunca se tocaron.

**Copias de seguridad.** En el modo edición, **Exportar territorios** baja un GeoJSON con todos los
territorios como están guardados, y **Cargar copia** vuelve a cargar uno (también acepta el CSV que
se baja desde el SQL Editor de Supabase). Aparte, la base entera se copia sola todos los días
(ver [Copia de seguridad de la base](#copia-de-seguridad-de-la-base)).
El archivo exportado también guarda el tipo de cada territorio.

**Tipos de territorio.** Cada congregación arma los suyos. En el modo edición, la pestaña **Tipos**
deja crear, renombrar, cambiar de color y borrar tipos; con **Asignar** se toca cada territorio en el
mapa para ponerle ese tipo. También se puede elegir el tipo al editar un territorio.

**Vistas del mapa.** El mapa se puede mirar de cuatro formas. Siempre arranca en **Normal**.
- **Tipos:** cada territorio con el color de su tipo. Tocando un tipo se ven solo esos.
- **Semana:** los territorios que salen esta semana o la que viene.
- **Calor:** cuánto hace que no se trabaja cada uno, con los mismos colores que Reportes. Con la barra de abajo se ve
  cómo estaba en cualquier semana del último año. Los que no tienen ninguna salida registrada quedan sin pintar.

**Ficha.** Al tocar un territorio aparece su ficha: número, forma, tipo, cuánto hace que no se trabaja (avisa si se pasó
el plazo), los meses de este año en que se trabajó y el historial. Desde ahí el encargado puede editarlo o, si es
personal, marcarlo como devuelto.

**Colores y letra.** Están en `src/index.css` como variables, en claro y en oscuro. El estilo es
parecido al de Apple Maps: hojas de vidrio sobre el mapa, una fila de acciones iguales con el ícono arriba y listas agrupadas.
Esas piezas están en `src/Piezas.tsx` y todas las pantallas se arman con ellas. El rojo es solo para los territorios
personales. La pantalla de entrada tiene su propio diseño y no usa estas variables.

**Territorios personales.** En **Salidas > Personales**, el encargado entrega un territorio escribiendo el
nombre de quien lo recibe. Se guarda solo ese texto: no hay una lista de publicadores. Mientras no se devuelve, toda la
congregación lo ve en rojo y con el nombre en el mapa, y no se puede usar en ninguna salida ni pedir como territorio extra.
Uno que ya está en una salida que viene no se entrega hasta sacarlo de ahí. Las entregas quedan en el historial de la ficha
(las ya devueltas las ve solo el encargado).

### La salida de hoy

A quien conduce una salida hoy, al entrar lo espera una hoja sobre el mapa: la hora, dónde se juntan y en qué orden conviene
hacer los territorios. Primero va el que quedó a medias la vez anterior; si no hay, el más cercano al punto de encuentro, y
después siempre el más cercano al anterior (`src/salidas/orden.ts`). Desde ahí se empieza a marcar o se abre **Cómo llegar**.
Si la cierra, no vuelve a aparecer hasta la próxima vez que abra la app. Sin internet usa la última salida guardada.

### Cómo llegar y lugar de encuentro

En **Mis salidas**, **Cómo llegar** abre Google Maps con el recorrido hasta el lugar de encuentro (no usa clave
ni API paga). **Ver dónde estoy** muestra al conductor en el mapa de la salida, junto con el lugar de encuentro y sus
territorios. La ubicación se usa solo en el celular: no se guarda ni se manda. El navegador la da únicamente con
https (o en `localhost`).

Con **Cambiar el lugar de encuentro** el conductor elige otro lugar de la lista o marca uno nuevo en el mapa. El cambio le aparece al
encargado en la bandeja de **Avisos**.

### Planilla semanal

En **Salidas**, **Armar la semana** muestra los siete días juntos. Una semana nueva ya viene armada: para
cada horario fijo la app propone (`src/planilla/proponer.ts`)

- **territorios** pegados entre sí, los que hace más que esperan, tantos como llevó ese horario la última
  vez. No repite ninguno en la semana, ni usa los personales o los trabajados hace poco;
- **dónde juntarse**: un lugar guardado a menos de 300 m o, si no hay, la mejor esquina (recién se guarda
  como lugar al crear la semana);
- **quién conduce**: quien tuvo ese horario la última vez. Si ya no está, queda para elegir.

**Armar otra** propone otros territorios y deja como está lo que se eligió a mano. Al tocar una salida se
abre para cambiarla y, en la compu, se ve en el mapa. Los horarios que se repiten se agregan con el + de
cada día o en **Planilla > Horarios fijos**. La semana se guarda toda junta: si a una salida le falta algo,
`guardar_semana` no guarda ninguna. El horario de una semana se puede cambiar sin tocar el fijo, y una
salida que no se hace se saca con **Borrar de esta semana** (se puede volver a poner hasta guardar). La planilla
se llena sola y se baja en JPG, PDF o Excel, o se imprime en una hoja.

La pantalla llega hasta la semana pasada. Las planillas más viejas se miran, se bajan y se imprimen en **Reportes**.

Los lugares de encuentro recomendados salen de
`public/datos/calles-norte-pinamar.json` (calles con nombre y esquinas de OpenStreetMap, vía Overture
Maps, con coordenadas × 100.000), cruzado en la app con los límites guardados en Supabase.

### Historial y aviso de territorios recientes

Cuando una salida ya empezó, su conductor (en **Mis salidas**) o el encargado (en **Salidas**) toca
**Cerrar salida** y marca qué territorios se trabajaron. Eso queda en el historial, que se ve en la ficha
de cada territorio en el **Mapa**. Una salida que pasó y nadie cerró cuenta como trabajada con todos sus
territorios y figura "sin cerrar". Una salida cerrada no se cambia ni se borra; si hubo un error, se reabre.

Al asignar, la app avisa si el territorio tiene otra salida (hecha o programada) a menos de 14 días en la
misma franja (mañana hasta las 13, o tarde) o a menos de 7 en la otra. Recomienda tres del mismo tipo que
hace más que no se trabajan y pide confirmar al guardar. No bloquea.

### Reportes

Solo para el encargado, con un selector de año:

- **El año:** cuántos territorios se trabajaron, los que más esperan y un mapa por mes, donde cada territorio tiene
  un color más fuerte cuanto más hace que no se trabaja. **Descargar el informe** baja un Excel con una fila por territorio.
- **Historial:** una tabla con cada territorio trabajado (con la misma regla que la ficha) y otra con los territorios
  personales. La de salidas se filtra tocando los gráficos por mes, conductor y grupo, o con las listas, y se baja en Excel.
- **Planillas:** todas las semanas armadas, ordenadas por mes.

### Territorio extra

En **Mis salidas**, el conductor toca **Pedir otro territorio** en su salida. Se le sugieren los más cercanos
a los que ya tiene, sin los entregados en forma personal ni los trabajados hace poco; también puede escribir otro
número. El encargado responde en **Pedidos**: al aprobar, el territorio se suma a la salida;
al rechazar puede poner el motivo. Al conductor le aparece la respuesta en la misma salida. Si la salida se
cierra antes, los pedidos sin responder se rechazan solos.

### Avisos

El encargado tiene una campanita con la cantidad de avisos pendientes; al tocarla se abre la bandeja (**Avisos**):

- Territorios que pasaron su plazo sin trabajarse: 4 meses, y se cambia por territorio desde el aviso o desde la
  ficha en el **Mapa**. No avisa por los que están en una salida que viene ni por los personales. Los que no tienen
  ninguna salida registrada cuentan desde el día en que se corrió la migración.
- Territorios personales con 2 meses; a los 3 figuran como urgentes.
- Pedidos de territorio extra y cambios de lugar de encuentro.

La base revisa los plazos todos los días a las 6 de la mañana (`pg_cron`, tarea `revisar-avisos`), y también cada vez
que se abre la bandeja. Si el territorio se trabaja o se devuelve, el aviso se va solo. Uno marcado como resuelto no
vuelve por 30 días. Para ver si la tarea corrió: `select * from cron.job_run_details order by start_time desc limit 5;`

### Marcar manzanas y "No visitar"

Desde el día de la salida, el conductor toca **Marcar** en **Mis salidas** (o en la ficha del territorio) y se abre el mapa entero con las
manzanas que le tocan. Las que hicieron se pintan pasando el dedo:

- Un dedo que empieza sobre una manzana pinta; si empieza afuera, mueve el mapa. Con dos dedos siempre se mueve y se acerca.
- Un toque marca o borra una sola. Con el mapa cerca, tocar un lado marca solo esa cuadra. La lista de cada territorio hace lo mismo con casilleros.
- **Deshacer** saca de a una pasada. Seguir pintando desde una ya hecha no la borra (`src/avance/trazo.ts`).
- Lo que faltó la vez anterior sale en naranja. Sin internet queda en el celular y se manda solo.

**Listo** abre el cierre: qué se completó, qué quedó a medias y qué no se hizo. Si se usó el mapa, los territorios sin
nada pintado no cuentan como trabajados, salvo que los toquen. No se cierra mientras haya marcas sin mandar, porque la base
no las acepta en una salida cerrada. El encargado ve lo mismo desde **Salidas > Manzanas**. En la misma pantalla
están el recorrido a pie y las direcciones a no visitar.

Las manzanas no se cargan a mano: salen de `public/datos/manzanas-norte-pinamar.json` (calles de OpenStreetMap, vía
Overture Maps), cruzadas en la app con los límites guardados en Supabase. Si se corrige un límite se recalculan solas.
Ese archivo se arma con `scripts/generar-manzanas.py`. En la base se guarda cada manzana recién cuando se marca algo en ella.

### Recorrido a pie

En la pantalla de marcar, **Recorrido** dibuja una vuelta que pasa por todas las cuadras que faltan, termina donde
empieza y repite lo menos posible. Se sigue con las flechas del mapa, con un degradado de color desde donde arranca hasta donde
termina (hay una referencia arriba del mapa); lo punteado es solo de paso. Muestra la distancia y el tiempo caminando (a
unos 4 km/h, sin contar las visitas). Sale del lugar de encuentro y vuelve ahí, o arranca en el
territorio si queda a más de 1 km; con la ubicación prendida también puede arrancar **Desde donde estoy**. Se calcula en
el celular (`src/recorrido/recorrido.ts`) con las mismas calles de las manzanas: no usa OpenRouteService ni ninguna
clave, y anda sin internet.

### Seguridad

- **Permisos.** Los controla la base, no la pantalla: aunque alguien le pegue directo a la API de Supabase, ve lo mismo
  que en la app. Sin sesión no se llega a ninguna tabla ni función. El nombre de usuario de los demás no se puede leer.
- **Sesión.** Se cierra sola después de 2 horas sin uso en la compu y de 30 días en el celular
  (`src/auth/inactividad.ts`). Al cerrarse se borra del dispositivo lo guardado para usar sin internet; las cuadras
  marcadas que no se llegaron a mandar quedan hasta que esa persona vuelve a entrar. El corte por inactividad de
  Supabase es solo del plan pago, por eso lo hace la app.
- **Encabezados.** `vercel.json` obliga a usar https y limita de dónde puede cargar cosas la página. Si se cambia el
  script de `index.html` hay que actualizar su hash ahí (una prueba avisa).
- **Ajustes de Supabase (una sola vez).** En **Authentication > Sign In / Providers**: apagar **Allow new users to sign
  up** (los usuarios los crea el encargado desde la app) y, en Email, poner 8 como largo mínimo de contraseña.

### Copia de seguridad de la base

El plan gratis de Supabase no hace copias. Una tarea de GitHub guarda todos los días la base completa en el repositorio
**privado** [`mi-territorio-copias`](https://github.com/ralphjacoby1-web/mi-territorio-copias), la restaura en una base
descartable para saber que sirve y la conserva 90 días. Los pasos para configurarla y para restaurar están en su README.
Este repositorio es público: acá no va nunca una copia de la base ni un archivo con datos de los hermanos.

La copia trae también los territorios y sus tipos, así que **Exportar territorios** queda para guardar una a mano antes
de una tanda grande de correcciones.

### Probar los permisos

Las migraciones, las pruebas de la matriz de permisos y las pruebas de la carga de territorios corren solas en GitHub en cada PR que toca
`supabase/`. Para correrlas en tu compu hace falta un Postgres con PostGIS:

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5432/prueba scripts/probar-db.sh
```

## Estado

Fases 2 y 3: el login está conectado a Supabase (con nombre de usuario), la sesión queda guardada
y sigue andando sin internet, y cada rol ve su menú. Todas las pantallas del menú están hechas.
El inicio es el mapa a pantalla completa y cada pantalla se abre como una ventana encima (en la compu se arrastra
desde el título). El menú flota abajo en el celular y al costado en la compu; se expande para ver los nombres, quién
entró y **Cerrar sesión**. Los colores de los dos modos se cambian en `src/index.css`.
Si faltan las variables de Supabase, la app muestra una pantalla que explica qué configurar.
El **Mapa de territorios** ya anda: muestra los territorios de la congregación sobre un fondo propio de Pinamar,
con su número, y se puede buscar uno por número.

El fondo (calles, mar, playa y bosques) se dibuja en la app con `public/datos/base-pinamar.json`, que sale de
OpenStreetMap vía Overture Maps. No pide imágenes a ningún servidor. Las calles nuevas aparecen recién al volver a
generar ese archivo. Los límites para alejar y arrastrar están en `src/mapa/crear.ts`.

Pruebas: `pnpm test` (usa un Supabase simulado, no hace falta uno de verdad).
