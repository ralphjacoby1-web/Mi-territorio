#!/usr/bin/env python3
"""Arma public/datos/manzanas-norte-pinamar.json: la red de calles, las manzanas y sus cuadras.

Entrada: un .parquet con las calles de la zona (tema transportation/segment de Overture Maps, con las
columnas id, names, class, subtype y geometry). Hace falta: pip install pyarrow shapely

    python3 scripts/generar-manzanas.py segment.parquet public/datos/manzanas-norte-pinamar.json

Una manzana es una cara de la red de calles: no depende de los límites de los territorios, que se
corrigen en la app. La app decide qué manzanas caen en cada territorio.
"""
import json
import math
import sys
from collections import Counter, defaultdict

import pyarrow.parquet as pq
import shapely
from shapely.geometry import LineString
from shapely.ops import polygonize
from shapely.strtree import STRtree

# Las que separan manzanas, y las que además sirven para caminar.
CALLES = {'residential', 'secondary', 'unclassified', 'primary', 'tertiary', 'living_street', 'pedestrian', 'unknown'}
CAMINOS = CALLES | {'footway', 'path', 'track', 'steps', 'cycleway'}
E5 = 100_000
AREA_MINIMA = 400  # m²; lo más chico son triángulos y platabandas
ANCHO_MINIMO = 12  # m; lo más angosto es el cantero de una avenida
LADO_MINIMO = 18  # m; un lado más corto (una ochava) se junta con el de al lado
GIRO_ESQUINA = 45  # grados


def main(entrada, salida):
    filas = [r for r in pq.read_table(entrada).to_pylist() if r['subtype'] == 'road' and r['class'] in CAMINOS]
    lineas = [shapely.from_wkb(r['geometry']) for r in filas]
    lat0 = sum(g.centroid.y for g in lineas) / len(lineas)
    kx, ky = 111_320 * math.cos(math.radians(lat0)), 111_000
    metros = lambda p: (p[0] / E5 * kx, p[1] / E5 * ky)

    # Cortar todas las líneas donde se cruzan. Se redondea a 1e-5 grados (1 m), como se guarda.
    enteras = [LineString([(x * E5, y * E5) for x, y in g.coords]) for g in lineas]
    red = shapely.node(shapely.set_precision(shapely.MultiLineString(enteras), 1))
    tramos = [g for g in shapely.get_parts(red) if g.length > 0]

    # De qué calle es cada tramo: la línea original que pasa por su punto medio.
    arbol = STRtree(enteras)
    datos = []
    for g in tramos:
        medio = g.interpolate(0.5, normalized=True)
        cual = min(arbol.query(medio.buffer(5)), key=lambda i: (round(enteras[i].distance(medio), 1), filas[i]['class'] not in CALLES), default=None)
        cual = arbol.nearest(medio) if cual is None else cual
        datos.append(((filas[cual]['names'] or {}).get('primary'), filas[cual]['class'] in CALLES))

    # Un vértice con dos tramos de la misma calle no es una esquina: se unen.
    aristas = unir(tramos, datos)
    grado = Counter()
    for pts, _, calle in aristas:
        if calle:
            grado[pts[0]] += 1
            grado[pts[-1]] += 1
    por_vertices = defaultdict(list)
    for i, (pts, _, calle) in enumerate(aristas):
        if calle:
            for a, b in zip(pts, pts[1:]):
                por_vertices[frozenset((a, b))].append(i)

    manzanas = []
    for cara in polygonize([LineString(p) for p, _, calle in aristas if calle]):
        anillo = [(int(round(x)), int(round(y))) for x, y in cara.exterior.coords]
        poli = shapely.Polygon([metros(p) for p in anillo])
        if poli.area < AREA_MINIMA or 2 * poli.area / poli.length < ANCHO_MINIMO:
            continue
        orden = []
        for a, b in zip(anillo, anillo[1:]):
            i = por_vertices[frozenset((a, b))][0]
            if not orden or orden[-1] != i:
                orden.append(i)
        if len(orden) > 1 and orden[0] == orden[-1]:
            orden.pop()
        centro = cara.representative_point()
        manzanas.append([int(round(centro.x)), int(round(centro.y)), lados(orden, aristas, grado, metros)])

    nombres = sorted({n for _, n, _ in aristas if n})
    indice = {n: i for i, n in enumerate(nombres)}
    archivo = {
        'nombres': nombres,
        'tramos': [[indice.get(n, -1), [c for p in pts for c in p]] for pts, n, _ in aristas],
        'manzanas': sorted(manzanas, key=lambda m: (-m[1], m[0])),
    }
    with open(salida, 'w', encoding='utf-8') as f:
        json.dump(archivo, f, ensure_ascii=False, separators=(',', ':'))
    print(len(aristas), 'tramos,', len(manzanas), 'manzanas,', sum(len(m[2]) for m in manzanas), 'cuadras')


