"""Reglas de aplicabilidad (flujo del cuestionario CNPV 2018).

Para cada variable se define cuándo la pregunta APLICA. Un vacío en el microdato
se clasifica así:
    vacío y la regla dice que NO aplica  -> "NO APLICA" (faltante justificado)
    vacío y la regla dice que SÍ aplica  -> "FALTANTE"  (faltante real)
    valor presente aunque NO aplica      -> "INCONSISTENTE" (revisar la regla)
Variables sin regla: todo vacío cuenta como FALTANTE.
Además, los códigos 'No informa' / 'No sabe' (9, 99) se reportan aparte como
"NO INFORMA": la pregunta se hizo pero no hubo respuesta útil.

Las reglas se derivan del Cuestionario de Hogares (Cuestionario_hogares.pdf, descargado por s00)
y se validan empíricamente en s02_perfilado.py (columna 'inconsistentes').

Columnas auxiliares disponibles (agregadas en s02 antes de evaluar):
  VIV: todas las de VIV.
  HOG: las de HOG.
  PER: las de PER + _USO (UVA_USO_UNIDAD de su vivienda).
"""
import polars as pl

c = pl.col

# Vivienda censada con entrevista completa: uso vivienda/mixto y ocupada con personas presentes.
_VIV_ENTREVISTA = c("UVA_USO_UNIDAD").is_in([1, 2]) & (c("V_CON_OCUP") == 1)
# Persona que pertenece a un hogar particular (no residente de un LEA).
_EN_HOGAR = c("P_NROHOG").is_not_null()
_EDAD_5 = c("P_EDADR") >= 2       # 5 años o más
_EDAD_10 = c("P_EDADR") >= 3      # 10 años o más
_MUJER_12 = (c("P_SEXO") == 2) & (c("P_EDADR") >= 3)   # mujeres de 10+ (grupo quinquenal)
_ETNICO = c("PA1_GRP_ETNIC").is_in([1, 2, 3, 4])

