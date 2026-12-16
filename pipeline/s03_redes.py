"""Paso 3: redes espaciales de manzanas y métricas de segregación.

Para cada municipio (manzanas con centroide y con personas) se construyen varias
redes de vecindad y, para cada variable de segregación (variables.SEGREGACION),
se calculan métricas de red y métricas clásicas de segregación.

Redes (parámetros en GRAFOS):
  delaunay         triangulación de Delaunay de los centroides (método del proyecto original)
  delaunay_podado  Delaunay sin aristas más largas que L metros (evita puentes artificiales)
  knn              k vecinos más cercanos (simetrizado)
  radio            todas las manzanas a menos de R metros
  mst              árbol de expansión mínima euclidiano (subgrafo del Delaunay; n-1 aristas)

Métricas por (municipio, red, variable):
  modularidad      Q de Newman de la partición por grupo mayoritario de cada manzana
  modularidad_suave  Q con pertenencia difusa (proporciones), no pierde información de mezcla
  asortatividad    r de Newman (atributo categórico = grupo mayoritario)
  asort_num        correlación del puntaje ordinal entre manzanas vecinas (vars ordinales)
  freeman          índice de segregación de Freeman: 1 - (lazos entre grupos observados / esperados)
  moran            I de Moran del puntaje ordinal (autocorrelación espacial)
  D, H             índices clásicos sin espacio: disimilitud multigrupo y entropía de Theil
Métricas estructurales por (municipio, red): nodos, aristas, grado medio, densidad,
componentes, % en componente gigante, clustering medio, longitud media de arista.

Uso: python s03_redes.py [--dptos 11 76] [--min-manzanas 10]
"""
import argparse
import json

import numpy as np
import polars as pl
from scipy.sparse import coo_matrix, csr_matrix
from scipy.sparse.csgraph import connected_components, minimum_spanning_tree
from scipy.spatial import Delaunay, cKDTree

import config as C
from variables import SEGREGACION

c = pl.col
GRAFOS = {
    "delaunay": {"nombre": "Delaunay"},
    "delaunay_podado": {"nombre": "Delaunay podado (≤ 400 m)", "L": 400},
    "knn": {"nombre": "k vecinos más cercanos (k = 6)", "k": 6},
    "radio": {"nombre": "Radio fijo (≤ 250 m)", "R": 250},
    "mst": {"nombre": "Árbol de expansión mínima (MST)"},
}
MZ_DIR = C.DATA_DIR / "manzanas"
OUT = C.SITE_DATA


def proyectar(lat, lon):
    lat0 = np.deg2rad(lat.mean())
    return np.c_[lon * 111_320 * np.cos(lat0), lat * 110_540]


def aristas(xy, tipo):
    n = len(xy)
    if n < 3:
        return np.empty((0, 2), dtype=np.int64)
    if tipo == "mst":
        e = aristas(xy, "delaunay")  # el MST euclidiano está contenido en el Delaunay
        if len(e) == 0:
            return e
        L = np.linalg.norm(xy[e[:, 0]] - xy[e[:, 1]], axis=1) + 1e-9
        T = minimum_spanning_tree(coo_matrix((L, (e[:, 0], e[:, 1])), shape=(n, n))).tocoo()
        return np.unique(np.sort(np.c_[T.row, T.col], axis=1), axis=0)
    if tipo.startswith("delaunay"):
        try:
            tri = Delaunay(xy)
        except Exception:
            return np.empty((0, 2), dtype=np.int64)
        s = tri.simplices
        e = np.vstack([s[:, [0, 1]], s[:, [1, 2]], s[:, [0, 2]]])
    elif tipo == "knn":
        k = min(GRAFOS["knn"]["k"], n - 1)
        _, idx = cKDTree(xy).query(xy, k=k + 1)
        e = np.c_[np.repeat(np.arange(n), k), idx[:, 1:].ravel()]
    elif tipo == "radio":
        e = cKDTree(xy).query_pairs(GRAFOS["radio"]["R"], output_type="ndarray")
    e = np.sort(e, axis=1)
    e = e[e[:, 0] != e[:, 1]]
    e = np.unique(e, axis=0)
    if tipo == "delaunay_podado":
        L = np.linalg.norm(xy[e[:, 0]] - xy[e[:, 1]], axis=1)
        e = e[L <= GRAFOS["delaunay_podado"]["L"]]
    return e


