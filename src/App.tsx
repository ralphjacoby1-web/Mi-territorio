import { LoginScreen, type LoginState } from 'ralph-login'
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
      logo={<img src="/favicon.svg" alt="" width={48} height={48} />}
      title="Mi territorio"
      subtitle="Entrá con tu usuario y contraseña."
      image={null}
      labels={{ submit: 'Entrar', submitting: 'Entrando…' }}
      theme={scheme === 'light' ? lightTheme : undefined}
    />
  )
}
