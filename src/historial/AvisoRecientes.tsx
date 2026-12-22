import { Dialogo } from '../Dialogo'
import type { Territorio } from '../mapa/territorios'
import { aviso, boton, botonPrincipal } from '../salidas/estilos'
import { diasEntre, hoyLocal } from '../salidas/salidas'
import { alternativas, textoReciente, type Reciente, type Uso } from './historial'

/** Avisa qué territorios se trabajaron hace poco y ofrece cambiarlos por otros. No bloquea. */
export function AvisoRecientes({
  recientes,
  fecha,
  hora,
  territorios,
  usos,
  excluidos,
  onReemplazar,
}: {
  recientes: Reciente[]
  fecha: string
  hora: string
  territorios: Territorio[]
  usos: Uso[]
  /** Los que no se recomiendan: ya elegidos o entregados en forma personal. */
  excluidos: number[]
  onReemplazar: (numero: number, por: number) => void
}) {
  if (recientes.length === 0) return null
  return (
    <ul aria-label="Territorios trabajados hace poco" className={`${aviso} flex flex-col gap-3`}>
      {recientes.map((r) => {
        const otros = alternativas(r.numero, fecha, hora, territorios, usos, excluidos)
        const tipo = territorios.find((t) => t.numero === r.numero)?.tipo
        return (
          <li key={r.numero}>
            <p>{textoReciente(r, fecha)}</p>
            {otros.length > 0 && (
              <>
                <p className="mt-1">
                  Hace más que no se trabajan{tipo ? ` (${tipo})` : ''}. Tocá uno para usarlo en lugar del {r.numero}:
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {otros.map((t) => (
                    <button
                      key={t.numero}
                      type="button"
                      onClick={() => onReemplazar(r.numero, t.numero)}
                      aria-label={`Usar el ${t.numero} en lugar del ${r.numero}`}
                      className="min-h-11 rounded-[14px] bg-black/8 px-4 text-base font-medium hover:bg-black/14 dark:bg-white/14 dark:hover:bg-white/22"
                    >
                      <strong>{t.numero}</strong>, {haceCuanto(t.ultima_vez)}
                    </button>
                  ))}
                </div>
              </>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** La confirmación al guardar con territorios recientes. */
export function ConfirmarRecientes({ textos, onConfirmar, onRevisar }: { textos: string[]; onConfirmar: () => void; onRevisar: () => void }) {
  return (
    <Dialogo
      titulo={textos.length === 1 ? 'Hay un territorio trabajado hace poco' : `Hay ${textos.length} territorios trabajados hace poco`}
      confirmar
      onCerrar={onRevisar}
    >
      <ul className="mb-5 list-disc pl-5 text-lg">
        {textos.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onConfirmar} className={botonPrincipal}>
          Sí, guardar igual
        </button>
        <button type="button" onClick={onRevisar} className={boton}>
          Revisar
        </button>
      </div>
    </Dialogo>
  )
}

function haceCuanto(ultima: string | null | undefined): string {
  if (!ultima) return 'sin registro'
  const dias = diasEntre(ultima, hoyLocal())
  return dias < 60 ? `hace ${dias} días` : `hace ${Math.floor(dias / 30)} meses`
}
