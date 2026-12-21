import { olvidarActividad } from './inactividad'

/** Lo que se guarda para usar sin internet: nombres, territorios y direcciones "No visitar". */
const PRIVADOS = ['mi-territorio:perfil', 'mi-territorio:mis-salidas', 'mi-territorio:avance:']

/**
 * Al cerrar la sesión no queda nada privado en el dispositivo.
 * Se conservan las cuadras sin mandar (se mandan cuando esa persona vuelve a entrar), los borradores
 * de la semana y el modo claro u oscuro: ninguno tiene nombres ni direcciones.
 */
export function borrarDatosLocales() {
  olvidarActividad()
  try {
    for (const clave of Object.keys(localStorage)) {
      if (PRIVADOS.some((p) => clave.startsWith(p))) localStorage.removeItem(clave)
    }
  } catch {
    // Sin almacenamiento no hay nada guardado.
  }
}
