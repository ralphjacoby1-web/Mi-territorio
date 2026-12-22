/** Clases que comparten las pantallas. Los colores están en index.css. */
export const campo = 'w-full min-w-0 rounded-full border border-control bg-tarjeta px-5 py-2.5 text-lg'
export const etiqueta = 'flex flex-col gap-1.5 text-lg font-medium'
export const boton =
  'min-h-12 rounded-full border border-control/50 bg-tarjeta px-5 py-2 text-base font-medium hover:bg-relieve disabled:opacity-40'
export const botonActivo =
  'min-h-12 rounded-full border border-primario bg-relieve px-5 py-2 text-base font-medium ring-1 ring-primario disabled:opacity-40'
export const botonPrincipal = 'pildora min-h-12 rounded-full px-6 py-2 text-base font-medium hover:opacity-90 disabled:opacity-40'
export const botonPeligro = 'min-h-12 rounded-full bg-(--personal) px-5 py-2 text-base font-medium text-white disabled:opacity-40'
export const tarjeta = 'rounded-[1.875rem] bg-tarjeta p-5 sm:p-6'

/** Pestañas en fila: la elegida va en una píldora. */
export const pestanas = 'mb-5 flex flex-wrap gap-1'
export const clasePestana = (elegida: boolean) =>
  `min-h-12 rounded-full px-6 py-2 text-lg font-medium ${elegida ? 'pildora' : 'text-suave hover:text-texto'}`
