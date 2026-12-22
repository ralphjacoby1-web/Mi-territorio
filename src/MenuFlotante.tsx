import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from './auth/auth-context'
import type { Perfil } from './auth/perfil'
import { usePendientes } from './avisos/usePendientes'
import { Luna, Sol } from './BotonTema'
import { useCompu } from './compu'
import { Icono } from './Iconos'
import { MENU, NOMBRE_ROL, type OpcionMenu } from './menu'
import { elegirTema, useTema } from './tema'

const CLAVE = 'mi-territorio:menu-expandido'
/** Con pocas opciones entra el nombre debajo de cada ícono en el celular. */
const MAXIMO_CON_NOMBRE = 3

const foco = 'outline-none focus-visible:ring-2 focus-visible:ring-primario'
const redondo = `group relative flex h-12 w-full flex-col items-center justify-center rounded-full hover:bg-(--vidrio-elegido) compu:size-12 ${foco}`
const fila = `flex min-h-11 w-full compu:min-h-12 items-center gap-3 rounded-full px-3 text-left text-base font-medium hover:bg-(--vidrio-elegido) ${foco}`

function leerExpandido() {
  try {
    return localStorage.getItem(CLAVE) === 'si'
  } catch {
    return false
  }
}

/**
 * Menú de vidrio que flota sobre el mapa: abajo en el celular, al costado en la compu.
 * Plegado muestra los íconos; expandido, también los nombres. En la compu queda como se dejó.
 */
export function MenuFlotante({ perfil }: { perfil: Perfil }) {
  const compu = useCompu()
  const { pathname } = useLocation()
  const pendientes = usePendientes(perfil.rol === 'encargado')
  const [fijo, setFijo] = useState(leerExpandido)
  const [abierto, setAbierto] = useState(false)
  const expandido = compu ? fijo : abierto

  function expandir(si: boolean) {
    if (!compu) return setAbierto(si)
    setFijo(si)
    try {
      localStorage.setItem(CLAVE, si ? 'si' : 'no')
    } catch {
      // Sin almacenamiento, la próxima vez arranca plegado.
    }
  }

  // En el celular, marcar manzanas usa toda la pantalla.
  if (!compu && pathname.startsWith('/salida/')) return null

  const datos = { perfil, pathname, pendientes }
  return expandido ? (
    <Expandido {...datos} compu={compu} onPlegar={() => expandir(false)} />
  ) : (
    <Plegado {...datos} compu={compu} onExpandir={() => expandir(true)} />
  )
}

type Datos = { perfil: Perfil; pathname: string; pendientes: number; compu: boolean }

