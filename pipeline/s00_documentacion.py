"""Paso 0: descarga la documentación pública del DANE y construye el diccionario.

Salida: metadatos/diccionario.json con, por variable: tabla, etiqueta, pregunta,
categorías {código: etiqueta} y el rango declarado.
Fuente de verdad: metadata DDI del catálogo 643 (UTF-8, con categorías).
"""
import json
import zipfile
import xml.etree.ElementTree as ET

import requests

import config as C

UA = {"User-Agent": "Mozilla/5.0 (censo2018-dashboard)"}
NS = {"d": "http://www.icpsr.umich.edu/DDI"}


def descargar(nombre, url):
    destino = C.DOCS_DIR / nombre
    if destino.exists() and destino.stat().st_size > 0:
        return destino
    print(f"  descargando {nombre} ...")
    r = requests.get(url, headers=UA, timeout=300)
    r.raise_for_status()
    destino.write_bytes(r.content)
    return destino


def texto(e):
    return " ".join("".join(e.itertext()).split()) if e is not None else ""


def parse_ddi(path):
    root = ET.parse(path).getroot()
    out = {}
    for v in root.findall(".//d:var", NS):
        nombre = v.get("name")
        tabla = C.DDI_FILE_TABLA.get(v.get("files"), v.get("files"))
        cats = {}
        for c in v.findall("d:catgry", NS):
            val = texto(c.find("d:catValu", NS))
            lab = texto(c.find("d:labl", NS))
            if val != "":
                cats[val] = lab
        rng = v.find("d:valrng/d:range", NS)
        fmt = v.find("d:varFormat", NS)
        entry = {
            "var": nombre,
            "tabla": tabla,
            "etiqueta": texto(v.find("d:labl", NS)),
            "pregunta": texto(v.find("d:qstn/d:qstnLit", NS)),
            "categorias": cats,
            "min": rng.get("min") if rng is not None else None,
            "max": rng.get("max") if rng is not None else None,
            "formato": fmt.get("type") if fmt is not None else None,
            "intervalo": v.get("intrvl"),
        }
        # Variables de identificación aparecen repetidas en varias tablas.
        out.setdefault(tabla, {})[nombre] = entry
    return out


def main():
    for nombre, url in C.DOCS_URLS.items():
        try:
            descargar(nombre, url)
        except Exception as e:  # la documentación es opcional; seguimos
            print(f"  aviso: no se pudo descargar {nombre}: {e}")
    ddi = descargar("ddi.xml", C.URL_DDI)
    dic_zip = C.DOCS_DIR / "diccionario.zip"
    if dic_zip.exists():
        with zipfile.ZipFile(dic_zip) as z:
            z.extractall(C.DOCS_DIR / "dic")
    dic = parse_ddi(ddi)
    (C.META_DIR / "diccionario.json").write_text(
        json.dumps(dic, ensure_ascii=False, indent=1), encoding="utf-8")
    for t, vs in dic.items():
        print(f"  {t}: {len(vs)} variables")


if __name__ == "__main__":
    main()
