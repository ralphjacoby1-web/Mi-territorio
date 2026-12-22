import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import { useCompu } from '../compu'
import { useResaltar } from '../mapa/contexto'
import type { Territorio } from '../mapa/territorios'
import { Circulo, Lista, Mensaje } from '../Piezas'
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
  /** El territorio que ya viene elegido, desde su ficha. */
  inicial?: number | null
  onCambio: () => Promise<void>
}

/** Territorios personales, con el nombre de quien los tiene: entregar, ver quién los tiene y marcar la devolución. */
export function TerritoriosPersonales({ territorios, personales, sugeridos, inicial, onCambio }: Props) {
  const auth = useAuth()
  const [numero, setNumero] = useState(inicial ? String(inicial) : '')
  const compu = useCompu()
  const [nombre, setNombre] = useState('')
  const [fecha, setFecha] = useState(hoyLocal())
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [devolviendo, setDevolviendo] = useState<number | null>(null)

  const abiertos = personales.filter((p) => !p.fecha_devolucion)
  const hoy = hoyLocal()
  const nombres = [...new Set([...sugeridos, ...abiertos.map((p) => p.publicador)])].sort((a, b) => a.localeCompare(b))

  // En la compu se elige en el mapa de atrás.
  useResaltar(compu ? { elegidos: Number(numero) ? [Number(numero)] : [], onTocar: (n) => setNumero(String(n)) } : null)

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

  const elegido = Number(numero) || null
  const mapa = compu ? null : (
    <MapaSalida
      territorios={territorios}
      seleccionados={elegido ? [elegido] : []}
      personales={abiertos}
      onTocarTerritorio={(n) => setNumero(String(n))}
      className="h-[46dvh] min-h-[280px] w-full overflow-hidden rounded-3xl"
    />
  )

  return (
    <>
      <form onSubmit={entregar} aria-label="Entregar un territorio personal" className={`${tarjeta} flex flex-col gap-3.5`}>
        <div>
          <h2 className="titulo-parte">Entregar un territorio</h2>
          <p className="mt-0.5 text-base text-suave">Tocalo en el mapa o escribí el número. Los rojos ya son de alguien.</p>
        </div>
        {mapa}
        <div className="grid grid-cols-[7.5rem_1fr] gap-3">
          <label className={etiqueta}>
            Territorio
            <input inputMode="numeric" placeholder="Número" value={numero} onChange={(e) => setNumero(e.target.value)} className={campo} />
          </label>
          <label className={etiqueta}>
            Fecha de entrega
            <input type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} className={campo} />
          </label>
        </div>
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
        <button type="submit" disabled={ocupado} className={botonPrincipal}>
          Entregar
        </button>
        {mensaje && (
          <Mensaje ok={mensaje.ok} className="">
            {mensaje.texto}
          </Mensaje>
        )}
      </form>

      <section aria-label="Territorios entregados">
        <h2 className="mb-2 px-1 titulo-parte">Entregados ahora</h2>
        {abiertos.length === 0 ? (
          <p className="px-1 text-lg text-suave">No hay territorios entregados en forma personal.</p>
        ) : (
          <Lista>
            {abiertos.map((p) => {
              const dias = diasEntre(p.fecha_entrega, hoy)
              return (
                <li key={p.territorio_id} className="[--sangria:67px]">
                  <div className="renglon">
                    <Circulo color="rojo">{p.numero}</Circulo>
                    <span className="min-w-0 flex-1">
                      <span className="sr-only">Territorio {p.numero}, </span>
                      <span className="block text-[1.0625rem] leading-snug font-semibold break-words compu:text-base">{p.publicador}</span>
                      <span className="block text-base leading-snug text-suave">
                        Desde el {fechaCorta(p.fecha_entrega)}, {dias <= 0 ? 'hoy' : dias === 1 ? 'hace 1 día' : `hace ${dias} días`}
                      </span>
                    </span>
                    {devolviendo !== p.numero && (
                      <button
                        type="button"
                        aria-label={`Marcar devuelto el ${p.numero}`}
                        onClick={() => setDevolviendo(p.numero)}
                        className="min-h-11 rounded-[14px] px-3 text-base font-semibold text-enlace hover:bg-relieve"
                      >
                        Lo devolvió
                      </button>
                    )}
                  </div>
                  {devolviendo === p.numero && (
                    <div className="flex gap-2 px-4 pb-3.5">
                      <button type="button" disabled={ocupado} onClick={() => void devolver(p.numero)} className={`${botonPrincipal} flex-1`}>
                        Sí, lo devolvió hoy
                      </button>
                      <button type="button" onClick={() => setDevolviendo(null)} className={boton}>
                        No
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </Lista>
        )}
      </section>
    </>
  )
}

function fechaCorta(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric', year: 'numeric' })
}
