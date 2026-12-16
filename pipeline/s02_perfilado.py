"""Paso 2: perfilado multinivel del censo.

Por departamento (con los Parquet de s01) genera:
  * Cubo de frecuencias: conteo por (municipio, clase, sexo, grupo de edad, variable, valor).
    Valores especiales: -1 = NO APLICA (vacío justificado por el flujo), -2 = FALTANTE.
  * Cruces: tablas de contingencia y matriz de asociación (V de Cramér, información
    mutua normalizada) entre variables de personas, hogares y viviendas (nivel persona).
  * Enlace: completitud de las uniones entre tablas y con los centroides de manzana.
  * Manzanas: conteos por categoría de las variables de segregación (insumo de redes y ML).
Y a nivel nacional: los mismos cubos/cruces agregados por departamento y el catálogo.

Uso: python s02_perfilado.py [--dptos 11 76] [--rehacer]
Es incremental: reutiliza los departamentos cuyas salidas son más nuevas que sus Parquet.
"""
import argparse
import json
import math
import re
from collections import defaultdict

import numpy as np
import polars as pl

import config as C
from reglas_aplicabilidad import REGLAS, LLAVES
from variables import NUMERICAS, BINS, EDADG_EXPR, EDAD_GRUPOS, SEGREGACION

c = pl.col
DIC = json.loads((C.META_DIR / "diccionario.json").read_text(encoding="utf-8"))
OUT = C.SITE_DATA
MZ_DIR = C.DATA_DIR / "manzanas"
MZ_DIR.mkdir(exist_ok=True)

NO_CUBO = {"MGN"}            # sólo códigos geográficos
MAX_CATS_CRUCE = 40
DIMS = {"sexo", "edadg", "clase"}
MIN_N_CRUCE = 500   # pares con menos casos válidos no reportan asociación


def codigos_especiales(tabla, var):
    """Códigos 'No informa/No sabe' y 'No aplica' declarados en el diccionario."""
    cats = DIC.get(tabla, {}).get(var, {}).get("categorias", {})
    ni, na = [], []
    for k, v in cats.items():
        try:
            k = int(k)
        except ValueError:
            continue
        if re.search(r"no\s*informa|no\s*sabe", v, re.I):
            ni.append(k)
        elif re.search(r"no\s*aplica", v, re.I):
            na.append(k)
    return ni, na


def leer(tabla, dpto):
    p = C.PARQUET_DIR / tabla / f"dpto={dpto:02d}.parquet"
    return pl.read_parquet(p) if p.exists() else None


def contenido(df, tabla):
    return [v for v in df.columns if v not in LLAVES and v not in DIMS and not v.startswith("_")]


