"""Paso 4: polígonos de las manzanas censales 2018 (cabeceras) para la vista "Construcción de la red".

Fuente: Marco Geoestadístico Nacional 2018 del DANE, servicio ArcGIS público
  MGN2018/Serv_CapaManzanaInt_2018 (capa "Manzana Censal").
Se piden por departamento y por páginas, generalizados en el servidor (~2 m) y se guardan
por municipio en docs/data/poligonos/pol_DDMMM.json con coordenadas enteras compactas:
  {"o": [lon0, lat0], "s": 1e-5, "p": [[anillo, ...], ...]}
  cada anillo es [x0, y0, dx1, dy1, dx2, dy2, ...] en unidades de 1e-5 grados (~1 m),
  x0/y0 relativos a "o" y el resto como diferencias con el vértice anterior.
Las respuestas crudas quedan en DATA_DIR/poligonos_crudo/ para no volver a pedirlas.

Uso: python s04_poligonos.py [--dptos 11 73] [--force]
"""
import argparse
import json
import time
from collections import defaultdict

import requests

import config as C

URL = ("https://geoportal.dane.gov.co/mparcgis/rest/services/MGN2018/"
       "Serv_CapaManzanaInt_2018/MapServer/0/query")
PAGINA = 2000
ESCALA = 1e5          # 1e-5 grados
GENERALIZAR = 0.00002  # grados (~2 m)
CRUDO = C.DATA_DIR / "poligonos_crudo"
OUT = C.SITE_DATA / "poligonos"


def pedir(params, intentos=5):
    for i in range(intentos):
        try:
            r = requests.get(URL, params=params, timeout=120)
            r.raise_for_status()
            d = r.json()
            if "error" in d:
                raise RuntimeError(d["error"])
            return d
        except Exception as e:  # red o servidor ocupado: reintento con espera creciente
            if i == intentos - 1:
                raise
            print(f"    reintento {i + 1}: {str(e)[:80]}")
            time.sleep(5 * (i + 1))


def descargar_dpto(dpto, force=False):
    dest = CRUDO / f"dpto={dpto:02d}.json"
    if dest.exists() and not force:
        return json.loads(dest.read_text(encoding="utf-8"))
    where = f"DPTO_CCDGO='{dpto:02d}'"  # el servicio rechaza filtros compuestos: la clase se filtra aquí
    feats, off = [], 0
    while True:
        d = pedir({"where": where, "outFields": "COD_DANE_A,MPIO_CDPMP,CLAS_CCDGO", "outSR": 4326,
                   "maxAllowableOffset": GENERALIZAR, "geometryPrecision": 5,
                   "orderByFields": "OBJECTID", "resultOffset": off,
                   "resultRecordCount": PAGINA, "f": "json"})
        fs = d.get("features", [])
        feats += [{"cod": f["attributes"]["COD_DANE_A"], "mpio": f["attributes"]["MPIO_CDPMP"],
                   "rings": f["geometry"]["rings"]} for f in fs
                  if f.get("geometry") and str(f["attributes"].get("CLAS_CCDGO")) == "1"]
        off += len(fs)
        if not fs or not d.get("exceededTransferLimit"):
            break
        time.sleep(0.5)  # ritmo moderado con el servidor público
    CRUDO.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(feats), encoding="utf-8")
    return feats


def compactar(feats):
    lon0 = min(x for f in feats for r in f["rings"] for x, _ in r)
    lat0 = min(y for f in feats for r in f["rings"] for _, y in r)
    o = [round(lon0, 5), round(lat0, 5)]
    pols = []
    for f in feats:
        anillos = []
        for r in f["rings"]:
            q = [(round((x - o[0]) * ESCALA), round((y - o[1]) * ESCALA)) for x, y in r]
            if len(q) > 1 and q[0] == q[-1]:
                q = q[:-1]  # el anillo se cierra al dibujar
            if len(q) < 3:
                continue
            flat = [q[0][0], q[0][1]]
            for (a, b), (cx, cy) in zip(q, q[1:]):
                flat += [cx - a, cy - b]
            anillos.append(flat)
        if anillos:
            pols.append(anillos)
    return {"o": o, "s": 1 / ESCALA, "p": pols}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dptos", nargs="*", type=int, default=None)
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    dptos = a.dptos or sorted(C.DEPARTAMENTOS)
    OUT.mkdir(parents=True, exist_ok=True)
    total = 0
    for d in dptos:
        t0 = time.time()
        feats = descargar_dpto(int(d), a.force)
        por_mpio = defaultdict(list)
        for f in feats:
            por_mpio[f["mpio"]].append(f)
        for m, fs in por_mpio.items():
            (OUT / f"pol_{m}.json").write_text(json.dumps(compactar(fs), separators=(",", ":")),
                                               encoding="utf-8")
        total += len(feats)
        print(f"[{int(d):02d}] {len(feats):,} manzanas, {len(por_mpio)} municipios ({time.time() - t0:.0f}s)")
    print(f"Listo: {total:,} polígonos de manzana")


if __name__ == "__main__":
    main()
