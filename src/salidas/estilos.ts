/** Clases que comparten las pantallas. Los colores están en index.css y las piezas armadas en Piezas.tsx. */
export const campo = 'min-h-12 w-full min-w-0 rounded-[14px] bg-relieve px-4 py-2 text-lg compu:min-h-11'
export const etiqueta = 'flex flex-col gap-1.5 text-base font-semibold'
const base = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-[17px] px-5 py-2 text-center text-lg font-semibold disabled:pointer-events-none disabled:opacity-40 compu:min-h-11 compu:rounded-[15px]'
export const boton = `${base} bg-relieve text-enlace hover:bg-(--relieve-fuerte) dark:text-white`
export const botonActivo = `${base} bg-primario text-sobre-primario`
export const botonPrincipal = `${base} bg-primario text-sobre-primario hover:brightness-110`
export const botonPeligro = `${base} bg-(--peligro-fondo) text-white hover:brightness-110`
/** El botón que cierra una pantalla: a todo el ancho. */
export const botonGrande = `${botonPrincipal} min-h-14! w-full rounded-[17px]!`
export const tarjeta = 'rounded-3xl bg-tarjeta p-4'
export const aviso = 'rounded-[17px] bg-(--aviso) px-4 py-2.5 text-base text-(--sobre-aviso)'

/** Pestañas: una franja gris con la elegida en blanco. */
export const grupoPestanas = 'flex max-w-full rounded-[14px] bg-relieve p-[3px]'
export const pestanas = `mb-4 ${grupoPestanas}`
export const clasePestana = (elegida: boolean) =>
  `min-h-[38px] min-w-0 flex-1 rounded-[11px] px-3 py-1 text-base leading-tight font-semibold ${elegida ? 'bg-(--segmento) shadow-[0_1px_4px_rgb(0_0_0/0.12)]' : 'hover:bg-(--relieve)'}`
