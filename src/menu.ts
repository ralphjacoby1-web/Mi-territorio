import type { Rol } from './auth/perfil'

export type OpcionMenu = {
  ruta: string
  titulo: string
  descripcion: string
  /** En qué entrega del cronograma llega la pantalla. */
  entrega: number
}

/** Qué ve cada rol en el inicio. Las pantallas se van sumando en cada entrega. */
export const MENU: Record<Rol, OpcionMenu[]> = {
  encargado: [
    { ruta: '/mapa', titulo: 'Mapa de territorios', descripcion: 'Ver todos los territorios y cuándo se trabajaron.', entrega: 1 },
    { ruta: '/salidas', titulo: 'Salidas y asignaciones', descripcion: 'Armar las salidas y asignar territorios.', entrega: 2 },
    { ruta: '/planilla', titulo: 'Planilla', descripcion: 'La planilla de salidas, armada sola.', entrega: 2 },
    { ruta: '/pedidos', titulo: 'Pedidos de territorio extra', descripcion: 'Aprobar o rechazar lo que piden los conductores.', entrega: 3 },
    { ruta: '/avisos', titulo: 'Avisos', descripcion: 'Territorios sin trabajar y otros avisos.', entrega: 4 },
    { ruta: '/usuarios', titulo: 'Usuarios', descripcion: 'Conductores y encargados de la congregación.', entrega: 4 },
  ],
  conductor: [
    { ruta: '/mis-salidas', titulo: 'Mis salidas', descripcion: 'Tus salidas, el lugar de encuentro y cómo llegar.', entrega: 2 },
    { ruta: '/mapa', titulo: 'Mapa de territorios', descripcion: 'Ver los territorios y marcar las cuadras hechas.', entrega: 1 },
    { ruta: '/pedidos', titulo: 'Pedir territorio extra', descripcion: 'Si se terminó el territorio, pedí otro.', entrega: 3 },
  ],
}

export const NOMBRE_ROL: Record<Rol, string> = {
  encargado: 'Encargado de territorios',
  conductor: 'Conductor',
}
