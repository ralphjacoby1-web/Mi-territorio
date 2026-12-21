import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { cargarTerritorios, type Territorio } from '../mapa/territorios'
import { MapaSalida } from '../salidas/MapaSalida'
import { TarjetaSalida } from '../salidas/TarjetaSalida'
import { cargarSalidas, fechaDeSalida, guardarMisSalidas, leerMisSalidas, type Salida } from '../salidas/salidas'
import { boton, botonActivo } from '../salidas/estilos'

type Estado = { tipo: 'cargando' } | { tipo: 'error' } | { tipo: 'listo'; salidas: Salida[]; sinInternet: boolean }

/** Las salidas que conduce el usuario, con sus territorios y el lugar de encuentro en el mapa. */
export function MisSalidasPage() {
  const auth = useAuth()
  const usuarioId = auth.estado === 'con-sesion' ? auth.perfil.id : ''
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' })
  const [territorios, setTerritorios] = useState<Territorio[]>([])
  const [elegida, setElegida] = useState<number | null>(null)

  useEffect(() => {
    let vigente = true
    cargarSalidas(auth.client, { soloMias: true })
      .then((salidas) => {
        if (!vigente) return
        guardarMisSalidas(usuarioId, salidas)
        setEstado({ tipo: 'listo', salidas, sinInternet: false })
        setElegida(salidas[0]?.id ?? null)
      })
      .catch(() => {
        if (!vigente) return
        const guardadas = leerMisSalidas(usuarioId)
        if (guardadas) {
          setEstado({ tipo: 'listo', salidas: guardadas, sinInternet: true })
          setElegida(guardadas[0]?.id ?? null)
        } else setEstado({ tipo: 'error' })
      })
    cargarTerritorios(auth.client)
      .then((t) => vigente && setTerritorios(t))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [auth.client, usuarioId])

  const salidas = estado.tipo === 'listo' ? estado.salidas : []
  const actual = salidas.find((s) => s.id === elegida) ?? null

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-3xl font-bold">Mis salidas</h1>
        <Link to="/" className="text-lg underline">
          Volver al inicio
        </Link>
      </div>
      {estado.tipo === 'cargando' && (
        <p role="status" className="text-xl">
          Cargando tus salidas…
        </p>
      )}
      {estado.tipo === 'error' && (
        <p role="alert" className="text-xl text-red-700 dark:text-red-400">
          No se pudieron cargar tus salidas. Revisá la conexión y volvé a entrar.
        </p>
      )}
      {estado.tipo === 'listo' && estado.sinInternet && (
        <p role="status" className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-lg text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Sin conexión: estás viendo lo último que se cargó.
        </p>
      )}
      {estado.tipo === 'listo' && salidas.length === 0 && <p className="text-xl">No tenés salidas asignadas por ahora.</p>}
      {salidas.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-[minmax(320px,420px)_1fr]">
          <ul className="flex flex-col gap-3" aria-label="Tus próximas salidas">
            {salidas.map((s) => (
              <li key={s.id}>
                <p className="mb-1 text-xl font-semibold">{fechaDeSalida(s.fecha)}</p>
                <TarjetaSalida salida={s} mostrarConductor={false} elegida={s.id === elegida}>
                  {salidas.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setElegida(s.id)}
                      aria-pressed={s.id === elegida}
                      className={`${s.id === elegida ? botonActivo : boton} mt-3`}
                    >
                      {s.id === elegida ? 'En el mapa' : 'Ver en el mapa'}
                    </button>
                  )}
                </TarjetaSalida>
              </li>
            ))}
          </ul>
          {actual && (
            <div className="lg:sticky lg:top-4 lg:self-start">
              <MapaSalida
                territorios={territorios}
                seleccionados={actual.territorios.map((t) => t.numero)}
                lugares={actual.lugar ? [actual.lugar] : []}
                lugarElegido={actual.lugar?.id ?? null}
                acercarALoElegido
                className="h-[60vh] min-h-[360px] w-full rounded-2xl"
              />
            </div>
          )}
        </div>
      )}
    </>
  )
}
