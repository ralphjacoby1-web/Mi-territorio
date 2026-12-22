import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/auth-context'
import { cargarRed, manzanasDeTerritorio, type Manzana, type RedCalles } from '../calles/manzanas'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { cargarSalidas, textoDeError } from '../salidas/salidas'
import {
  aplicarMarcas,
  cargarAvance,
  cargarNoVisitar,
  clavesDe,
  enviarMarca,
  esRechazo,
  faltaron,
  guardarMarcas,
  guardarParaSinInternet,
  leerGuardado,
  leerMarcas,
  type Guardado,
  type Marca,
} from './avance'

/** Un territorio de la salida, con sus manzanas y cómo va. */
export type TerritorioEnSalida = {
  territorio: Territorio
  manzanas: Manzana[]
  total: number
  hechas: Set<string>
  /** Lo que quedó sin hacer la vez anterior. */
  faltaron: { fecha: string; cuadras: Set<string> } | null
}

/** Cada cuánto se reintenta mandar lo que quedó sin mandar. */
const REINTENTO = 20_000

/**
 * El avance de una salida. Las marcas se ven enseguida y se mandan en orden; si no hay internet
 * quedan guardadas en el celular y se mandan solas cuando vuelve.
 */
export function useAvance(salidaId: number, fecha: string) {
  const auth = useAuth()
  const { client } = auth
  const usuarioId = auth.estado === 'con-sesion' ? auth.perfil.id : ''
  const [datos, setDatos] = useState<Guardado | null>(null)
  /** Los demás territorios, para ubicarse. Sin internet no están. */
  const [vecinos, setVecinos] = useState<Territorio[]>([])
  const [red, setRed] = useState<RedCalles | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'no-existe' | 'error'>('cargando')
  const [sinInternet, setSinInternet] = useState(false)
  const [marcas, setMarcas] = useState<Marca[]>(() => leerMarcas(usuarioId, salidaId))
  const [error, setError] = useState('')
  const cola = useRef(marcas)
  const enviando = useRef(false)

  const ponerCola = useCallback(
    (nueva: Marca[]) => {
      cola.current = nueva
      guardarMarcas(usuarioId, salidaId, nueva)
      setMarcas(nueva)
    },
    [usuarioId, salidaId],
  )

  const cargar = useCallback(async () => {
    const [salida] = (await cargarSalidas(client, { desde: fecha, hasta: fecha })).filter((s) => s.id === salidaId)
    if (!salida) return { datos: null, vecinos: [] }
    const ids = salida.territorios.map((t) => t.id)
    const [todos, avance, noVisitar] = await Promise.all([cargarTerritorios(client), cargarAvance(client, salidaId), cargarNoVisitar(client, ids)])
    const nuevo: Guardado = { salida, territorios: todos.filter((t) => ids.includes(t.id)), avance, noVisitar }
    guardarParaSinInternet(usuarioId, nuevo)
    return { datos: nuevo, vecinos: todos.filter((t) => !ids.includes(t.id)) }
  }, [client, fecha, salidaId, usuarioId])

  /** Manda lo pendiente, de a una marca y en orden. */
  const enviar = useCallback(async () => {
    if (enviando.current) return
    enviando.current = true
    try {
      while (cola.current.length > 0) {
        const marca = cola.current[0]
        try {
          await enviarMarca(client, salidaId, marca)
          setSinInternet(false)
        } catch (err) {
          if (!esRechazo(err)) {
            setSinInternet(true)
            return
          }
          // Lo que sigue en la cola se intenta igual; el mensaje dice por qué se rechazó.
          setError(textoDeError(err))
          ponerCola(cola.current.slice(1))
          continue
        }
        // Pasa a estar guardada: se suma a los datos y sale de la cola.
        setDatos((d) => {
          if (!d) return d
          const hechas = aplicarMarcas(Object.fromEntries(d.avance.map((a) => [a.territorio_id, a.hechas])), [marca])
          const nuevo = { ...d, avance: d.avance.map((a) => ({ ...a, hechas: hechas[a.territorio_id] ?? [] })) }
          guardarParaSinInternet(usuarioId, nuevo)
          return nuevo
        })
        ponerCola(cola.current.slice(1))
      }
    } finally {
      enviando.current = false
    }
  }, [client, ponerCola, salidaId, usuarioId])

  useEffect(() => {
    let vigente = true
    Promise.all([cargar(), cargarRed()])
      .then(([{ datos: nuevo, vecinos: otros }, calles]) => {
        if (!vigente) return
        setRed(calles)
        setVecinos(otros)
        setDatos(nuevo)
        setEstado(nuevo ? 'listo' : 'no-existe')
        void enviar()
      })
      .catch(async () => {
        const guardado = leerGuardado(usuarioId, salidaId)
        const calles = guardado && (await cargarRed().catch(() => null))
        if (!vigente) return
        if (!guardado || !calles) return setEstado('error')
        setRed(calles)
        setDatos(guardado)
        setSinInternet(true)
        setEstado('listo')
      })
    const reintentar = () => void enviar()
    window.addEventListener('online', reintentar)
    const reloj = setInterval(reintentar, REINTENTO)
    return () => {
      vigente = false
      window.removeEventListener('online', reintentar)
      clearInterval(reloj)
    }
  }, [cargar, enviar, salidaId, usuarioId])

  const territoriosDatos = datos?.territorios
  const manzanas = useMemo(
    () => new Map(red && territoriosDatos ? territoriosDatos.map((t) => [t.id, manzanasDeTerritorio(t.limite, red)]) : []),
    [red, territoriosDatos],
  )

  const territorios = useMemo((): TerritorioEnSalida[] => {
    if (!datos) return []
    const hechas = aplicarMarcas(Object.fromEntries(datos.avance.map((a) => [a.territorio_id, a.hechas])), marcas)
    return datos.territorios.map((territorio) => {
      const suyas = manzanas.get(territorio.id) ?? []
      const claves = clavesDe(suyas)
      const marcadas = new Set(hechas[territorio.id])
      const falta = faltaron(claves, datos.avance.find((a) => a.territorio_id === territorio.id)?.anteriores ?? [])
      return {
        territorio,
        manzanas: suyas,
        total: claves.length,
        hechas: new Set(claves.filter((c) => marcadas.has(c))),
        faltaron: falta && { fecha: falta.fecha, cuadras: new Set(falta.cuadras) },
      }
    })
  }, [datos, manzanas, marcas])

  const marcar = useCallback(
    (nuevas: Marca[]) => {
      setError('')
      ponerCola([...cola.current, ...nuevas])
      void enviar()
    },
    [enviar, ponerCola],
  )

  const recargar = useCallback(async () => {
    const { datos: nuevo } = await cargar()
    if (nuevo) setDatos(nuevo)
  }, [cargar])

  return {
    estado,
    salida: datos?.salida ?? null,
    noVisitar: datos?.noVisitar ?? [],
    red,
    territorios,
    vecinos,
    marcar,
    recargar,
    /** Cuántas marcas faltan mandar. */
    sinMandar: marcas.length,
    sinInternet,
    error,
  }
}
