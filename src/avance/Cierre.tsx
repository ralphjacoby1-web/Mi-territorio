import { useEffect, useState, type Ref } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { cerrarSalida, reabrirSalida } from '../historial/historial'
import { Icono } from '../Iconos'
import { Lista, Mensaje, RenglonCasilla } from '../Piezas'
import { boton, botonGrande } from '../salidas/estilos'
import { HOJA } from './hoja'
import { horaSinCero, hoyLocal, textoDeError, type Salida } from '../salidas/salidas'
import { cuantasManzanas, type NoVisitar } from './avance'
import type { TerritorioEnSalida } from './useAvance'

const NUMEROS = ['Cero', 'Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve', 'Diez']

/** El final de la salida: qué se hizo, qué quedó a medias, y guardarlo en el historial. */
export function Cierre({
  salida,
  territorios,
  noVisitar,
  sinMandar,
  sinInternet,
  volverA,
  hoja,
  onEnteros,
  onCambio,
}: {
  salida: Salida
  territorios: TerritorioEnSalida[]
  noVisitar: NoVisitar[]
  /** Marcas que todavía no llegaron: con la salida cerrada ya no se aceptan. */
  sinMandar: number
  sinInternet: boolean
  volverA: string
  hoja: Ref<HTMLElement>
  /** Los que se dan por hechos sin haber marcado sus manzanas: el mapa los pinta enteros. */
  onEnteros: (ids: number[]) => void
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
    return { id, numero, seHizo, estado }
  })
  const terminados = filas.filter((f) => f.estado === 'Completo' || f.estado === 'Se hizo').length
  const aMedias = filas.filter((f) => f.estado === 'A medias')
  const { hechas } = cuantasManzanas(territorios)
  const nuevas = noVisitar.filter((n) => n.fecha === salida.fecha).length
  const enteros = filas.filter((f) => f.estado === 'Se hizo').map((f) => f.id).join()
  useEffect(() => {
    onEnteros(enteros ? enteros.split(',').map(Number) : [])
    return () => onEnteros([])
  }, [enteros, onEnteros])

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
    <section ref={hoja} aria-label="Cierre de la salida" className={`${HOJA} max-h-[68dvh]`}>
      <header className="flex shrink-0 items-start gap-3 pt-2 pr-4 pb-1 pl-5 compu:pt-5 compu:pr-[18px] compu:pl-[22px]">
        <h2 className="min-w-0 flex-1 titulo-pantalla text-balance">{titulo}</h2>
        <Link to={salida.cerrada ? volverA : '?'} replace={!salida.cerrada} aria-label={salida.cerrada ? 'Volver a las salidas' : 'Seguir marcando'} title="Cerrar" className="redondo-gris">
          <Icono de="cruz" className="size-[21px]" grosor={2.6} />
        </Link>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto overscroll-contain px-3.5 pb-3.5 compu:px-[18px] compu:pb-[18px]">
        {salida.cerrada ? (
          <p role="status" className="px-1.5 text-lg text-suave">
            La salida está cerrada y quedó en el historial.
          </p>
        ) : (
          detalle && <p className="px-1.5 text-lg text-suave">{detalle}</p>
        )}
        <Lista aria-label="Territorios">
          {filas.map((f) => (
            <RenglonCasilla
              key={f.id}
              elegido={f.seHizo}
              titulo={`Territorio ${f.numero}`}
              detalle={f.estado}
              aria-label={`Territorio ${f.numero}: ${f.estado}`}
              disabled={salida.cerrada || guardando}
              onClick={() => setNoTrabajados((ns) => (f.seHizo ? [...ns, f.id] : ns.filter((x) => x !== f.id)))}
            />
          ))}
        </Lista>
        {nuevas > 0 && <p className="px-1.5 text-base text-suave">{nuevas === 1 ? 'Agregaron 1 dirección para no visitar.' : `Agregaron ${nuevas} direcciones para no visitar.`}</p>}
        {!salida.cerrada && filas.every((f) => !f.seHizo) && <p className="px-1.5 text-base text-suave">No se trabajó ninguno: esta salida no va a quedar en el historial.</p>}
        {!salida.cerrada && sinMandar > 0 && (
          <p role="status" className="px-1.5 text-base">
            {sinInternet ? 'Todavía hay marcas sin mandar. Cuando vuelva internet vas a poder cerrarla.' : 'Guardando lo que marcaste…'}
          </p>
        )}
        {error && (
          <Mensaje ok={false} className="">
            {error}
          </Mensaje>
        )}
      </div>
      <div className="flex shrink-0 gap-2 px-3.5 pb-3.5 compu:px-[18px] compu:pb-[18px]">
        {salida.cerrada ? (
          <>
            <button type="button" disabled={guardando} onClick={() => void hacer(() => reabrirSalida(auth.client, salida.id))} className={`${boton} min-h-14!`}>
              Reabrir
            </button>
            <Link to={volverA} className={`${botonGrande} flex-1`}>
              Listo
            </Link>
          </>
        ) : (
          <>
            <Link to="?" replace className={`${boton} min-h-14!`}>
              Volver
            </Link>
            <button type="button" disabled={guardando || sinMandar > 0} onClick={() => void hacer(() => cerrarSalida(auth.client, salida.id, noTrabajados))} className={`${botonGrande} flex-1`}>
              {guardando ? 'Guardando…' : 'Cerrar la salida'}
            </button>
          </>
        )}
      </div>
    </section>
  )
}
