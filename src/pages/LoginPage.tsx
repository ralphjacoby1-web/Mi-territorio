import { LoginScreen, RMonogram } from 'ralph-login'
import arte from 'ralph-login/login-art.png'
import 'ralph-login/styles.css'
import { Navigate } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { MENSAJES } from '../auth/mensajes'
import { lightTheme } from '../theme'
import { BotonTema } from '../BotonTema'
import { useTema } from '../tema'

export function LoginPage() {
  const auth = useAuth()
  const scheme = useTema()

  if (auth.estado === 'con-sesion') return <Navigate to="/" replace />

  return (
    <>
      <LoginScreen
        action={auth.ingresar}
        identifier="username"
        logo={<RMonogram title="Mi territorio" />}
        title="Mi territorio"
        subtitle={auth.estado === 'sin-sesion' && auth.porInactividad ? MENSAJES.inactividad : 'Entrá con tu usuario y contraseña.'}
        image={arte}
        labels={{ submit: 'Entrar', submitting: 'Entrando…' }}
        theme={scheme === 'light' ? lightTheme : undefined}
      />
      <BotonTema className="fixed top-4 right-4 z-10 bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-50" />
    </>
  )
}
