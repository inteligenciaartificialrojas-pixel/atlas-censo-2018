"""Rutas y constantes compartidas por todo el pipeline.

Los datos pesados (ZIP del DANE, Parquet, intermedios) viven FUERA del repositorio
para no subirlos a GitHub ni sincronizarlos en Google Drive. La carpeta se
controla con la variable de entorno CENSO_DATA_DIR (por defecto ~/censo2018_data).
"""
from pathlib import Path
import os
import zipfile

REPO_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("CENSO_DATA_DIR", Path.home() / "censo2018_data"))

RAW_DIR = DATA_DIR / "raw"          # ZIP descargados del DANE (uno por departamento)
DOCS_DIR = DATA_DIR / "docs"        # diccionario, DDI, cuestionarios
PARQUET_DIR = DATA_DIR / "parquet"  # tablas convertidas: parquet/<TABLA>/dpto=XX.parquet
WORK_DIR = DATA_DIR / "work"        # descompresión temporal

SITE_DIR = REPO_DIR / "docs"        # el tablero (GitHub Pages publica desde /docs)
SITE_DATA = SITE_DIR / "data"
META_DIR = REPO_DIR / "metadatos"   # diccionario procesado (versionado)
AUX_DIR = REPO_DIR / "datos_auxiliares"

# Además de RAW_DIR, los ZIP del DANE se buscan aquí (p. ej. la carpeta de Descargas
# del navegador). Separe varias rutas con ';' en CENSO_ZIP_DIRS.
ZIP_DIRS = [RAW_DIR] + [Path(p) for p in os.environ.get(
    "CENSO_ZIP_DIRS", str(Path.home() / "Downloads")).split(";") if p]
# Carpetas donde buscar CSV ya descomprimidos (p. ej. 76ValleDelCauca/ del proyecto).
EXTRA_SOURCES = [Path(p) for p in os.environ.get("CENSO_CSV_DIRS", str(REPO_DIR.parent)).split(";") if p]


def _datos_geo():
    """Centroides de manzana: CSV indicado, o se extrae de datos_auxiliares/DatosGeo.zip."""
    if os.environ.get("CENSO_DATOS_GEO"):
        return Path(os.environ["CENSO_DATOS_GEO"])
    destino = DATA_DIR / "aux" / "DatosGeo.csv"
    if not destino.exists():
        destino.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(AUX_DIR / "DatosGeo.zip") as z:
            z.extract("DatosGeo.csv", destino.parent)
    return destino


DATOS_GEO = _datos_geo()
LISTADO_MPIOS = Path(os.environ.get("CENSO_LISTADO_MPIOS", AUX_DIR / "listadoMunicipios.csv"))

TABLAS = {
    "VIV": "CNPV2018_1VIV_A2_{d}.CSV",
    "HOG": "CNPV2018_2HOG_A2_{d}.CSV",
    "FALL": "CNPV2018_3FALL_A2_{d}.CSV",
    "PER": "CNPV2018_5PER_A2_{d}.CSV",
    "MGN": "CNPV2018_MGN_A2_{d}.CSV",
}
TABLA_NOMBRE = {"VIV": "Viviendas", "HOG": "Hogares", "FALL": "Fallecidos",
                "PER": "Personas", "MGN": "Marco Geoestadístico"}
# Archivo DDI (F1..F5) -> tabla
DDI_FILE_TABLA = {"F1": "VIV", "F2": "HOG", "F3": "FALL", "F4": "PER", "F5": "MGN"}

DEPARTAMENTOS = {
    5: "Antioquia", 8: "Atlántico", 11: "Bogotá, D.C.", 13: "Bolívar", 15: "Boyacá",
    17: "Caldas", 18: "Caquetá", 19: "Cauca", 20: "Cesar", 23: "Córdoba",
    25: "Cundinamarca", 27: "Chocó", 41: "Huila", 44: "La Guajira", 47: "Magdalena",
    50: "Meta", 52: "Nariño", 54: "Norte de Santander", 63: "Quindío", 66: "Risaralda",
    68: "Santander", 70: "Sucre", 73: "Tolima", 76: "Valle del Cauca", 81: "Arauca",
    85: "Casanare", 86: "Putumayo", 88: "San Andrés, Providencia y Santa Catalina",
    91: "Amazonas", 94: "Guainía", 95: "Guaviare", 97: "Vaupés", 99: "Vichada",
}

# Enlaces oficiales (catálogo 643 del DANE). Los ZIP de datos están protegidos con
# reCAPTCHA y deben descargarse a mano desde el navegador.
URL_CATALOGO = "https://microdatos.dane.gov.co/index.php/catalog/643/get-microdata"
URL_DDI = "https://microdatos.dane.gov.co/index.php/metadata/export/643/ddi"
DOCS_URLS = {
    "diccionario.zip": "https://microdatos.dane.gov.co/index.php/catalog/643/download/12620",
    "Cuestionario_hogares.pdf": "https://microdatos.dane.gov.co/index.php/catalog/643/download/12215",
    "Manual_conceptos.pdf": "https://microdatos.dane.gov.co/index.php/catalog/643/download/12229",
    "Instructivo_uso_MGN.pdf": "https://microdatos.dane.gov.co/index.php/catalog/643/download/14036",
    "Instructivo_integracion_MGN.pdf": "https://microdatos.dane.gov.co/index.php/catalog/643/download/14157",
    "Metodologia_CNPV_2018.pdf": "https://microdatos.dane.gov.co/index.php/catalog/643/download/21334",
}

for _d in (RAW_DIR, DOCS_DIR, PARQUET_DIR, WORK_DIR, SITE_DATA, META_DIR):
    _d.mkdir(parents=True, exist_ok=True)
