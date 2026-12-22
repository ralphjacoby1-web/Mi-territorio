import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Lugar } from './salidas'

/** Dónde está el celular, con su margen de error en metros. */
export type Posicion = { lat: number; lng: number; precision: number }

export type Ubicacion = {
  estado: 'apagada' | 'buscando' | 'activa'
  posicion: Posicion | null
  error: string
  activar: () => void
  apagar: () => void
}

const SIN_PERMISO = 'La app no tiene permiso para ver tu ubicación. Activalo en los permisos del navegador para esta página y probá de nuevo.'
const SIN_SENAL = 'Todavía no se encuentra tu ubicación. Fijate que el GPS esté prendido; al aire libre anda mejor.'

export const UBICACION_APAGADA: Ubicacion = { estado: 'apagada', posicion: null, error: '', activar: () => {}, apagar: () => {} }

/**
 * Sigue la ubicación del celular mientras la app está abierta. No se guarda ni se manda a ningún lado.
 * El permiso se pide recién al activarla.
 */
export function useUbicacion(): Ubicacion {
  const [estado, setEstado] = useState<Ubicacion['estado']>('apagada')
  const [posicion, setPosicion] = useState<Posicion | null>(null)
  const [error, setError] = useState('')
  const seguimiento = useRef<number | null>(null)

  const frenar = useCallback(() => {
    if (seguimiento.current != null) navigator.geolocation.clearWatch(seguimiento.current)
    seguimiento.current = null
  }, [])

  const apagar = useCallback(() => {
    frenar()
    setEstado('apagada')
    setPosicion(null)
    setError('')
  }, [frenar])

  const activar = useCallback(() => {
    if (seguimiento.current != null) return
    if (!('geolocation' in navigator)) {
      setError('Este navegador no puede mostrar tu ubicación.')
      return
    }
    setError('')
    setEstado('buscando')
    seguimiento.current = navigator.geolocation.watchPosition(
      ({ coords }) => {
        setPosicion({ lat: coords.latitude, lng: coords.longitude, precision: coords.accuracy })
        setEstado('activa')
        setError('')
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          apagar()
          setError(SIN_PERMISO)
        } else {
          // El navegador sigue buscando: si aparece la señal, el aviso se va solo.
          setError(SIN_SENAL)
        }
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    )
  }, [apagar])

  useEffect(() => frenar, [frenar])

  return useMemo(() => ({ estado, posicion, error, activar, apagar }), [estado, posicion, error, activar, apagar])
}

/** Si ya había dado permiso, la activa. Devuelve cómo arrepentirse. */
export function arrancarSiHayPermiso(activar: () => void): () => void {
  let vigente = true
  navigator.permissions
    ?.query({ name: 'geolocation' })
    .then((p) => {
      if (vigente && p.state === 'granted') activar()
    })
    .catch(() => {})
  return () => {
    vigente = false
  }
}

/** Abre Google Maps con el recorrido hasta el lugar, desde donde esté el celular. Null si el lugar no tiene punto. */
export function enlaceComoLlegar(lugar: Pick<Lugar, 'lat' | 'lng'> | null): string | null {
  if (lugar?.lat == null || lugar.lng == null) return null
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: `${lugar.lat},${lugar.lng}` })}`
}

/** Metros en línea recta entre dos puntos. */
export function distanciaEnMetros(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

/** "80 m", "350 m", "1,2 km". */
export function textoDistancia(metros: number): string {
  const redondeado = Math.round(metros / 10) * 10
  if (redondeado < 1000) return `${redondeado} m`
  return `${(metros / 1000).toLocaleString('es-AR', { maximumFractionDigits: metros < 10_000 ? 1 : 0 })} km`
}
