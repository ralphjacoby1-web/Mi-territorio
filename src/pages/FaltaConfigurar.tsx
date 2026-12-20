/** Se muestra si la app se publicó sin las variables de Supabase. */
export function FaltaConfigurar() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-6 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-50">
      <div className="max-w-lg">
        <h1 className="mb-4 text-3xl font-bold">Falta configurar Supabase</h1>
        <p className="mb-3 text-xl">
          Mi territorio todavía no está conectado a la base de datos.
        </p>
        <p className="text-lg text-neutral-600 dark:text-neutral-400">
          Cargá <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> en las variables de
          entorno (en Vercel: Settings &gt; Environment Variables) y volvé a publicar. Los pasos están en el README.
        </p>
      </div>
    </main>
  )
}
