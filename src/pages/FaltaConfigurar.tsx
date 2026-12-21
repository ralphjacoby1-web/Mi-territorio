/** Se muestra si la app se publicó sin las variables de Supabase. */
export function FaltaConfigurar() {
  return (
    <main className="app flex min-h-screen items-center justify-center px-6">
      <div className="max-w-lg">
        <h1 className="mb-4 text-3xl font-semibold tracking-tight">Falta configurar Supabase</h1>
        <p className="mb-3 text-xl">
          Mi territorio todavía no está conectado a la base de datos.
        </p>
        <p className="text-lg text-suave">
          Cargá <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> en las variables de
          entorno (en Vercel: Settings &gt; Environment Variables) y volvé a publicar. Los pasos están en el README.
        </p>
      </div>
    </main>
  )
}
