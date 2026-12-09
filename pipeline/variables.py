"""Definiciones de variables para el perfilado y para las redes de segregación."""
import polars as pl

c = pl.col

# Variables cuantitativas (conteos / años): se les calcula media, desviación y cuantiles.
NUMERICAS = {
    "V_TOT_HOG", "L_TOT_PERL", "H_NRO_CUARTOS", "H_NRO_DORMIT", "HA_NRO_FALL", "HA_TOT_PER",
    "FA1_NRO_FALL", "FA3_EDAD_FALL", "PA1_THNV", "PA2_HNVH", "PA3_HNVM", "PA1_THSV",
    "PA2_HSVH", "PA3_HSVM", "PA1_THFC", "PA2_HFCH", "PA3_HFCM", "PA2_ANO_UHNV",
}
# Variables con muchos valores: se agrupan en intervalos para el cubo de frecuencias.
BINS = {"FA3_EDAD_FALL": 5, "PA2_ANO_UHNV": 5, "L_TOT_PERL": 10}

# Grupos de edad (a partir de P_EDADR quinquenal) usados como filtro en el tablero.
EDAD_GRUPOS = ["0-14", "15-24", "25-34", "35-49", "50-64", "65+"]
EDADG_EXPR = (pl.when(c("P_EDADR") <= 3).then(0)
              .when(c("P_EDADR") <= 5).then(1)
              .when(c("P_EDADR") <= 7).then(2)
              .when(c("P_EDADR") <= 10).then(3)
              .when(c("P_EDADR") <= 13).then(4)
              .otherwise(5)).cast(pl.Int8)

# Variables candidatas para medir segregación (atributo de nodo en las redes y
# features por manzana para ML). 'universo' filtra la población que cuenta;
# 'grupos' agrega categorías (códigos fuera de los grupos se ignoran, p. ej. No informa).
SEGREGACION = {
    "educacion": {
        "nombre": "Nivel educativo (25+ años)", "tabla": "PER", "var": "P_NIVEL_ANOSR",
        "universo": c("P_EDADR") >= 6,
        "grupos": {"Ninguno/Primaria": [1, 2, 10], "Secundaria/Media": [3, 4, 5, 6],
                   "Técnica/Tecnológica": [7], "Universitaria+": [8, 9]},
        "ordinal": True,
    },
    "educacion_h30": {
        "nombre": "Nivel educativo, hombres 30+ (enfoque previo)", "tabla": "PER", "var": "P_NIVEL_ANOSR",
        "universo": (c("P_SEXO") == 1) & (c("P_EDADR") >= 7),
        "grupos": {"Preescolar": [1], "Primaria": [2], "Secundaria": [3], "Media académica": [4],
                   "Media técnica": [5], "Normalista": [6], "Técnica/Tecnológica": [7],
                   "Universitaria": [8], "Posgrado": [9], "Ninguno": [10]},
        "ordinal": False,
    },
    "estrato": {
        "nombre": "Estrato de la vivienda", "tabla": "VIV", "var": "VA1_ESTRATO",
        "universo": c("UVA_USO_UNIDAD").is_in([1, 2]) & (c("V_CON_OCUP") == 1),
        "grupos": {"Sin estrato/1": [0, 1], "2": [2], "3": [3], "4": [4], "5-6": [5, 6]},
        "ordinal": True,
    },
    "etnia": {
        "nombre": "Reconocimiento étnico", "tabla": "PER", "var": "PA1_GRP_ETNIC",
        "universo": pl.lit(True),
        "grupos": {"Indígena": [1], "Afro/Raizal/Palenquero": [3, 4, 5], "Rrom": [2], "Ninguno": [6]},
        "ordinal": False,
    },
    "migracion": {
        "nombre": "Lugar de nacimiento", "tabla": "PER", "var": "PA_LUG_NAC",
        "universo": pl.lit(True),
        "grupos": {"Este municipio": [1], "Otro municipio": [2], "Otro país": [3]},
        "ordinal": False,
    },
    "ocupacion": {
        "nombre": "Actividad semana pasada (10+ años)", "tabla": "PER", "var": "P_TRABAJO",
        "universo": c("P_EDADR") >= 3,
        "grupos": {"Trabajó": [1, 2, 3], "Buscó trabajo": [4], "Pensión/renta": [5],
                   "Estudió": [6], "Oficios del hogar": [7], "Incapacitado/Otra": [8, 9]},
        "ordinal": False,
    },
    "internet": {
        "nombre": "Vivienda con internet", "tabla": "VIV", "var": "VF_INTERNET",
        "universo": c("UVA_USO_UNIDAD").is_in([1, 2]) & (c("V_CON_OCUP") == 1),
        "grupos": {"Sí": [1], "No": [2]},
        "ordinal": True,
    },
    "edad": {
        "nombre": "Grupo de edad", "tabla": "PER", "var": "P_EDADR",
        "universo": pl.lit(True),
        "grupos": {"0-14": [1, 2, 3], "15-29": [4, 5, 6], "30-59": list(range(7, 13)),
                   "60+": list(range(13, 22))},
        "ordinal": True,
    },
    "discapacidad": {
        "nombre": "Dificultad en la vida diaria", "tabla": "PER", "var": "CONDICION_FISICA",
        "universo": pl.lit(True),
        "grupos": {"Sí": [1], "No": [2]},
        "ordinal": False,
    },
    "piso": {
        "nombre": "Material de los pisos", "tabla": "VIV", "var": "V_MAT_PISO",
        "universo": c("UVA_USO_UNIDAD").is_in([1, 2]) & (c("V_CON_OCUP") == 1),
        "grupos": {"Tierra/arena/madera burda": [5, 6], "Cemento/gravilla": [4],
                   "Baldosa/mármol/alfombra/madera pulida": [1, 2, 3]},
        "ordinal": True,
    },
}
