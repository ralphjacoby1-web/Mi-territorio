import type { Cell, SheetData } from 'write-excel-file/browser'
import { COLUMNAS, coloresDia, VERDE_ENCABEZADO, VERDE_TITULO } from './colores'
import { DIAS, porDia, type FilaPlanilla } from './planilla'

const ANCHOS = [240, 220, 500, 400, 190, 300]
const ANCHO = ANCHOS.reduce((s, a) => s + a, 0)
const ALTO_TITULO = 56
const ALTO_ENCABEZADO = 84
const ALTO_FILA = 78
const MARGEN = 6
const LETRA = '"Lexend", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'

/** Dibuja la planilla igual a la que se comparte hoy. Es la base del JPG, del PDF y de la impresión. */
export function dibujarPlanilla(titulo: string, filas: FilaPlanilla[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = ANCHO + MARGEN * 2
  canvas.height = ALTO_TITULO + ALTO_ENCABEZADO + filas.length * ALTO_FILA + MARGEN * 2
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Este navegador no puede armar la imagen.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.translate(MARGEN, MARGEN)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const xs = ANCHOS.map((_, i) => ANCHOS.slice(0, i).reduce((s, a) => s + a, 0))
  const celda = (x: number, y: number, ancho: number, alto: number, fondo: string, texto: string, tamano: number, color = '#000000', borde = 2) => {
    ctx.fillStyle = fondo
    ctx.fillRect(x, y, ancho, alto)
    ctx.strokeStyle = '#000000'
    ctx.lineWidth = borde
    ctx.strokeRect(x, y, ancho, alto)
    ctx.fillStyle = color
    // Si el texto no entra, se achica la letra hasta que entre.
    let t = tamano
    do ctx.font = `700 ${t}px ${LETRA}`
    while (ctx.measureText(texto).width > ancho - 20 && --t > 14)
    ctx.fillText(texto, x + ancho / 2, y + alto / 2 + 2, ancho - 12)
  }

  celda(0, 0, ANCHO, ALTO_TITULO, VERDE_TITULO, titulo, 34)
  COLUMNAS.forEach((c, i) => celda(xs[i], ALTO_TITULO, ANCHOS[i], ALTO_ENCABEZADO, VERDE_ENCABEZADO, c, 40, '#ffffff', 4))

  let y = ALTO_TITULO + ALTO_ENCABEZADO
  for (const { dia, filas: delDia } of porDia(filas)) {
    const colores = coloresDia(dia)
    const alto = delDia.length * ALTO_FILA
    celda(0, y, ANCHOS[0], alto, colores.celda, DIAS[dia - 1], 38)
    delDia.forEach((f, i) => {
      const valores = [f.hora, f.lugar, f.conductor, f.grupo, f.territorio]
      valores.forEach((v, j) => celda(xs[j + 1], y + i * ALTO_FILA, ANCHOS[j + 1], ALTO_FILA, colores.fila, v, j === 0 || j === 3 ? 38 : 32))
    })
    // Línea gruesa entre un día y otro.
    ctx.lineWidth = 5
    ctx.strokeRect(0, y, ANCHO, alto)
    y += alto
  }
  return canvas
}

export function aJpg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo armar la imagen.'))), 'image/jpeg', 0.93),
  )
}

/** Un PDF de una sola hoja A4 apaisada con la planilla lo más grande que entre. */
export async function aPdf(canvas: HTMLCanvasElement): Promise<Blob> {
  const jpg = new Uint8Array(await (await aJpg(canvas)).arrayBuffer())
  return armarPdf(jpg, canvas.width, canvas.height)
}

export function armarPdf(jpg: Uint8Array<ArrayBuffer>, ancho: number, alto: number): Blob {
  const [hojaAncho, hojaAlto, margen] = [842, 595, 20]
  const escala = Math.min((hojaAncho - margen * 2) / ancho, (hojaAlto - margen * 2) / alto)
  const [w, h] = [ancho * escala, alto * escala]
  const dibujo = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${((hojaAncho - w) / 2).toFixed(2)} ${((hojaAlto - h) / 2).toFixed(2)} cm /P Do Q`

  const texto = new TextEncoder()
  const partes: Uint8Array<ArrayBuffer>[] = []
  const inicios: number[] = []
  let largo = 0
  const sumar = (p: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof p === 'string' ? texto.encode(p) : p
    partes.push(bytes)
    largo += bytes.length
  }
  const objeto = (...contenido: (string | Uint8Array<ArrayBuffer>)[]) => {
    inicios.push(largo)
    sumar(`${inicios.length} 0 obj\n`)
    contenido.forEach(sumar)
    sumar('\nendobj\n')
  }

  sumar('%PDF-1.4\n')
  objeto('<< /Type /Catalog /Pages 2 0 R >>')
  objeto('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  objeto(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${hojaAncho} ${hojaAlto}] /Resources << /XObject << /P 4 0 R >> >> /Contents 5 0 R >>`,
  )
  objeto(
    `<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`,
    jpg,
    '\nendstream',
  )
  objeto(`<< /Length ${dibujo.length} >>\nstream\n${dibujo}\nendstream`)
  const tabla = largo
  sumar(`xref\n0 ${inicios.length + 1}\n0000000000 65535 f \n${inicios.map((i) => `${String(i).padStart(10, '0')} 00000 n \n`).join('')}`)
  sumar(`trailer\n<< /Size ${inicios.length + 1} /Root 1 0 R >>\nstartxref\n${tabla}\n%%EOF\n`)
  return new Blob(partes, { type: 'application/pdf' })
}

/** Las celdas del Excel, con los mismos colores y los días combinados. */
export function celdasExcel(titulo: string, filas: FilaPlanilla[]): SheetData {
  const base = {
    type: String,
    fontWeight: 'bold',
    align: 'center',
    alignVertical: 'center',
    borderStyle: 'thin',
    borderColor: '#000000',
    fontSize: 13,
    height: 22,
  } as const
  const datos: SheetData = [
    [{ ...base, value: titulo, columnSpan: COLUMNAS.length, backgroundColor: VERDE_TITULO }, ...Array<null>(COLUMNAS.length - 1).fill(null)],
    COLUMNAS.map((c): Cell => ({ ...base, value: c, fontSize: 14, height: 28, textColor: '#ffffff', backgroundColor: VERDE_ENCABEZADO })),
  ]
  for (const { dia, filas: delDia } of porDia(filas)) {
    const colores = coloresDia(dia)
    delDia.forEach((f, i) => {
      const celda = (value: string): Cell => ({ ...base, value, backgroundColor: colores.fila })
      datos.push([
        i === 0 ? { ...base, value: DIAS[dia - 1], rowSpan: delDia.length, backgroundColor: colores.celda } : null,
        ...[f.hora, f.lugar, f.conductor, f.grupo, f.territorio].map(celda),
      ])
    })
  }
  return datos
}

export async function aExcel(titulo: string, filas: FilaPlanilla[]): Promise<Blob> {
  const { default: escribir } = await import('write-excel-file/browser')
  return escribir(celdasExcel(titulo, filas), {
    sheet: 'Planilla',
    orientation: 'landscape',
    columns: [14, 11, 36, 26, 12, 18].map((width) => ({ width })),
  }).toBlob()
}

export function bajar(archivo: Blob, nombre: string) {
  const url = URL.createObjectURL(archivo)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
