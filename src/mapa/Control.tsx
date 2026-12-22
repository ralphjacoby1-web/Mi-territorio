import { Icono, type NombreIcono } from '../Iconos'

/** Un botón de la cápsula de vidrio que va arriba a la derecha del mapa. */
export function Control({
  icono,
  nombre,
  activo = false,
  latiendo = false,
  expandido,
  onClick,
}: {
  icono: NombreIcono
  nombre: string
  activo?: boolean
  latiendo?: boolean
  expandido?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={nombre}
      title={nombre}
      aria-expanded={expandido}
      onClick={onClick}
      className={`grid h-[46px] w-full place-items-center rounded-3xl hover:bg-relieve ${activo ? 'text-enlace' : ''} ${latiendo ? 'animate-pulse' : ''}`}
    >
      <Icono de={icono} className="size-[22px]" />
    </button>
  )
}
