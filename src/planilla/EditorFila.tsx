import { useMemo, useState } from 'react'
import { Icono } from '../Iconos'
import { useAuth } from '../auth/auth-context'
import { esquinasRecomendadas, type Calles, type Esquina } from '../calles/calles'
import { AvisoRecientes } from '../historial/AvisoRecientes'
import { recientesDe, type Uso } from '../historial/historial'
import type { Territorio } from '../mapa/territorios'
import { boton, botonPrincipal, campo, etiqueta } from '../salidas/estilos'
import { MapaSalida } from '../salidas/MapaSalida'
import {
  fechaDeSalida,
  guardarLugar,
  horaSinCero,
  personalesAbiertos,
  textoBloqueado,
  textoDeError,
  type Grupo,
  type Lugar,
  type Persona,
  type TerritorioPersonal,
} from '../salidas/salidas'
import { decirFalta, faltaEnFila, leerNumeros, quienes, type FilaSemana } from './planilla'
import { PorTelefono } from './PorTelefono'
import { SelectorGrupos } from './SelectorGrupos'

/** Una salida de la semana, para cambiarle lo que haga falta. */
export function EditorFila({
  fila,
  usos,
  conductor,
  territorios,
  lugares,
  grupos,
  conductores,
  personales,
  calles,
  onLugarNuevo,
  onGrupoNuevo,
  onCambiar,
  onCerrar,
  onSacar,
}: {
  fila: FilaSemana
  usos: Uso[]
  /** El nombre de quien está puesto. */
  conductor?: string
  territorios: Territorio[]
  lugares: Lugar[]
  grupos: Grupo[]
  conductores: Persona[]
  personales: TerritorioPersonal[]
  calles: Calles | null
  onLugarNuevo: (l: Lugar) => void
  onGrupoNuevo: (g: Grupo) => void
  onCambiar: (c: Partial<FilaSemana>) => void
  onCerrar: () => void
  /** Esta semana no se hace. */
  onSacar: () => void
}) {
  const auth = useAuth()
  const [texto, setTexto] = useState(fila.territorios.join('-'))
  const [enMapa, setEnMapa] = useState(false)
  const [punto, setPunto] = useState<{ lat: number; lng: number } | null>(null)
  const [nombre, setNombre] = useState('')
  const [direccion, setDireccion] = useState('')
  const [error, setError] = useState('')
  const [abierta, setAbierta] = useState(!fila.toda && fila.grupos.length === 0)

  // Los que ya estaban en la salida guardada se quedan: pueden ser de antes de la entrega.
  const [deAntes] = useState(fila.territorios)
  const abiertos = personalesAbiertos(personales)
  const bloqueado = (n: number) => abiertos.has(n) && !deAntes.includes(n)
  const bloqueados = leerNumeros(texto).filter(bloqueado)
  const inexistentes = leerNumeros(texto).filter((n) => !territorios.some((t) => t.numero === n))
  const clave = fila.territorios.join('-')
  const recomendadas = useMemo(() => {
    if (!calles) return []
    const numeros = clave.split('-').map(Number)
    return esquinasRecomendadas(
      territorios.filter((t) => numeros.includes(t.numero)).map((t) => t.limite),
      calles,
    )
  }, [calles, clave, territorios])

  const avisos = fila.territorios.flatMap((n) => {
    const lista: string[] = []
    const p = abiertos.get(n)
    if (p) lista.push(`El ${n} lo tiene ${p.publicador} en forma personal.`)
    return lista
  })

  async function guardarYElegir(l: Esquina & { direccion?: string }) {
    setError('')
    const existente = lugares.find((x) => x.nombre.toLowerCase() === l.nombre.trim().toLowerCase() && (x.direccion ?? '') === (l.direccion ?? '').trim())
    if (existente) return onCambiar({ lugarId: existente.id })
    try {
      const datos = { nombre: l.nombre.trim(), direccion: (l.direccion ?? '').trim(), lat: l.lat, lng: l.lng }
      const id = await guardarLugar(auth.client, { id: null, ...datos })
      onLugarNuevo({ ...datos, id, direccion: datos.direccion || null })
      onCambiar({ lugarId: id })
    } catch (err) {
      setError(textoDeError(err))
    }
  }

  async function guardarDelMapa() {
    if (!punto) return
    if (!nombre.trim()) return setError('Escribí un nombre para el lugar de encuentro.')
    await guardarYElegir({ nombre, direccion, ...punto })
    setEnMapa(false)
    setPunto(null)
    setNombre('')
    setDireccion('')
  }

  const falta = faltaEnFila(fila)

  return (
    <article aria-label={`Salida del ${fechaDeSalida(fila.fecha)} a las ${fila.hora || 'sin hora'}`} className="flex flex-col gap-3 rounded-2xl bg-tarjeta p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="titulo-parte">
          {fila.hora ? horaSinCero(fila.hora) : 'Sin hora'}, {quienes(fila, grupos)}
          {fila.telefono && ', por teléfono'}
        </h3>
        <div className="flex gap-2">
          <button type="button" aria-expanded={abierta} onClick={() => setAbierta(!abierta)} className={boton}>
            {abierta ? 'Listo' : 'Cambiar hora o grupos'}
          </button>
          <button type="button" aria-label="Cerrar la salida" title="Cerrar" onClick={onCerrar} className="redondo-gris">
            <Icono de="cruz" className="size-5" grosor={2.6} />
          </button>
        </div>
      </div>
      {abierta && (
        <div className="flex flex-col gap-3 rounded-2xl bg-relieve p-3">
          <label className={`${etiqueta} max-w-44`}>
            Hora de esta semana
            <input type="time" value={fila.hora} onChange={(e) => onCambiar({ hora: e.target.value })} className={campo} />
          </label>
          <SelectorGrupos grupos={grupos} toda={fila.toda} elegidos={fila.grupos} onCambiar={onCambiar} onGrupoNuevo={onGrupoNuevo} />
          <PorTelefono activo={fila.telefono} onCambiar={(telefono) => onCambiar({ telefono })} />
        </div>
      )}
      <label className={etiqueta}>
        Conductor
        <select value={fila.conductorId} onChange={(e) => onCambiar({ conductorId: e.target.value })} className={campo}>
          <option value="">Elegí quién conduce</option>
          {fila.conductorId && !conductores.some((c) => c.id === fila.conductorId) && <option value={fila.conductorId}>{conductor}</option>}
          {conductores.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </label>
      {!fila.telefono && (
        <>
          <div className="grid gap-3 sm:grid-cols-[170px_1fr]">
            <label className={etiqueta}>
              Territorios
              <input
                value={texto}
                placeholder="Ej.: 4-5"
                onChange={(e) => {
                  setTexto(e.target.value)
                  onCambiar({ territorios: leerNumeros(e.target.value).filter((n) => territorios.some((t) => t.numero === n) && !bloqueado(n)) })
                }}
                className={campo}
              />
            </label>
            <label className={etiqueta}>
              Lugar de encuentro
              <select
                value={fila.lugarNuevo ? 'propuesto' : (fila.lugarId ?? '')}
                onChange={(e) => {
                  const v = e.target.value
                  if (v === 'propuesto') return
                  if (v.startsWith('esquina-')) void guardarYElegir(recomendadas[Number(v.slice(8))])
                  else onCambiar({ lugarId: v ? Number(v) : null })
                }}
                className={campo}
              >
                <option value="">Elegí dónde se juntan</option>
                {fila.lugarNuevo && <option value="propuesto">{fila.lugarNuevo.nombre}</option>}
                {recomendadas.length > 0 && (
                  <optgroup label="Recomendados por los territorios">
                    {recomendadas.map((e, i) =>
                      e.nombre === fila.lugarNuevo?.nombre ? null : (
                        <option key={`${e.nombre}-${i}`} value={`esquina-${i}`}>
                          {e.nombre}
                        </option>
                      ),
                    )}
                  </optgroup>
                )}
                {lugares.length > 0 && (
                  <optgroup label="Lugares guardados">
                    {lugares.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.nombre}
                        {l.direccion ? ` (${l.direccion})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          </div>
          <button type="button" aria-expanded={enMapa} onClick={() => setEnMapa(!enMapa)} className={`${boton} self-start`}>
            {enMapa ? 'Cerrar el mapa' : 'Marcar otro lugar en el mapa'}
          </button>
          {enMapa && (
            <div className="flex flex-col gap-2">
              <MapaSalida
                territorios={territorios}
                seleccionados={fila.territorios}
                personales={personales}
                lugares={lugares}
                lugarElegido={fila.lugarId}
                onElegirLugar={(id) => {
                  onCambiar({ lugarId: id })
                  setEnMapa(false)
                }}
                marcandoPunto
                onMarcarPunto={(lat, lng) => setPunto({ lat, lng })}
                puntoNuevo={punto}
                acercarALoElegido
                className="h-[45vh] min-h-[300px] w-full overflow-hidden rounded-3xl"
              />
              {punto ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className={etiqueta}>
                    Nombre del lugar
                    <input value={nombre} onChange={(e) => setNombre(e.target.value)} className={campo} />
                  </label>
                  <label className={etiqueta}>
                    Dirección (opcional)
                    <input value={direccion} onChange={(e) => setDireccion(e.target.value)} className={campo} />
                  </label>
                  <button type="button" onClick={() => void guardarDelMapa()} className={`${botonPrincipal} justify-self-start`}>
                    Guardar lugar
                  </button>
                </div>
              ) : (
                <p className="text-base text-suave">Tocá el mapa donde se juntan.</p>
              )}
            </div>
          )}
        </>
      )}
      {!fila.telefono && bloqueados.length > 0 && (
        <ul role="alert" className="rounded-[17px] bg-(--rojo)/12 px-4 py-2.5 text-base text-peligro dark:bg-(--rojo)/25">
          {bloqueados.map((n) => (
            <li key={n}>{textoBloqueado(abiertos.get(n)!)}</li>
          ))}
        </ul>
      )}
      {!fila.telefono && (inexistentes.length > 0 || avisos.length > 0) && (
        <ul className="rounded-[17px] bg-(--aviso) px-4 py-2.5 text-base text-(--sobre-aviso)">
          {inexistentes.map((n) => (
            <li key={n}>No hay un territorio {n}.</li>
          ))}
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}
      {!fila.telefono && (
        <AvisoRecientes
          recientes={recientesDe(fila.territorios, fila.fecha, fila.hora, usos)}
          fecha={fila.fecha}
          hora={fila.hora}
          territorios={territorios}
          usos={usos}
          excluidos={[...fila.territorios, ...abiertos.keys()]}
          onReemplazar={(n, por) => {
            const nuevos = fila.territorios.map((x) => (x === n ? por : x))
            setTexto(nuevos.join('-'))
            onCambiar({ territorios: nuevos })
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-base text-peligro">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className={`text-base ${falta.length ? 'text-suave' : 'font-semibold text-bien'}`}>
          {falta.length ? `Todavía ${decirFalta(falta)}.` : 'Completa.'}
        </p>
        <button type="button" onClick={onSacar} className={`${boton} text-peligro!`}>
          <Icono de="borrar" className="size-[18px]" />
          Borrar de esta semana
        </button>
      </div>
    </article>
  )
}
