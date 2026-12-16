/* Fichas técnicas de cada figura, tabla y diagrama del tablero.
   Cada ficha documenta qué se muestra, la fuente, la unidad y el universo, el cálculo exacto
   (el mismo del código del pipeline), cómo leerla y sus limitaciones. Se insertan en los
   elementos <details class="ficha" data-ficha="clave"> de index.html; el bloque .fdyn lo
   completa app.js con la selección y los filtros vigentes. */
'use strict';
const REPO = 'https://github.com/inteligenciaartificialrojas-pixel/atlas-censo-2018/blob/main/';
const FUENTE = {
  cnpv: 'DANE, Censo Nacional de Población y Vivienda (CNPV) 2018. Microdatos anonimizados de uso público, catálogo 643: tablas de viviendas (VIV), hogares (HOG), personas (PER), fallecidos (FALL) y Marco Geoestadístico (MGN) de los 33 departamentos.',
  ddi: 'Diccionario y categorías tomados de la metadata DDI del DANE para el catálogo 643 (metadatos/diccionario.json).',
  geo: 'Centroides de manzana del DANE (archivo DatosGeo, campo COD_DANE_A), unidos al censo por el código de manzana de 22 dígitos COD_DANE_ANM de la tabla MGN.',
  mgn: 'DANE, Marco Geoestadístico Nacional 2018, capa «Manzana Censal» (servicio ArcGIS público MGN2018/Serv_CapaManzanaInt_2018), manzanas de cabecera (CLAS_CCDGO = 1).',
  osm: 'Mapa base © colaboradores de OpenStreetMap (teselas estándar, licencia ODbL).',
};
const VACIOS = 'Cada respuesta se clasifica en cuatro estados: <b>válido</b>; <b>NO APLICA</b> (vacío que el flujo del cuestionario justifica según la regla de aplicabilidad de la variable, o código explícito «no aplica» del DANE); <b>faltante real</b> (vacío cuando la pregunta sí aplicaba); <b>no informa</b> (códigos «no sabe / no informa» del DANE).';
const UNIVERSOS = 'Educación: personas de 25 años o más (P_EDADR ≥ 6). Educación (enfoque previo): hombres de 30 años o más. Estrato, internet y material del piso: unidades de vivienda de uso vivienda ocupadas con personas presentes. Ocupación: personas de 10 años o más. Etnia, lugar de nacimiento, edad y dificultad en la vida diaria: todas las personas. Los códigos que no entran en ningún grupo (p. ej. «no informa») se excluyen.';
const F = { // fórmulas en notación tipográfica
  D: '<span class="fx">D = Σ<sub>i</sub> Σ<sub>k</sub> t<sub>i</sub> |p<sub>ik</sub> − π<sub>k</sub>| ⁄ (2 T I),  I = Σ<sub>k</sub> π<sub>k</sub>(1 − π<sub>k</sub>)</span>',
  H: '<span class="fx">H = Σ<sub>i</sub> t<sub>i</sub> (E − E<sub>i</sub>) ⁄ (E T),  E = −Σ<sub>k</sub> π<sub>k</sub> ln π<sub>k</sub>,  E<sub>i</sub> = −Σ<sub>k</sub> p<sub>ik</sub> ln p<sub>ik</sub></span>',
  Q: '<span class="fx">Q = (1 ⁄ 2m) Σ<sub>ij</sub> [A<sub>ij</sub> − k<sub>i</sub>k<sub>j</sub> ⁄ 2m] δ(c<sub>i</sub>, c<sub>j</sub>)</span>',
  Qs: '<span class="fx">Q<sub>s</sub> = (1 ⁄ 2m) Σ<sub>ij</sub> [A<sub>ij</sub> − k<sub>i</sub>k<sub>j</sub> ⁄ 2m] <b>p</b><sub>i</sub>·<b>p</b><sub>j</sub></span>',
  r: '<span class="fx">r = (Σ<sub>k</sub> e<sub>kk</sub> − Σ<sub>k</sub> a<sub>k</sub><sup>2</sup>) ⁄ (1 − Σ<sub>k</sub> a<sub>k</sub><sup>2</sup>)</span>',
  fr: '<span class="fx">S<sub>F</sub> = 1 − (X<sub>obs</sub> ⁄ m) ⁄ P<sub>esp</sub>,  P<sub>esp</sub> = 1 − Σ<sub>k</sub> n<sub>k</sub>(n<sub>k</sub> − 1) ⁄ [n(n − 1)]</span>',
  s: '<span class="fx">s<sub>i</sub> = Σ<sub>k</sub> k · p<sub>ik</sub> ⁄ (g − 1)  ∈ [0, 1],  k = 0 … g − 1</span>',
  moran: '<span class="fx">I = (n ⁄ S<sub>0</sub>) Σ<sub>ij</sub> w<sub>ij</sub> z<sub>i</sub> z<sub>j</sub> ⁄ Σ<sub>i</sub> z<sub>i</sub><sup>2</sup>,  z<sub>i</sub> = s<sub>i</sub> − s̄,  w<sub>ij</sub> = A<sub>ij</sub>,  S<sub>0</sub> = 2m</span>',
  V: '<span class="fx">V = √[ χ<sup>2</sup> ⁄ (N · (min(r, c) − 1)) ],  χ<sup>2</sup> = Σ (O − E)<sup>2</sup> ⁄ E</span>',
  NMI: '<span class="fx">NMI = I(A; B) ⁄ √(H(A) H(B)),  I(A; B) = Σ<sub>ab</sub> p<sub>ab</sub> ln[p<sub>ab</sub> ⁄ (p<sub>a</sub> p<sub>b</sub>)]</span>',
};
const NOT = '<i>i</i> = manzana; <i>k</i> = grupo (g grupos); t<sub>i</sub> = población del universo en la manzana; p<sub>ik</sub> = proporción del grupo k en la manzana; π<sub>k</sub> = proporción del grupo k en el municipio; T = Σ t<sub>i</sub>; A = matriz de adyacencia; k<sub>i</sub> = grado; m = número de aristas; c<sub>i</sub> = grupo mayoritario de la manzana (argmax<sub>k</sub> p<sub>ik</sub>).';
const REDES = '<b>Delaunay</b>: triangulación de Delaunay de los centroides proyectados (x = lon · 111 320 · cos φ<sub>0</sub>, y = lat · 110 540, en metros; φ<sub>0</sub> = latitud media del municipio). <b>Delaunay podado</b>: Delaunay sin aristas de más de 400 m. <b>kNN</b>: cada manzana unida a sus 6 vecinas más cercanas, simetrizado (unión). <b>Radio</b>: todos los pares a 250 m o menos. <b>MST</b>: árbol de expansión mínima euclidiano (Kruskal sobre las aristas de Delaunay, que lo contienen); n − 1 aristas.';

