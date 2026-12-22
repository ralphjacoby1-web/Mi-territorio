import type { ReactNode } from 'react'
import { cuantasManzanas } from '../avance/avance'
import { useAvance } from '../avance/useAvance'
import { Icono } from '../Iconos'
import { Cuerpo, Dato, Datos, Tarjeta } from '../Piezas'
import { conQuien, dondeEs, horaCorta, horaSinCero, listaDe, llevaTerritorios, type Salida } from './salidas'
import { textoDistancia } from './ubicacion'

/** Una salida abierta: cuándo, dónde, con quién, qué territorios lleva y cómo va. Los botones van adentro. */
export function TarjetaSalida({
  salida,
  titulo,
  metros = null,
  mapa,
  children,
}: {
  salida: Salida
  titulo: string
  /** A cuánto está el punto de encuentro, si se sabe dónde está la persona. */
  metros?: number | null
  /** El mapa de la salida, arriba de todo. */
  mapa?: ReactNode
  children?: ReactNode
}) {
  const noTrabajados = salida.cerrada ? salida.territorios.filter((t) => t.trabajado === false) : []
  return (
    <Tarjeta aria-label={`Salida de las ${horaCorta(salida.hora)}`} className="overflow-hidden">
      {mapa}
      <Cuerpo>
        <h3 className="titulo-tarjeta">{titulo}</h3>
        <p className="mt-0.5 text-lg text-suave">{[dondeEs(salida), conQuien(salida)].filter(Boolean).join(', ')}</p>
        {salida.lugar?.direccion && <p className="text-base text-suave">{salida.lugar.direccion}</p>}
        {salida.cerrada && (
          <p className="mt-1.5 flex items-center gap-1.5 text-base font-semibold text-bien">
            <Icono de="cerrar" className="size-[18px]" />
            Cerrada
          </p>
        )}
      </Cuerpo>
      {children}
      <Cuerpo className="pt-2">
        <Datos>
          <Dato nombre="Territorios">{salida.por_telefono ? 'Teléfono' : salida.territorios.length ? listaDe(salida.territorios.map((t) => t.numero)) : 'Sin asignar'}</Dato>
          {llevaTerritorios(salida) && <Manzanas key={salida.id} salida={salida} />}
          {metros != null && <Dato nombre="Distancia">{textoDistancia(metros)}</Dato>}
        </Datos>
        {noTrabajados.length > 0 && <p className="mt-2 text-base text-suave">Sin trabajar: {listaDe(noTrabajados.map((t) => t.numero))}</p>}
      </Cuerpo>
    </Tarjeta>
  )
}

/** Cuántas manzanas van hechas. Mientras no se sabe, no aparece. */
function Manzanas({ salida }: { salida: Salida }) {
  const { hechas, total } = cuantasManzanas(useAvance(salida.id, salida.fecha).territorios)
  if (total === 0) return null
  return (
    <Dato nombre="Manzanas">
      {hechas} de {total}
    </Dato>
  )
}

/** Una salida en la lista: al tocarla se abre. */
export function RenglonSalida({ salida, detalle, onAbrir }: { salida: Salida; detalle: string; onAbrir: () => void }) {
  return (
    <li className="[--sangria:88px]">
      <button type="button" onClick={onAbrir} className="renglon">
        <span className="w-[59px] shrink-0 text-[1.1875rem] font-semibold tracking-[-0.03em]">{horaSinCero(salida.hora)}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.0625rem] leading-snug font-semibold break-words compu:text-base">{salida.conductor || 'Sin conductor'}</span>
          <span className="block text-base leading-snug text-suave">{detalle}</span>
        </span>
        <span className="max-w-[34%] shrink-0 text-right text-base font-semibold text-enlace">{salida.por_telefono ? 'Teléfono' : listaDe(salida.territorios.map((t) => t.numero))}</span>
        <Icono de="sigue" className="size-[18px] text-suave opacity-60" grosor={2.6} />
      </button>
    </li>
  )
}
