export function PorTelefono({ activo, onCambiar }: { activo: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-lg">
      <input type="checkbox" className="size-5" checked={activo} onChange={(e) => onCambiar(e.target.checked)} />
      Por teléfono (Zoom, sin territorio)
    </label>
  )
}