def unir(tramos, datos):
    aristas = {}
    en = defaultdict(set)
    for i, (g, (nombre, calle)) in enumerate(zip(tramos, datos)):
        pts = [(int(round(x)), int(round(y))) for x, y in g.coords]
        aristas[i] = (pts, nombre, calle)
        en[pts[0]].add(i)
        en[pts[-1]].add(i)
    for nodo in list(en):
        ids = [i for i in en[nodo]]
        if len(ids) != 2:
            continue
        a, b = ids
        (pa, na, ca), (pb, nb, cb) = aristas[a], aristas[b]
        if (na, ca) != (nb, cb) or pa[0] == pa[-1] or pb[0] == pb[-1]:
            continue
        pa = pa if pa[-1] == nodo else pa[::-1]
        pb = pb if pb[0] == nodo else pb[::-1]
        aristas[a] = (pa + pb[1:], na, ca)
        del aristas[b]
        en[pb[-1]].discard(b)
        en[pb[-1]].add(a)
        en[nodo] = set()
    return list(aristas.values())


def lados(orden, aristas, grado, metros):
    """Junta los tramos del borde de una manzana en sus cuadras (una por lado)."""
    n = len(orden)
    if n == 1:
        return [orden]

    def sentido(k):
        pts = aristas[orden[k]][0]
        sig = aristas[orden[(k + 1) % n]][0]
        if n == 2:
            return pts if k == 0 or pts[0] == aristas[orden[0]][0][-1] else pts[::-1]
        return pts if pts[-1] in (sig[0], sig[-1]) else pts[::-1]

    recorridos = [[metros(p) for p in sentido(k)] for k in range(n)]
    largo = lambda k: sum(math.dist(a, b) for a, b in zip(recorridos[k], recorridos[k][1:]))

    def esquina(k):
        """¿Hay esquina entre el tramo k y el siguiente?"""
        a, b = recorridos[k], recorridos[(k + 1) % n]
        r1 = math.atan2(a[-1][1] - a[0][1], a[-1][0] - a[0][0])
        r2 = math.atan2(b[-1][1] - b[0][1], b[-1][0] - b[0][0])
        giro = abs(math.degrees(math.remainder(r2 - r1, 2 * math.pi)))
        otra = aristas[orden[k]][1] != aristas[orden[(k + 1) % n]][1]
        return giro > GIRO_ESQUINA or (otra and giro > 20)

    cortes = [k for k in range(n) if esquina(k)]
    if not cortes:
        return [orden]
    grupos = []
    for c, k in enumerate(cortes):
        hasta = cortes[(c + 1) % len(cortes)]
        g, j = [], (k + 1) % n
        while True:
            g.append(j)
            if j == hasta:
                break
            j = (j + 1) % n
        grupos.append(g)
    while len(grupos) > 1:
        medidas = [sum(largo(k) for k in g) for g in grupos]
        i = medidas.index(min(medidas))
        if medidas[i] >= LADO_MINIMO:
            break
        # El corto se suma al vecino más corto de los dos.
        ant, sig = (i - 1) % len(grupos), (i + 1) % len(grupos)
        if medidas[ant] <= medidas[sig]:
            grupos[ant] = grupos[ant] + grupos[i]
        else:
            grupos[sig] = grupos[i] + grupos[sig]
        del grupos[i]
    return [[orden[k] for k in g] for g in grupos]


if __name__ == '__main__':
    main(*sys.argv[1:3])
