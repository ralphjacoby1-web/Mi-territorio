import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import type { Territorio } from '../mapa/territorios'
import { MapaSalida } from './MapaSalida'
import {
  diasEntre,
  devolverPersonal,
  entregarPersonal,
  hoyLocal,
  textoDeError,
  type TerritorioPersonal,
} from './salidas'
import { boton, botonPrincipal, campo, etiqueta, tarjeta } from './estilos'

type Props = {
  territorios: Territorio[]
  personales: TerritorioPersonal[]
  /** Nombres para completar más rápido: los conductores. Se puede escribir cualquier otro. */
  sugeridos: string[]
  onCambio: () => Promise<void>
}

/** Territorios personales, con el nombre de quien los tiene: entregar, ver quién los tiene y marcar la devolución. */
export function TerritoriosPersonales({ territorios, personales, sugeridos, onCambio }: Props) {
  const auth = useAuth()
  const [numero, setNumero] = useState('')
  const [nombre, setNombre] = useState('')
  const [fecha, setFecha] = useState(hoyLocal())
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [devolviendo, setDevolviendo] = useState<number | null>(null)

  const abiertos = personales.filter((p) => !p.fecha_devolucion)
  const hoy = hoyLocal()
  const nombres = [...new Set([...sugeridos, ...abiertos.map((p) => p.publicador)])].sort((a, b) => a.localeCompare(b))

  async function entregar(e: FormEvent) {
    e.preventDefault()
    const n = Number(numero)
    if (!territorios.some((t) => t.numero === n)) return setMensaje({ ok: false, texto: 'Elegí el territorio: tocalo en el mapa o escribí el número.' })
    if (!nombre.trim()) return setMensaje({ ok: false, texto: 'Escribí el nombre de quien lo recibe.' })
    setOcupado(true)
    try {
      await entregarPersonal(auth.client, n, nombre, fecha)
      await onCambio()
      setMensaje({ ok: true, texto: `Se entregó el territorio ${n} a ${nombre.trim()}.` })
      setNumero('')
      setNombre('')
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    } finally {
      setOcupado(false)
    }
  }

  async function devolver(n: number) {
    setOcupado(true)
    try {
      await devolverPersonal(auth.client, n, hoyLocal())
      await onCambio()
      setMensaje({ ok: true, texto: `El territorio ${n} quedó devuelto.` })
      setDevolviendo(null)
    } catch (err) {
      setMensaje({ ok: false, texto: textoDeError(err) })
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
      <div className="flex flex-col gap-5">
        <form onSubmit={entregar} aria-label="Entregar un territorio personal" className={`${tarjeta} flex flex-col gap-3`}>
          <h2 className="font-titulo text-2xl leading-tight font-medium tracking-tight">Entregar un territorio</h2>
          <label className={etiqueta}>
            Territorio
            <input
              inputMode="numeric"
              placeholder="Tocalo en el mapa o escribí el número"
              value={numero}
              onChange={(e) => setNumero(e.target.value)}
              className={campo}
            />
          </label>
          <label className={etiqueta}>
            A nombre de
            <input
              list="nombres-personales"
              autoComplete="off"
              maxLength={120}
              placeholder="Nombre y apellido"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={campo}
            />
          </label>
          <datalist id="nombres-personales">
            {nombres.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <label className={etiqueta}>
            Fecha de entrega
            <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
          </label>
          <button type="submit" disabled={ocupado} className={botonPrincipal}>
            Entregar
          </button>
          {mensaje && (
            <p role={mensaje.ok ? 'status' : 'alert'} className={`text-lg ${mensaje.ok ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
              {mensaje.texto}
            </p>
          )}
        </form>

        <section aria-label="Territorios entregados">
          <h2 className="mb-2 font-titulo text-2xl leading-tight font-medium tracking-tight">Entregados ahora</h2>
          {abiertos.length === 0 ? (
            <p className="text-lg">No hay territorios entregados en forma personal.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {abiertos.map((p) => {
                const dias = diasEntre(p.fecha_entrega, hoy)
                return (
                  <li key={p.territorio_id} className={tarjeta}>
                    <p className="font-titulo text-2xl leading-tight font-medium tracking-tight">
                      Territorio {p.numero} · {p.publicador}
                    </p>
                    <p className="text-lg text-suave">
                      Desde el {fechaCorta(p.fecha_entrega)} ({dias <= 0 ? 'hoy' : dias === 1 ? 'hace 1 día' : `hace ${dias} días`})
                    </p>
                    {devolviendo === p.numero ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" disabled={ocupado} onClick={() => void devolver(p.numero)} className={botonPrincipal}>
                          Sí, lo devolvió hoy
                        </button>
                        <button type="button" onClick={() => setDevolviendo(null)} className={boton}>
                          No
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setDevolviendo(p.numero)} className={`${boton} mt-2`}>
                        Marcar devuelto
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
      <div className="lg:sticky lg:top-4 lg:self-start">
        <p className="mb-2 text-lg font-medium">Tocá un territorio para elegirlo. Los rojos ya son de alguien.</p>
        <MapaSalida
          territorios={territorios}
          seleccionados={Number(numero) ? [Number(numero)] : []}
          personales={abiertos}
          onTocarTerritorio={(n) => setNumero(String(n))}
        />
      </div>
    </div>
  )
}

function fechaCorta(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' })
}
