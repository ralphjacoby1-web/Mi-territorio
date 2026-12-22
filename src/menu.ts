import type { Rol } from './auth/perfil'

export type OpcionMenu = {
  ruta: string
  titulo: string
  /** Para el menú del celular. */
  corto: string
  /** En el celular va solo en el menú expandido: en la barra no entran todas. */
  soloExpandido?: boolean
}

const MAPA: OpcionMenu = { ruta: '/', titulo: 'Mapa de territorios', corto: 'Mapa' }

/** Qué ve cada rol en el menú. El mapa es el inicio; lo demás se abre como ventana encima. */
export const MENU: Record<Rol, OpcionMenu[]> = {
  encargado: [
    MAPA,
    { ruta: '/salidas', titulo: 'Salidas y asignaciones', corto: 'Salidas' },
    { ruta: '/planilla', titulo: 'Planilla', corto: 'Planilla' },
    { ruta: '/pedidos', titulo: 'Pedidos de territorio extra', corto: 'Pedidos' },
    { ruta: '/avisos', titulo: 'Avisos', corto: 'Avisos' },
    { ruta: '/reportes', titulo: 'Reportes', corto: 'Reportes', soloExpandido: true },
    { ruta: '/congregacion', titulo: 'Congregación', corto: 'Congregación', soloExpandido: true },
    { ruta: '/usuarios', titulo: 'Usuarios', corto: 'Usuarios', soloExpandido: true },
  ],
  conductor: [MAPA, { ruta: '/mis-salidas', titulo: 'Mis salidas', corto: 'Mis salidas' }],
}

export const NOMBRE_ROL: Record<Rol, string> = {
  encargado: 'Encargado de territorios',
  conductor: 'Conductor',
}