def codificar(df, tabla):
    """Reemplaza cada variable de contenido por su código de cubo (-1 NA, -2 faltante)."""
    reglas = REGLAS.get(tabla, {})
    exprs = []
    for v in contenido(df, tabla):
        col = c(v)
        if df.schema[v] == pl.Utf8:
            col = col.cast(pl.Int32, strict=False)
        if v in BINS:
            col = (col // BINS[v]) * BINS[v]
        _, na_codes = codigos_especiales(tabla, v)
        if na_codes:  # códigos explícitos de 'No aplica' -> -1
            col = pl.when(col.is_in(na_codes)).then(-1).otherwise(col)
        if v in reglas:
            aplica = reglas[v][0].fill_null(False)
            e = pl.when(c(v).is_null() & ~aplica).then(-1).when(c(v).is_null()).then(-2).otherwise(col)
        else:
            e = pl.when(c(v).is_null()).then(-2).otherwise(col)
        exprs.append(e.cast(pl.Int32).alias(v))
    return df.with_columns(exprs)


def cubo(df, tabla, dims):
    """Devuelve DataFrame largo (dims..., var, val, n)."""
    partes = []
    for v in contenido(df, tabla):
        g = df.group_by(dims + [v]).len().rename({v: "val", "len": "n"})
        partes.append(g.with_columns(pl.lit(v).alias("var")))
    return pl.concat(partes, how="vertical_relaxed")


def cubo_a_json(cub, geo_col):
    """Formato columnar compacto por variable."""
    out = {}
    for (v,), g in cub.sort("var").group_by(["var"], maintain_order=True):
        d = {"g": g[geo_col].to_list(), "c": g["clase"].to_list(), "val": g["val"].to_list(), "n": g["n"].to_list()}
        if "sexo" in g.columns:
            d["s"] = g["sexo"].to_list()
            d["e"] = g["edadg"].to_list()
        out[v] = d
    return out


# ---------------------------------------------------------------- cruces
def tabla_persona(per, hog, viv):
    """Une variables de hogar y vivienda a cada persona (ya codificadas)."""
    hv = [v for v in contenido(hog, "HOG") if v not in ("H_NROHOG", "UA_CLASE")]
    vv = [v for v in contenido(viv, "VIV") if v != "UA_CLASE"]
    x = per.join(hog.select(["COD_ENCUESTAS", "H_NROHOG"] + hv),
                 left_on=["COD_ENCUESTAS", "P_NROHOG"], right_on=["COD_ENCUESTAS", "H_NROHOG"], how="left")
    x = x.join(viv.select(["COD_ENCUESTAS"] + vv), on="COD_ENCUESTAS", how="left")
    return x


def vars_cruce(x, catalogo_vals):
    vs = []
    for tabla, df_vars in catalogo_vals.items():
        for v in df_vars:
            if v in x.columns and v not in LLAVES:
                vs.append((tabla, v))
    return vs


def cruces(x, lista, especiales):
    """Tablas de contingencia (sólo valores válidos) para todos los pares."""
    cods, cats = {}, {}
    for tabla, v in lista:
        a = x[v].to_numpy()
        a = np.where(np.isnan(a.astype(float)), -9, a).astype(np.int64) if a.dtype.kind == "f" else a.astype(np.int64)
        ni = especiales.get(v, [])
        valid = (a >= 0) & ~np.isin(a, ni)
        vals = np.unique(a[valid])
        if len(vals) < 2 or len(vals) > MAX_CATS_CRUCE:
            continue
        lut = np.full(int(vals.max()) + 2, -1, dtype=np.int64)
        lut[vals] = np.arange(len(vals))
        idx = np.full(a.shape, -1, dtype=np.int64)
        idx[valid] = lut[a[valid]]
        cods[v] = idx
        cats[v] = vals.tolist()
    names = list(cods)
    tablas = {}
    for i in range(len(names)):
        for j in range(i + 1, len(names)):
            a, b = cods[names[i]], cods[names[j]]
            ka, kb = len(cats[names[i]]), len(cats[names[j]])
            m = (a >= 0) & (b >= 0)
            if not m.any():
                continue
            t = np.bincount(a[m] * kb + b[m], minlength=ka * kb).reshape(ka, kb)
            tablas[(names[i], names[j])] = t
    return cats, tablas


def asociacion(t):
    t = t.astype(float)
    n = t.sum()
    if n == 0:
        return None, None
    r, k = t.sum(1), t.sum(0)
    t = t[r > 0][:, k > 0]
    r, k = t.sum(1), t.sum(0)
    if min(t.shape) < 2:
        return 0.0, 0.0
    e = np.outer(r, k) / n
    chi2 = ((t - e) ** 2 / e).sum()
    v = math.sqrt(chi2 / n / (min(t.shape) - 1))
    p = t / n
    pr, pk = r / n, k / n
    nz = p > 0
    mi = (p[nz] * np.log(p[nz] / np.outer(pr, pk)[nz])).sum()
    ha = -(pr * np.log(pr)).sum()
    hb = -(pk * np.log(pk)).sum()
    nmi = mi / math.sqrt(ha * hb) if ha > 0 and hb > 0 else 0.0
    return round(v, 4), round(float(nmi), 4)


def cruces_a_json(cats, tablas):
    names = sorted({a for a, _ in tablas} | {b for _, b in tablas})
    pos = {v: i for i, v in enumerate(names)}
    V = [[None] * len(names) for _ in names]
    NMI = [[None] * len(names) for _ in names]
    N = [[0] * len(names) for _ in names]
    tj = {}
    for (a, b), t in tablas.items():
        n = int(t.sum())
        N[pos[a]][pos[b]] = N[pos[b]][pos[a]] = n
        v, nmi = asociacion(t) if n >= MIN_N_CRUCE else (None, None)
        V[pos[a]][pos[b]] = V[pos[b]][pos[a]] = v
        NMI[pos[a]][pos[b]] = NMI[pos[b]][pos[a]] = nmi
        tj[f"{a}|{b}"] = t.tolist()
    for i in range(len(names)):
        V[i][i] = NMI[i][i] = 1.0
    return {"vars": names, "cats": {v: cats[v] for v in names}, "V": V, "NMI": NMI, "N": N, "tablas": tj}


# ---------------------------------------------------------------- enlace
def enlace(viv, hog, per, mgn, geo_ids):
    viv_ok = viv.with_columns(
        (c("UVA_USO_UNIDAD").is_in([1, 2]) & (c("V_CON_OCUP") == 1)).alias("_ocup"))
    v = viv_ok.group_by("COD_MPIO").agg(viviendas=pl.len(), viv_ocupadas=c("_ocup").sum(),
                                         viv_lea=(c("UVA_USO_UNIDAD") == 4).sum())
    h = hog.group_by("COD_MPIO").agg(hogares=pl.len())
    p0 = per.join(hog.select("COD_ENCUESTAS", "H_NROHOG").with_columns(pl.lit(True).alias("_h")),
                  left_on=["COD_ENCUESTAS", "P_NROHOG"], right_on=["COD_ENCUESTAS", "H_NROHOG"], how="left")
    m = mgn.select("COD_ENCUESTAS", "COD_DANE_ANM").with_columns(
        c("COD_DANE_ANM").is_in(geo_ids).alias("_geo"))
    p0 = p0.join(m, on="COD_ENCUESTAS", how="left")
    p = p0.group_by("COD_MPIO").agg(
        personas=pl.len(),
        per_cabecera=(c("UA_CLASE") == 1).sum(),
        per_cpoblado=(c("UA_CLASE") == 2).sum(),
        per_rural_disperso=(c("UA_CLASE") == 3).sum(),
        per_lea=c("P_NROHOG").is_null().sum(),
        per_con_hogar=c("_h").fill_null(False).sum(),
        per_con_mgn=c("COD_DANE_ANM").is_not_null().sum(),
        per_con_centroide=c("_geo").fill_null(False).sum(),
    )
    mz = mgn.filter(c("UA_CLASE") != 3).select("COD_MPIO", "UA_CLASE", "COD_DANE_ANM").unique().with_columns(
        c("COD_DANE_ANM").is_in(geo_ids).alias("_geo")).group_by("COD_MPIO").agg(
        manzanas=pl.len(), manzanas_cab=(c("UA_CLASE") == 1).sum(), manzanas_con_centroide=c("_geo").sum())
    rd = mgn.filter(c("UA_CLASE") == 3).group_by("COD_MPIO").agg(
        secciones_rurales=c("COD_DANE_ANM").n_unique())
    out = v.join(h, on="COD_MPIO", how="full", coalesce=True)
    for t in (p, mz, rd):
        out = out.join(t, on="COD_MPIO", how="full", coalesce=True)
    return out.fill_null(0).sort("COD_MPIO")


# ---------------------------------------------------------------- manzanas
def manzanas(viv, per, mgn):
    """Conteos por categoría (variables de SEGREGACION) por COD_DANE_ANM."""
    key = mgn.select("COD_ENCUESTAS", "COD_DANE_ANM", "COD_MPIO", "UA_CLASE")
    base = {"PER": per.join(key.drop("COD_MPIO", "UA_CLASE"), on="COD_ENCUESTAS", how="inner"),
            "VIV": viv.join(key.drop("COD_MPIO", "UA_CLASE"), on="COD_ENCUESTAS", how="inner")}
    res = key.group_by("COD_DANE_ANM").agg(COD_MPIO=c("COD_MPIO").first(), UA_CLASE=c("UA_CLASE").first(),
                                            n_unidades=pl.len())
    res = res.join(base["PER"].group_by("COD_DANE_ANM").agg(n_personas=pl.len()), on="COD_DANE_ANM", how="left")
    for nombre, s in SEGREGACION.items():
        d = base[s["tabla"]].filter(s["universo"])
        aggs = [(c(s["var"]).is_in(cods)).sum().alias(f"{nombre}__{i}")
                for i, cods in enumerate(s["grupos"].values())]
        res = res.join(d.group_by("COD_DANE_ANM").agg(aggs), on="COD_DANE_ANM", how="left")
    return res.fill_null(0)


# ---------------------------------------------------------------- principal
def procesar_dpto(dpto, geo_ids):
    viv, hog, fall, per, mgn = (leer(t, dpto) for t in ["VIV", "HOG", "FALL", "PER", "MGN"])
    if per is None:
        return None
    print(f"[{dpto:02d}] personas={per.height:,}")
    # Manzanas (con valores crudos) antes de codificar
    mz = manzanas(viv, per, mgn)
    mz.write_parquet(MZ_DIR / f"dpto={dpto:02d}.parquet")
    enl = enlace(viv, hog, per, mgn, geo_ids)

    perc = codificar(per, "PER").with_columns(sexo=c("P_SEXO").cast(pl.Int8), edadg=EDADG_EXPR,
                                               clase=c("UA_CLASE"))
    vivc = codificar(viv, "VIV").with_columns(clase=c("UA_CLASE"))
    hogc = codificar(hog, "HOG").with_columns(clase=c("UA_CLASE"))
    fallc = codificar(fall, "FALL").with_columns(clase=c("UA_CLASE"))

    cubos = {
        "PER": cubo(perc.drop("UA_CLASE"), "PER", ["COD_MPIO", "clase", "sexo", "edadg"]),
        "VIV": cubo(vivc.drop("UA_CLASE"), "VIV", ["COD_MPIO", "clase"]),
        "HOG": cubo(hogc.drop("UA_CLASE"), "HOG", ["COD_MPIO", "clase"]),
        "FALL": cubo(fallc.drop("UA_CLASE"), "FALL", ["COD_MPIO", "clase"]),
    }
    # Completitud de columnas del MGN (sólo conteo de vacíos)
    mgn_nulls = {v: int(mgn[v].null_count()) for v in mgn.columns}

    # Cruces a nivel persona (persona + su hogar + su vivienda)
    x = tabla_persona(perc.drop("sexo", "edadg", "clase"), hogc.drop("clase"), vivc.drop("clase"))
    especiales = {}
    lista = []
    for tabla, df in (("PER", per), ("HOG", hog), ("VIV", viv)):
        for v in contenido(df, tabla):
            if tabla == "HOG" and v == "H_NROHOG":
                continue
            if v in ("UA_CLASE",):
                continue
            especiales[v] = codigos_especiales(tabla, v)[0]
            lista.append((tabla, v))
    lista.append(("PER", "UA_CLASE"))
    cats, tablas = cruces(x, lista, especiales)

    json.dump({"dpto": dpto, "cubo": {t: cubo_a_json(cb, "COD_MPIO") for t, cb in cubos.items()},
               "mgn_nulls": mgn_nulls, "mgn_n": mgn.height,
               "enlace": enl.to_dict(as_series=False)},
              open(OUT / f"dpto_{dpto:02d}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    json.dump(cruces_a_json(cats, tablas), open(OUT / f"cruces_{dpto:02d}.json", "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    return _nac(cubos), cats, tablas, mgn_nulls, mgn.height, enl


def _nac(cubos):
    """Agrega el cubo municipal a nivel departamento (geo = dpto)."""
    return {t: cb.with_columns(c("COD_MPIO") // 1000).rename({"COD_MPIO": "dpto"})
            .group_by([k for k in cb.columns if k not in ("n", "COD_MPIO")] + ["dpto"]).agg(c("n").sum())
            for t, cb in cubos.items()}


def salidas_vigentes(dpto):
    """True si las salidas del departamento son más nuevas que sus Parquet (se pueden reutilizar)."""
    outs = [OUT / f"dpto_{dpto:02d}.json", OUT / f"cruces_{dpto:02d}.json", MZ_DIR / f"dpto={dpto:02d}.parquet"]
    ins = [C.PARQUET_DIR / t / f"dpto={dpto:02d}.parquet" for t in C.TABLAS]
    if not all(o.exists() for o in outs):
        return False
    return min(o.stat().st_mtime for o in outs) > max(i.stat().st_mtime for i in ins)


def cargar_dpto(dpto):
    """Reconstruye lo que devolvería procesar_dpto a partir de los JSON ya generados."""
    dj = json.loads((OUT / f"dpto_{dpto:02d}.json").read_text(encoding="utf-8"))
    cj = json.loads((OUT / f"cruces_{dpto:02d}.json").read_text(encoding="utf-8"))
    cubos = {}
    for t, vs in dj["cubo"].items():
        partes = []
        for v, d in vs.items():
            cols = {"COD_MPIO": d["g"], "clase": d["c"]}
            if "s" in d:
                cols.update({"sexo": d["s"], "edadg": d["e"]})
            cols.update({"val": d["val"], "n": d["n"]})
            partes.append(pl.DataFrame(cols).with_columns(pl.lit(v).alias("var")))
        if partes:
            cubos[t] = pl.concat(partes, how="vertical_relaxed")
    tablas = {}
    for k, t in cj["tablas"].items():
        va, vb = k.split("|")
        tablas[(va, vb)] = np.array(t, dtype=np.int64)
    enl = pl.DataFrame(dj["enlace"])
    print(f"[{dpto:02d}] reutilizado")
    return _nac(cubos), cj["cats"], tablas, dj["mgn_nulls"], dj["mgn_n"], enl


def estadisticos(vals, ns, ni):
    """Media, desviación y cuantiles ponderados de los valores válidos."""
    v = np.array(vals, dtype=float)
    n = np.array(ns, dtype=float)
    m = (v >= 0) & ~np.isin(v, ni)
    v, n = v[m], n[m]
    if n.sum() == 0:
        return {}
    o = np.argsort(v)
    v, n = v[o], n[o]
    cum = np.cumsum(n) / n.sum()
    q = lambda p: float(v[np.searchsorted(cum, p)])
    mean = float((v * n).sum() / n.sum())
    sd = float(math.sqrt(((v - mean) ** 2 * n).sum() / n.sum()))
    return {"media": round(mean, 3), "sd": round(sd, 3), "min": float(v[0]), "p25": q(.25),
            "p50": q(.5), "p75": q(.75), "max": float(v[-1])}


def construir_catalogo(nac_cubos, mgn_nulls, mgn_n):
    cat = []
    for tabla in ["VIV", "HOG", "FALL", "PER", "MGN"]:
        for v, meta in DIC.get(tabla, {}).items():
            if v in LLAVES and tabla != "MGN":
                continue
            ni, _ = codigos_especiales(tabla, v)
            regla = REGLAS.get(tabla, {}).get(v)
            item = {"tabla": tabla, "var": v, "etiqueta": meta["etiqueta"], "pregunta": meta["pregunta"],
                    "categorias": meta["categorias"], "no_informa": ni,
                    "regla": regla[1] if regla else None,
                    "tipo": "numérica" if v in NUMERICAS else ("código" if len(meta["categorias"]) > 40 else "categórica"),
                    "bin": BINS.get(v)}
            if tabla == "MGN":
                item.update({"n": mgn_n, "faltante": mgn_nulls.get(v, 0), "no_aplica": 0, "no_inf": 0,
                             "validos": mgn_n - mgn_nulls.get(v, 0), "tipo": "geográfica"})
            else:
                cb = nac_cubos.get(tabla)
                if cb is None:
                    continue
                g = cb.filter(c("var") == v).group_by("val").agg(c("n").sum()).sort("val")
                if g.height == 0:
                    continue
                vals, ns = g["val"].to_list(), g["n"].to_list()
                tot = sum(ns)
                na = sum(n for x, n in zip(vals, ns) if x == -1)
                fa = sum(n for x, n in zip(vals, ns) if x == -2)
                nin = sum(n for x, n in zip(vals, ns) if x in ni)
                item.update({"n": tot, "no_aplica": na, "faltante": fa, "no_inf": nin,
                             "validos": tot - na - fa - nin,
                             "distintos": len([x for x in vals if x >= 0 and x not in ni])})
                if v in NUMERICAS:
                    item["stats"] = estadisticos(vals, ns, ni)
            cat.append(item)
    return cat


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dptos", nargs="*", type=int, default=None)
    ap.add_argument("--rehacer", action="store_true",
                    help="recalcula todos los departamentos aunque sus salidas estén al día")
    a = ap.parse_args()
    disponibles = sorted(int(p.stem.split("=")[1]) for p in (C.PARQUET_DIR / "PER").glob("dpto=*.parquet"))
    dptos = [d for d in (a.dptos or disponibles) if d in disponibles]
    geo = pl.read_csv(C.DATOS_GEO, schema_overrides={"COD_DANE_A": pl.Utf8}, infer_schema_length=0)
    geo_ids = geo["COD_DANE_A"].implode()

    nac = defaultdict(list)
    cats_n, tablas_n = {}, {}
    mgn_nulls_n, mgn_n = defaultdict(int), 0
    enlaces = []
    for d in dptos:
        r = cargar_dpto(d) if not a.rehacer and salidas_vigentes(d) else procesar_dpto(d, geo_ids)
        if r is None:
            continue
        cub, cats, tablas, mn, mt, enl = r
        enlaces.append(enl)
        for t, cb in cub.items():
            nac[t].append(cb)
        # Sumar tablas de contingencia alineando categorías por valor
        for (va, vb), t in tablas.items():
            key = (va, vb)
            acc = tablas_n.setdefault(key, defaultdict(int))
            for i, x in enumerate(cats[va]):
                for j, y in enumerate(cats[vb]):
                    if t[i, j]:
                        acc[(x, y)] += int(t[i, j])
        for k, v in mn.items():
            mgn_nulls_n[k] += v
        mgn_n += mt

    nac_cubos = {t: pl.concat(v, how="diagonal_relaxed") for t, v in nac.items()}
    enl_all = pl.concat(enlaces, how="diagonal_relaxed").fill_null(0) if enlaces else None
    json.dump({"cubo": {t: cubo_a_json(cb.rename({"dpto": "geo"}), "geo") for t, cb in nac_cubos.items()},
               "enlace": enl_all.to_dict(as_series=False) if enl_all is not None else {}},
              open(OUT / "nacional.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    # Cruces nacionales
    cats_all, tabs_all = {}, {}
    for (va, vb), acc in tablas_n.items():
        xa = sorted({x for x, _ in acc}); xb = sorted({y for _, y in acc})
        cats_all.setdefault(va, set()).update(xa); cats_all.setdefault(vb, set()).update(xb)
    cats_all = {k: sorted(v) for k, v in cats_all.items()}
    for (va, vb), acc in tablas_n.items():
        ia = {x: i for i, x in enumerate(cats_all[va])}; ib = {y: j for j, y in enumerate(cats_all[vb])}
        t = np.zeros((len(ia), len(ib)), dtype=np.int64)
        for (x, y), n in acc.items():
            t[ia[x], ib[y]] = n
        tabs_all[(va, vb)] = t
    json.dump(cruces_a_json(cats_all, tabs_all), open(OUT / "cruces_nal.json", "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))

    catalogo = construir_catalogo(nac_cubos, mgn_nulls_n, mgn_n)
    mpios = pl.read_csv(C.LISTADO_MPIOS, infer_schema_length=0)
    def nombre(x):
        t = x.title()
        for w in (" De ", " Del ", " La ", " Las ", " Los ", " Y ", " El "):
            t = t.replace(w, w.lower())
        return t.replace("D.C.", "D.C.").replace(", D.c.", ", D.C.")
    mp = {int(r[2]): nombre(r[3]) for r in mpios.iter_rows()}
    meta = {
        "generado": __import__("datetime").date.today().isoformat(),
        "dptos": {d: C.DEPARTAMENTOS[d] for d in dptos},
        "dptos_todos": C.DEPARTAMENTOS,
        "mpios": {k: v for k, v in mp.items() if k // 1000 in dptos},
        "edad_grupos": EDAD_GRUPOS,
        "clases": {1: "Cabecera municipal", 2: "Centro poblado", 3: "Rural disperso"},
        "tablas": C.TABLA_NOMBRE,
        "catalogo": catalogo,
        "segregacion": {k: {"nombre": s["nombre"], "var": s["var"], "tabla": s["tabla"],
                            "grupos": list(s["grupos"]), "ordinal": s["ordinal"]} for k, s in SEGREGACION.items()},
    }
    json.dump(meta, open(OUT / "meta.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"Listo: {len(dptos)} departamentos, {len(catalogo)} variables en catálogo.")


if __name__ == "__main__":
    main()
