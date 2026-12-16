"""Corre el pipeline completo: documentación -> Parquet -> perfilado -> redes.

Uso: python run_all.py [--dptos 11 76] [--force]
"""
import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def run(script, *args):
    print(f"\n=== {script} {' '.join(args)}")
    subprocess.run([sys.executable, str(HERE / script), *args], check=True, cwd=HERE)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dptos", nargs="*", default=None)
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    run("s00_documentacion.py")
    ing = (["--dptos", *a.dptos] if a.dptos else []) + (["--force"] if a.force else [])
    run("s01_ingesta.py", *ing)
    # El perfilado y las redes se rehacen con todo lo disponible para que el
    # agregado nacional incluya todos los departamentos ya convertidos.
    run("s02_perfilado.py")
    run("s03_redes.py")
    run("s04_poligonos.py")


if __name__ == "__main__":
    main()
