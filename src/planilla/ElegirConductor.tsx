import { Dialogo } from '../Dialogo'
import { Lista, Renglon } from '../Piezas'
import { horaSinCero, type Persona } from '../salidas/salidas'
import { DIAS, diaDe, type FilaSemana } from './planilla'

/** Quién conduce una salida: primero los que menos salen esa semana. */
export function ElegirConductor({ fila, filas, conductores, onElegir, onCerrar }: { fila: FilaSemana; filas: FilaSemana[]; conductores: Persona[]; onElegir: (id: string) => void; onCerrar: () => void }) {
  const otras = filas.filter((f) => f.clave !== fila.clave)
  const gente = conductores
    .map((c) => {
      const suyas = otras.filter((f) => f.conductorId === c.id)
      const eseDia = suyas.find((f) => f.fecha === fila.fecha && f.hora === fila.hora) ?? suyas.find((f) => f.fecha === fila.fecha)
      const choca = eseDia?.hora === fila.hora
      return { ...c, veces: suyas.length, orden: suyas.length + (choca ? 200 : eseDia ? 100 : 0), detalle: detalle(suyas.length, eseDia, choca) }
    })
    .sort((a, b) => a.orden - b.orden)
  const cuando = `${DIAS[diaDe(fila.fecha) - 1].toLowerCase()} a las ${horaSinCero(fila.hora)}`

  return (
    <Dialogo titulo={`¿Quién sale el ${cuando}?`} onCerrar={onCerrar}>
      {gente.length === 0 ? (
        <p className="text-lg">Todavía no hay conductores. Se agregan en Usuarios.</p>
      ) : (
        <Lista aria-label="Conductores">
          {gente.map((c) => (
            <Renglon key={c.id} iniciales={c.nombre} color={c.veces === 0 ? 'verde' : 'azul'} titulo={c.nombre} detalle={c.detalle} onClick={() => onElegir(c.id)} />
          ))}
        </Lista>
      )}
    </Dialogo>
  )
}

function detalle(veces: number, eseDia: FilaSemana | undefined, choca: boolean): string {
  if (choca) return 'Ya sale ese día a esa misma hora'
  if (eseDia) return `Ese día ya sale a las ${horaSinCero(eseDia.hora)}`
  if (veces === 0) return 'No tiene salidas esta semana'
  return veces === 1 ? 'Sale una vez esta semana' : `Sale ${veces} veces esta semana`
}
