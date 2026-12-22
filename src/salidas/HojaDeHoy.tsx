import { useMemo } from 'react'
import { useAuth } from '../auth/auth-context'
import { claveCuadra, cuantasManzanas } from '../avance/avance'
import { useAvance, type TerritorioEnSalida } from '../avance/useAvance'
import { Icono } from '../Iconos'
import { METROS_AL_LADO, textoCercania } from '../mapa/cercania'
import { diasDesde, type Territorio } from '../mapa/territorios'
import { Accion, Acciones, Circulo, Lista } from '../Piezas'
import { ordenar, type Paso } from './orden'
import { conQuien, dondeEs, horaCorta, horaSinCero, type Salida } from './salidas'
import { distanciaEnMetros, enlaceComoLlegar, textoDistancia, type Posicion } from './ubicacion'

/** Desde cuántos días sin trabajarse vale la pena decirlo. */
const DIAS_ESPERANDO = 60

/** Lo que ve al entrar quien sale hoy: a qué hora, dónde y en qué orden conviene hacer los territorios. */
export function HojaDeHoy({ salida, territorios, yo, onVer, onCerrar }: {
  salida: Salida
  territorios: Territorio[]
  /** Dónde está la persona, si quiso mostrarse en el mapa. */
  yo: Posicion | null
  /** Abre la ficha de un territorio. */
  onVer: (numero: number) => void
  onCerrar: () => void
}) {
  const auth = useAuth()
  const esEncargado = auth.estado === 'con-sesion' && auth.perfil.rol === 'encargado'
  const { territorios: avance } = useAvance(salida.id, salida.fecha)
  const { hechas, total } = cuantasManzanas(avance)
  const lugar = salida.lugar?.lat != null && salida.lugar.lng != null ? { ...salida.lugar, lat: salida.lugar.lat, lng: salida.lugar.lng } : null
  const comoLlegar = enlaceComoLlegar(lugar)
  const pasos = useMemo(() => {
    const suyos = new Set(salida.territorios.map((t) => t.id))
    const aMedias = new Set(avance.filter((t) => t.faltaron).map((t) => t.territorio.id))
    return ordenar(
      territorios.filter((t) => suyos.has(t.id)),
      salida.lugar?.lat != null && salida.lugar.lng != null ? { lat: salida.lugar.lat, lng: salida.lugar.lng } : null,
      aMedias,
    )
  }, [salida, territorios, avance])

  return (
    <section
      aria-label="Tu salida de hoy"
      className="ficha vidrio sobre-vidrio manija absolute inset-x-2 bottom-2 z-[600] flex max-h-[56%] flex-col overflow-hidden rounded-[38px] pt-2 compu:inset-x-auto compu:top-[76px] compu:bottom-auto compu:left-[calc(var(--menu-costado)+16px)] compu:max-h-[calc(100dvh-92px)] compu:w-[388px] compu:rounded-[32px] compu:pt-0"
    >
      <header className="flex shrink-0 items-start gap-3 pt-2 pr-4 pb-3.5 pl-5 compu:pt-5 compu:pr-[18px] compu:pl-[22px]">
        <div className="min-w-0 flex-1">
          <h2 className="titulo-pantalla">{yaEmpezo(salida.hora) ? 'Hoy a las' : 'Hoy salís a las'} {horaSinCero(salida.hora)}</h2>
          <p className="mt-0.5 text-lg text-suave">
            {[dondeEs(salida), conQuien(salida)].filter(Boolean).join(', ')}
            {yo && lugar && `, a ${textoDistancia(distanciaEnMetros(yo, lugar))} de vos`}
          </p>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="redondo-gris">
          <Icono de="cruz" className="size-[21px]" grosor={2.6} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-[calc(var(--menu-abajo)+16px)] compu:px-[18px] compu:pb-[18px]">
        <Acciones>
          <Accion icono="lapiz" principal to={`/salida/${salida.fecha}/${salida.id}`} aria-label={hechas > 0 ? 'Seguir marcando manzanas' : 'Empezar a marcar manzanas'}>
            {hechas > 0 ? 'Seguir' : 'Empezar'}
          </Accion>
          {comoLlegar && (
            <Accion icono="flecha" href={comoLlegar}>
              Cómo llegar
            </Accion>
          )}
          <Accion icono="salidas" to={esEncargado ? '/salidas' : '/mis-salidas'}>
            Ver la salida
          </Accion>
        </Acciones>

        <div>
          <div className="mb-2 flex items-baseline gap-3 px-1">
            <h3 className="min-w-0 flex-1 titulo-parte">{pasos.length > 1 ? 'Te conviene este orden' : 'Te toca'}</h3>
            {total > 0 && (
              <p className="shrink-0 text-base text-suave">
                {hechas > 0 ? `${hechas} de ${total}` : total} manzanas
              </p>
            )}
          </div>
          <Lista>
            {pasos.map((paso, i) => (
              <li key={paso.territorio.id}>
                <button type="button" onClick={() => onVer(paso.territorio.numero)} className="renglon">
                  <Circulo color="azul">{paso.territorio.numero}</Circulo>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[1.0625rem] leading-snug font-semibold compu:text-base">Territorio {paso.territorio.numero}</span>
                    <span className="block text-base leading-snug text-suave first-letter:uppercase">
                      {porQue(paso, i === 0, avance.find((t) => t.territorio.id === paso.territorio.id))}
                    </span>
                  </span>
                  <Icono de="sigue" className="size-[18px] text-suave opacity-60" grosor={2.6} />
                </button>
              </li>
            ))}
          </Lista>
        </div>
      </div>
    </section>
  )
}

/** Por qué va en ese lugar: si quedó algo de la vez anterior, a cuánto está y cuánto hace que espera. */
function porQue({ territorio, metros }: Paso, primero: boolean, avance?: TerritorioEnSalida): string {
  const razones: string[] = []
  if (avance?.faltaron) {
    const { cuadras } = avance.faltaron
    const cuantas = avance.manzanas.filter((m) => m.cuadras.some((c) => cuadras.has(claveCuadra(m, c)))).length
    razones.push(cuantas === 1 ? 'quedó 1 manzana sin hacer' : `quedaron ${cuantas} manzanas sin hacer`)
  }
  if (metros != null) {
    const donde = primero ? 'del punto de encuentro' : 'del anterior'
    razones.push(metros <= METROS_AL_LADO ? `al lado ${donde}` : `${textoCercania(metros)} ${donde}`)
  }
  const dias = territorio.ultima_vez ? diasDesde(territorio.ultima_vez) : null
  if (!avance?.faltaron && dias != null && dias >= DIAS_ESPERANDO) razones.push(`hace ${Math.floor(dias / 30)} meses que espera`)
  return razones.join(', ')
}

/** Si ya pasó la hora de la salida. */
function yaEmpezo(hora: string, ahora = new Date()): boolean {
  return horaCorta(hora) <= `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`
}
