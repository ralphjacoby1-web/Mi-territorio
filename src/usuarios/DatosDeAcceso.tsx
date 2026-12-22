import { useState } from 'react'
import { Dialogo } from '../Dialogo'
import { boton, botonPrincipal } from '../salidas/estilos'
import { mensajeDeAcceso } from './usuarios'

export type Acceso = { nombre: string; usuario: string; contrasena: string; nuevo: boolean }

/** Lo que hay que pasarle a la persona. La contraseña no se guarda: al cerrar esto no se puede volver a ver. */
export function DatosDeAcceso({ acceso, onCerrar }: { acceso: Acceso; onCerrar: () => void }) {
  const [copiado, setCopiado] = useState<boolean | null>(null)
  const mensaje = mensajeDeAcceso(acceso.nombre, acceso.usuario, acceso.contrasena)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(mensaje)
      setCopiado(true)
    } catch {
      setCopiado(false)
    }
  }

  return (
    <Dialogo titulo={acceso.nuevo ? `Se creó el usuario de ${acceso.nombre}` : `${acceso.nombre} ya tiene contraseña nueva`} onCerrar={onCerrar}>
      <p className="text-lg">Pasale estos datos ahora: la contraseña no se puede volver a ver.</p>
      <p className="my-3 rounded-2xl bg-relieve p-3 text-lg break-words whitespace-pre-line">{mensaje}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void copiar()} className={botonPrincipal}>
          Copiar mensaje
        </button>
        <button type="button" onClick={onCerrar} className={boton}>
          Ya se los pasé
        </button>
        <span role="status" className="text-lg">
          {copiado === true && 'Copiado.'}
          {copiado === false && 'No se pudo copiar. Mantené apretado el texto para copiarlo.'}
        </span>
      </div>
    </Dialogo>
  )
}
