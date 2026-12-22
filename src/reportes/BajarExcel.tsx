import { useState } from 'react'
import { bajar } from '../planilla/exportar'
import { textoDeError } from '../salidas/salidas'

/** Un botón que arma el archivo y lo baja; si no se puede, lo dice al lado. */
export function BajarExcel({ nombre, armar, className, children }: { nombre: string; armar: () => Promise<Blob>; className: string; children: string }) {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  async function hacer() {
    setError('')
    setOcupado(true)
    try {
      bajar(await armar(), `${nombre}.xlsx`)
    } catch (err) {
      setError(textoDeError(err, 'No se pudo armar el archivo.'))
    } finally {
      setOcupado(false)
    }
  }
  return (
    <>
      <button type="button" disabled={ocupado} onClick={() => void hacer()} className={className}>
        {children}
      </button>
      {error && (
        <p role="alert" className="text-lg text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
    </>
  )
}