REGLAS = {
    "VIV": {
        "UVA_ESTATER": (c("UA_CLASE") != 1, "Solo se pregunta fuera de las cabeceras (clase 2 y 3)"),
        "UVA1_TIPOTER": (c("UVA_ESTATER") == 1, "Solo si la vivienda está en territorialidad étnica"),
        "UVA2_CODTER": (c("UVA_ESTATER") == 1, "Solo si la vivienda está en territorialidad étnica"),
        "UVA1_COD_AREAPROT": (c("UVA_ESTA_AREAPROT") == 1, "Solo si la vivienda está en área protegida"),
        "V_TIPO_VIV": (c("UVA_USO_UNIDAD").is_in([1, 2]), "Solo unidades de uso vivienda o mixto"),
        "V_CON_OCUP": (c("UVA_USO_UNIDAD").is_in([1, 2]), "Solo unidades de uso vivienda o mixto"),
        **{v: (_VIV_ENTREVISTA, "Solo viviendas ocupadas con personas presentes")
           for v in ["V_TOT_HOG", "V_MAT_PARED", "V_MAT_PISO", "VA_EE", "VB_ACU", "VC_ALC",
                     "VD_GAS", "VE_RECBAS", "VF_INTERNET", "V_TIPO_SERSA"]},
        "VA1_ESTRATO": (_VIV_ENTREVISTA & (c("VA_EE") == 1), "Solo si tiene energía eléctrica"),
        "VE1_QSEM": (_VIV_ENTREVISTA & (c("VE_RECBAS") == 1), "Solo si tiene recolección de basura"),
        **{v: (c("UVA_USO_UNIDAD") == 4, "Solo Lugares Especiales de Alojamiento (LEA)")
           for v in ["L_TIPO_INST", "L_EXISTEHOG", "L_TOT_PERL"]},
    },
    "HOG": {
        "H_AGUA_COCIN": (c("H_DONDE_PREPALIM") != 6, "No aplica si el hogar no prepara alimentos"),
        "HA_NRO_FALL": (c("HA_NRO_FALL").is_not_null(), "Vacío = el hogar no reportó fallecidos en 2017"),
    },
    "PER": {
        **{v: (_EN_HOGAR, "No aplica a residentes de LEA (sin hogar particular)")
           for v in ["P_NROHOG", "P_PARENTESCOR", "PA_VIVIA_5ANOS", "PA_VIVIA_1ANO",
                     "P_ENFERMO", "CONDICION_FISICA"]},
        "PA11_COD_ETNIA": (c("PA1_GRP_ETNIC") == 1, "Solo personas indígenas"),
        "PA12_CLAN": (c("PA11_COD_ETNIA") == "720", "Solo personas del pueblo Wayuu"),
        "PA21_COD_VITSA": (c("PA1_GRP_ETNIC") == 2, "Solo personas Rrom"),
        "PA22_COD_KUMPA": (c("PA1_GRP_ETNIC") == 2, "Solo personas Rrom"),
        "PA_HABLA_LENG": (_ETNICO, "Solo indígenas, Rrom, raizales y palenqueros"),
        "PA1_ENTIENDE": (_ETNICO & (c("PA_HABLA_LENG") == 2), "Solo si no habla la lengua de su pueblo"),
        "PB_OTRAS_LENG": (_ETNICO, "Solo indígenas, Rrom, raizales y palenqueros"),
        "PB1_QOTRAS_LENG": (_ETNICO & (c("PB_OTRAS_LENG") == 1), "Solo si habla otras lenguas nativas"),
        "P_QUEHIZO_PPAL": (_EN_HOGAR & (c("P_ENFERMO") == 1), "Solo si tuvo problema de salud"),
        "PA_LO_ATENDIERON": (_EN_HOGAR & (c("P_QUEHIZO_PPAL") == 1),
                             "Solo si acudió a su entidad de seguridad social en salud"),
        "PA1_CALIDAD_SERV": (_EN_HOGAR & (c("PA_LO_ATENDIERON") == 1), "Solo si lo atendieron"),
        "P_ALFABETA": (_EDAD_5, "Personas de 5 años o más (incluye LEA)"),
        "P_NIVEL_ANOSR": (_EDAD_5, "Personas de 5 años o más (incluye LEA)"),
        "PA_ASISTENCIA": (_EN_HOGAR & _EDAD_5, "Personas de 5 años o más en hogares"),
        "P_TRABAJO": (_EN_HOGAR & _EDAD_10, "Personas de 10 años o más en hogares"),
        "P_EST_CIVIL": (_EDAD_10, "Personas de 10 años o más (incluye LEA)"),
        "PA_HNV": (_EN_HOGAR & _MUJER_12, "Mujeres de 10 años o más en hogares"),
        **{v: (_EN_HOGAR & _MUJER_12 & (c("PA_HNV") == 1), "Solo mujeres con hijos nacidos vivos")
           for v in ["PA1_THNV", "PA2_HNVH", "PA3_HNVM", "PA_HNVS", "PA_HFC", "PA_UHNV"]},
        **{v: (_EN_HOGAR & (c("PA_HNVS") == 1), "Solo si informó cuántos hijos sobreviven")
           for v in ["PA1_THSV", "PA2_HSVH", "PA3_HSVM"]},
        **{v: (_EN_HOGAR & (c("PA_HFC") == 1), "Solo si informó cuántos hijos viven fuera")
           for v in ["PA1_THFC", "PA2_HFCH", "PA3_HFCM"]},
        **{v: (_EN_HOGAR & (c("PA_UHNV") == 1), "Solo si informó mes y año del último hijo")
           for v in ["PA1_MES_UHNV", "PA2_ANO_UHNV"]},
    },
    "FALL": {},
    "MGN": {},
}

# Códigos de 'No informa / No sabe' por variable (pregunta hecha sin respuesta útil).
# Se detectan automáticamente desde el diccionario (etiquetas que contienen
# 'No informa' o 'No sabe'); ver s02_profile.codigos_no_informa().

# Variables de identificación / llaves (no se perfilan como contenido).
LLAVES = {"TIPO_REG", "U_DPTO", "U_MPIO", "COD_ENCUESTAS", "U_VIVIENDA", "U_EDIFICA",
          "COD_MPIO", "P_NRO_PER", "COD_DANE_ANM", "H_NROHOG", "F_NROHOG"}
