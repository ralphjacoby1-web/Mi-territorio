import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { PlazoTerritorio } from '../avisos/PlazoTerritorio'
import { Dialogo } from '../Dialogo'
import { HistorialTerritorio } from '../historial/HistorialTerritorio'
import type { Trabajo } from '../historial/historial'
import { useHistorial } from '../historial/useHistorial'
import { Icono } from '../Iconos'
import { Accion, Acciones, Dato, Datos, Lista, Mensaje, Renglon, RenglonAccion } from '../Piezas'
import { boton, botonPrincipal } from '../salidas/estilos'
import { devolverPersonal, diaEnFrase, horaSinCero, hoyLocal, llevaTerritorios, textoDeError, type TerritorioPersonal } from '../salidas/salidas'
import { distanciaEnMetros, enlaceComoLlegar, textoDistancia, type Posicion } from '../salidas/ubicacion'
import { diasDesde, type Territorio } from './territorios'
import { useDatosFicha } from './useDatosFicha'

/** Ficha que aparece al tocar un territorio: qué se puede hacer con él, cuándo se trabajó, dónde juntarse y el historial. */
export function FichaTerritorio({
  territorio,
  personal,
  yo,
  onCerrar,
  onPlazo,
  onEditar,
  onDevuelto,
}: {
  territorio: Territorio
  /** Quién lo tiene, si es un territorio personal. */
  personal?: TerritorioPersonal
  /** Dónde está la persona, si quiso mostrarse en el mapa. */
  yo: Posicion | null
  onCerrar: () => void
  /** El encargado cambió después de cuántos días avisa. */
  onPlazo: (dias: number) => void
  onEditar: () => void
  /** El encargado anotó que lo devolvieron. */
  onDevuelto: () => Promise<void> | void
}) {
  const auth = useAuth()
  const esEncargado = auth.estado === 'con-sesion' && auth.perfil.rol === 'encargado'
  const plazo = territorio.plazo_aviso_dias ?? 120
  const dias = territorio.ultima_vez ? diasDesde(territorio.ultima_vez) : null
  const { historial, error } = useHistorial(territorio.id)
  const { salida, manzanas, esquina } = useDatosFicha(territorio, !esEncargado)
  const [devolviendo, setDevolviendo] = useState(false)

  const encuentro = salida?.lugar?.lat != null ? salida.lugar : null
  const donde = encuentro ?? esquina
  const comoLlegar = donde && enlaceComoLlegar(donde)
  const metros = yo && donde?.lat != null && donde.lng != null ? distanciaEnMetros(yo, { lat: donde.lat, lng: donde.lng }) : null
  const veces = historial?.trabajos.filter((t) => t.fecha.startsWith(hoyLocal().slice(0, 4))).length
  const puedeMarcar = salida != null && llevaTerritorios(salida) && salida.fecha <= hoyLocal()

  return (
    <section
      aria-label={`Ficha del territorio ${territorio.numero}`}
      className="ficha vidrio sobre-vidrio manija absolute inset-x-2 bottom-2 z-[700] flex max-h-[56%] flex-col overflow-hidden rounded-[38px] pt-2 compu:inset-x-auto compu:top-4 compu:bottom-4 compu:left-[calc(var(--menu-costado)+16px)] compu:max-h-none compu:w-[388px] compu:rounded-[32px] compu:pt-0"
    >
      <header className="flex shrink-0 items-start gap-3 pt-2 pr-4 pb-3.5 pl-5 compu:pt-5 compu:pr-[18px] compu:pl-[22px]">
        <div className="min-w-0 flex-1">
          <h2 className="titulo-pantalla">Territorio {territorio.numero}</h2>
          <p className="mt-0.5 text-lg text-suave">
            {territorio.nombre && `${territorio.nombre}, `}
            {territorio.tipo ?? 'Sin tipo'}
            {salida && !personal && (
              <>
                , {esEncargado ? 'le' : 'te'} toca {diaEnFrase(salida.fecha)} {esEncargado && salida.conductor ? 'a ' : 'a las '}
                <Link to={esEncargado ? '/salidas' : '/mis-salidas'} className="text-enlace">
                  {esEncargado && salida.conductor ? salida.conductor : horaSinCero(salida.hora)}
                </Link>
              </>
            )}
          </p>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar la ficha" className="redondo-gris">
          <Icono de="cruz" className="size-[21px]" grosor={2.6} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--menu-abajo)+16px)] compu:px-[18px] compu:pb-[18px]">
        <Acciones>
          {personal && esEncargado && (
            <Accion icono="cerrar" principal onClick={() => setDevolviendo(true)} aria-label="Marcar como devuelto">
              Lo devolvió
            </Accion>
          )}
          {!personal && puedeMarcar && (
            <Accion icono="lapiz" principal to={`/salida/${salida.fecha}/${salida.id}`}>
              {esEncargado ? 'Manzanas' : 'Marcar'}
            </Accion>
          )}
          {!personal && esEncargado && !salida && (
            <Accion icono="salidas" principal to="/planilla">
              Asignar
            </Accion>
          )}
          {comoLlegar && (
            <Accion icono="flecha" principal={!esEncargado && !puedeMarcar} href={comoLlegar}>
              Cómo llegar
            </Accion>
          )}
          {salida && !personal && (
            <Accion icono="salidas" to={esEncargado ? '/salidas' : '/mis-salidas'}>
              Ver la salida
            </Accion>
          )}
          {esEncargado && (
            <Accion icono="lapiz" onClick={onEditar} aria-label={`Editar el territorio ${territorio.numero}`}>
              Editar
            </Accion>
          )}
        </Acciones>

        {personal ? (
          <div className="rounded-3xl bg-tarjeta p-4">
            <p className="text-[1.0625rem] font-semibold text-peligro">Lo tiene {personal.publicador}</p>
            <p className="mt-1 text-base text-suave">
              Es su territorio personal desde el {fechaLarga(personal.fecha_entrega)}. Hasta que lo devuelva no se puede usar en las salidas.
            </p>
          </div>
        ) : (
          <div className="px-1">
            <Datos>
              <Dato nombre="Última vez">{haceCuanto(dias)}</Dato>
              {metros != null ? (
                <Dato nombre="Distancia">{textoDistancia(metros)}</Dato>
              ) : (
                veces != null && <Dato nombre="Este año">{veces === 0 ? 'Ninguna' : veces === 1 ? '1 vez' : `${veces} veces`}</Dato>
              )}
              {manzanas != null && <Dato nombre="Manzanas">{manzanas}</Dato>}
            </Datos>
            {dias != null && dias > plazo && (
              <p className="mt-2.5 flex items-center gap-2 text-base">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-(--naranja)" />
                Pasó el plazo de {plazoEnTexto(plazo)}.
              </p>
            )}
          </div>
        )}

        {!personal && historial && <CuandoSeTrabajo trabajos={historial.trabajos} />}

        {donde && comoLlegar && (
          <div>
            <h3 className="mb-2 px-1 titulo-parte">Punto de encuentro</h3>
            <Lista>
              <Renglon
                icono="lugar"
                color="naranja"
                titulo={donde.nombre}
                detalle={encuentro ? `Se juntan ${diaEnFrase(salida!.fecha)} a las ${horaSinCero(salida!.hora)}` : 'El recomendado para este territorio'}
                href={comoLlegar}
              />
            </Lista>
          </div>
        )}

        <HistorialTerritorio historial={historial} error={error} />

        {esEncargado && !personal && territorio.id > 0 && (
          <Lista>
            <RenglonAccion icono="cuenta" to={`/salidas?ver=personales&territorio=${territorio.numero}`}>
              Darlo como territorio personal
            </RenglonAccion>
            <li className="px-4 py-2.5" style={{ '--sangria': '16px' } as CSSProperties}>
              <PlazoTerritorio territorioId={territorio.id} dias={plazo} onCambio={onPlazo} />
            </li>
          </Lista>
        )}
      </div>
      {devolviendo && personal && <Devolver personal={personal} onCerrar={() => setDevolviendo(false)} onDevuelto={onDevuelto} />}
    </section>
  )
}