function Plegado({ perfil, pathname, pendientes, compu, onExpandir }: Datos & { onExpandir: () => void }) {
  const opciones = MENU[perfil.rol].filter((o) => compu || !o.soloExpandido)
  const conNombre = !compu && opciones.length <= MAXIMO_CON_NOMBRE
  const botonExpandir = (
    <button type="button" aria-label="Expandir el menú" aria-expanded={false} onClick={onExpandir} className={compu ? redondo : `vidrio pointer-events-auto flex size-14 shrink-0 items-center justify-center rounded-full ${foco}`}>
      <Rayas />
      {compu && <NombreAlCostado>Expandir el menú</NombreAlCostado>}
    </button>
  )
  return (
    <div className="pointer-events-none fixed inset-x-2.5 bottom-3 z-[900] flex items-center justify-center gap-2 compu:inset-x-auto compu:inset-y-0 compu:left-4">
      <div className="vidrio pointer-events-auto flex min-w-0 max-w-md flex-1 rounded-full p-1 compu:flex-none compu:flex-col compu:gap-1 compu:p-1.5">
        {compu && (
          <>
            {botonExpandir}
            <Raya />
          </>
        )}
        <nav aria-label="Menú principal" className="min-w-0" style={{ flex: compu ? undefined : `${opciones.length} 1 0%` }}>
          <ul className="flex compu:flex-col compu:gap-1">
            {opciones.map((o) => (
              <li key={o.ruta} className="min-w-0 flex-1">
                <Link to={o.ruta} {...atributos(o, pathname, pendientes)} className={`${redondo} ${esActual(o, pathname) ? 'bg-(--vidrio-elegido)' : ''}`}>
                  <span className="relative">
                    <Icono de={o.ruta} />
                    {o.ruta === '/avisos' && <Numero className="absolute -top-2 -right-2.5" n={pendientes} />}
                  </span>
                  {conNombre && (
                    <span aria-hidden="true" className="text-xs leading-tight font-medium">
                      {o.corto}
                    </span>
                  )}
                  <NombreAlCostado>{o.titulo}</NombreAlCostado>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        {compu && <Raya />}
        <div className="min-w-0 flex-1 compu:flex-none">
          <CambiarTema className={redondo}>
            {(texto) => (
              <>
                {conNombre && (
                  <span aria-hidden="true" className="text-xs leading-tight font-medium">
                    {texto.replace('Modo ', '').replace(/^./, (l) => l.toUpperCase())}
                  </span>
                )}
                {compu && <NombreAlCostado>{texto}</NombreAlCostado>}
              </>
            )}
          </CambiarTema>
        </div>
        {compu && (
          <button type="button" aria-label="Tu cuenta" onClick={onExpandir} className={redondo}>
            <Icono de="cuenta" />
            <NombreAlCostado>Tu cuenta</NombreAlCostado>
          </button>
        )}
      </div>
      {!compu && botonExpandir}
    </div>
  )
}

function Expandido({ perfil, pathname, pendientes, compu, onPlegar }: Datos & { onPlegar: () => void }) {
  const auth = useAuth()
  const panel = useRef<HTMLDivElement>(null)
  const plegar = useRef(onPlegar)
  useEffect(() => {
    plegar.current = onPlegar
  })

  // En el celular tapa la pantalla: se pliega al tocar afuera o con Escape. En la compu queda fijo.
  useEffect(() => {
    if (compu) return
    const alTocar = (e: PointerEvent) => {
      if (!panel.current?.contains(e.target as Node)) plegar.current()
    }
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && plegar.current()
    // En la captura: el mapa se queda con los toques y no los deja subir.
    document.addEventListener('pointerdown', alTocar, true)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alTocar, true)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [compu])

  return (
    <div
      ref={panel}
      className="menu-expandido vidrio fixed right-2.5 bottom-3 z-[900] flex max-h-[calc(100dvh-24px)] w-[min(320px,calc(100vw-20px))] flex-col gap-1 overflow-y-auto rounded-3xl p-2.5 compu:top-1/2 compu:right-auto compu:bottom-auto compu:left-4 compu:w-60 compu:-translate-y-1/2"
    >
      <button type="button" aria-label="Plegar el menú" aria-expanded onClick={onPlegar} className={fila}>
        <Rayas />
        <span className="flex-1 text-lg font-semibold">Mi territorio</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5 rotate-90 compu:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m9 5 7 7-7 7" />
        </svg>
      </button>
      <Raya />
      <nav aria-label="Menú principal">
        <ul className="flex flex-col gap-1">
          {MENU[perfil.rol].map((o) => (
            <li key={o.ruta}>
              <Link
                to={o.ruta}
                {...atributos(o, pathname, pendientes)}
                onClick={compu ? undefined : onPlegar}
                className={`${fila} ${esActual(o, pathname) ? 'bg-(--vidrio-elegido)' : ''}`}
              >
                <Icono de={o.ruta} className="size-6 shrink-0" />
                <span className="flex-1 leading-tight">{o.titulo}</span>
                {o.ruta === '/avisos' && <Numero n={pendientes} />}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Raya />
      <CambiarTema className={fila}>{(texto) => <span>{texto}</span>}</CambiarTema>
      <Raya />
      <div className="flex items-center gap-3 px-3 py-1">
        <Icono de="cuenta" className="size-6 shrink-0" />
        <div className="min-w-0">
          <p className="text-base leading-tight font-semibold break-words">{perfil.nombre}</p>
          <p className="text-sm leading-tight text-suave">
            {NOMBRE_ROL[perfil.rol]}
            {perfil.congregacion ? ` · ${perfil.congregacion.nombre}` : ''}
          </p>
        </div>
      </div>
      <button type="button" onClick={() => void auth.cerrarSesion()} className={fila}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 4H6a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 6 20h8M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5" />
        </svg>
        Cerrar sesión
      </button>
    </div>
  )
}

function CambiarTema({ className, children }: { className: string; children: (texto: string) => ReactNode }) {
  const siguiente = useTema() === 'dark' ? 'light' : 'dark'
  const texto = siguiente === 'light' ? 'Modo claro' : 'Modo oscuro'
  return (
    <button type="button" aria-label={`Pasar a ${texto.toLowerCase()}`} onClick={() => elegirTema(siguiente)} className={className}>
      <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center">
        {siguiente === 'light' ? <Sol /> : <Luna />}
      </span>
      {children(texto)}
    </button>
  )
}

/** En la compu aparece al pasar por encima; en el celular queda solo para los lectores de pantalla. */
function NombreAlCostado({ children }: { children: string }) {
  return (
    <span className="pointer-events-none sr-only compu:not-sr-only compu:absolute compu:left-full compu:ml-4 compu:rounded-full compu:bg-primario compu:px-3 compu:py-1 compu:text-base compu:font-medium compu:whitespace-nowrap compu:text-sobre-primario compu:opacity-0 compu:transition-opacity compu:group-hover:opacity-100 compu:group-focus-visible:opacity-100">
      {children}
    </span>
  )
}

function Numero({ n, className = '' }: { n: number; className?: string }) {
  if (n === 0) return null
  return (
    <span aria-hidden="true" className={`min-w-5 rounded-full bg-red-700 px-1 text-center text-xs leading-5 font-semibold text-white ${className}`}>
      {n > 99 ? '99+' : n}
    </span>
  )
}

const Raya = () => <div aria-hidden="true" className="mx-2 h-px shrink-0 bg-(--vidrio-borde)" />

const Rayas = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="size-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
    <path d="M4 7h16M4 12h16M4 17h16" />
  </svg>
)

function esActual({ ruta }: OpcionMenu, pathname: string) {
  return ruta === pathname || (pathname.startsWith('/salida/') && (ruta === '/salidas' || ruta === '/mis-salidas'))
}

function atributos(o: OpcionMenu, pathname: string, pendientes: number) {
  return {
    'aria-current': esActual(o, pathname) ? ('page' as const) : undefined,
    'aria-label': o.ruta === '/avisos' ? textoAvisos(pendientes) : undefined,
  }
}

function textoAvisos(pendientes: number) {
  return pendientes === 0 ? 'Avisos: no hay pendientes' : `Avisos: ${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`
}
