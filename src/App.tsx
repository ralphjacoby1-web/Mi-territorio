import { LoginScreen, RMonogram, type LoginState } from 'ralph-login'
import arte from 'ralph-login/login-art.png'
import 'ralph-login/styles.css'
import { useColorScheme } from './use-color-scheme'
import { lightTheme } from './theme'

// Fase 0: la pantalla ya está; el ingreso real con Supabase se conecta en la Fase 2.
async function login(_prev: LoginState, _formData: FormData): Promise<LoginState> {
  return { error: 'El ingreso todavía no está conectado.' }
}

export default function App() {
  const scheme = useColorScheme()
  return (
    <LoginScreen
      action={login}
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
