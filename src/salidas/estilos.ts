/** Clases que comparten las pantallas. Los colores están en index.css. */
export const campo = 'w-full min-w-0 rounded-full border border-control bg-tarjeta px-4 py-2 text-lg'
export const etiqueta = 'flex flex-col gap-1 text-lg font-medium'
export const boton =
  'min-h-11 rounded-full border border-control bg-tarjeta px-4 py-2 text-base font-medium hover:bg-relieve disabled:opacity-40'
export const botonActivo =
  'min-h-11 rounded-full border border-primario bg-relieve px-4 py-2 text-base font-medium ring-1 ring-primario disabled:opacity-40'
export const botonPrincipal =
  'min-h-11 rounded-full bg-primario px-5 py-2 text-base font-medium text-sobre-primario hover:opacity-90 disabled:opacity-40'
export const botonPeligro =
  'min-h-11 rounded-full bg-red-700 px-4 py-2 text-base font-medium text-white disabled:opacity-40'
export const tarjeta = 'rounded-3xl border border-borde bg-tarjeta p-5'

/** Pestañas en fila: la elegida va en una píldora. */
export const pestanas = 'mb-5 flex flex-wrap gap-1'
export const clasePestana = (elegida: boolean) =>
  `min-h-11 rounded-full px-5 py-2 text-lg font-medium ${elegida ? 'bg-tarjeta shadow-sm' : 'text-suave hover:text-texto'}`
