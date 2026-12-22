import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router'
import { Icono, type NombreIcono } from './Iconos'
import { iniciales as inicialesDe } from './salidas/salidas'

/** Los círculos de color de las listas. Los colores están en index.css. */
export type Color = 'azul' | 'naranja' | 'verde' | 'rojo' | 'violeta' | 'gris'

/** A dónde lleva o qué hace algo que se toca: un botón, una pantalla de la app o una página de afuera. */
type Toque = { onClick: () => void; to?: undefined; href?: undefined } | { to: string; onClick?: undefined; href?: undefined } | { href: string; onClick?: undefined; to?: undefined }

/** Una tarjeta. Adentro van Cuerpo, con lo que se lee, y las Accion sueltas: se acomodan solas según cuántas sean. */
export function Tarjeta({ children, className = '', ...resto }: { children: ReactNode; className?: string; 'aria-label'?: string }) {
  return (
    <article className={`tarjeta ${className}`} {...resto}>
      {children}
    </article>
  )
}

export function Cuerpo({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`cuerpo ${className}`}>{children}</div>
}

/** Los botones de una pantalla o de una ficha, sin tarjeta alrededor. */
export function Acciones({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`acciones ${className}`}>{children}</div>
}

type PropsAccion = {
  icono: NombreIcono
  children: ReactNode
  /** Lo que toca hacer ahora. Una sola por tarjeta. */
  principal?: boolean
  /** Borra algo. */
  peligro?: boolean
  disabled?: boolean
  'aria-label'?: string
} & Toque

/** Algo para hacer: el dibujo arriba y el nombre abajo. */
export function Accion({ icono, children, principal, peligro, disabled, 'aria-label': etiqueta, ...toque }: PropsAccion) {
  return (
    <Tocable {...toque} disabled={disabled} aria-label={etiqueta} className={`accion ${principal ? 'accion-principal' : peligro ? 'accion-peligro' : ''}`}>
      <Icono de={icono} className="size-[23px]" />
      <span className="max-w-full break-words">{children}</span>
    </Tocable>
  )
}

/** Renglones agrupados en una tarjeta, separados por una raya. */
export function Lista({ children, className = '', ...resto }: { children: ReactNode; className?: string; 'aria-label'?: string }) {
  return (
    <ul className={`lista ${className}`} {...resto}>
      {children}
    </ul>
  )
}

/** El círculo de color que va adelante en las listas: con un dibujo, un número o unas iniciales. */
export function Circulo({ color, children }: { color: Color; children: ReactNode }) {
  return (
    <span aria-hidden="true" className="grid size-[38px] shrink-0 place-items-center rounded-full text-[0.8125rem] font-bold text-white" style={{ background: `var(--${color})` }}>
      {children}
    </span>
  )
}

/** Un renglón de una lista: un círculo de color, un título y un detalle. Si se toca, lleva la flechita. */
export function Renglon({
  icono,
  iniciales,
  color = 'azul',
  titulo,
  detalle,
  fin,
  children,
  abierto,
  'aria-label': etiqueta,
  ...toque
}: {
  icono?: NombreIcono
  /** El nombre de una persona, para mostrar sus iniciales en lugar de un dibujo. */
  iniciales?: string
  color?: Color
  titulo: ReactNode
  detalle?: ReactNode
  /** Lo que va a la derecha. */
  fin?: ReactNode
  /** Lo que se abre debajo del renglón. */
  children?: ReactNode
  /** Si abre algo ahí mismo, si está abierto. */
  abierto?: boolean
  'aria-label'?: string
} & (Toque | { onClick?: undefined; to?: undefined; href?: undefined })) {
  const seToca = toque.onClick != null || toque.to != null || toque.href != null
  const contenido = (
    <>
      {icono && (
        <Circulo color={color}>
          <Icono de={icono} className="size-5" grosor={2.8} />
        </Circulo>
      )}
      {iniciales && <Circulo color={color}>{inicialesDe(iniciales)}</Circulo>}
      <span className="min-w-0 flex-1">
        <span className="block text-[1.0625rem] leading-snug font-semibold break-words compu:text-base">{titulo}</span>
        {detalle && <span className="block text-base leading-snug text-suave">{detalle}</span>}
      </span>
      {fin}
      {seToca && <Icono de="sigue" className={`size-[18px] text-suave opacity-60 transition-transform ${abierto ? 'rotate-90' : ''}`} grosor={2.6} />}
    </>
  )
  return (
    <li style={icono || iniciales ? undefined : ({ '--sangria': '16px' } as CSSProperties)}>
      {seToca ? (
        <Tocable {...(toque as Toque)} aria-label={etiqueta} aria-expanded={abierto} className="renglon">
          {contenido}
        </Tocable>
      ) : (
        <div className="renglon">{contenido}</div>
      )}
      {children}
    </li>
  )
}

