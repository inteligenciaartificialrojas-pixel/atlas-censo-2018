"""Paso 1: convierte los CSV del DANE (por departamento) a Parquet.

Busca, para cada departamento, en este orden:
  1. CSV ya descomprimidos en RAW_DIR o EXTRA_SOURCES (cualquier subcarpeta).
  2. ZIP en RAW_DIR o en la carpeta de Descargas (config.ZIP_DIRS):
     XX_Nombre.zip (contiene XX_Nombre_CSV.zip) o XX_Nombre_CSV.zip.
Salida: PARQUET_DIR/<TABLA>/dpto=XX.parquet. Idempotente (salta lo ya convertido;
use --force para rehacer).

Uso: python s01_ingesta.py [--dptos 11 76] [--force]
"""
import argparse
import re
import shutil
import zipfile
from pathlib import Path

import polars as pl

import config as C

# Columnas que deben quedar como texto (códigos largos con ceros a la izquierda).
TEXTO = {"COD_DANE_ANM", "UA1_LOCALIDAD", "U_SECT_RUR", "U_SECC_RUR", "UA2_CPOB",
         "U_SECT_URB", "U_SECC_URB", "U_MZA", "UVA2_CODTER", "UVA1_COD_AREAPROT",
         "PA11_COD_ETNIA", "PA12_CLAN", "PA21_COD_VITSA", "PA22_COD_KUMPA"}


def buscar_csvs(dpto: int):
    """Devuelve {TABLA: Path} si encuentra los CSV descomprimidos."""
    d = f"{dpto:02d}"
    found = {}
    for base in [C.RAW_DIR, C.WORK_DIR, *C.EXTRA_SOURCES]:
        if not base.exists():
            continue
        for tabla, patron in C.TABLAS.items():
            if tabla in found:
                continue
            nombre = patron.format(d=d)
            hits = [p for p in base.rglob(nombre)] or [p for p in base.rglob(nombre.lower())]
            if hits:
                found[tabla] = hits[0]
    return found


def extraer_zip(dpto: int):
    """Extrae los CSV del departamento desde los ZIP (RAW_DIR o Descargas) hacia WORK_DIR."""
    d = f"{dpto:02d}"
    zips = [p for base in C.ZIP_DIRS if base.exists()
            for p in sorted(base.glob(f"{d}_*.zip")) + sorted(base.glob(f"{d}[A-Za-z]*.zip"))]
    if not zips:
        return False
    destino = C.WORK_DIR / d
    destino.mkdir(parents=True, exist_ok=True)
    for zp in dict.fromkeys(zips):
        with zipfile.ZipFile(zp) as z:
            nombres = z.namelist()
            csvs = [n for n in nombres if n.upper().endswith(".CSV")]
            if csvs:
                for n in csvs:
                    z.extract(n, destino)
                return True
            internos = [n for n in nombres if re.search(r"_CSV\.zip$", n, re.I)]
            for n in internos:
                z.extract(n, destino)
                with zipfile.ZipFile(destino / n) as z2:
                    z2.extractall(destino)
                (destino / n).unlink()
                return True
    return False


def convertir(tabla: str, csv: Path, dpto: int, force=False):
    out_dir = C.PARQUET_DIR / tabla
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / f"dpto={dpto:02d}.parquet"
    if out.exists() and not force:
        return out, None
    header = csv.open("r", encoding="latin-1").readline().strip().split(",")
    overrides = {c: pl.Utf8 for c in header if c in TEXTO}
    df = pl.read_csv(csv, schema_overrides=overrides, infer_schema_length=None,
                     encoding="utf8-lossy", null_values=["", " "])
    # Enteros pequeños -> Int32 para ahorrar memoria.
    casts = [pl.col(c).cast(pl.Int32) for c, t in df.schema.items()
             if t == pl.Int64 and c not in ("COD_ENCUESTAS",)]
    df = df.with_columns(casts)
    df = df.with_columns((pl.col("U_DPTO") * 1000 + pl.col("U_MPIO")).cast(pl.Int32).alias("COD_MPIO"))
    df.write_parquet(out, compression="zstd")
    return out, df.height


def procesar(dpto: int, force=False):
    csvs = buscar_csvs(dpto)
    if len(csvs) < len(C.TABLAS):
        if extraer_zip(dpto):
            csvs = buscar_csvs(dpto)
    if len(csvs) < len(C.TABLAS):
        faltan = set(C.TABLAS) - set(csvs)
        print(f"[{dpto:02d}] sin datos completos (faltan {sorted(faltan)}); se omite")
        return False
    for tabla, csv in csvs.items():
        out, n = convertir(tabla, csv, dpto, force)
        print(f"[{dpto:02d}] {tabla}: {'ya existía' if n is None else f'{n:,} filas'} -> {out.name}")
    # Limpiar extracción temporal
    tmp = C.WORK_DIR / f"{dpto:02d}"
    if tmp.exists():
        shutil.rmtree(tmp, ignore_errors=True)
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dptos", nargs="*", type=int, default=sorted(C.DEPARTAMENTOS))
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    ok = [d for d in a.dptos if procesar(d, a.force)]
    print(f"Departamentos disponibles: {len(ok)}/{len(a.dptos)} -> {ok}")


if __name__ == "__main__":
    main()
