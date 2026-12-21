import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from './auth/auth-context'
import type { Perfil } from './auth/perfil'
import { usePendientes } from './avisos/usePendientes'
import { Luna, Sol } from './BotonTema'
import { Icono } from './Iconos'
import { MENU, NOMBRE_ROL } from './menu'
import { elegirTema, useTema } from './tema'

/** Con pocas opciones entra el nombre debajo de cada ícono en el celular. */
const MAXIMO_CON_NOMBRE = 4

/** Menú de vidrio que flota sobre la pantalla: abajo en el celular, al costado en la compu. */
export function MenuFlotante({ perfil }: { perfil: Perfil }) {
  const { pathname } = useLocation()
  const pendientes = usePendientes(perfil.rol === 'encargado')
  const opciones = [{ ruta: '/', titulo: 'Inicio', corto: 'Inicio' }, ...MENU[perfil.rol]]
  const conNombre = opciones.length <= MAXIMO_CON_NOMBRE

  return (
    <div className="pointer-events-none fixed inset-x-2.5 bottom-3 z-[900] flex items-center justify-center gap-2 compu:inset-x-auto compu:inset-y-0 compu:left-4 compu:flex-col">
      <nav aria-label="Menú principal" className="vidrio pointer-events-auto min-w-0 max-w-md flex-1 rounded-full p-1 compu:flex-none compu:p-1.5">
        <ul className="flex compu:flex-col compu:gap-1">
          {opciones.map(({ ruta, titulo, corto }) => {
            const actual = ruta === pathname || (pathname.startsWith('/salida/') && (ruta === '/salidas' || ruta === '/mis-salidas'))
            const avisos = ruta === '/avisos' ? pendientes : 0
            return (
              <li key={ruta} className="min-w-0 flex-1">
                <Link
                  to={ruta}
                  aria-current={actual ? 'page' : undefined}
                  aria-label={ruta === '/avisos' ? textoAvisos(avisos) : undefined}
                  className={`group relative flex h-12 flex-col items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primario compu:size-12 ${
                    actual ? 'bg-(--vidrio-elegido)' : 'hover:bg-(--vidrio-elegido)'
                  }`}
                >
                  <span className="relative">
                    <Icono de={ruta} />
                    {avisos > 0 && (
                      <span aria-hidden="true" className="absolute -top-2 -right-2.5 min-w-5 rounded-full bg-red-700 px-1 text-center text-xs leading-5 font-semibold text-white">
                        {avisos > 99 ? '99+' : avisos}
                      </span>
                    )}
                  </span>
                  {conNombre && (
                    <span aria-hidden="true" className="text-xs leading-tight font-medium compu:hidden">
                      {corto}
                    </span>
                  )}
                  <NombreAlCostado>{titulo}</NombreAlCostado>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <Cuenta perfil={perfil} />
    </div>
  )
}

/** Quién entró, el modo claro u oscuro y cerrar sesión. */
function Cuenta({ perfil }: { perfil: Perfil }) {
  const auth = useAuth()
  const esquema = useTema()
  const [abierta, setAbierta] = useState(false)
  const zona = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)

  // Se cierra al tocar afuera o con Escape.
  useEffect(() => {
    if (!abierta) return
    const alTocar = (e: PointerEvent) => {
      if (!zona.current?.contains(e.target as Node)) setAbierta(false)
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAbierta(false)
      boton.current?.focus()
    }
    // En la captura: el mapa se queda con los toques y no los deja subir.
    document.addEventListener('pointerdown', alTocar, true)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alTocar, true)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [abierta])

  const fila = 'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-lg font-medium hover:bg-(--vidrio-elegido)'
  const siguiente = esquema === 'dark' ? 'light' : 'dark'
  return (
    <div ref={zona} className="pointer-events-auto relative shrink-0">
      <button
        ref={boton}
        type="button"
        aria-label="Tu cuenta"
        aria-expanded={abierta}
        onClick={() => setAbierta(!abierta)}
        className="vidrio group relative flex size-14 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-primario compu:size-15"
      >
        <Icono de="cuenta" />
        {!abierta && <NombreAlCostado>Tu cuenta</NombreAlCostado>}
      </button>
      {abierta && (
        <section
          aria-label="Tu cuenta"
          className="vidrio absolute right-0 bottom-full mb-3 w-72 rounded-2xl p-2 compu:right-auto compu:bottom-0 compu:left-full compu:mb-0 compu:ml-3"
        >
          <div className="mb-1 border-b border-(--vidrio-borde) px-3 pt-2 pb-3">
            <p className="text-lg font-semibold break-words">{perfil.nombre}</p>
            <p className="text-base text-suave">
              {NOMBRE_ROL[perfil.rol]}
              {perfil.congregacion ? ` · ${perfil.congregacion.nombre}` : ''}
            </p>
          </div>
          <button type="button" onClick={() => elegirTema(siguiente)} className={fila}>
            <span aria-hidden="true">{siguiente === 'light' ? <Sol /> : <Luna />}</span>
            {siguiente === 'light' ? 'Modo claro' : 'Modo oscuro'}
          </button>
          <button type="button" onClick={() => void auth.cerrarSesion()} className={fila}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 4H6a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 6 20h8M10 12h10.5M17 8.5l3.5 3.5-3.5 3.5" />
            </svg>
            Cerrar sesión
          </button>
        </section>
      )}
    </div>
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

function textoAvisos(pendientes: number) {
  return pendientes === 0 ? 'Avisos: no hay pendientes' : `Avisos: ${pendientes} ${pendientes === 1 ? 'pendiente' : 'pendientes'}`
}
