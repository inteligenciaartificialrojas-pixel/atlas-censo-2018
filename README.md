# Atlas Censo 2018

**Autores:** Andrés Rojas · Juan David García

**Tablero:** https://inteligenciaartificialrojas-pixel.github.io/atlas-censo-2018/

Tablero exploratorio de los microdatos del **Censo Nacional de Población y Vivienda 2018 (CNPV, DANE)** para un artículo sobre **segregación medida con redes de manzanas**. Sirve para decidir variables, métodos de red, métricas y tareas de aprendizaje automático antes de fijar la metodología.

El tablero es HTML estático (`docs/`) y se publica con GitHub Pages. Los datos que muestra los genera un pipeline en Python (`pipeline/`) a partir de los ZIP del DANE.

## Estructura

```
atlas-censo-2018/
├── pipeline/                  Código que procesa el censo, en orden
│   ├── config.py              Rutas y constantes (variables de entorno CENSO_*)
│   ├── reglas_aplicabilidad.py  Cuándo aplica cada pregunta (NO APLICA vs. faltante real)
│   ├── variables.py           Variables de segregación y sus agrupaciones
│   ├── s00_documentacion.py   Descarga la documentación del DANE y arma el diccionario
│   ├── s01_ingesta.py         ZIP/CSV del DANE → Parquet por departamento
│   ├── s02_perfilado.py       Catálogo, frecuencias, completitud, cruces, tabla de manzanas
│   ├── s03_redes.py           Redes de manzanas y métricas de segregación
│   ├── s04_poligonos.py       Polígonos de manzana (MGN 2018 del DANE) para la vista de construcción
│   └── run_all.py             Corre todos los pasos
├── docs/                      El tablero (GitHub Pages)
│   ├── index.html · app.js · styles.css
│   ├── fichas.js              Ficha técnica de cada figura, tabla y diagrama
│   └── data/                  JSON generados por el pipeline
├── metadatos/diccionario.json Variables, etiquetas y categorías (desde la metadata DDI del DANE)
├── datos_auxiliares/          Centroides de manzana y listado de municipios
├── requirements.txt
└── README.md
```

Los datos pesados (ZIP, Parquet, tabla de manzanas) **no** van en el repositorio: viven en `~/censo2018_data` (o en la ruta de `CENSO_DATA_DIR`).

## Qué muestra el tablero

| Vista | Para qué |
|---|---|
| **Inicio** | Cifras generales, segregación por variable en el municipio más grande, departamentos procesados y variables con más faltantes. |
| **Catálogo** | Las 87 variables de las 5 tablas, con etiqueta oficial, tipo, regla de aplicabilidad y composición de la respuesta. |
| **Explorar variable** | Frecuencias filtradas por departamento, municipio, clase, sexo y edad; comparación con otro territorio; distribución por territorio. |
| **Completitud** | Mapa de calor variable × territorio por estado (faltante real, NO APLICA, no informa, válido) y enlace entre tablas. |
| **Cruces** | V de Cramér e información mutua entre todas las variables a nivel persona, tablas de contingencia y grafo de variables. |
| **Redes de manzanas** | Red por municipio (Delaunay, Delaunay podado, k vecinos, radio, MST), sensibilidad de las métricas al método y comparación entre municipios. |
| **Construcción de la red** | Cuatro paneles sincronizados como en la figura del método: (a) sector de la ciudad en OpenStreetMap, (b) manzanas censales del DANE y sus centroides, (c) y (d) dos grafos de proximidad a elegir (Delaunay, Delaunay podado, kNN, MST), con su estructura comparada. |
| **Modelo de datos y rural** | Cómo se unen las tablas y opciones para incluir lo rural. |
| **Decisiones** | Agenda de decisiones metodológicas. |

### Fichas técnicas

Cada figura, tabla y diagrama lleva debajo una **ficha técnica** desplegable, al estilo de las leyendas de *Science* o *Nature*. Indica qué se muestra, la fuente, la unidad y el universo, la fórmula exacta (la misma del código), el tratamiento de vacíos, cómo leerla, sus limitaciones, referencias y el script que la calcula, más un bloque con la selección y los filtros vigentes. Están en `docs/fichas.js`.

### Vacíos: NO APLICA, faltante real y no informa

