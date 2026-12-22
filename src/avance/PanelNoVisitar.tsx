import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import { Lista, Mensaje, Renglon, RenglonAccion } from '../Piezas'
import { boton, botonPeligro, botonPrincipal, campo, etiqueta, tarjeta } from '../salidas/estilos'
import { hoyLocal, textoDeError } from '../salidas/salidas'
import { borrarNoVisitar, guardarNoVisitar, type NoVisitar } from './avance'
import type { TerritorioEnSalida } from './useAvance'

export type EdicionNoVisitar = { id: number | null; direccion: string; nota: string; punto: { lat: number; lng: number } | null }

/** Las direcciones donde pidieron que no los visiten: verlas, cargar una con su punto y nota, y corregirlas. */
export function PanelNoVisitar({
  lista,
  territorios,
  puedeEditar,
  edicion,
  onEditar,
  territorioDelPunto,
  onCambio,
}: {
  lista: NoVisitar[]
  territorios: TerritorioEnSalida[]
  puedeEditar: boolean
  edicion: EdicionNoVisitar | null
  onEditar: (e: EdicionNoVisitar | null) => void
  territorioDelPunto: number | null
  onCambio: () => Promise<void>
}) {
  const auth = useAuth()
  const perfil = auth.estado === 'con-sesion' ? auth.perfil : null
  const [guardando, setGuardando] = useState(false)
  const [borrando, setBorrando] = useState<number | null>(null)
  const [error, setError] = useState('')
  const numeroDe = (id: number) => territorios.find((t) => t.territorio.id === id)?.territorio.numero

  async function hacer(accion: () => Promise<void>) {
    setError('')
    setGuardando(true)
    try {
      await accion()
      onEditar(null)
      setBorrando(null)
      await onCambio()
    } catch (err) {
      setError(textoDeError(err))
    } finally {
      setGuardando(false)
    }
  }

  function guardar(e: FormEvent) {
    e.preventDefault()
    if (!edicion) return
    const { id, direccion, nota, punto } = edicion
    if (!punto) return setError('Tocá en el mapa dónde queda la casa.')
    if (territorioDelPunto == null) return setError('Ese punto queda fuera de los territorios de la salida.')
    if (!direccion.trim()) return setError('Escribí la dirección.')
    void hacer(() => guardarNoVisitar(auth.client, { id, territorioId: territorioDelPunto, direccion, nota, ...punto, fecha: hoyLocal() }))
  }

  return (
    <section aria-label="No visitar">
      <h2 className="mb-2 px-1 titulo-parte">No visitar</h2>
      {edicion ? (
        <form onSubmit={guardar} aria-label="Dirección a no visitar" className={`${tarjeta} flex flex-col gap-3`}>
          <p className="text-base">
            {!edicion.punto
              ? 'Tocá en el mapa dónde queda la casa.'
              : territorioDelPunto == null
                ? 'Ese punto queda fuera de los territorios de la salida. Tocá otro lugar.'
                : `Punto marcado en el territorio ${numeroDe(territorioDelPunto)}. Tocá otra vez el mapa para corregirlo.`}
          </p>
          <label className={etiqueta}>
            Dirección
            <input className={campo} maxLength={200} value={edicion.direccion} onChange={(e) => onEditar({ ...edicion, direccion: e.target.value })} placeholder="Calle y número" />
          </label>
          <label className={etiqueta}>
            Nota (opcional)
            <input className={campo} maxLength={200} value={edicion.nota} onChange={(e) => onEditar({ ...edicion, nota: e.target.value })} placeholder="Por ejemplo: pidió que no volvamos" />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={guardando} className={`${botonPrincipal} flex-1`}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </button>
            <button
              type="button"
              className={boton}
              onClick={() => {
                setError('')
                onEditar(null)
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        (puedeEditar || lista.length > 0) && (
          <Lista>
            {lista.map((n) => (
              <Renglon
                key={n.id}
                icono="cruz"
                color="rojo"
                titulo={n.direccion}
                detalle={
                  <>
                    {n.nota && <span className="block text-texto">{n.nota}</span>}
                    <span className="block">
                      Territorio {numeroDe(n.territorio_id)}, {n.fecha.split('-').reverse().join('/')}
                      {n.autor && `, la cargó ${n.autor}`}
                      {n.lat == null && ', sin punto en el mapa'}
                    </span>
                  </>
                }
              >
                {puedeEditar && (perfil?.rol === 'encargado' || n.cargado_por === perfil?.id) && (
                  <div className="flex flex-wrap items-center gap-2 pr-4 pb-3 pl-[67px] text-base">
                    {borrando === n.id ? (
                      <>
                        <span className="w-full">¿Borrarla? Se va a volver a visitar.</span>
                        <button type="button" disabled={guardando} className={botonPeligro} onClick={() => void hacer(() => borrarNoVisitar(auth.client, n.id))}>
                          Sí, borrar
                        </button>
                        <button type="button" className={boton} onClick={() => setBorrando(null)}>
                          No
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className={chico}
                          onClick={() => onEditar({ id: n.id, direccion: n.direccion, nota: n.nota ?? '', punto: n.lat != null && n.lng != null ? { lat: n.lat, lng: n.lng } : null })}
                        >
                          Cambiar
                        </button>
                        {perfil?.rol === 'encargado' && (
                          <button type="button" className={`${chico} text-peligro!`} onClick={() => setBorrando(n.id)}>
                            Borrar
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </Renglon>
            ))}
            {puedeEditar && (
              <RenglonAccion icono="mas" onClick={() => onEditar({ id: null, direccion: '', nota: '', punto: null })}>
                Agregar una dirección
              </RenglonAccion>
            )}
          </Lista>
        )
      )}
      {error && (
        <Mensaje ok={false} className="mt-2">
          {error}
        </Mensaje>
      )}
      {lista.length === 0 && !edicion && <p className="mt-2 px-1 text-base text-suave">No hay ninguna en los territorios de esta salida.</p>}
    </section>
  )
}

const chico = 'min-h-11 rounded-[14px] bg-relieve px-4 font-semibold text-enlace hover:bg-(--relieve-fuerte)'
