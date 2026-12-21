import { boton, campo, etiqueta } from '../salidas/estilos'
import { generarContrasena } from './usuarios'

/** La contraseña se ve mientras se elige, porque el encargado se la tiene que pasar a la persona. */
export function CampoContrasena({ valor, onCambio }: { valor: string; onCambio: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className={`${etiqueta} min-w-0 flex-1 basis-60`}>
        Contraseña (8 o más)
        <input
          required
          minLength={8}
          maxLength={72}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          className={campo}
        />
      </label>
      <button type="button" onClick={() => onCambio(generarContrasena())} className={boton}>
        Sugerir otra
      </button>
    </div>
  )
}
