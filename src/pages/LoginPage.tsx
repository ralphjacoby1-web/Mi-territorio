import { LoginScreen, RMonogram } from 'ralph-login'
import arte from 'ralph-login/login-art.png'
import 'ralph-login/styles.css'
import { Navigate } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { lightTheme } from '../theme'
import { useColorScheme } from '../use-color-scheme'

export function LoginPage() {
  const auth = useAuth()
  const scheme = useColorScheme()

  if (auth.estado === 'con-sesion') return <Navigate to="/" replace />

  return (
    <LoginScreen
      action={auth.ingresar}
      identifier="username"
      logo={<RMonogram title="Mi territorio" />}
      title="Mi territorio"
      subtitle="Entrá con tu usuario y contraseña."
      image={arte}
      labels={{ submit: 'Entrar', submitting: 'Entrando…' }}
      theme={scheme === 'light' ? lightTheme : undefined}
    />
  )
}
