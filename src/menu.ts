import type { Rol } from './auth/perfil'
import type { NombreIcono } from './Iconos'

export type OpcionMenu = {
  ruta: string
  titulo: string
  /** Para el menú del celular. */
  corto: string
  icono: NombreIcono
  /** En el celular va solo en el menú expandido: en la barra no entran todas. */
  soloExpandido?: boolean
}

const MAPA: OpcionMenu = { ruta: '/', titulo: 'Mapa de territorios', corto: 'Mapa', icono: 'mapa' }

/** Qué ve cada rol en el menú. El mapa es el inicio; lo demás se abre como ventana encima. */
export const MENU: Record<Rol, OpcionMenu[]> = {
  encargado: [
    MAPA,
    { ruta: '/salidas', titulo: 'Salidas', corto: 'Salidas', icono: 'salidas' },
    { ruta: '/planilla', titulo: 'Planilla', corto: 'Planilla', icono: 'planilla' },
    { ruta: '/pedidos', titulo: 'Pedidos', corto: 'Pedidos', icono: 'pedidos' },
    { ruta: '/avisos', titulo: 'Avisos', corto: 'Avisos', icono: 'avisos' },
    { ruta: '/reportes', titulo: 'Reportes', corto: 'Reportes', icono: 'reportes', soloExpandido: true },
    { ruta: '/congregacion', titulo: 'Congregación', corto: 'Congregación', icono: 'congregacion', soloExpandido: true },
    { ruta: '/usuarios', titulo: 'Usuarios', corto: 'Usuarios', icono: 'usuarios', soloExpandido: true },
  ],
  conductor: [MAPA, { ruta: '/mis-salidas', titulo: 'Mis salidas', corto: 'Mis salidas', icono: 'salidas' }],
}

export const NOMBRE_ROL: Record<Rol, string> = {
  encargado: 'Encargado de territorios',
  conductor: 'Conductor',
}