const FICHAS = [
  // ---------------------------------------------------------------- INICIO
  {k: 'ini_kpis', tipo: 'Tabla', t: 'Cifras generales del censo procesado',
    muestra: 'Conteo de registros de las tablas de microdatos para los departamentos procesados.',
    fuente: [FUENTE.cnpv],
    unidad: 'Personas: filas de la tabla PER (incluye personas en lugares especiales de alojamiento, LEA). Hogares: filas de HOG. Unidades de vivienda: filas de VIV (todas las unidades, ocupadas o no, incluidas las LEA). Municipios: códigos DIVIPOLA con registros. Variables catalogadas: variables de contenido del diccionario (se excluyen llaves e identificadores).',
    calculo: 'Sumas simples de filas por tabla, sin ponderar (el censo no lleva factor de expansión).',
    lectura: 'Son personas <i>efectivamente censadas</i> en los microdatos; no incluyen el ajuste por omisión censal que el DANE aplica a sus cifras oficiales de población (48,3 millones para 2018).',
    limites: 'Los microdatos anonimizados pueden diferir levemente de los totales publicados por el DANE por supresiones de anonimización.',
    codigo: 'pipeline/s02_perfilado.py'},
  {k: 'ini_seg', tipo: 'Fig.', t: 'Segregación entre manzanas por variable en el municipio con más manzanas',
    muestra: 'Barra: índice de disimilitud multigrupo D de cada variable de segregación. Columna: I de Moran del puntaje ordinal en la red de Delaunay (sólo variables ordinales). Ordenado de mayor a menor D.',
    fuente: [FUENTE.cnpv, FUENTE.geo],
    unidad: 'Manzanas de la cabecera municipal con centroide y con al menos una persona o vivienda del universo de la variable. Municipio mostrado: el de mayor número de manzanas en la red.',
    universo: UNIVERSOS,
    calculo: `<ul class="fml"><li><b>Disimilitud multigrupo</b> (Reardon y Firebaugh, 2002): fracción de la población que tendría que cambiar de manzana para que todas tengan la composición del municipio, normalizada por la interacción máxima I: ${F.D}</li><li><b>Puntaje ordinal</b> de la manzana (grupos ordenados de menor a mayor): ${F.s}</li><li><b>I de Moran</b> del puntaje en la red de Delaunay (pesos binarios): ${F.moran}</li></ul>${NOT}`,
    lectura: 'D = 0: cada manzana tiene la misma composición que el municipio; D = 1: separación total. Moran &gt; 0: manzanas vecinas se parecen más de lo esperado al azar; ≈ 0: sin patrón espacial.',
    limites: 'D no usa la red (es aspacial) y crece con manzanas poco pobladas por pura variación aleatoria (sesgo de unidades pequeñas); compárese entre variables del mismo municipio, no en bruto entre municipios de tamaños muy distintos. El grupo «no informa» se excluye.',
    refs: 'Reardon, S. F. y Firebaugh, G. (2002). Measures of multigroup segregation. <i>Sociological Methodology</i> 32, 33–67. Moran, P. A. P. (1950). Notes on continuous stochastic phenomena. <i>Biometrika</i> 37, 17–23.',
    codigo: 'pipeline/s03_redes.py'},
  {k: 'ini_cov', tipo: 'Fig.', t: 'Departamentos procesados',
    muestra: 'Los 33 departamentos (32 y Bogotá, D.C.) con su código DIVIPOLA; resaltados los que tienen microdatos procesados en el tablero.',
    fuente: [FUENTE.cnpv],
    calculo: 'Un departamento cuenta como procesado si existen sus cinco tablas convertidas a Parquet y sus salidas (dpto_XX.json, cruces_XX.json, red_XX.json).',
    codigo: 'pipeline/s01_ingesta.py'},
  {k: 'ini_miss', tipo: 'Fig.', t: 'Variables con mayor vacío no justificado',
    muestra: 'Las 12 variables con mayor proporción de faltante real más «no informa» entre los registros a los que la pregunta aplica. La barra muestra la composición completa en los cuatro estados.',
    fuente: [FUENTE.cnpv, FUENTE.ddi],
    unidad: 'Registros de la tabla de cada variable (persona, hogar, vivienda o fallecido), total de departamentos procesados, sin filtros.',
    vacios: VACIOS,
    calculo: '<span class="fx">% = (faltante real + no informa) ⁄ (total − NO APLICA)</span>',
    lectura: 'Valores altos señalan variables que exigirían imputación o exclusión si se usan en el artículo.',
    limites: 'Las reglas de aplicabilidad se derivaron del flujo del cuestionario y se validaron con los datos (pipeline/reglas_aplicabilidad.py); un error en una regla movería registros entre NO APLICA y faltante real.',
    codigo: 'pipeline/reglas_aplicabilidad.py'},
  // ---------------------------------------------------------------- CATÁLOGO
  {k: 'cat_tabla', tipo: 'Tabla', t: 'Catálogo de variables',
    muestra: 'Todas las variables de contenido de las cinco tablas, con su etiqueta, tipo, composición por estado de respuesta, número de categorías y regla de aplicabilidad.',
    fuente: [FUENTE.cnpv, FUENTE.ddi],
    unidad: 'Registros de la tabla propia de cada variable, en el territorio y con los filtros elegidos en la barra superior (sexo y edad sólo filtran la tabla de personas).',
    vacios: VACIOS,
    calculo: 'Porcentajes sobre el total de registros del territorio filtrado. Variables del Marco Geoestadístico: sólo vacíos (no tienen categorías ni filtros).',
    codigo: 'pipeline/s02_perfilado.py'},
  // ---------------------------------------------------------------- EXPLORAR
  {k: 'ex_dist', tipo: 'Fig.', t: 'Distribución de frecuencias de la variable',
    muestra: 'Barras: porcentaje de cada categoría válida en el territorio y filtros elegidos. Marca vertical: el mismo porcentaje en el territorio de comparación. Debajo, en gris, los estados no válidos como porcentaje del total.',
    fuente: [FUENTE.cnpv, FUENTE.ddi],
    unidad: 'Registros de la tabla de la variable (persona, hogar, vivienda o fallecido).',
    vacios: VACIOS,
    calculo: '<span class="fx">% <sub>k</sub> = n<sub>k</sub> ⁄ N<sub>válidos</sub></span> (casilla «% sobre respuestas válidas» activa) o <span class="fx">n<sub>k</sub> ⁄ N<sub>total</sub></span> (inactiva). Variables con muchos valores se agrupan en intervalos (edad del fallecido y año del último hijo: 5 años; personas en LEA: 10). Con más de 60 categorías se muestran las 60 más frecuentes.',
    lectura: 'La longitud de la barra es relativa a la categoría más frecuente de la vista; el número a la derecha es el conteo absoluto.',
    limites: 'Conteos sin ponderar (censo). El filtro de clase usa la clase del registro (UA_CLASE).',
    codigo: 'pipeline/s02_perfilado.py'},
  {k: 'ex_estado', tipo: 'Tabla', t: 'Composición de la respuesta y estadísticos',
    muestra: 'Conteo y porcentaje de la variable en cada estado de respuesta; para variables numéricas, media, desviación estándar, mínimo, cuartiles y máximo de las respuestas válidas.',
    fuente: [FUENTE.cnpv, FUENTE.ddi],
    vacios: VACIOS,
    calculo: '<span class="fx">x̄ = Σ x n<sub>x</sub> ⁄ N,  σ = √[Σ (x − x̄)<sup>2</sup> n<sub>x</sub> ⁄ N]</span> (desviación poblacional). Cuartiles: primer valor cuya frecuencia acumulada alcanza 25, 50 y 75 %. En variables agrupadas se usa el límite inferior del intervalo.',
    limites: 'Los estadísticos de variables agrupadas son aproximados.',
    codigo: 'docs/app.js'},
  {k: 'ex_terr', tipo: 'Tabla', t: 'Distribución de la variable por territorio',
    muestra: 'Filas: departamentos (vista nacional) o municipios del departamento elegido. Columnas: las 12 categorías más frecuentes en el territorio elegido. Celdas coloreadas de 0 a 100 %.',
    fuente: [FUENTE.cnpv],
    calculo: 'Celda = <span class="fx">n<sub>gk</sub> ⁄ N<sub>válidos, g</sub></span> del territorio g. «% falt. + no inf.» = (faltante real + no informa) ⁄ (total − NO APLICA) del territorio. Respeta los filtros de clase, sexo y edad.',
    lectura: 'Permite ver qué territorios se apartan del patrón general antes de elegir variables o municipios de estudio.',
    codigo: 'docs/app.js'},
  // ---------------------------------------------------------------- COMPLETITUD
  {k: 'co_heat', tipo: 'Fig.', t: 'Mapa de calor de completitud',
    muestra: 'Filas: variables de la tabla elegida. Columnas: departamentos (vista nacional) o municipios del departamento elegido. Color: porcentaje de registros en el estado elegido (faltante real, NO APLICA, no informa o válido).',
    fuente: [FUENTE.cnpv, FUENTE.ddi],
    vacios: VACIOS,
    calculo: 'Celda = <span class="fx">n<sub>estado, v, g</sub> ⁄ N<sub>v, g</sub></span>. Escala de color en raíz cuadrada y relativa al máximo de la vista (<span class="fx">color ∝ √(x ⁄ x<sub>máx</sub>)</span>) para distinguir valores pequeños.',
    lectura: 'Columnas claras dentro de una fila oscura delatan territorios con problemas de captura; filas enteras oscuras en «NO APLICA» son esperables (preguntas filtradas).',
    limites: 'La escala es relativa: el mismo color no significa el mismo porcentaje en vistas distintas; consulte el valor exacto pasando el cursor.',
    codigo: 'docs/app.js'},
  {k: 'co_link', tipo: 'Tabla', t: 'Enlace entre tablas y con el mapa',
    muestra: 'Para cada territorio, cuánta población se puede enlazar a su hogar y ubicar en una manzana con centroide, y su reparto por clase de área.',
    fuente: [FUENTE.cnpv, FUENTE.geo],
    unidad: 'Personas (PER), manzanas (códigos COD_DANE_ANM distintos de clase 1 y 2) y secciones rurales (códigos distintos de clase 3). No aplican los filtros de clase, sexo ni edad.',
    calculo: '<b>% con hogar</b>: personas cuyo (COD_ENCUESTAS, P_NROHOG) coincide con un registro de HOG ⁄ personas (las personas en LEA no tienen hogar). <b>% ubicables</b>: personas cuya vivienda tiene un COD_DANE_ANM presente en el archivo de centroides ⁄ personas. <b>% por clase</b>: UA_CLASE 1 cabecera, 2 centro poblado, 3 rural disperso. <b>% manzanas con centroide</b>: manzanas de clase 1 y 2 con centroide ⁄ manzanas.',
    lectura: '«% ubicables» es la cobertura máxima posible de cualquier red de manzanas.',
    limites: 'El rural disperso no tiene manzana: su código sólo llega a sector y sección rural.',
    codigo: 'pipeline/s02_perfilado.py'},
  // ---------------------------------------------------------------- CRUCES
  {k: 'cr_mat', tipo: 'Fig.', t: 'Matriz de asociación entre variables',
    muestra: 'Asociación entre cada par de variables categóricas de personas, hogares y viviendas, medida con la V de Cramér o con la información mutua normalizada. Franja de color a la izquierda: tabla de origen.',
    fuente: [FUENTE.cnpv],
    unidad: 'Persona: a cada persona se le unen las variables de su hogar (COD_ENCUESTAS + número de hogar) y de su vivienda (COD_ENCUESTAS). Ámbito: departamento elegido o total nacional (suma de las tablas de contingencia departamentales, alineadas por categoría).',
    vacios: 'Sólo entran respuestas válidas: se excluyen NO APLICA, faltante real y «no informa». Entran variables con entre 2 y 40 categorías válidas.',
    calculo: `<ul class="fml"><li><b>V de Cramér</b>: ${F.V}</li><li><b>Información mutua normalizada</b>: ${F.NMI}</li></ul>O y E: frecuencias observadas y esperadas bajo independencia; r, c: categorías con al menos un caso.`,
    lectura: 'Ambas medidas van de 0 (independencia) a 1 (asociación perfecta). Con millones de casos todo es «significativo»: léanse como tamaños de efecto. Una asociación alta entre candidatas a segregación indica redundancia.',
    limites: 'Pares con menos de 500 casos válidos quedan en blanco. La V depende del número de categorías; la NMI es más comparable entre pares de tamaños distintos.',
    refs: 'Cramér, H. (1946). <i>Mathematical Methods of Statistics</i>. Princeton University Press. Strehl, A. y Ghosh, J. (2002). Cluster ensembles. <i>Journal of Machine Learning Research</i> 3, 583–617.',
    codigo: 'pipeline/s02_perfilado.py'},
  {k: 'cr_graph', tipo: 'Fig.', t: 'Grafo de asociación entre variables',
    muestra: 'Nodos: variables con al menos una asociación por encima del umbral. Aristas: pares cuya medida elegida (V o NMI) es mayor o igual al umbral; grosor y opacidad proporcionales a la asociación. Color del nodo: tabla de origen.',
    fuente: [FUENTE.cnpv],
    calculo: 'Mismas medidas de la matriz. Disposición por fuerzas (atracción por aristas, repulsión entre nodos; 400 iteraciones con semilla fija, por lo que es reproducible).',
    lectura: 'Grupos densos de variables miden lo mismo; una variable de segregación aislada aporta información distinta.',
    limites: 'Las posiciones no tienen significado métrico; sólo importan las conexiones.',
    codigo: 'docs/app.js'},
  {k: 'cr_pair', tipo: 'Tabla', t: 'Tabla de contingencia del par elegido',
    muestra: 'Distribución conjunta de las dos variables elegidas en la matriz o el grafo.',
    fuente: [FUENTE.cnpv],
    unidad: 'Personas con respuesta válida en ambas variables.',
    calculo: 'Celda = <span class="fx">n<sub>ab</sub> ⁄ n<sub>a·</sub></span> (porcentaje de la fila). Total = n<sub>a·</sub>.',
    lectura: 'Compare filas: si todas tuvieran la misma distribución, la asociación sería nula.',
    codigo: 'pipeline/s02_perfilado.py'},
  // ---------------------------------------------------------------- REDES
  {k: 're_map', tipo: 'Fig.', t: 'Red espacial de manzanas',
    muestra: 'Nodos: centroides de las manzanas de la cabecera municipal con al menos una persona censada; tamaño proporcional a √(personas). Aristas: la red elegida. Color: grupo mayoritario de la variable o puntaje ordinal (0–100). Gris: manzana sin población en el universo de la variable.',
    fuente: [FUENTE.cnpv, FUENTE.geo],
    unidad: 'Manzana de cabecera (UA_CLASE = 1) con centroide; municipios con al menos 10 manzanas.',
    universo: UNIVERSOS,
    calculo: `${REDES}<br>Grupo mayoritario: c<sub>i</sub> = argmax<sub>k</sub> p<sub>ik</sub> (empates: primer grupo). ${F.s}; en el mapa, 100 · s<sub>i</sub>.`,
    lectura: 'Manchas homogéneas de color indican segregación espacial; la red define quién es vecino de quién en todas las métricas.',
    limites: 'El centroide resume la manzana en un punto; manzanas grandes o irregulares pierden forma. El Delaunay une manzanas a través de parques, ríos o vías rápidas (de ahí el podado). Sólo cabeceras: centros poblados y rural disperso no entran.',
    codigo: 'pipeline/s03_redes.py'},
  {k: 're_sens', tipo: 'Tabla', t: 'Sensibilidad de las métricas al método de red',
    muestra: 'Para el municipio y la variable elegidos, las métricas de segregación (primera tabla) y la estructura (segunda tabla) calculadas con cada método de construcción de la red. D y H no dependen de la red.',
    fuente: [FUENTE.cnpv, FUENTE.geo],
    unidad: 'Métricas de segregación: subred de las manzanas con población del universo de la variable (t<sub>i</sub> &gt; 0). Estructura: red de todas las manzanas con población.',
    calculo: `${REDES}<ul class="fml"><li><b>Modularidad</b> (Newman): ${F.Q}</li><li><b>Modularidad suave</b>, con <b>p</b><sub>i</sub> el vector de proporciones de la manzana: ${F.Qs}</li><li><b>Asortatividad</b> (Newman, 2003), con e<sub>kl</sub> = fracción de extremos de arista entre los grupos k y l y a<sub>k</sub> = Σ<sub>l</sub> e<sub>kl</sub>: ${F.r}</li><li><b>Índice de Freeman</b>, con X<sub>obs</sub> = aristas entre grupos distintos y n<sub>k</sub> = manzanas del grupo k: ${F.fr}</li><li><b>Asortatividad numérica</b>: correlación de Pearson del puntaje s<sub>i</sub> entre los dos extremos de cada arista (en ambos sentidos), ${F.s}</li><li><b>I de Moran</b>: ${F.moran}</li><li><b>D</b> (disimilitud multigrupo): ${F.D}</li><li><b>H</b> (entropía de Theil): ${F.H}</li><li><b>Estructura</b>: grado medio = 2m ⁄ n; componentes conexas; componente gigante = fracción de nodos en la mayor; clustering = media del coeficiente local 2T<sub>i</sub> ⁄ [k<sub>i</sub>(k<sub>i</sub> − 1)] (T<sub>i</sub> = triángulos del nodo; 0 si k<sub>i</sub> &lt; 2); longitud media de arista en metros.</li></ul>${NOT}`,
    lectura: 'Si una métrica cambia poco entre redes, la conclusión no depende del método. Q, r y Freeman cerca de 0: grupos mezclados entre vecinos; cerca de 1: vecinos del mismo grupo. El MST, al tener sólo n − 1 aristas, es el caso más exigente.',
    limites: 'Q, r y Freeman usan sólo el grupo mayoritario y pierden la mezcla interna (la modularidad suave la conserva). Con un grupo muy dominante, r y Freeman se vuelven inestables.',
    refs: 'Newman, M. E. J. (2003). Mixing patterns in networks. <i>Physical Review E</i> 67, 026126. Newman, M. E. J. (2006). Modularity and community structure in networks. <i>PNAS</i> 103, 8577–8582. Freeman, L. C. (1978). Segregation in social networks. <i>Sociological Methods &amp; Research</i> 6, 411–429. Theil, H. (1972). <i>Statistical Decomposition Analysis</i>. North-Holland.',
    codigo: 'pipeline/s03_redes.py'},
  {k: 're_cmp', tipo: 'Fig.', t: 'Comparación entre municipios',
    muestra: 'Dispersión: cada punto es un municipio con red (≥ 10 manzanas); ejes = dos métricas elegidas para la variable y la red seleccionadas; área del punto proporcional a la población del universo; en color de acento, el municipio seleccionado. La tabla lista los mismos valores y se ordena por cualquier columna.',
    fuente: [FUENTE.cnpv, FUENTE.geo],
    calculo: 'Las métricas son las de la ficha «Sensibilidad al método de red». Con la red «Sin aristas» se usa Delaunay.',
    lectura: 'Puntos sobre la diagonal: las dos métricas coinciden; puntos alejados: la red revela (u oculta) algo que el índice aspacial no ve. Los municipios pequeños tienden a valores extremos.',
    limites: 'Las métricas de municipios con pocas manzanas son inestables; el umbral de 10 manzanas es una decisión pendiente.',
    codigo: 'pipeline/s03_redes.py'},
  // ---------------------------------------------------------------- CONSTRUCCIÓN
  {k: 'cn_paneles', tipo: 'Fig.', t: 'Construcción de la red de manzanas',
    muestra: '(a) Sector de la ciudad sobre el mapa base. (b) Manzanas censales del DANE (polígonos) y los centroides que se usan como nodos. (c) y (d) Dos grafos de proximidad euclidiana construidos sobre esos centroides. Los cuatro paneles comparten la misma vista.',
    fuente: [FUENTE.osm, FUENTE.mgn, FUENTE.geo, FUENTE.cnpv],
    unidad: 'Nodos: manzanas de cabecera con centroide y al menos una persona censada (las mismas de la vista «Redes de manzanas»). Polígonos: todas las manzanas censales de cabecera del municipio, tengan o no población.',
    calculo: `${REDES}<br>El Delaunay y el kNN vienen del pipeline; el Delaunay podado y el MST se derivan en el navegador con la misma fórmula de distancia. Dibujo en proyección Web Mercator. Polígonos generalizados en el servidor del DANE (tolerancia 2 × 10<sup>−5</sup>°, ≈ 2 m) y cuantizados a 10<sup>−5</sup>° (≈ 1 m).`,
    lectura: 'Compárese (c) con (d): el Delaunay conecta cada manzana con todas sus vecinas inmediatas (grado ≈ 6); el MST conserva sólo las conexiones más cortas que mantienen la ciudad conectada (grado ≈ 2), con muchas manzanas hoja.',
    limites: 'El centroide del DANE no siempre coincide con el centro geométrico del polígono generalizado. Las manzanas sin población (parques, equipamientos) aparecen en (b) pero no son nodos.',
    codigo: 'pipeline/s04_poligonos.py'},
  {k: 'cn_tabla', tipo: 'Tabla', t: 'Estructura de los grafos del municipio',
    muestra: 'Para cada método de red: nodos, aristas, grado medio, componentes conexas, tamaño de la componente gigante, proporción de hojas y longitud media de arista.',
    fuente: [FUENTE.cnpv, FUENTE.geo],
    calculo: 'Grado medio = 2m ⁄ n. Componentes: unión-búsqueda sobre las aristas. Componente gigante = nodos de la mayor componente ⁄ n. Hojas = nodos de grado 1 ⁄ n. Longitud de arista: <span class="fx">√[(Δlon · 111 320 · cos φ<sub>0</sub>)<sup>2</sup> + (Δlat · 110 540)<sup>2</sup>]</span> en metros. Calculado en el navegador.',
    lectura: 'Más aristas y menos hojas = más vecinos por manzana = métricas de segregación más suavizadas.',
    codigo: 'docs/app.js'},
  // ---------------------------------------------------------------- MODELO
  {k: 'mo_diag', tipo: 'Diagrama', t: 'Modelo de datos del censo',
    muestra: 'Las cinco tablas de microdatos, sus llaves de unión y la cardinalidad de cada relación, hasta los centroides y la red de manzanas.',
    fuente: [FUENTE.cnpv, FUENTE.geo],
    calculo: 'VIV → HOG por COD_ENCUESTAS (1:n); HOG → PER por COD_ENCUESTAS + número de hogar (1:n); HOG → FALL por COD_ENCUESTAS + número de hogar (1:n); VIV → MGN por COD_ENCUESTAS (1:1); MGN → centroides por COD_DANE_ANM = COD_DANE_A. Estructura del código de manzana (22 dígitos): departamento (2), municipio (3), clase (1), centro poblado (3), sector rural (3), sección rural (2), sector urbano (4), sección urbana (2), manzana (2).',
    codigo: 'pipeline/config.py'},
  {k: 'mo_rural', tipo: 'Tabla', t: 'Población por clase de área y alcance de la red',
    muestra: 'Porcentaje de personas en cabeceras, centros poblados y rural disperso, y número de secciones rurales.',
    fuente: [FUENTE.cnpv],
    calculo: 'Personas por UA_CLASE ⁄ total de personas. Secciones rurales: códigos COD_DANE_ANM distintos de clase 3 (el código del rural disperso termina en la sección rural).',
    lectura: 'La red actual sólo representa la población de cabeceras; la fracción restante define cuánto se pierde con esa decisión.',
    codigo: 'pipeline/s02_perfilado.py'},
];

