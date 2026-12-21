import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { enviarPendientes } from './avance'

/** Manda las cuadras marcadas sin internet apenas se puede. En la pantalla de cuadras ya lo hace useAvance. */
export function EnviarPendientes() {
  const auth = useAuth()
  const { client } = auth
  const usuarioId = auth.estado === 'con-sesion' ? auth.perfil.id : ''
  const enCuadras = useLocation().pathname.startsWith('/salida/')
  useEffect(() => {
    if (!usuarioId || enCuadras) return
    const enviar = () => void enviarPendientes(client, usuarioId)
    enviar()
    window.addEventListener('online', enviar)
    return () => window.removeEventListener('online', enviar)
  }, [client, usuarioId, enCuadras])
  return null
}
