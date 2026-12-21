import type { Rol } from '../auth/perfil'
import { NOMBRE_ROL } from '../menu'
import { campo, etiqueta } from '../salidas/estilos'

export function SelectorRol({ valor, onCambio }: { valor: Rol; onCambio: (rol: Rol) => void }) {
  return (
    <label className={etiqueta}>
      Qué puede hacer
      <select value={valor} onChange={(e) => onCambio(e.target.value as Rol)} className={campo}>
        <option value="conductor">{NOMBRE_ROL.conductor}: ve el mapa y sus salidas</option>
        <option value="encargado">{NOMBRE_ROL.encargado}: maneja todo</option>
      </select>
    </label>
  )
}
