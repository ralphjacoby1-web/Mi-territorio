import { useState, type FormEvent, type ReactNode } from 'react'
import { useAuth } from '../auth/auth-context'
import { cambiarLugarDeSalida, fechaDeSalida, guardarLugar, horaCorta, textoDeError, type Lugar, type Salida } from './salidas'
import { boton, botonPrincipal, campo, etiqueta, tarjeta } from './estilos'

type Props = {
  salida: Salida
  lugares: Lugar[]
  /** Lo elegido, que también se toca en el mapa: un lugar de la lista o un punto nuevo. */
  lugarId: number | null
  punto: { lat: number; lng: number } | null
  onElegirLugar: (id: number | null) => void
  onLugarNuevo: (l: Lugar) => void
  onCambiado: (l: Lugar) => void
  onCancelar: () => void
  /** El mapa donde se toca el punto. */
  children: ReactNode
}

/** El conductor cambia el lugar de encuentro de su salida (RF10). */
export function CambiarLugar({ salida, lugares, lugarId, punto, onElegirLugar, onLugarNuevo, onCambiado, onCancelar, children }: Props) {
  const { client } = useAuth()
  const [nombre, setNombre] = useState('')
  const [direccion, setDireccion] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  async function guardar(e: FormEvent) {
    e.preventDefault()
    let lugar = lugares.find((l) => l.id === lugarId) ?? null
    if (punto && !nombre.trim()) return setError('Escribí un nombre para el lugar nuevo.')
    if (!punto && !lugar) return setError('Elegí un lugar de la lista o tocá el mapa.')
    setError('')
    setGuardando(true)
    try {
      if (punto) {
        const id = await guardarLugar(client, { id: null, nombre, direccion, ...punto })
        lugar = { id, nombre: nombre.trim(), direccion: direccion.trim() || null, ...punto }
        // Ya queda en la lista: si falla el paso que sigue, al reintentar no se crea dos veces.
        onLugarNuevo(lugar)
      }
      if (!lugar) return
      await cambiarLugarDeSalida(client, salida.id, lugar.id)
      onCambiado(lugar)
    } catch (err) {
      setError(textoDeError(err))
      setGuardando(false)
    }
  }

  const sinCambios = !punto && lugarId === (salida.lugar?.id ?? null)

  return (
    <form onSubmit={guardar} aria-label="Cambiar el lugar de encuentro" className={`${tarjeta} flex flex-col gap-4 self-start`}>
      <div>
        <h2 className="titulo-parte">Cambiar el lugar de encuentro</h2>
        <p className="text-lg text-suave">
          {fechaDeSalida(salida.fecha)}, {horaCorta(salida.hora)}
        </p>
      </div>
      <label className={etiqueta}>
        Lugar de encuentro
        <select value={punto ? '' : (lugarId ?? '')} onChange={(e) => onElegirLugar(e.target.value ? Number(e.target.value) : null)} className={campo}>
          <option value="">{punto ? 'Lugar nuevo, marcado en el mapa' : 'Elegí un lugar'}</option>
          {lugares.map((l) => (
            <option key={l.id} value={l.id}>
              {l.nombre}
              {l.direccion ? ` (${l.direccion})` : ''}
            </option>
          ))}
        </select>
      </label>
      {punto ? (
        <>
          <label className={etiqueta}>
            Nombre del lugar nuevo
            <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} placeholder="Ej.: Plaza Central" className={campo} />
          </label>
          <label className={etiqueta}>
            Dirección (opcional)
            <input value={direccion} onChange={(e) => setDireccion(e.target.value)} maxLength={200} className={campo} />
          </label>
        </>
      ) : (
        <p className="text-lg text-suave">Si no está en la lista, tocá el mapa donde se van a juntar.</p>
      )}
      {error && (
        <p role="alert" className="text-lg text-peligro">
          {error}
        </p>
      )}
      {children}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={guardando || sinCambios} className={`${botonPrincipal} flex-1`}>
          {guardando ? 'Guardando…' : 'Guardar el cambio'}
        </button>
        <button type="button" onClick={onCancelar} disabled={guardando} className={boton}>
          Cancelar
        </button>
      </div>
      <p className="text-base text-suave">El cambio le aparece solo al encargado de territorios. A tu grupo avisale vos.</p>
    </form>
  )
}
