import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { cerrarSalida, reabrirSalida } from '../historial/historial'
import { contornos } from '../mapa/contorno'
import { horaSinCero, hoyLocal, textoDeError, type Salida } from '../salidas/salidas'
import { cuantasManzanas, type NoVisitar } from './avance'
import type { TerritorioEnSalida } from './useAvance'

const NUMEROS = ['Cero', 'Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve', 'Diez']
const [ANCHO, ALTO] = [320, 190]

/** El final de la salida: qué se hizo, qué quedó a medias, y guardarlo en el historial. */
export function Cierre({
  salida,
  territorios,
  noVisitar,
  sinMandar,
  sinInternet,
  volverA,
  onCambio,
}: {
  salida: Salida
  territorios: TerritorioEnSalida[]
  noVisitar: NoVisitar[]
  /** Marcas que todavía no llegaron: con la salida cerrada ya no se aceptan. */
  sinMandar: number
  sinInternet: boolean
  volverA: string
  onCambio: () => Promise<void>
}) {
  const auth = useAuth()
  const marco = territorios.some((t) => t.hechas.size > 0)
  // Si usaron el mapa, los que no tienen nada pintado no se hicieron. Si no lo usaron, no se sabe: se dan por hechos.
  const [noTrabajados, setNoTrabajados] = useState<number[]>(() => (marco ? territorios.filter((t) => t.hechas.size === 0).map((t) => t.territorio.id) : []))
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  async function hacer(accion: () => Promise<void>) {
    setError('')
    setGuardando(true)
    try {
      await accion()
      await onCambio()
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setGuardando(false)
    }
  }

  const filas = territorios.map((t) => {
    const { id, numero } = t.territorio
    const seHizo = salida.cerrada ? salida.territorios.find((x) => x.id === id)?.trabajado !== false : !noTrabajados.includes(id)
    const completo = t.total > 0 && t.hechas.size === t.total
    const estado = !seHizo ? 'No se hizo' : completo ? 'Completo' : t.hechas.size > 0 ? 'A medias' : 'Se hizo'
    return { id, numero, limite: t.territorio.limite, seHizo, estado }
  })
  const terminados = filas.filter((f) => f.estado === 'Completo' || f.estado === 'Se hizo').length
  const aMedias = filas.filter((f) => f.estado === 'A medias')
  const { hechas } = cuantasManzanas(territorios)
  const nuevas = noVisitar.filter((n) => n.fecha === salida.fecha).length
  const dibujos = contornos(
    filas.map((f) => f.limite),
    ANCHO,
    ALTO,
  )

  const titulo =
    !marco && !salida.cerrada
      ? '¿Qué territorios hicieron?'
      : terminados > 0
        ? `${NUMEROS[terminados] ?? terminados} menos en el mapa`
        : aMedias.length > 0
          ? aMedias.length === 1 ? 'Quedó a medias' : 'Quedaron a medias'
          : 'No se hizo ninguno'
  const guardado = 'Lo que falta queda guardado para la próxima vez.'
  const detalle = !marco
    ? 'No se marcó ninguna manzana en el mapa. Tocá los que no hicieron.'
    : hechas === 0
      ? guardado
      : `Hicieron ${hechas} ${hechas === 1 ? 'manzana' : 'manzanas'}${salida.fecha === hoyLocal() ? ` desde las ${horaSinCero(salida.hora)}` : ''}.${aMedias.length > 0 ? ` ${guardado}` : ''}`

  return (
    <section
      aria-label="Cierre de la salida"
      className="contraste cierre absolute inset-0 z-[950] flex flex-col overflow-y-auto overscroll-contain px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] compu:inset-auto compu:top-4 compu:right-4 compu:max-h-[calc(100dvh-32px)] compu:w-[400px] compu:rounded-[2.75rem]"
    >
      <svg viewBox={`-8 -8 ${ANCHO + 16} ${ALTO + 16}`} role="img" aria-label={`Territorios de la salida: ${filas.map((f) => `${f.numero}, ${f.estado.toLowerCase()}`).join('; ')}`} className="mx-auto my-4 max-h-[30dvh] min-h-32 w-full max-w-md shrink">
        <defs>
          <linearGradient id="hecho" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#b9bcc8" />
          </linearGradient>
        </defs>
        {filas.map((f, i) => (
          <path
            key={f.id}
            d={dibujos[i]}
            fill={f.estado === 'Completo' || f.estado === 'Se hizo' ? 'url(#hecho)' : '#ffffff'}
            fillOpacity={f.estado === 'A medias' ? 0.35 : f.seHizo ? 1 : 0.08}
            stroke={f.seHizo ? '#15161a' : 'rgb(255 255 255 / 0.4)'}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      <div className="px-3">
        <h2 className="text-[3.25rem] leading-none font-medium tracking-[-0.045em] text-balance">{titulo}</h2>
        {salida.cerrada ? (
          <p role="status" className="mt-4 text-lg leading-snug text-suave">
            La salida está cerrada y quedó en el historial.
          </p>
        ) : (
          detalle && <p className="mt-4 text-lg leading-snug text-suave">{detalle}</p>
        )}
      </div>

      <div className="mt-auto pt-6">
        <ul aria-label="Territorios" className="flex flex-col gap-2">
          {filas.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                aria-pressed={f.seHizo}
                aria-label={`Territorio ${f.numero}: ${f.estado}`}
                disabled={salida.cerrada || guardando}
                onClick={() => setNoTrabajados((ns) => (f.seHizo ? [...ns, f.id] : ns.filter((x) => x !== f.id)))}
                className="flex min-h-[52px] w-full items-center gap-3 rounded-full bg-relieve px-5 text-left text-lg outline-none enabled:hover:opacity-85 focus-visible:ring-2 focus-visible:ring-(--yo)"
              >
                <span className={`font-titulo text-2xl font-medium ${f.seHizo ? '' : 'text-suave line-through'}`}>{f.numero}</span>
                <span className="flex-1 text-right text-suave">{f.estado}</span>
                <span aria-hidden="true" className={`flex size-7 shrink-0 items-center justify-center rounded-full ${f.seHizo ? 'bg-primario text-sobre-primario' : 'border-2 border-control'}`}>
                  {f.seHizo && (
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {nuevas > 0 && <p className="mt-3 px-3 text-lg text-suave">{nuevas === 1 ? 'Agregaron 1 dirección para no visitar.' : `Agregaron ${nuevas} direcciones para no visitar.`}</p>}
        {!salida.cerrada && filas.every((f) => !f.seHizo) && <p className="mt-3 px-3 text-lg text-suave">No se trabajó ninguno: esta salida no va a quedar en el historial.</p>}
        {!salida.cerrada && sinMandar > 0 && (
          <p role="status" className="mt-3 px-3 text-lg">
            {sinInternet ? 'Todavía hay marcas sin mandar. Cuando vuelva internet vas a poder cerrarla.' : 'Guardando lo que marcaste…'}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-3 px-3 text-lg text-red-300">
            {error}
          </p>
        )}
        {salida.cerrada ? (
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={guardando} onClick={() => void hacer(() => reabrirSalida(auth.client, salida.id))} className="h-[68px] rounded-full bg-relieve px-6 text-lg font-medium disabled:opacity-40">
                Reabrir
              </button>
              <Link to={volverA} className="pildora flex h-[68px] flex-1 items-center justify-center rounded-full text-xl font-medium">
                Listo
              </Link>
            </div>
        ) : (
          <div className="mt-3 flex gap-2">
            <Link to="?" replace className="flex h-[68px] items-center rounded-full bg-relieve px-6 text-lg font-medium">
              Volver
            </Link>
            <button type="button" disabled={guardando || sinMandar > 0} onClick={() => void hacer(() => cerrarSalida(auth.client, salida.id, noTrabajados))} className="pildora h-[68px] flex-1 rounded-full text-xl font-medium disabled:opacity-40">
              {guardando ? 'Guardando…' : 'Cerrar la salida'}
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