`pipeline/reglas_aplicabilidad.py` define, para cada variable, la condición del cuestionario bajo la cual la pregunta aplica (p. ej. `VA1_ESTRATO` sólo si la vivienda tiene energía; `PA_HNV` sólo mujeres de 10+ años en hogares).

- **NO APLICA**: vacío y la pregunta no aplicaba (faltante justificado).
- **Faltante real**: vacío y la pregunta sí aplicaba.
- **No informa**: códigos de "no informa / no sabe" del diccionario.

Validadas contra Valle del Cauca, las reglas explican prácticamente todos los vacíos.

### Métricas de segregación (municipio × red × variable)

- Sin espacio: **disimilitud multigrupo D** y **entropía de Theil H**.
- De red: **modularidad Q** (grupo mayoritario), **modularidad suave** (proporciones), **asortatividad** categórica, **índice de Freeman**; en variables ordinales, **asortatividad numérica** e **I de Moran**.
- Estructura: nodos, aristas, grado medio, componentes, componente gigante, clustering, longitud media de arista.

## Reproducir

Requiere Python 3.11+.

```bash
pip install -r requirements.txt
```

1. **Descargue los microdatos** desde <https://microdatos.dane.gov.co/index.php/catalog/643/get-microdata>: 33 archivos `XX_Departamento.zip` (unos 2,6 GB). El sitio pide un reCAPTCHA por archivo, así que se bajan a mano. Déjelos en la carpeta de Descargas: el pipeline los busca ahí y en `~/censo2018_data/raw/`.
2. **Corra el pipeline**:

   ```bash
   cd pipeline
   python run_all.py              # todo lo descargado
   python run_all.py --dptos 11   # sólo convierte Bogotá (el perfilado usa todo lo disponible)
   ```

   | Paso | Script | Salida |
   |---|---|---|
   | 0 | `s00_documentacion.py` | Documentación del DANE y `metadatos/diccionario.json` |
   | 1 | `s01_ingesta.py` | `parquet/<TABLA>/dpto=XX.parquet` |
   | 2 | `s02_perfilado.py` | `docs/data/meta.json`, `nacional.json`, `dpto_XX.json`, `cruces_*.json`; `manzanas/dpto=XX.parquet` |
   | 3 | `s03_redes.py` | `docs/data/redes_metricas.json`, `red_XX.json` |
   | 4 | `s04_poligonos.py` | `docs/data/poligonos/pol_DDMMM.json` (consulta el servicio ArcGIS público del MGN 2018) |

   Con el país completo tarda unos 40 minutos y usa hasta unos 8 GB de RAM (Bogotá es el departamento más grande).

3. **Vea el tablero** con un servidor local (los navegadores bloquean `fetch` desde `file://`):

   ```bash
   cd docs && python -m http.server 8000   # http://localhost:8000
   ```

### Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `CENSO_DATA_DIR` | `~/censo2018_data` | ZIP, Parquet y tabla de manzanas |
| `CENSO_ZIP_DIRS` | `~/Downloads` | Otras carpetas donde buscar los ZIP (separadas por `;`) |
| `CENSO_CSV_DIRS` | carpeta padre del repositorio | Dónde buscar CSV ya descomprimidos |
| `CENSO_DATOS_GEO` | `datos_auxiliares/DatosGeo.zip` | Otro archivo de centroides |

## Publicar en GitHub Pages

Settings → Pages → *Deploy from a branch* → rama `main`, carpeta `/docs`. Con el censo completo `docs/data/` pesa unos 150 MB, todos los archivos por debajo del límite de 100 MB de GitHub.

## Datos para aprendizaje automático

- `~/censo2018_data/manzanas/dpto=XX.parquet`: por manzana (`COD_DANE_ANM`), población y conteos por categoría de cada variable de segregación. Base para clasificar manzanas, construir grafos para GNN o agregar por municipio.
- `docs/data/redes_metricas.json`: métricas por municipio, red y variable (candidatas a variable objetivo).

## Fuente

DANE, Censo Nacional de Población y Vivienda 2018, microdatos anonimizados de uso público (catálogo 643). Polígonos de manzana: DANE, Marco Geoestadístico Nacional 2018 (servicio `MGN2018/Serv_CapaManzanaInt_2018`). Mapa base: © colaboradores de OpenStreetMap.
