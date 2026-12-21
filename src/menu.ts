import type { Rol } from './auth/perfil'

export type OpcionMenu = {
  ruta: string
  titulo: string
  /** Para el menú del celular. */
  corto: string
  descripcion: string
}

/** Qué ve cada rol en el inicio y en el menú. */
export const MENU: Record<Rol, OpcionMenu[]> = {
  encargado: [
    { ruta: '/mapa', titulo: 'Mapa de territorios', corto: 'Mapa', descripcion: 'Ver todos los territorios y cuándo se trabajaron.' },
    { ruta: '/salidas', titulo: 'Salidas y asignaciones', corto: 'Salidas', descripcion: 'Armar las salidas y asignar territorios.' },
    { ruta: '/planilla', titulo: 'Planilla', corto: 'Planilla', descripcion: 'La planilla de salidas, armada sola.' },
    { ruta: '/pedidos', titulo: 'Pedidos de territorio extra', corto: 'Pedidos', descripcion: 'Aprobar o rechazar lo que piden los conductores.' },
    { ruta: '/avisos', titulo: 'Avisos', corto: 'Avisos', descripcion: 'Lo que necesita atención: territorios sin trabajar, personales vencidos y pedidos.' },
    { ruta: '/usuarios', titulo: 'Usuarios', corto: 'Usuarios', descripcion: 'Quiénes pueden entrar: agregar, cambiar contraseñas y desactivar.' },
  ],
  conductor: [
    { ruta: '/mis-salidas', titulo: 'Mis salidas', corto: 'Mis salidas', descripcion: 'Tus salidas, cómo llegar y pedir un territorio extra.' },
    { ruta: '/mapa', titulo: 'Mapa de territorios', corto: 'Mapa', descripcion: 'Ver los territorios y marcar las cuadras hechas.' },
  ],
}

export const NOMBRE_ROL: Record<Rol, string> = {
  encargado: 'Encargado de territorios',
  conductor: 'Conductor',
}
