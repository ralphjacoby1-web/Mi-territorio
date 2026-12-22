import { createContext, useContext, useEffect, useRef } from 'react'
import type { Lugar } from '../salidas/salidas'
import { arrancarSiHayPermiso, UBICACION_APAGADA, type Ubicacion } from '../salidas/ubicacion'

/** Lo que una ventana muestra en el mapa que tiene atrás. */
export type Resaltado = {
  /** Los territorios de lo que se está mirando: en azul. */
  elegidos: number[]
  /** Los del resto de la lista: en celeste. */
  otros?: number[]
  lugar?: Lugar | null
  /** Tocar un territorio en el mapa. Sin esto, el mapa es solo para mirar. */
  onTocar?: (numero: number) => void
}

/** Lo que comparten el mapa de fondo y las ventanas. */
export const ContextoMapa = createContext<{ resaltado: Resaltado | null; resaltar: (r: Resaltado | null) => void; ubicacion: Ubicacion }>({
  resaltado: null,
  resaltar: () => {},
  ubicacion: UBICACION_APAGADA,
})

/** Muestra algo en el mapa de atrás mientras la ventana está abierta. */
export function useResaltar(r: Resaltado | null) {
  const { resaltar } = useContext(ContextoMapa)
  const ultimo = useRef(r)
  useEffect(() => {
    ultimo.current = r
  })
  const clave = r && JSON.stringify([r.elegidos, r.otros, r.lugar?.lat, r.lugar?.lng, !!r.onTocar])
  useEffect(() => {
    const actual = ultimo.current
    resaltar(actual && { ...actual, onTocar: actual.onTocar && ((n) => ultimo.current?.onTocar?.(n)) })
  }, [clave, resaltar])
  useEffect(() => () => resaltar(null), [resaltar])
}

/** Dónde está la persona: la misma en todas las pantallas. Con sola, si ya había dado permiso arranca sin tocar nada. */
export function useMiUbicacion(sola = false): Ubicacion {
  const { ubicacion } = useContext(ContextoMapa)
  const { activar } = ubicacion
  useEffect(() => (sola ? arrancarSiHayPermiso(activar) : undefined), [sola, activar])
  return ubicacion
}
