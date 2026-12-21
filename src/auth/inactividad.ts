const CLAVE = 'mi-territorio:actividad'
const HORA = 3_600_000

/**
 * Cuánto puede pasar sin usar la app antes de cerrar la sesión.
 * En la compu, que puede ser compartida, 2 horas. En el celular, que es personal y tiene su propio
 * bloqueo, 30 días: así el conductor que sale una vez por semana no tiene que entrar cada vez.
 */
export function limiteInactividad(): number {
  const esCelular = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
  return esCelular ? 30 * 24 * HORA : 2 * HORA
}

/** Es la misma marca para todas las pestañas: usar una mantiene abiertas las demás. */
export function sesionVencida(ahora = Date.now()): boolean {
  try {
    const ultima = Number(localStorage.getItem(CLAVE))
    return ultima > 0 && ahora - ultima > limiteInactividad()
  } catch {
    return false
  }
}

export function registrarActividad(ahora = Date.now()) {
  try {
    localStorage.setItem(CLAVE, String(ahora))
  } catch {
    // Sin almacenamiento tampoco queda guardada la sesión.
  }
}

export function olvidarActividad() {
  try {
    localStorage.removeItem(CLAVE)
  } catch {
    // Nada que borrar.
  }
}

const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const

/** Mira el uso de la app y avisa una sola vez si se pasó el límite. Devuelve cómo dejar de mirar. */
export function vigilarInactividad(alVencer: () => void): () => void {
  let anotada = 0
  let terminado = false

  function revisar(): boolean {
    if (terminado) return false
    if (!sesionVencida()) return true
    terminar()
    alVencer()
    return false
  }
  function alUsar() {
    const ahora = Date.now()
    if (ahora - anotada < 30_000) return
    // Primero se revisa: al despertar la compu, el primer movimiento llega antes que el reloj.
    if (!revisar()) return
    anotada = ahora
    registrarActividad(ahora)
  }
  function alVolver() {
    if (document.visibilityState === 'visible') alUsar()
  }
  function terminar() {
    terminado = true
    clearInterval(reloj)
    EVENTOS.forEach((e) => window.removeEventListener(e, alUsar))
    document.removeEventListener('visibilitychange', alVolver)
  }

  const reloj = setInterval(revisar, 60_000)
  EVENTOS.forEach((e) => window.addEventListener(e, alUsar, { passive: true }))
  document.addEventListener('visibilitychange', alVolver)
  alUsar()
  return terminar
}