/** Un renglón que hace algo, en azul: "Cambiar el lugar de encuentro". */
export function RenglonAccion({ icono, children, disabled, peligro, ...toque }: { icono: NombreIcono; children: ReactNode; disabled?: boolean; peligro?: boolean } & Toque) {
  return (
    <li style={{ '--sangria': '51px' } as CSSProperties}>
      <Tocable {...toque} disabled={disabled} className={`renglon min-h-[52px]! text-lg ${peligro ? 'text-peligro' : 'text-enlace'}`}>
        <Icono de={icono} className="size-[22px]" />
        <span className="min-w-0 flex-1">{children}</span>
      </Tocable>
    </li>
  )
}

/** Un renglón para elegir: se toca y se marca o se desmarca. */
export function RenglonCasilla({
  elegido,
  titulo,
  detalle,
  disabled,
  onClick,
  'aria-label': etiqueta,
}: {
  elegido: boolean
  titulo: ReactNode
  detalle?: ReactNode
  disabled?: boolean
  onClick: () => void
  'aria-label'?: string
}) {
  return (
    <li style={{ '--sangria': '16px' } as CSSProperties}>
      <button type="button" aria-pressed={elegido} aria-label={etiqueta} disabled={disabled} onClick={onClick} className="renglon min-h-[54px]!">
        <span className={`min-w-0 flex-1 text-[1.0625rem] leading-snug font-semibold ${elegido ? '' : 'text-suave line-through'}`}>{titulo}</span>
        {detalle && <span className="text-base text-suave">{detalle}</span>}
        <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-full ${elegido ? 'bg-(--azul) text-white' : 'border-2 border-control'}`}>
          {elegido && <Icono de="listo" className="size-4" grosor={3.4} />}
        </span>
      </button>
    </li>
  )
}

/** Datos cortos en columnas. */
export function Datos({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <dl className={`datos ${className}`}>{children}</dl>
}
export function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** Algo que se abre al tocarlo, para no llenar la pantalla. */
export function Desplegable({ titulo, children }: { titulo: ReactNode; children: ReactNode }) {
  return (
    <details className="group rounded-3xl bg-tarjeta">
      <summary className="flex min-h-[54px] cursor-pointer list-none items-center gap-3 px-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">{titulo}</span>
        <Icono de="sigue" className="size-[18px] text-suave opacity-60 transition-transform group-open:rotate-90" grosor={2.6} />
      </summary>
      <div className="px-4 pb-3.5">{children}</div>
    </details>
  )
}

/** El resultado de algo que se hizo, o por qué no se pudo. */
export function Mensaje({ ok, children, className = 'mb-3' }: { ok: boolean; children: ReactNode; className?: string }) {
  return (
    <p role={ok ? 'status' : 'alert'} className={`px-1 text-lg ${ok ? 'text-bien' : 'text-peligro'} ${className}`}>
      {children}
    </p>
  )
}

function Tocable({ onClick, to, href, disabled, className, children, ...aria }: Toque & { disabled?: boolean; className: string; children: ReactNode; 'aria-label'?: string; 'aria-expanded'?: boolean }) {
  if (to != null)
    return (
      <Link to={to} className={className} {...aria}>
        {children}
      </Link>
    )
  if (href != null)
    return (
      <a href={href} target="_blank" rel="noreferrer" className={className} {...aria}>
        {children}
      </a>
    )
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={className} {...aria}>
      {children}
    </button>
  )
}