// Numeración por tipo, en orden de aparición
(() => { const c = {}; FICHAS.forEach(f => { c[f.tipo] = (c[f.tipo] || 0) + 1; f.n = c[f.tipo]; }); })();
const FICHA_BY = Object.fromEntries(FICHAS.map(f => [f.k, f]));

function renderFichas() {
  document.querySelectorAll('details.ficha[data-ficha]').forEach(el => {
    const f = FICHA_BY[el.dataset.ficha]; if (!f) return;
    const row = (l, v) => v ? `<dt>${l}</dt><dd>${v}</dd>` : '';
    el.innerHTML = `<summary>Ficha técnica · ${f.tipo} ${f.n}</summary><div class="fbody">
      <p class="fl"><b>${f.tipo} ${f.n} | ${f.t}.</b> ${f.muestra}</p>
      <dl>${row('Fuente', f.fuente.join('<br>'))}${row('Unidad y ámbito', f.unidad)}${row('Universo', f.universo)}${row('Estados de respuesta', f.vacios)}${row('Cálculo', f.calculo)}${row('Cómo leerla', f.lectura)}${row('Limitaciones', f.limites)}${row('Referencias', f.refs)}${row('Código', `<a href="${REPO}${f.codigo}" target="_blank" rel="noopener">${f.codigo}</a>`)}</dl>
      <div class="fdyn"></div></div>`;
  });
}
// Bloque dinámico: selección y filtros vigentes de la vista
function fdyn(k, html) { document.querySelectorAll(`details.ficha[data-ficha="${k}"] .fdyn`).forEach(el => { el.innerHTML = html ? `<b>Selección actual.</b> ${html}` : ''; }); }
