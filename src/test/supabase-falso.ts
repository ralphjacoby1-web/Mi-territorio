import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js'
import { vi } from 'vitest'
import type { Perfil } from '../auth/perfil'
import { sumarDias, type SalidaFija } from '../planilla/planilla'
import type { Aviso } from '../avisos/avisos'
import type { Pedido } from '../pedidos/pedidos'
import type { Avance, NoVisitar } from '../avance/avance'
import type { Trabajo } from '../historial/historial'
import type { Lugar, Salida, TerritorioPersonal } from '../salidas/salidas'

type Cuenta = { email: string; password: string; perfil: Omit<Perfil, 'congregacion'> | null }

/**
 * Un Supabase de mentira para las pruebas: guarda las cuentas en memoria
 * y responde lo mismo que respondería el de verdad para lo que usa la app.
 */
export function supabaseFalso({
  cuentas = [],
  sesionDe,
  sinInternet = false,
  territorios = [],
  tipos = [],
  salidas = [],
  lugares = [],
  grupos = [],
  conductores = [],
  personales = [],
  publicadores = [],
  fijas = [],
  semanas = [],
  historial = {},
  avisos = [],
  pedidos = [],
  entregados = [],
  avance = [],
  noVisitar = [],
  entranCon = {},
  funcionUsuarios = true,
}: {
  cuentas?: Cuenta[]
  /** Email de la cuenta que ya tiene la sesión abierta al cargar la app. */
  sesionDe?: string
  /** Si es true, la consulta del perfil falla como si no hubiera internet. */
  sinInternet?: boolean
  /** Lo que devuelve la función territorios_mapa. */
  territorios?: unknown[]
  /** Los tipos de territorio de la congregación. */
  tipos?: { id: number; nombre: string; color: string }[]
  /** Lo que devuelve salidas_lista (con la forma de Salida). */
  salidas?: Salida[]
  lugares?: Lugar[]
  grupos?: { id: number; nombre: string }[]
  /** Los usuarios de la congregación (activos si no se aclara). */
  conductores?: { id: string; nombre: string; rol: string; activo?: boolean; administrador?: boolean; grupo_id?: number | null }[]
  personales?: TerritorioPersonal[]
  publicadores?: { id: number; nombre: string }[]
  /** Lo que devuelve salidas_fijas_lista. */
  fijas?: SalidaFija[]
  /** Las semanas ya armadas. */
  semanas?: { id: number; lunes: string }[]
  /** Lo que devuelve historial_territorio, por id de territorio. */
  historial?: Record<number, Trabajo[]>
  /** Los avisos pendientes del que entró. */
  avisos?: Aviso[]
  /** Lo que devuelve pedidos_extra_lista. */
  pedidos?: Pedido[]
  /** Lo que devuelve territorios_entregados: ids de territorios. */
  entregados?: number[]
  /** Lo que devuelve avance_salida, para cualquier salida. */
  avance?: Avance[]
  noVisitar?: NoVisitar[]
  /** Con qué usuario entra cada uno, por id. */
  entranCon?: Record<string, string>
  /** false: la Edge Function "usuarios" todavía no se publicó. */
  funcionUsuarios?: boolean
} = {}) {
  const listaUsuarios = conductores.map((c) => ({ activo: true, administrador: false, grupo_id: null as number | null, ...c }))
  const usuariosDeAcceso = { ...entranCon }
  const listaAvance = avance.map((x) => ({ ...x }))
  const listaNoVisitar = [...noVisitar]
  const listaFijas = [...fijas]
  const listaSemanas = [...semanas]
  const listaAvisos = [...avisos]
  const listaPedidos = [...pedidos]
  const listaSalidas = [...salidas]
  const listaLugares = [...lugares]
  const listaGrupos = [...grupos]
  const listaTerritorios = [...territorios]
  const listaPersonales = [...personales]
  const listaPublicadores = [...publicadores]
  let proximoId = 500
  const listaTipos = [...tipos]
  let proximoTipo = 100
  let actual = cuentas.find((c) => c.email === sesionDe) ?? null
  const usuario = () => (actual?.perfil ? { id: actual.perfil.id } : actual ? { id: 'sin-perfil' } : null)

  const auth = {
    getSession: vi.fn(async () => ({ data: { session: actual ? { user: usuario() } : null }, error: null })),
    getUser: vi.fn(async () => ({ data: { user: usuario() }, error: null })),
    signInWithPassword: vi.fn(async ({ email, password }: { email: string; password: string }) => {
      const cuenta = cuentas.find((c) => c.email === email && c.password === password)
      if (!cuenta) return { data: {}, error: new Error('Invalid login credentials') }
      actual = cuenta
      return { data: {}, error: null }
    }),
    signOut: vi.fn(async () => {
      actual = null
      return { error: null }
    }),
    onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: () => {} } } })),
  }

  const from = vi.fn((tabla: string) => {
    if (tabla === 'tipos_territorio') return tablaTipos()
    if (tabla === 'grupos') return tablaGrupos()
    if (tabla === 'publicadores') return tablaSimple(listaPublicadores)
    if (tabla === 'salidas')
      return {
        ...tablaSimple(listaSalidas as unknown as { id: number; nombre: string }[]),
        update: cambiarLugar,
        // La fecha de la primera salida.
        select: () => ({ order: () => ({ limit: async () => ({ data: [...listaSalidas].sort((x, y) => x.fecha.localeCompare(y.fecha)).slice(0, 1), error: null }) }) }),
      }
    if (tabla === 'pedidos_extra') return tablaSimple(listaPedidos)
    if (tabla === 'salidas_fijas') return tablaSimple(listaFijas)
    if (tabla === 'semanas') return tablaSemanas()
    if (tabla === 'no_visitar') return tablaSimple(listaNoVisitar)
    let id: string | undefined
    let soloActivos = false
    const consulta = {
      select: () => consulta,
      eq: (columna: string, valor: string) => {
        if (columna === 'activo') soloActivos = true
        else id = valor
        return consulta
      },
      order: async () => ({ data: listaUsuarios.filter((u) => u.activo || !soloActivos).map((u) => ({ ...u })), error: null }),
      update: (cambios: object) => ({
        eq: (_columna: string, valor: string) => ({
          select: async () => {
            const fila = listaUsuarios.find((u) => u.id === valor)
            if (fila) Object.assign(fila, cambios)
            return { data: fila ? [{ id: valor }] : [], error: null }
          },
        }),
      }),
      maybeSingle: async () => {
        if (sinInternet) return { data: null, error: new Error('Failed to fetch') }
        const cuenta = cuentas.find((c) => c.perfil?.id === id)
        const data = cuenta?.perfil ? { ...cuenta.perfil, congregacion: { id: 1, nombre: 'Congregación Centro' } } : null
        return { data, error: null }
      },
    }
    return consulta
  })

  /** Imita insert/update/delete/select de tipos_territorio, con el nombre único. */
  function tablaTipos() {
    let accion: { tipo: 'select' } | { tipo: 'insert'; fila: { nombre: string; color: string } } | { tipo: 'update'; cambios: object } | { tipo: 'delete' } = {
      tipo: 'select',
    }
    const responder = (id?: number) => {
      if (accion.tipo === 'insert') {
        const fila = accion.fila
        if (listaTipos.some((t) => t.nombre === fila.nombre)) return { data: null, error: { code: '23505', message: 'duplicate key' } }
        const nuevo = { id: proximoTipo++, ...fila }
        listaTipos.push(nuevo)
        return { data: nuevo, error: null }
      }
      if (accion.tipo === 'update') {
        const i = listaTipos.findIndex((t) => t.id === id)
        if (i >= 0) listaTipos[i] = { ...listaTipos[i], ...accion.cambios }
        return { data: null, error: null }
      }
      if (accion.tipo === 'delete') {
        const i = listaTipos.findIndex((t) => t.id === id)
        if (i >= 0) listaTipos.splice(i, 1)
        return { data: null, error: null }
      }
      return { data: [...listaTipos], error: null }
    }
    const consulta = {
      select: () => consulta,
      order: async () => responder(),
      insert: (fila: { nombre: string; color: string }) => {
        accion = { tipo: 'insert', fila }
        return consulta
      },
      single: async () => responder(),
      update: (cambios: object) => {
        accion = { tipo: 'update', cambios }
        return consulta
      },
      delete: () => {
        accion = { tipo: 'delete' }
        return consulta
      },
      eq: async (_columna: string, valor: number) => responder(valor),
    }
    return consulta
  }

  /** salidas: update({ lugar_encuentro_id }).eq('id').select(), que solo toca las del que entró. */
  function cambiarLugar(cambios: { lugar_encuentro_id: number }) {
    return {
      eq: (_columna: string, id: number) => ({
        select: async () => {
          const i = listaSalidas.findIndex((s) => s.id === id && s.conductor_id === usuario()?.id)
          if (i < 0) return { data: [], error: null }
          listaSalidas[i] = { ...listaSalidas[i], lugar: listaLugares.find((l) => l.id === cambios.lugar_encuentro_id) ?? null }
          return { data: [{ id }], error: null }
        },
      }),
    }
  }

  /** semanas: select().eq('lunes').maybeSingle() y delete().eq('id'), que se lleva las salidas. */
  function tablaSemanas() {
    return {
      select: () => ({
        order: async () => ({ data: [...listaSemanas].sort((x, y) => y.lunes.localeCompare(x.lunes)), error: null }),
        eq: (_columna: string, lunes: string) => ({
          maybeSingle: async () => ({ data: listaSemanas.find((s) => s.lunes === lunes) ?? null, error: null }),
        }),
      }),
      delete: () => ({
        eq: async (_columna: string, id: number) => {
          listaSemanas.splice(0, listaSemanas.length, ...listaSemanas.filter((s) => s.id !== id))
          listaSalidas.splice(0, listaSalidas.length, ...listaSalidas.filter((s) => s.semana_id !== id))
          return { error: null }
        },
      }),
    }
  }

  /** grupos: además se les cambia el nombre, y no se borran si ya tienen salidas. */
  function tablaGrupos() {
    const simple = tablaSimple(listaGrupos)
    return {
      ...simple,
      update: ({ nombre }: { nombre: string }) => ({
        eq: async (_columna: string, id: number) => {
          if (listaGrupos.some((g) => g.nombre === nombre && g.id !== id)) return { error: { code: '23505', message: 'duplicate key' } }
          const i = listaGrupos.findIndex((g) => g.id === id)
          listaGrupos[i] = { id, nombre }
          return { error: null }
        },
      }),
      delete: () => ({
        eq: async (_columna: string, id: number) => {
          if (listaSalidas.some((s) => s.grupos.some((g) => g.id === id))) return { error: { code: '23503', message: 'Este grupo está en salidas.' } }
          listaGrupos.splice(0, listaGrupos.length, ...listaGrupos.filter((g) => g.id !== id))
          for (const u of listaUsuarios) if (u.grupo_id === id) u.grupo_id = null
          return { error: null }
        },
      }),
    }
  }

  /** Una tabla con id y nombre: select().order(), insert().select().single() y delete().eq(). */
  function tablaSimple(lista: { id: number; nombre?: string }[]) {
    let fila: { nombre?: string } | null = null
    let borrar = false
    const consulta = {
      select: () => consulta,
      order: async () => (sinInternet ? { data: null, error: new Error('Failed to fetch') } : { data: [...lista], error: null }),
      insert: (f: { nombre?: string }) => {
        fila = f
        return consulta
      },
      single: async () => {
        const nueva = { id: proximoId++, ...fila }
        lista.push(nueva)
        return { data: nueva, error: null }
      },
      delete: () => {
        borrar = true
        return consulta
      },
      eq: async (_columna: string, valor: number) => {
        if (borrar) {
          const i = lista.findIndex((x) => x.id === valor)
          if (i >= 0) lista.splice(i, 1)
        }
        return { data: null, error: null }
      },
    }
    return consulta
  }

  const rpc = vi.fn(async (funcion: string, _args?: Record<string, unknown>) => {
    if (sinInternet) return { data: null, error: new Error('Failed to fetch') }
    const a = _args ?? {}
    if (funcion === 'salidas_lista') {
      const yo = usuario()?.id
      const lista = listaSalidas.filter(
        (s) => (!a.p_solo_mias || s.conductor_id === yo) && (a.p_desde == null || s.fecha >= (a.p_desde as string)) && (a.p_hasta == null || s.fecha <= (a.p_hasta as string)),
      )
      return { data: lista, error: null }
    }
    if (funcion === 'guardar_salida') {
      const id = (a.p_id as number | null) ?? proximoId++
      const conductor = conductores.find((c) => c.id === a.p_conductor)
      const lugar = listaLugares.find((l) => l.id === a.p_lugar) ?? null
      const ids = (a.p_territorios as number[]) ?? []
      const salida: Salida = {
        id,
        fecha: a.p_fecha as string,
        hora: a.p_hora as string,
        conductor_id: a.p_conductor as string,
        conductor: conductor?.nombre ?? '',
        lugar,
        grupos: listaGrupos.filter((g) => ((a.p_grupos as number[]) ?? []).includes(g.id)),
        territorios: (territorios as { id: number; numero: number }[])
          .filter((t) => ids.includes(t.id))
          .map((t) => ({ id: t.id, numero: t.numero })),
      }
      const i = listaSalidas.findIndex((s) => s.id === id)
      if (i >= 0) listaSalidas[i] = salida
      else listaSalidas.push(salida)
      return { data: id, error: null }
    }
    if (funcion === 'cerrar_salida' || funcion === 'reabrir_salida') {
      const i = listaSalidas.findIndex((s) => s.id === a.p_id)
      const cerrada = funcion === 'cerrar_salida'
      listaSalidas[i] = {
        ...listaSalidas[i],
        cerrada,
        territorios: listaSalidas[i].territorios.map((t) => ({ ...t, trabajado: cerrada ? !(a.p_no_trabajados as number[]).includes(t.id) : null })),
      }
      return { data: null, error: null }
    }
    if (funcion === 'avisos_pendientes') return { data: listaAvisos.filter((x) => !x.fecha_resolucion).length, error: null }
    if (funcion === 'avisos_lista') return { data: listaAvisos.filter((x) => Boolean(x.fecha_resolucion) === Boolean(a.p_resueltos)), error: null }
    if (funcion === 'resolver_aviso') {
      const i = listaAvisos.findIndex((x) => x.id === a.p_id)
      listaAvisos[i] = { ...listaAvisos[i], fecha_resolucion: a.p_resuelto ? new Date().toISOString() : null }
      return { data: null, error: null }
    }
    if (funcion === 'revisar_avisos' || funcion === 'cambiar_plazo_territorio') return { data: null, error: null }
    if (funcion === 'territorios_entregados') return { data: entregados, error: null }
    if (funcion === 'pedidos_extra_lista') return { data: listaPedidos.filter((p) => a.p_salida == null || p.salida_id === a.p_salida), error: null }
    if (funcion === 'pedir_territorio_extra') {
      const s = listaSalidas.find((x) => x.id === a.p_salida)!
      const t = (territorios as { id: number; numero: number }[]).find((x) => x.numero === a.p_numero)
      if (!t) return { data: null, error: new Error(`No hay un territorio ${a.p_numero}.`) }
      const id = proximoId++
      listaPedidos.unshift({
        id,
        salida_id: s.id,
        fecha: s.fecha,
        hora: s.hora,
        conductor: s.conductor,
        territorio_id: t.id,
        numero: t.numero,
        estado: 'pendiente',
        motivo_rechazo: null,
        fecha_pedido: new Date().toISOString(),
        fecha_resolucion: null,
      })
      return { data: id, error: null }
    }
    if (funcion === 'responder_pedido_extra') {
      const i = listaPedidos.findIndex((p) => p.id === a.p_id)
      const p = listaPedidos[i]
      listaPedidos[i] = {
        ...p,
        estado: a.p_aprobar ? 'aprobado' : 'rechazado',
        motivo_rechazo: (a.p_motivo as string) || null,
        fecha_resolucion: new Date().toISOString(),
      }
      const s = listaSalidas.findIndex((x) => x.id === p.salida_id)
      if (a.p_aprobar && s >= 0) listaSalidas[s] = { ...listaSalidas[s], territorios: [...listaSalidas[s].territorios, { id: p.territorio_id, numero: p.numero }] }
      return { data: null, error: null }
    }
    if (funcion === 'avance_salida') return { data: listaAvance.map((x) => ({ ...x })), error: null }
    if (funcion === 'marcar_cuadras') {
      const t = listaAvance.find((x) => x.territorio_id === a.p_territorio)
      if (!t) return { data: null, error: { code: '22023', message: 'Ese territorio ya no es de esta salida.' } }
      const claves = (a.p_cuadras as string[]).map((c) => `${(a.p_manzana as { clave: string }).clave}/${c}`)
      t.hechas = [...t.hechas.filter((c) => !claves.includes(c)), ...(a.p_hechas ? claves : [])]
      return { data: null, error: null }
    }
    if (funcion === 'no_visitar_lista') return { data: listaNoVisitar.filter((n) => (a.p_territorios as number[]).includes(n.territorio_id)), error: null }
    if (funcion === 'guardar_no_visitar') {
      const yo = actual?.perfil
      const anterior = listaNoVisitar.find((n) => n.id === a.p_id)
      const fila: NoVisitar = {
        id: anterior?.id ?? proximoId++,
        territorio_id: a.p_territorio as number,
        direccion: a.p_direccion as string,
        nota: (a.p_nota as string) || null,
        fecha: anterior?.fecha ?? (a.p_fecha as string),
        cargado_por: anterior?.cargado_por ?? yo?.id ?? '',
        autor: anterior?.autor ?? yo?.nombre ?? '',
        lat: a.p_lat as number,
        lng: a.p_lng as number,
      }
      if (anterior) listaNoVisitar[listaNoVisitar.indexOf(anterior)] = fila
      else listaNoVisitar.push(fila)
      return { data: fila.id, error: null }
    }
    if (funcion === 'historial_territorio') return { data: historial[a.p_territorio as number] ?? [], error: null }
    if (funcion === 'salidas_fijas_lista') return { data: [...listaFijas].sort((x, y) => x.dia - y.dia || x.hora.localeCompare(y.hora)), error: null }
    if (funcion === 'guardar_salida_fija') {
      const id = (a.p_id as number | null) ?? proximoId++
      const fija: SalidaFija = {
        id,
        dia: a.p_dia as number,
        hora: a.p_hora as string,
        toda_congregacion: a.p_toda as boolean,
        por_telefono: a.p_telefono as boolean,
        grupos: listaGrupos.filter((g) => (a.p_grupos as number[]).includes(g.id)),
      }
      const i = listaFijas.findIndex((f) => f.id === id)
      if (i >= 0) listaFijas[i] = fija
      else listaFijas.push(fija)
      return { data: id, error: null }
    }
    if (funcion === 'guardar_semana') {
      const lunes = a.p_lunes as string
      const semana = listaSemanas.find((s) => s.lunes === lunes) ?? { id: proximoId++, lunes }
      if (!listaSemanas.includes(semana)) listaSemanas.push(semana)
      for (const f of a.p_salidas as Record<string, unknown>[]) {
        const anterior = listaSalidas.find((s) => s.id === f.salida_id)
        const fija = listaFijas.find((x) => x.id === f.fija_id)
        const salida: Salida = {
          id: anterior?.id ?? proximoId++,
          fecha: anterior?.fecha ?? sumarDias(lunes, (fija?.dia ?? 1) - 1),
          hora: f.hora as string,
          conductor_id: f.conductor_id as string,
          conductor: conductores.find((c) => c.id === f.conductor_id)?.nombre ?? '',
          lugar: listaLugares.find((l) => l.id === f.lugar_id) ?? null,
          grupos: listaGrupos.filter((g) => (f.grupos as number[]).includes(g.id)),
          territorios: (territorios as { id: number; numero: number }[]).filter((t) => (f.territorios as number[]).includes(t.id)),
          semana_id: semana.id,
          toda_congregacion: f.toda as boolean,
          por_telefono: f.telefono as boolean,
        }
        if (anterior) listaSalidas[listaSalidas.indexOf(anterior)] = salida
        else listaSalidas.push(salida)
      }
      return { data: semana.id, error: null }
    }
    if (funcion === 'lugares_encuentro_mapa') return { data: [...listaLugares], error: null }
    if (funcion === 'guardar_lugar_encuentro') {
      const id = proximoId++
      listaLugares.push({ id, nombre: a.p_nombre as string, direccion: (a.p_direccion as string) || null, lat: a.p_lat as number, lng: a.p_lng as number })
      return { data: id, error: null }
    }
    if (funcion === 'territorios_personales') return { data: listaPersonales.filter((p) => a.p_con_devueltos || !p.fecha_devolucion), error: null }
    if (funcion === 'entregar_territorio_personal') {
      if (listaPersonales.some((p) => p.numero === a.p_numero && !p.fecha_devolucion))
        return { data: null, error: { code: '23505', message: `El territorio ${a.p_numero} ya lo tiene otro publicador.` } }
      const t = (territorios as { id: number; numero: number }[]).find((x) => x.numero === a.p_numero)
      const p = listaPublicadores.find((x) => x.id === a.p_publicador)
      listaPersonales.push({
        territorio_id: t?.id ?? 0,
        numero: a.p_numero as number,
        publicador_id: p?.id ?? 0,
        publicador: p?.nombre ?? '',
        fecha_entrega: a.p_fecha as string,
        fecha_devolucion: null,
      })
      return { data: null, error: null }
    }
    if (funcion === 'devolver_territorio_personal') {
      const p = listaPersonales.find((x) => x.numero === a.p_numero && !x.fecha_devolucion)
      if (p) p.fecha_devolucion = a.p_fecha as string
      return { data: null, error: null }
    }
    if (funcion === 'territorios_mapa') return { data: [...listaTerritorios], error: null }
    if (funcion === 'guardar_limite_territorio' && !listaTerritorios.some((t) => (t as { numero: number }).numero === _args?.p_numero))
      listaTerritorios.push({ id: proximoId++, numero: _args?.p_numero, nombre: null, tipo: null, limite: _args?.p_limite })
    if (funcion === 'guardar_limite_territorio' || funcion === 'quitar_limite_territorio' || funcion === 'asignar_tipo_territorio')
      return { data: null, error: null }
    if (funcion === 'restaurar_territorios') {
      const copia = _args?.p_copia as { features?: unknown[] } | undefined
      return { data: copia?.features?.length ?? 0, error: null }
    }
    return { data: null, error: new Error(`No existe ${funcion}`) }
  })

  /** Imita la Edge Function "usuarios" (la de verdad se prueba en funcion.test.ts). */
  const invoke = vi.fn(async (_funcion: string, { body }: { body: Record<string, string> }) => {
    if (!funcionUsuarios) return { data: null, error: new FunctionsFetchError(new TypeError('Failed to fetch')) }
    if (body.accion === 'lista') {
      return { data: { usuarios: Object.entries(usuariosDeAcceso).map(([id, u]) => ({ id, usuario: u })) }, error: null }
    }
    if (body.accion === 'contrasena') return { data: { id: body.id, usuario: usuariosDeAcceso[body.id] }, error: null }
    if (Object.values(usuariosDeAcceso).includes(body.usuario)) {
      const respuesta = Response.json({ error: `Ya existe el usuario "${body.usuario}". Elegí otro.` }, { status: 409 })
      return { data: null, error: new FunctionsHttpError(respuesta) }
    }
    const id = `u-${proximoId++}`
    listaUsuarios.push({ id, nombre: body.nombre, rol: body.rol, activo: true, administrador: false, grupo_id: null })
    usuariosDeAcceso[id] = body.usuario
    return { data: { id, usuario: body.usuario }, error: null }
  })

  return {
    client: { auth, from, rpc, functions: { invoke } } as unknown as SupabaseClient,
    auth,
    from,
    rpc,
    invoke,
    usuarios: listaUsuarios,
    tipos: listaTipos,
    salidas: listaSalidas,
    pedidos: listaPedidos,
    lugares: listaLugares,
    avisos: listaAvisos,
    personales: listaPersonales,
    avance: listaAvance,
    noVisitar: listaNoVisitar,
  }
}

export const conductor: Cuenta = {
  email: 'juan.perez@mi-territorio.local',
  password: 'clave-juan',
  perfil: { id: 'u-juan', nombre: 'Juan Pérez', rol: 'conductor', activo: true },
}

export const encargado: Cuenta = {
  email: 'ana@mi-territorio.local',
  password: 'clave-ana',
  perfil: { id: 'u-ana', nombre: 'Ana Gómez', rol: 'encargado', activo: true },
}

export const desactivado: Cuenta = {
  email: 'pedro@mi-territorio.local',
  password: 'clave-pedro',
  perfil: { id: 'u-pedro', nombre: 'Pedro', rol: 'conductor', activo: false },
}

export const sinPerfil: Cuenta = {
  email: 'nadie@mi-territorio.local',
  password: 'clave-nadie',
  perfil: null,
}
