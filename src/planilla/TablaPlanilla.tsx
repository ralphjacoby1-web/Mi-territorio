import { COLUMNAS, coloresDia, VERDE_ENCABEZADO, VERDE_TITULO } from './colores'
import { DIAS, porDia, type FilaPlanilla } from './planilla'

const celda = 'border border-black px-2 py-2 text-center align-middle'

/** La planilla en pantalla, con los mismos colores que la que se comparte. */
export function TablaPlanilla({ titulo, filas }: { titulo: string; filas: FilaPlanilla[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse border-2 border-black text-lg font-bold text-black">
        <caption className="border-2 border-b-0 border-black px-2 py-1 text-lg font-bold" style={{ background: VERDE_TITULO }}>
          {titulo}
        </caption>
        <thead>
          <tr style={{ background: VERDE_ENCABEZADO }} className="text-xl text-white">
            {COLUMNAS.map((c) => (
              <th key={c} scope="col" className={celda}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        {porDia(filas).map(({ dia, filas: delDia }) => {
          const colores = coloresDia(dia)
          return (
            <tbody key={dia} className="border-2 border-black" style={{ background: colores.fila }}>
              {delDia.map((f, i) => (
                <tr key={i}>
                  {i === 0 && (
                    <th scope="rowgroup" rowSpan={delDia.length} className={`${celda} text-xl`} style={{ background: colores.celda }}>
                      {DIAS[dia - 1]}
                    </th>
                  )}
                  <td className={`${celda} text-xl`}>{f.hora}</td>
                  <td className={celda}>{f.lugar}</td>
                  <td className={celda}>{f.conductor}</td>
                  <td className={`${celda} whitespace-nowrap text-xl`}>{f.grupo}</td>
                  <td className={celda}>{f.territorio}</td>
                </tr>
              ))}
            </tbody>
          )
        })}
      </table>
    </div>
  )
}