def estructura(e, n, xy):
    m = len(e)
    if m == 0:
        return {"nodos": n, "aristas": 0, "grado_medio": 0, "densidad": 0, "componentes": n,
                "gigante": round(1 / max(n, 1), 4), "clustering": 0, "long_media_m": None}
    A = coo_matrix((np.ones(2 * m), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    ncomp, lab = connected_components(A, directed=False)
    deg = np.asarray(A.sum(1)).ravel()
    tri = np.asarray((A @ A).multiply(A).sum(1)).ravel() / 2
    pos = deg >= 2
    cl = np.zeros(n)
    cl[pos] = 2 * tri[pos] / (deg[pos] * (deg[pos] - 1))
    L = np.linalg.norm(xy[e[:, 0]] - xy[e[:, 1]], axis=1)
    return {"nodos": n, "aristas": m, "grado_medio": round(2 * m / n, 3),
            "densidad": round(2 * m / (n * (n - 1)), 6) if n > 1 else 0, "componentes": int(ncomp),
            "gigante": round(np.bincount(lab).max() / n, 4), "clustering": round(float(cl.mean()), 4),
            "long_media_m": round(float(L.mean()), 1)}


def metricas_segregacion(e, S, t, ordinal):
    """S: matriz n x g de conteos por grupo; t: totales por manzana (>0)."""
    n, g = S.shape
    P = S / t[:, None]                      # proporciones
    T = t.sum()
    pi = S.sum(0) / T                       # proporción global
    out = {}
    # --- clásicos (sin espacio) ---
    Ig = (pi * (1 - pi)).sum()
    out["D"] = round(float((t[:, None] * np.abs(P - pi)).sum() / (2 * T * Ig)), 4) if Ig > 0 else None
    E = -(pi[pi > 0] * np.log(pi[pi > 0])).sum()
    with np.errstate(divide="ignore", invalid="ignore"):
        Ei = -np.nansum(np.where(P > 0, P * np.log(P), 0), axis=1)
    out["H"] = round(float((t * (E - Ei)).sum() / (E * T)), 4) if E > 0 else None
    if len(e) == 0:
        return out
    i, j = e[:, 0], e[:, 1]
    m = len(e)
    deg = np.bincount(np.r_[i, j], minlength=n).astype(float)
    # --- grupo mayoritario ---
    lab = P.argmax(1)
    # modularidad de Newman para la partición 'lab'
    same = lab[i] == lab[j]
    dsum = np.bincount(lab, weights=deg, minlength=g)
    Q = same.sum() / m - ((dsum / (2 * m)) ** 2).sum()
    out["modularidad"] = round(float(Q), 4)
    # modularidad suave: (1/2m) sum_ij (A_ij - k_i k_j / 2m) s_i·s_j
    inner = (P[i] * P[j]).sum(1).sum() * 2
    Kv = (deg[:, None] * P).sum(0)
    out["modularidad_suave"] = round(float((inner - (Kv ** 2).sum() / (2 * m)) / (2 * m)), 4)
    # asortatividad categórica (Newman 2003)
    M = np.zeros((g, g))
    np.add.at(M, (lab[i], lab[j]), 1)
    M = (M + M.T) / (2 * m)
    a = M.sum(1)
    den = 1 - (a ** 2).sum()
    out["asortatividad"] = round(float((np.trace(M) - (a ** 2).sum()) / den), 4) if den > 1e-12 else None
    # Freeman: lazos entre grupos observados vs esperados por asignación aleatoria
    nk = np.bincount(lab, minlength=g).astype(float)
    p_cross = 1 - (nk * (nk - 1)).sum() / (n * (n - 1)) if n > 1 else 0
    obs_cross = (~same).sum() / m
    out["freeman"] = round(float(1 - obs_cross / p_cross), 4) if p_cross > 0 else None
    # --- puntaje ordinal ---
    if ordinal and g > 1:
        score = (P * np.arange(g)).sum(1) / (g - 1)
        x = np.r_[score[i], score[j]]
        y = np.r_[score[j], score[i]]
        out["asort_num"] = round(float(np.corrcoef(x, y)[0, 1]), 4) if x.std() > 0 else None
        z = score - score.mean()
        den = (z ** 2).sum()
        out["moran"] = round(float(n / (2 * m) * (2 * (z[i] * z[j]).sum()) / den), 4) if den > 0 else None
    return out


def procesar_dpto(dpto, geo, min_mz):
    p = MZ_DIR / f"dpto={dpto:02d}.parquet"
    if not p.exists():
        return [], None
    mz = pl.read_parquet(p).filter((c("UA_CLASE") == 1) & (c("n_personas") > 0))
    mz = mz.join(geo, left_on="COD_DANE_ANM", right_on="COD_DANE_A", how="inner")
    filas, red_json = [], {"mpios": {}}
    for (mpio,), d in mz.sort("COD_DANE_ANM").group_by(["COD_MPIO"], maintain_order=True):
        n = d.height
        if n < min_mz:
            continue
        lat, lon = d["LATITUD"].to_numpy(), d["LONGITUD"].to_numpy()
        xy = proyectar(lat, lon)
        nodo = {"cod": d["COD_DANE_ANM"].to_list(), "lat": np.round(lat, 5).tolist(),
                "lon": np.round(lon, 5).tolist(), "pob": d["n_personas"].to_list(), "attr": {}}
        edges = {}
        for tipo in GRAFOS:
            e = aristas(xy, tipo)
            edges[tipo] = e
            base = {"mpio": int(mpio), "grafo": tipo, **estructura(e, n, xy)}
            for nombre, s in SEGREGACION.items():
                cols = [f"{nombre}__{k}" for k in range(len(s["grupos"]))]
                S = d.select(cols).to_numpy().astype(float)
                t = S.sum(1)
                ok = t > 0
                if ok.sum() < 3:
                    continue
                # Sub-red sólo con manzanas que tienen población en el universo de la variable
                remap = -np.ones(n, dtype=np.int64)
                remap[ok] = np.arange(ok.sum())
                ee = remap[e] if len(e) else e
                ee = ee[(ee >= 0).all(1)] if len(ee) else ee
                met = metricas_segregacion(ee, S[ok], t[ok], s["ordinal"])
                filas.append({**base, "var": nombre, "pob_universo": int(t.sum()), **met})
        # Atributos por nodo para el mapa (grupo mayoritario y puntaje 0-100)
        for nombre, s in SEGREGACION.items():
            cols = [f"{nombre}__{k}" for k in range(len(s["grupos"]))]
            S = d.select(cols).to_numpy().astype(float)
            t = S.sum(1)
            lab = np.where(t > 0, S.argmax(1), -1)
            item = {"may": lab.tolist(),
                    "pmay": np.where(t > 0, np.round(100 * S.max(1) / np.maximum(t, 1)), 0).astype(int).tolist()}
            if s["ordinal"]:
                g = S.shape[1]
                sc = np.where(t > 0, (S * np.arange(g)).sum(1) / np.maximum(t, 1) / (g - 1) * 100, -1)
                item["score"] = np.round(sc).astype(int).tolist()
            nodo["attr"][nombre] = item
        # Al mapa sólo van Delaunay y kNN: el Delaunay podado y el MST se derivan en el navegador
        # filtrando por longitud y el de radio es demasiado denso para dibujarlo.
        nodo["edges"] = {k: edges[k].ravel().tolist() for k in ("delaunay", "knn")}
        nodo["L_podado"] = GRAFOS["delaunay_podado"]["L"]
        red_json["mpios"][int(mpio)] = nodo
    return filas, red_json


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dptos", nargs="*", type=int, default=None)
    ap.add_argument("--min-manzanas", type=int, default=10)
    a = ap.parse_args()
    disponibles = sorted(int(p.stem.split("=")[1]) for p in MZ_DIR.glob("dpto=*.parquet"))
    dptos = [d for d in (a.dptos or disponibles) if d in disponibles]
    geo = pl.read_csv(C.DATOS_GEO, schema_overrides={"COD_DANE_A": pl.Utf8, "LATITUD": pl.Float64,
                                                     "LONGITUD": pl.Float64}, infer_schema_length=0)
    geo = geo.select("COD_DANE_A", c("LATITUD").cast(pl.Float64), c("LONGITUD").cast(pl.Float64))
    metricas_path = OUT / "redes_metricas.json"
    previas = []
    if metricas_path.exists() and a.dptos:
        old = json.loads(metricas_path.read_text(encoding="utf-8"))
        previas = [r for r in old["filas"] if r["mpio"] // 1000 not in dptos]
    filas = list(previas)
    for d in dptos:
        f, red = procesar_dpto(d, geo, a.min_manzanas)
        filas += f
        if red:
            json.dump(red, open(OUT / f"red_{d:02d}.json", "w", encoding="utf-8"), separators=(",", ":"))
        print(f"[{d:02d}] municipios con red: {len(red['mpios']) if red else 0}, filas métricas: {len(f)}")
    json.dump({"grafos": {k: v["nombre"] for k, v in GRAFOS.items()}, "filas": filas},
              open(metricas_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
