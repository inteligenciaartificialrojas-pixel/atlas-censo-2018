# Datos auxiliares

Archivos pequeños que el pipeline necesita y que no vienen en los microdatos del DANE.

| Archivo | Contenido | Uso |
|---|---|---|
| `DatosGeo.zip` | `DatosGeo.csv`: centroide (latitud, longitud) de cada manzana del Marco Geoestadístico Nacional, con su código `COD_DANE_A` de 22 dígitos. ~505 000 manzanas. | Ubicar las manzanas y construir las redes de vecindad (`s03_redes.py`). El pipeline lo descomprime en la carpeta de datos. |
| `listadoMunicipios.csv` | Códigos DIVIPOLA y nombres de departamentos y municipios. | Nombres de municipios en el tablero. |

Ambos provienen de la carpeta de trabajo del proyecto de segregación. `COD_DANE_A` coincide con `COD_DANE_ANM` de la tabla MGN del censo en el 99,9 % de las manzanas de cabecera.