/** Los doce meses de este año, con los que se trabajó pintados. */
function CuandoSeTrabajo({ trabajos }: { trabajos: Trabajo[] }) {
  const hoy = hoyLocal()
  const meses = new Set(trabajos.filter((t) => t.fecha.startsWith(hoy.slice(0, 4))).map((t) => Number(t.fecha.slice(5, 7)) - 1))
  return (
    <div className="rounded-3xl bg-tarjeta px-4 pt-3.5 pb-3">
      <h3 className="text-[1.0625rem] font-semibold compu:text-base">Cuándo se trabajó este año</h3>
      <ol aria-label="Meses en que se trabajó este año" className="mt-3 grid grid-cols-12 gap-[5px]">
        {Array.from('EFMAMJJASOND').map((letra, i) => {
          const futuro = i > Number(hoy.slice(5, 7)) - 1
          return (
            <li key={i} className="text-center text-xs font-medium text-suave">
              <span aria-hidden="true" className={`mb-1 block h-[34px] rounded-[9px] ${meses.has(i) ? 'bg-(--azul)' : futuro ? 'border border-borde' : 'bg-relieve'}`} />
              <span aria-hidden="true">{letra}</span>
              {meses.has(i) && <span className="sr-only">{new Date(2026, i, 1).toLocaleDateString('es-AR', { month: 'long' })}</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function Devolver({ personal, onCerrar, onDevuelto }: { personal: TerritorioPersonal; onCerrar: () => void; onDevuelto: () => Promise<void> | void }) {
  const { client } = useAuth()
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')

  async function devolver() {
    setOcupado(true)
    setError('')
    try {
      await devolverPersonal(client, personal.numero, hoyLocal())
      await onDevuelto()
      onCerrar()
    } catch (err) {
      setError(textoDeError(err))
      setOcupado(false)
    }
  }

  return (
    <Dialogo titulo={`¿${personal.publicador} devolvió el ${personal.numero}?`} confirmar ancho="chico" onCerrar={onCerrar}>
      <p className="mb-5 text-lg">Queda libre desde hoy y se puede volver a usar en las salidas. En el historial queda quién lo tuvo.</p>
      {error && <Mensaje ok={false}>{error}</Mensaje>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={ocupado} onClick={() => void devolver()} className={`${botonPrincipal} flex-1`}>
          Sí, lo devolvió hoy
        </button>
        <button type="button" disabled={ocupado} onClick={onCerrar} className={boton}>
          No
        </button>
      </div>
    </Dialogo>
  )
}

function fechaLarga(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
}

function haceCuanto(dias: number | null) {
  if (dias == null) return 'Sin registro'
  if (dias <= 0) return 'Hoy'
  if (dias === 1) return 'Ayer'
  if (dias < 60) return `Hace ${dias} días`
  return `Hace ${Math.floor(dias / 30)} meses`
}

function plazoEnTexto(dias: number) {
  return dias % 30 === 0 ? `${dias / 30} ${dias === 30 ? 'mes' : 'meses'}` : `${dias} días`
}
