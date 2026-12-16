{
'use strict';
/* ============================================================ utilidades */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = n => n == null || isNaN(n) ? '–' : Math.round(n).toLocaleString('es-CO');
const num = (x, d = 2) => x == null || isNaN(x) ? '–' : Number(x).toLocaleString('es-CO', {minimumFractionDigits: d, maximumFractionDigits: d});
const pct = (x, d = 1) => x == null || isNaN(x) ? '–' : (100 * x).toLocaleString('es-CO', {minimumFractionDigits: d, maximumFractionDigits: d}) + ' %';
const pad = d => String(d).padStart(2, '0');
const TIP = $('#tip');
const tip = (e, html) => { if (!html) { TIP.style.display = 'none'; return; } TIP.innerHTML = html; TIP.style.display = 'block';
  const x = Math.min(e.clientX + 14, innerWidth - TIP.offsetWidth - 8), y = Math.min(e.clientY + 14, innerHeight - TIP.offsetHeight - 8);
  TIP.style.left = x + 'px'; TIP.style.top = y + 'px'; };

const probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe);
const col = v => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
const rgb = s => { const m = s.match(/[\d.]+/g).map(Number); return s.startsWith('color(') ? m.slice(0, 3).map(x => x * 255) : m.slice(0, 3); };
const mix = (a, b, t) => { const A = rgb(a), B = rgb(b); return `rgb(${A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(',')})`; };
let C0 = null;
const seq = t => { if (!C0) C0 = [rgb(col('--soft')), rgb(col('--acc2'))]; const [A, B] = C0, u = Math.max(0, Math.min(1, t));
  return `rgb(${A.map((x, i) => Math.round(x + (B[i] - x) * u)).join(',')})`; };
const obs = (box, draw) => { box._ro?.disconnect(); box._ro = new ResizeObserver(() => draw()); box._ro.observe(box); };
const CAT = ['--s1', '--s2', '--s3', '--s4'];
const CATX = [['#257de0','#338ced'],['#f47230','#e76624'],['#00b894','#00a888'],['#f2a600','#d28e05'],['#ee7fac','#e24d8b'],['#008a17','#0aac23'],['#6a4ce2','#9887ef'],['#ec4647','#eb6263']];
const dark = () => rgb(col('--bg'))[0] < 100;
const catCol = i => CATX[i % 8][dark() ? 1 : 0];
const STATES = [['va', 'Válido', '--s1'], ['ni', 'No informa', '--s4'], ['fa', 'Faltante real', '--acc'], ['na', 'NO APLICA', '--na']];

const canvasIn = box => {
  let cv = box.querySelector('canvas'); if (!cv) { cv = document.createElement('canvas'); box.appendChild(cv); }
  const W = box.clientWidth, H = box.clientHeight, r = devicePixelRatio || 1;
  cv.width = W * r; cv.height = H * r; const ctx = cv.getContext('2d'); ctx.setTransform(r, 0, 0, r, 0, 0);
  return {cv, ctx, W, H};
};

/* ============================================================ carga de datos */
const cache = {};
let loading = 0;
async function getJSON(name) {
  if (cache[name]) return cache[name];
  const el = $('#load'); loading++; el.style.display = 'block'; el.textContent = `Cargando ${name}…`;
  try {
    const r = await fetch('data/' + name, {cache: 'no-cache'});
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    const rd = r.body.getReader(); const parts = []; let got = 0;
    for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length;
      el.textContent = `Cargando ${name}: ${(got / 1048576).toFixed(1)} MB`; }
    const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    return cache[name] = JSON.parse(new TextDecoder().decode(buf));
  } finally { if (--loading === 0) el.style.display = 'none'; }
}
const tryJSON = async n => { try { return await getJSON(n); } catch (e) { return null; } };

/* ============================================================ estado */
const S = {f: {d: 0, m: 0, clase: new Set([1, 2, 3]), sexo: new Set([1, 2]), edad: new Set([0, 1, 2, 3, 4, 5]), cmp: ''},
  v: 'PER.P_NIVEL_ANOSR', catT: 'todas', coM: 'fa', coT: 'PER', crM: 'V', crSel: null,
  re: {d: 0, m: 0, v: 'educacion', g: 'delaunay', c: 'may', hi: null, X: 'D', Y: 'freeman'}};
let META, NAL, CAT_BY = {}, VAR_TAB = {}, RM = null;
const dname = d => META.dptos_todos[d] || `Dpto ${d}`;
const mname = m => META.mpios[m] || `Mpio ${m}`;
const geoName = g => !g.d ? 'Colombia (departamentos cargados)' : !g.m ? dname(g.d) : `${mname(g.m)}, ${dname(g.d)}`;
const parseGeo = s => { if (!s) return null; const [k, v] = s.split(':'); return k === 'n' ? {d: 0, m: 0} : k === 'd' ? {d: +v, m: 0} : {d: Math.floor(+v / 1000), m: +v}; };

async function cubeFor(g) {
  if (!g.m) return {cubo: NAL.cubo, gv: g.d || null};
  const dj = await getJSON(`dpto_${pad(g.d)}.json`); return {cubo: dj.cubo, gv: g.m};
}
function freq(cubo, tabla, v, gv, f = S.f) {
  const c = cubo[tabla]?.[v], out = new Map(); if (!c) return out;
  const se = !!c.s;
  for (let i = 0; i < c.n.length; i++) {
    if (gv && c.g[i] !== gv) continue;
    if (!f.clase.has(c.c[i])) continue;
    if (se && (!f.sexo.has(c.s[i]) || !f.edad.has(c.e[i]))) continue;
    out.set(c.val[i], (out.get(c.val[i]) || 0) + c.n[i]);
  }
  return out;
}
function freqByGeo(cubo, tabla, v, f = S.f) {
  const c = cubo[tabla]?.[v], out = new Map(); if (!c) return out;
  const se = !!c.s;
  for (let i = 0; i < c.n.length; i++) {
    if (!f.clase.has(c.c[i])) continue;
    if (se && (!f.sexo.has(c.s[i]) || !f.edad.has(c.e[i]))) continue;
    let m = out.get(c.g[i]); if (!m) out.set(c.g[i], m = new Map());
    m.set(c.val[i], (m.get(c.val[i]) || 0) + c.n[i]);
  }
  return out;
}
function estados(it, m) {
  const r = {va: 0, na: 0, fa: 0, ni: 0, t: 0};
  for (const [k, n] of m) { if (k === -1) r.na += n; else if (k === -2) r.fa += n; else if (it.no_informa.includes(k)) r.ni += n; else r.va += n; }
  r.t = r.va + r.na + r.fa + r.ni; return r;
}
const valLabel = (it, k) => { const l = it.categorias[String(k)]; if (l) return l; if (it.bin) return `${k}–${k + it.bin - 1}`; return String(k); };
const stbar = r => `<span class="stbar">${STATES.map(([k, , c]) => r[k] ? `<i style="width:${100 * r[k] / r.t}%;background:var(${c})"></i>` : '').join('')}</span>`;
const stLegend = () => STATES.map(([, l, c]) => `<span><i class="sw" style="background:var(${c})"></i>${l}</span>`).join('');
const relevantCube = it => it.tabla !== 'MGN';
const filtTxt = (tabla = 'PER') => { const cl = ['', 'cabecera', 'centro poblado', 'rural disperso'];
  const all = (set, n) => set.size === n;
  let t = `clase: ${all(S.f.clase, 3) ? 'todas' : [...S.f.clase].sort().map(c => cl[c]).join(', ')}`;
  if (tabla === 'PER') t += ` · sexo: ${all(S.f.sexo, 2) ? 'ambos' : S.f.sexo.has(1) ? 'hombres' : 'mujeres'} · edad: ${all(S.f.edad, META.edad_grupos.length) ? 'todas' : [...S.f.edad].sort((a, b) => a - b).map(i => META.edad_grupos[i]).join(', ')}`;
  return t; };
const FD = (k, h) => { if (typeof fdyn === 'function') fdyn(k, h); };
const filtNote = it => it.tabla === 'PER' ? '' : ' (los filtros de sexo y edad no aplican a esta tabla)';

/* ============================================================ filtros */
function chips(el, items, set, onChange, single = false) {
  el.innerHTML = items.map(([v, l]) => `<button class="chip" data-v="${esc(v)}" aria-pressed="${single ? set === v : set.has(v)}">${esc(l)}</button>`).join('');
  el.onclick = e => { const b = e.target.closest('.chip'); if (!b) return; const raw = b.dataset.v; const v = isNaN(+raw) ? raw : +raw;
    if (single) { onChange(v); return; }
    if (set.has(v) && set.size > 1) set.delete(v); else set.add(v); onChange(); };
}
function buildFilters() {
  const ds = Object.keys(META.dptos).map(Number);
  $('#fD').innerHTML = `<option value="0">Colombia (${ds.length} dptos cargados)</option>` + ds.map(d => `<option value="${d}">${esc(dname(d))}</option>`).join('');
  $('#fD').value = S.f.d;
  const ms = Object.keys(META.mpios).map(Number).filter(m => Math.floor(m / 1000) === S.f.d).sort((a, b) => mname(a).localeCompare(mname(b), 'es'));
  $('#fM').innerHTML = `<option value="0">${S.f.d ? 'Todo el departamento' : '—'}</option>` + ms.map(m => `<option value="${m}">${esc(mname(m))}</option>`).join('');
  $('#fM').value = S.f.m; $('#fM').disabled = !S.f.d;
  chips($('#fC'), [[1, 'Cabecera'], [2, 'Centro poblado'], [3, 'Rural disperso']], S.f.clase, render);
  chips($('#fS'), [[1, 'Hombres'], [2, 'Mujeres']], S.f.sexo, render);
  chips($('#fE'), META.edad_grupos.map((g, i) => [i, g]), S.f.edad, render);
  const opts = [['', 'Nada'], ['n:0', 'Colombia']].concat(ds.map(d => [`d:${d}`, dname(d)]), ms.map(m => [`m:${m}`, mname(m)]));
  $('#fK').innerHTML = opts.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('#fK').value = S.f.cmp;
}
$('#fD').onchange = e => { S.f.d = +e.target.value; S.f.m = 0; buildFilters(); render(); };
$('#fM').onchange = e => { S.f.m = +e.target.value; render(); };
$('#fK').onchange = e => { S.f.cmp = e.target.value; render(); };

/* ============================================================ INICIO */
async function viewInicio() {
  const enl = NAL.enlace || {};
  const sum = k => (enl[k] || []).reduce((a, b) => a + b, 0);
  const nd = Object.keys(META.dptos).length;
  $('#iniKpis').innerHTML = [
    [fmt(sum('personas')), 'personas censadas'], [fmt(sum('hogares')), 'hogares'], [fmt(sum('viviendas')), 'unidades de vivienda'],
    [`${nd} de 33`, 'departamentos procesados'], [fmt(Object.keys(META.mpios).length), 'municipios'],
    [fmt(META.catalogo.length), 'variables catalogadas']].map(([b, s]) => `<div class="kpi"><b>${b}</b><span>${s}</span></div>`).join('');
  $('#covGrid').innerHTML = Object.entries(META.dptos_todos).map(([d, n]) => `<div class="${META.dptos[d] ? 'ok' : ''}">${pad(d)} ${esc(n)}</div>`).join('');
  FD('ini_kpis', `${nd} departamento${nd > 1 ? 's' : ''} procesado${nd > 1 ? 's' : ''}; ${fmt(sum('personas'))} personas en ${fmt(Object.keys(META.mpios).length)} municipios.`);
  FD('ini_cov', `${nd} de 33 departamentos.`);
  FD('ini_miss', `Total de los ${nd} departamentos procesados, sin filtros; las 12 variables con mayor porcentaje.`);
  $('#covNote').textContent = nd < 33 ? `Faltan ${33 - nd} departamentos por incorporar; el tablero se amplía cuando se procesan.` : 'Censo completo.';
  $('#iniTitle').textContent = `${fmt(sum('personas'))} personas, ${META.catalogo.length} variables listas para explorar`;
  // segregación en el municipio más grande (se carga después: el archivo de métricas es grande)
  const R = RM || await tryJSON('redes_metricas.json'); if (R) RM = R;
  let title = `${fmt(sum('personas'))} personas, ${META.catalogo.length} variables listas para explorar`;
  if (R && R.filas.length) {
    const big = R.filas.filter(r => r.grafo === 'delaunay').sort((a, b) => b.nodos - a.nodos)[0].mpio;
    const rows = R.filas.filter(r => r.mpio === big && r.grafo === 'delaunay' && r.D != null).sort((a, b) => b.D - a.D);
    const sg = META.segregacion;
    if (rows.length > 1) title = `En ${mname(big)}, ${sg[rows[0].var].nombre.toLowerCase()} es lo que más separa a las manzanas (D = ${num(rows[0].D)}), muy por encima de ${sg[rows[rows.length - 1].var].nombre.toLowerCase()} (D = ${num(rows[rows.length - 1].D)})`;
    $('#segTitle').textContent = `Segregación entre manzanas en ${mname(big)}`;
    $('#segNote').textContent = 'Índice de disimilitud D por variable (barra) e I de Moran en la red de Delaunay (columna). Más alto = más separados los grupos.';
    FD('ini_seg', `Municipio: ${esc(mname(big))} (${fmt(rows[0].nodos)} manzanas en la red) · red de Delaunay · ${rows.length} variables.`);
    $('#segRows').innerHTML = rows.map(r => `<span class="lab" title="${esc(sg[r.var].nombre)}">${esc(sg[r.var].nombre)}</span><span class="track"><span class="bar" style="width:${100 * r.D}%"></span></span><span class="v">${num(r.D)}</span><span class="v pc note">${r.moran == null ? '' : 'Moran ' + num(r.moran)}</span>`).join('');
  }
  $('#iniTitle').textContent = title;
  $('#iniLead').textContent = `Censo Nacional de Población y Vivienda 2018 (DANE), microdatos de ${nd} departamento${nd > 1 ? 's' : ''}. Para elegir variables, métodos de red y tareas de aprendizaje automático antes de escribir el artículo.`;
  $('#stLegend').innerHTML = stLegend();
  const items = META.catalogo.filter(it => it.tabla !== 'MGN' && it.n).map(it => ({it, r: {va: it.validos, na: it.no_aplica, fa: it.faltante, ni: it.no_inf, t: it.n}}))
    .sort((a, b) => (b.r.fa + b.r.ni) / (b.r.t - b.r.na || 1) - (a.r.fa + a.r.ni) / (a.r.t - a.r.na || 1)).slice(0, 12);
  $('#iniMiss').innerHTML = items.map(({it, r}) => `<a class="lab" href="#explorar" data-v="${it.tabla}.${it.var}" title="${esc(it.etiqueta)}">${esc(it.var)} · ${esc(it.etiqueta)}</a><span>${stbar(r)}</span><span class="v">${pct((r.fa + r.ni) / ((r.t - r.na) || 1))}</span><span class="v pc note">de quienes aplica</span>`).join('');
}
document.addEventListener('click', e => { const a = e.target.closest('a[data-v]'); if (a) S.v = a.dataset.v; });

/* ============================================================ CATÁLOGO */
async function viewCatalogo() {
  chips($('#catT'), [['todas', 'Todas'], ['PER', 'Personas'], ['HOG', 'Hogares'], ['VIV', 'Viviendas'], ['FALL', 'Fallecidos'], ['MGN', 'Marco geo']], S.catT, v => { S.catT = v; viewCatalogo(); }, true);
  $('#catLegend').innerHTML = stLegend() + `<span class="note">· ${esc(geoName(S.f))}</span>`;
  const {cubo, gv} = await cubeFor(S.f);
  const q = $('#catQ').value.trim().toLowerCase();
  const items = META.catalogo.filter(it => (S.catT === 'todas' || it.tabla === S.catT) && (!q || (it.var + ' ' + it.etiqueta).toLowerCase().includes(q)));
  const rows = items.map(it => {
    let r;
    if (relevantCube(it)) r = estados(it, freq(cubo, it.tabla, it.var, gv)); else r = {va: it.validos, na: 0, fa: it.faltante, ni: 0, t: it.n};
    return {it, r};
  });
  FD('cat_tabla', `${esc(geoName(S.f))} · ${filtTxt()} (sexo y edad sólo en personas) · ${rows.length} variables mostradas.`);
  $('#catTable').innerHTML = `<thead><tr><th>Variable</th><th>Tabla</th><th>Tipo</th><th>Composición</th><th class="n">Válido</th><th class="n">No aplica</th><th class="n">Faltante</th><th class="n">No informa</th><th class="n">Categorías</th><th>Regla de aplicabilidad</th></tr></thead><tbody>` +
    rows.map(({it, r}) => `<tr class="click" data-v="${it.tabla}.${it.var}"><td><code>${esc(it.var)}</code><br>${esc(it.etiqueta)}</td><td>${esc(META.tablas[it.tabla])}</td><td>${esc(it.tipo)}</td><td>${r.t ? stbar(r) : ''}</td>` +
      `<td class="n">${pct(r.va / r.t)}</td><td class="n">${pct(r.na / r.t)}</td><td class="n">${pct(r.fa / r.t)}</td><td class="n">${pct(r.ni / r.t)}</td><td class="n">${fmt(Object.keys(it.categorias).length || it.distintos)}</td><td class="note">${esc(it.regla || '')}</td></tr>`).join('') + '</tbody>';
}
$('#catQ').oninput = () => viewCatalogo();
$('#catTable').onclick = e => { const tr = e.target.closest('tr[data-v]'); if (!tr) return; S.v = tr.dataset.v; location.hash = 'explorar'; };

/* ============================================================ EXPLORAR */
function buildVarSelect() {
  const groups = {PER: [], HOG: [], VIV: [], FALL: []};
  META.catalogo.forEach(it => groups[it.tabla]?.push(it));
  $('#exV').innerHTML = Object.entries(groups).map(([t, xs]) => `<optgroup label="${esc(META.tablas[t])}">${xs.map(it => `<option value="${t}.${it.var}">${esc(it.var)} · ${esc(it.etiqueta)}</option>`).join('')}</optgroup>`).join('');
}
$('#exV').onchange = e => { S.v = e.target.value; viewExplorar(); };
$('#exPct').onchange = () => viewExplorar();
async function viewExplorar() {
  const it = CAT_BY[S.v] || CAT_BY['PER.P_NIVEL_ANOSR']; S.v = `${it.tabla}.${it.var}`;
  $('#exV').value = S.v;
  $('#exTitle').textContent = it.etiqueta;
  $('#exQ').textContent = `${it.var} · ${META.tablas[it.tabla]} · ${it.tipo}${filtNote(it)}`;
  const {cubo, gv} = await cubeFor(S.f);
  const m = freq(cubo, it.tabla, it.var, gv), r = estados(it, m);
  const cg = parseGeo(S.f.cmp); let mc = null, rc = null;
  if (cg) { const cc = await cubeFor(cg); mc = freq(cc.cubo, it.tabla, it.var, cc.gv); rc = estados(it, mc); }
  $('#exGeo').textContent = geoName(S.f) + ` · ${fmt(r.t)} registros`;
  $('#exLeg').innerHTML = `<span><i class="sw" style="background:var(--acc)"></i>${esc(geoName(S.f))}</span>` + (cg ? `<span><i class="sw" style="background:var(--ink);width:3px"></i>${esc(geoName(cg))}</span>` : '');
  const onlyValid = $('#exPct').checked;
  const keys = [...new Set([...m.keys(), ...(mc ? mc.keys() : [])])].filter(k => k >= 0 && !it.no_informa.includes(k)).sort((a, b) => a - b);
  const base = onlyValid ? r.va : r.t, baseC = rc ? (onlyValid ? rc.va : rc.t) : 1;
  const rows = keys.map(k => ({k, l: valLabel(it, k), n: m.get(k) || 0, p: (m.get(k) || 0) / (base || 1), pc: mc ? (mc.get(k) || 0) / (baseC || 1) : null}));
  const mx = Math.max(...rows.map(x => Math.max(x.p, x.pc || 0)), 0.0001);
  const spec = [['ni', 'No informa / no sabe'], ['fa', 'Faltante real'], ['na', 'NO APLICA']].filter(([k]) => r[k]);
  $('#exRows').innerHTML = (rows.length > 60 ? '<p class="note" style="grid-column:1/-1">Variable de código con muchas categorías: se muestran las 60 más frecuentes.</p>' : '') +
    (rows.length > 60 ? [...rows].sort((a, b) => b.n - a.n).slice(0, 60) : rows).map(x => `<span class="lab" title="${esc(x.l)}">${esc(x.l)}</span><span class="track"><span class="bar" style="width:${100 * x.p / mx}%"></span>${x.pc != null ? `<span class="cmp" style="left:calc(${100 * x.pc / mx}% - 1px)" title="${esc(pct(x.pc))}"></span>` : ''}</span><span class="v">${pct(x.p)}</span><span class="v pc note">${fmt(x.n)}</span>`).join('') +
    (spec.length ? '<span class="sp"></span>' + spec.map(([k, l]) => `<span class="lab note">${l}</span><span class="track"><span class="bar" style="background:var(--na);width:${100 * r[k] / r.t}%"></span></span><span class="v note">${pct(r[k] / r.t)}</span><span class="v pc note">${fmt(r[k])}</span>`).join('') : '');
  FD('ex_dist', `${esc(it.var)} · ${esc(META.tablas[it.tabla])} · ${esc(geoName(S.f))} · ${filtTxt(it.tabla)} · N total = ${fmt(r.t)}, válidos = ${fmt(r.va)} · base del porcentaje: ${onlyValid ? 'respuestas válidas' : 'total de registros'}${cg ? ` · comparación: ${esc(geoName(cg))} (N = ${fmt(rc.t)})` : ''}.`);
  FD('ex_estado', `${esc(it.var)} · ${esc(geoName(S.f))} · ${filtTxt(it.tabla)} · N = ${fmt(r.t)}.${it.regla ? ' Regla: ' + esc(it.regla) + '.' : ''}`);
  $('#exState').innerHTML = `<div class="legend">${stLegend()}</div>${stbar(r)}<table style="margin-top:10px"><tbody>${STATES.map(([k, l]) => `<tr><td>${l}</td><td class="n">${fmt(r[k])}</td><td class="n">${pct(r[k] / r.t)}</td>${rc ? `<td class="n note">${pct(rc[k] / rc.t)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
  // estadísticos para numéricas
  if (it.tipo === 'numérica' && rows.length) {
    const tot = rows.reduce((a, x) => a + x.n, 0); let acc = 0; const q = p => { acc = 0; for (const x of rows) { acc += x.n; if (acc / tot >= p) return x.k; } };
    const mean = rows.reduce((a, x) => a + x.k * x.n, 0) / tot, sd = Math.sqrt(rows.reduce((a, x) => a + (x.k - mean) ** 2 * x.n, 0) / tot);
    $('#exStats').innerHTML = `<h3 style="margin-top:14px">Estadísticos (respuestas válidas${it.bin ? ', valores agrupados' : ''})</h3><div class="kpis" style="margin-top:8px">${[['Media', num(mean)], ['Desv. est.', num(sd)], ['Mín', rows[0].k], ['Q1', q(.25)], ['Mediana', q(.5)], ['Q3', q(.75)], ['Máx', rows[rows.length - 1].k]].map(([a, b]) => `<div class="kpi"><b>${esc(b)}</b><span>${a}</span></div>`).join('')}</div>`;
  } else $('#exStats').innerHTML = '';
  $('#exRule').textContent = it.regla ? `Regla de NO APLICA: ${it.regla}.` : 'Sin regla de flujo: todo vacío cuenta como faltante real.';
  // por territorio
  let byGeo, nameOf, titleT;
  if (S.f.d) { const dj = await getJSON(`dpto_${pad(S.f.d)}.json`); byGeo = freqByGeo(dj.cubo, it.tabla, it.var); nameOf = mname; titleT = `Distribución por municipio · ${dname(S.f.d)}`; }
  else { byGeo = freqByGeo(NAL.cubo, it.tabla, it.var); nameOf = dname; titleT = 'Distribución por departamento'; }
  $('#exTerrTitle').textContent = titleT;
  const top = [...keys].sort((a, b) => (m.get(b) || 0) - (m.get(a) || 0)).slice(0, 12).sort((a, b) => a - b);
  const trs = [...byGeo].map(([g, mm]) => { const rr = estados(it, mm); return {g, n: rr.va, fa: (rr.fa + rr.ni) / ((rr.t - rr.na) || 1), p: top.map(k => (mm.get(k) || 0) / (rr.va || 1))}; });
  S.terrSort ??= {k: 'n', dir: -1};
  const sk = S.terrSort; trs.sort((a, b) => sk.dir * ((sk.k === 'n' ? a.n - b.n : sk.k === 'fa' ? a.fa - b.fa : a.p[sk.k] - b.p[sk.k])));
  FD('ex_terr', `${esc(titleT)} · ${trs.length} territorios · ${filtTxt(it.tabla)} · columnas: ${top.length} categorías más frecuentes en ${esc(geoName(S.f))}.`);
  $('#exTerr').innerHTML = `<table class="heat"><thead><tr><th>Territorio</th><th class="n sort" data-k="n">Válidos</th><th class="n sort" data-k="fa">% falt.+no inf.</th>${top.map((k, i) => `<th class="n sort" data-k="${i}" title="${esc(valLabel(it, k))}">${esc(valLabel(it, k).slice(0, 18))}</th>`).join('')}</tr></thead><tbody>` +
    trs.map(t => `<tr${t.g === S.f.m ? ' class="sel"' : ''}><td style="text-align:left">${esc(nameOf(t.g))}</td><td>${fmt(t.n)}</td><td>${pct(t.fa)}</td>${t.p.map(p => `<td style="background:${seq(p)};color:${p > .55 ? '#fff' : 'inherit'}">${pct(p, 0)}</td>`).join('')}</tr>`).join('') + '</tbody></table>';
  $('#exTerr').querySelectorAll('th.sort').forEach(th => th.onclick = () => { const k = isNaN(+th.dataset.k) ? th.dataset.k : +th.dataset.k; S.terrSort = {k, dir: S.terrSort.k === k ? -S.terrSort.dir : -1}; viewExplorar(); });
}

/* ============================================================ COMPLETITUD */
async function viewCompletitud() {
  chips($('#coM'), [['fa', 'Faltante real'], ['na', 'NO APLICA'], ['ni', 'No informa'], ['va', 'Válido']], S.coM, v => { S.coM = v; viewCompletitud(); }, true);
  chips($('#coT'), [['PER', 'Personas'], ['HOG', 'Hogares'], ['VIV', 'Viviendas'], ['FALL', 'Fallecidos']], S.coT, v => { S.coT = v; viewCompletitud(); }, true);
  const its = META.catalogo.filter(it => it.tabla === S.coT && it.n);
  let cubo, nameOf, geos;
  if (S.f.d) { cubo = (await getJSON(`dpto_${pad(S.f.d)}.json`)).cubo; nameOf = mname; } else { cubo = NAL.cubo; nameOf = dname; }
  const M = its.map(it => { const bg = freqByGeo(cubo, it.tabla, it.var); const o = new Map(); for (const [g, mm] of bg) { const r = estados(it, mm); o.set(g, r[S.coM] / (r.t || 1)); } return o; });
  geos = [...new Set(M.flatMap(o => [...o.keys()]))].sort((a, b) => a - b);
  const mxv = Math.max(1e-9, ...M.flatMap(o => [...o.values()]));
  const mlabel = {fa: 'faltante real', na: 'NO APLICA', ni: 'no informa', va: 'válido'}[S.coM];
  $('#coTitle').textContent = `Completitud: % ${mlabel} por variable y ${S.f.d ? 'municipio de ' + dname(S.f.d) : 'departamento'}`;
  FD('co_heat', `Tabla: ${esc(META.tablas[S.coT])} · estado: ${mlabel} · ${its.length} variables × ${geos.length} ${S.f.d ? 'municipios de ' + esc(dname(S.f.d)) : 'departamentos'} · máximo de la vista: ${pct(mxv)} · ${filtTxt(S.coT)}.`);
  const box = $('#coFig'); const L = 210, T = S.f.d ? 20 : 110, ch = 16;
  box.style.minHeight = (T + its.length * ch + 10) + 'px';
  const draw = () => {
    const {cv, ctx, W, H} = canvasIn(box); const cw = Math.max(4, (W - L - 10) / Math.max(geos.length, 1));
    ctx.font = '12px "Schibsted Grotesk",system-ui'; ctx.fillStyle = col('--ink'); ctx.textBaseline = 'middle';
    its.forEach((it, i) => { ctx.fillText(it.var.slice(0, 26), 4, T + i * ch + ch / 2);
      geos.forEach((g, j) => { const v = M[i].get(g); ctx.fillStyle = v == null ? col('--panel') : seq(Math.sqrt(v / mxv)); ctx.fillRect(L + j * cw, T + i * ch, cw - 1, ch - 1); });
      ctx.fillStyle = col('--ink'); });
    if (!S.f.d) { ctx.save(); geos.forEach((g, j) => { ctx.save(); ctx.translate(L + j * cw + cw / 2, T - 6); ctx.rotate(-Math.PI / 3); ctx.fillText(nameOf(g).slice(0, 16), 0, 0); ctx.restore(); }); ctx.restore(); }
    cv.onmousemove = e => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; const i = Math.floor((y - T) / ch), j = Math.floor((x - L) / cw);
      if (i < 0 || j < 0 || i >= its.length || j >= geos.length) return tip(e); const v = M[i].get(geos[j]);
      tip(e, `<b>${esc(its[i].var)}</b> · ${esc(its[i].etiqueta)}<br>${esc(nameOf(geos[j]))}: ${pct(v)} ${mlabel}`); };
    cv.onmouseleave = e => tip(e);
  };
  draw(); obs(box, draw);
  $('#coNote').innerHTML = `<span class="legend"><span><i class="sw" style="background:${seq(0)}"></i>0 %</span><span><i class="sw" style="background:${seq(.5)}"></i>${pct(mxv / 4)}</span><span><i class="sw" style="background:${seq(1)}"></i>${pct(mxv)} (máximo de la vista)</span></span>Escala en raíz cuadrada y relativa al máximo, para que los valores pequeños se distingan.${esc(filtNote({tabla: S.coT}))}`;
  // enlace
  const enl = S.f.d ? (await getJSON(`dpto_${pad(S.f.d)}.json`)).enlace : NAL.enlace;
  const rows = new Map();
  (enl.COD_MPIO || []).forEach((m, i) => { const g = S.f.d ? m : Math.floor(m / 1000); let r = rows.get(g); if (!r) rows.set(g, r = {});
    for (const k in enl) if (k !== 'COD_MPIO') r[k] = (r[k] || 0) + enl[k][i]; });
  const tr = [...rows].sort((a, b) => b[1].personas - a[1].personas);
  FD('co_link', `${S.f.d ? 'Municipios de ' + esc(dname(S.f.d)) : 'Departamentos'} · ${tr.length} territorios · ${fmt(tr.reduce((a, [, r]) => a + r.personas, 0))} personas.`);
  $('#coLink').innerHTML = `<table><thead><tr><th>Territorio</th><th class="n">Personas</th><th class="n">% con hogar</th><th class="n">% ubicables en manzana con centroide</th><th class="n">% cabecera</th><th class="n">% centro poblado</th><th class="n">% rural disperso</th><th class="n">Manzanas</th><th class="n">% manzanas con centroide</th><th class="n">Secciones rurales</th></tr></thead><tbody>` +
    tr.map(([g, r]) => `<tr><td>${esc(nameOf(g))}</td><td class="n">${fmt(r.personas)}</td><td class="n">${pct(r.per_con_hogar / r.personas)}</td><td class="n">${pct(r.per_con_centroide / r.personas)}</td><td class="n">${pct(r.per_cabecera / r.personas)}</td><td class="n">${pct(r.per_cpoblado / r.personas)}</td><td class="n">${pct(r.per_rural_disperso / r.personas)}</td><td class="n">${fmt(r.manzanas)}</td><td class="n">${pct(r.manzanas_con_centroide / r.manzanas)}</td><td class="n">${fmt(r.secciones_rurales)}</td></tr>`).join('') + '</tbody></table>';
}

/* ============================================================ CRUCES */
async function viewCruces() {
  const scope = S.f.d ? `cruces_${pad(S.f.d)}.json` : 'cruces_nal.json';
  const C = await getJSON(scope);
  chips($('#crM'), [['V', 'V de Cramér'], ['NMI', 'Información mutua norm.']], S.crM, v => { S.crM = v; viewCruces(); }, true);
  $('#crTitle').textContent = `Asociación entre variables · ${S.f.d ? dname(S.f.d) : 'Colombia'}`;
  const tabOf = v => VAR_TAB[v] || 'PER', tcol = {PER: '--s1', HOG: '--s2', VIV: '--s3'};
  const order = C.vars.map((v, i) => i).sort((a, b) => (tabOf(C.vars[a]) + C.vars[a]).localeCompare(tabOf(C.vars[b]) + C.vars[b]));
  const M = C[S.crM], n = order.length;
  $('#crLeg').innerHTML = `<span><i class="sw" style="background:${seq(0.05)}"></i>0</span><span><i class="sw" style="background:${seq(0.5)}"></i>0,5</span><span><i class="sw" style="background:${seq(1)}"></i>1</span><span class="note">celda vacía: menos de 500 casos</span>`;
  { let np = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (M[i][j] != null) np++;
    FD('cr_mat', `Ámbito: ${S.f.d ? esc(dname(S.f.d)) : 'Colombia (suma de departamentos)'} · medida: ${S.crM === 'V' ? 'V de Cramér' : 'información mutua normalizada'} · ${n} variables · ${fmt(np)} pares con N ≥ 500.`); }
  const box = $('#crFig'), L = 140;
  const draw = () => {
    const W0 = box.clientWidth, cs = Math.max(3, Math.min(14, (W0 - L - 4) / n)); box.style.minHeight = (n * cs + 10) + 'px';
    const {cv, ctx} = canvasIn(box);
    ctx.font = `${Math.min(11, cs)}px "Schibsted Grotesk",system-ui`; ctx.textBaseline = 'middle';
    order.forEach((a, i) => { ctx.fillStyle = col(tcol[tabOf(C.vars[a])]); ctx.fillRect(L - 8, i * cs, 5, cs - 1);
      ctx.fillStyle = col('--ink'); if (cs >= 7) ctx.fillText(C.vars[a].slice(0, 20), 2, i * cs + cs / 2);
      order.forEach((b, j) => { const v = M[a][b]; ctx.fillStyle = v == null ? col('--panel') : seq(v); ctx.fillRect(L + j * cs, i * cs, cs - .5, cs - .5); }); });
    const at = e => { const b = cv.getBoundingClientRect(); const i = Math.floor((e.clientY - b.top) / cs), j = Math.floor((e.clientX - b.left - L) / cs); return i >= 0 && j >= 0 && i < n && j < n ? [order[i], order[j]] : null; };
    cv.onmousemove = e => { const p = at(e); if (!p) return tip(e); const [a, b] = p; tip(e, `<b>${esc(C.vars[a])}</b> × <b>${esc(C.vars[b])}</b><br>V = ${num(C.V[a][b])} · NMI = ${num(C.NMI[a][b], 3)} · N = ${fmt(C.N[a][b])}`); };
    cv.onmouseleave = e => tip(e);
    cv.onclick = e => { const p = at(e); if (p && p[0] !== p[1]) { S.crSel = [C.vars[p[0]], C.vars[p[1]]]; pairView(C); } };
  };
  draw(); obs(box, draw);
  graphView(C, tabOf, tcol);
  if (S.crSel) pairView(C);
}
function graphView(C, tabOf, tcol) {
  const th = +$('#crTh').value; $('#crThV').textContent = num(th);
  $('#crGLeg').innerHTML = Object.entries(tcol).map(([t, c]) => `<span><i class="sw" style="background:var(${c})"></i>${esc(META.tablas[t])}</span>`).join('');
  const M = C[S.crM], n = C.vars.length, E = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (M[i][j] != null && M[i][j] >= th) E.push([i, j, M[i][j]]);
  const used = [...new Set(E.flatMap(e => [e[0], e[1]]))];
  FD('cr_graph', `Medida: ${S.crM === 'V' ? 'V de Cramér' : 'NMI'} · umbral ${num(th)} · ${E.length} aristas entre ${used.length} variables.`);
  // disposición por fuerzas (determinista)
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  const P = new Map(used.map(i => [i, {x: rnd() - .5, y: rnd() - .5}]));
  for (let it = 0; it < 400; it++) {
    const F = new Map(used.map(i => [i, {x: 0, y: 0}])), k = 0.4;
    for (const a of used) for (const b of used) if (a < b) { const pa = P.get(a), pb = P.get(b); let dx = pa.x - pb.x, dy = pa.y - pb.y; const d2 = dx * dx + dy * dy + 1e-4, f = k * k / d2 * 0.06;
      F.get(a).x += dx * f; F.get(a).y += dy * f; F.get(b).x -= dx * f; F.get(b).y -= dy * f; }
    for (const [a, b, w] of E) { const pa = P.get(a), pb = P.get(b), dx = pa.x - pb.x, dy = pa.y - pb.y, d = Math.sqrt(dx * dx + dy * dy) + 1e-6, f = (d - k) * 0.05 * (0.5 + w);
      F.get(a).x -= dx / d * f; F.get(a).y -= dy / d * f; F.get(b).x += dx / d * f; F.get(b).y += dy / d * f; }
    const step = 0.1 * (1 - it / 400) + 0.005;
    for (const i of used) { const p = P.get(i), f = F.get(i), l = Math.hypot(f.x, f.y) || 1; p.x += f.x / l * Math.min(l, step); p.y += f.y / l * Math.min(l, step); p.x *= 0.995; p.y *= 0.995; }
  }
  const box = $('#crGraph');
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight, xs = used.map(i => P.get(i).x), ys = used.map(i => P.get(i).y);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const X = x => 60 + (x - x0) / ((x1 - x0) || 1) * (W - 120), Y = y => 20 + (y - y0) / ((y1 - y0) || 1) * (H - 40);
    box.innerHTML = used.length ? `<svg>${E.map(([a, b, w]) => `<line x1="${X(P.get(a).x)}" y1="${Y(P.get(a).y)}" x2="${X(P.get(b).x)}" y2="${Y(P.get(b).y)}" stroke="var(--mute)" stroke-opacity="${0.25 + 0.6 * w}" stroke-width="${0.5 + 3 * w}"/>`).join('')}` +
      used.map(i => `<g data-v="${esc(C.vars[i])}" style="cursor:pointer"><circle cx="${X(P.get(i).x)}" cy="${Y(P.get(i).y)}" r="6" fill="var(${tcol[tabOf(C.vars[i])]})" stroke="var(--panel)" stroke-width="2"/><text x="${X(P.get(i).x) + 9}" y="${Y(P.get(i).y) + 4}" style="paint-order:stroke;stroke:var(--panel);stroke-width:4px">${esc(C.vars[i])}</text></g>`).join('') + '</svg>'
      : '<p class="note" style="padding:20px">Ningún par supera el umbral.</p>';
    box.querySelectorAll('g[data-v]').forEach(g => g.onclick = () => { const v = g.dataset.v, i = C.vars.indexOf(v);
      const best = C.vars.map((w, j) => [j, M[i][j]]).filter(([j, x]) => j !== i && x != null).sort((a, b) => b[1] - a[1])[0];
      if (best) { S.crSel = [v, C.vars[best[0]]]; pairView(C); } });
  };
  draw(); obs(box, draw);
}
$('#crTh').oninput = () => viewCruces();
function pairView(C) {
  const [a, b] = S.crSel; const ia = C.vars.indexOf(a), ib = C.vars.indexOf(b); if (ia < 0 || ib < 0) return;
  let t = C.tablas[`${a}|${b}`], ra = a, rb = b;
  if (!t) { const u = C.tablas[`${b}|${a}`]; if (!u) return; t = u[0].map((_, j) => u.map(r => r[j])); }
  const ita = CAT_BY[`${VAR_TAB[ra]}.${ra}`], itb = CAT_BY[`${VAR_TAB[rb]}.${rb}`];
  const la = C.cats[ra].map(k => ita ? valLabel(ita, k) : k), lb = C.cats[rb].map(k => itb ? valLabel(itb, k) : k);
  $('#crPairT').textContent = `${ita?.etiqueta || ra} × ${itb?.etiqueta || rb}`;
  FD('cr_pair', `${esc(a)} × ${esc(b)} · ${S.f.d ? esc(dname(S.f.d)) : 'Colombia'} · N = ${fmt(C.N[ia][ib])} personas · V = ${num(C.V[ia][ib])} · NMI = ${num(C.NMI[ia][ib], 3)}.`);
  $('#crPairN').textContent = `V de Cramér = ${num(C.V[ia][ib])} · información mutua normalizada = ${num(C.NMI[ia][ib], 3)} · N = ${fmt(C.N[ia][ib])} personas con ambas respuestas válidas. Celdas: % de la fila.`;
  $('#crPair').innerHTML = `<table class="heat"><thead><tr><th>${esc(ra)} \\ ${esc(rb)}</th>${lb.map(l => `<th class="n" title="${esc(l)}">${esc(String(l).slice(0, 16))}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>` +
    t.map((row, i) => { const s = row.reduce((x, y) => x + y, 0) || 1; return `<tr><td style="text-align:left">${esc(la[i])}</td>${row.map(v => { const p = v / s; return `<td style="background:${seq(p)};color:${p > .55 ? '#fff' : 'inherit'}">${pct(p, 0)}</td>`; }).join('')}<td>${fmt(s)}</td></tr>`; }).join('') + '</tbody></table>';
}

/* ============================================================ REDES */
const GSHORT = {delaunay: 'Delaunay', delaunay_podado: 'Delaunay podado', knn: 'kNN (k = 6)', radio: 'Radio 250 m', mst: 'MST'};
const MET = {D: 'Disimilitud D', H: 'Entropía H', modularidad: 'Modularidad Q', modularidad_suave: 'Modularidad suave', asortatividad: 'Asortatividad r', freeman: 'Freeman', asort_num: 'Asort. numérica', moran: 'I de Moran'};
const EST = {aristas: 'Aristas', grado_medio: 'Grado medio', componentes: 'Componentes', gigante: 'Comp. gigante', clustering: 'Clustering', long_media_m: 'Long. media (m)'};
async function viewRedes() {
  RM = RM || await getJSON('redes_metricas.json');
  const ds = Object.keys(META.dptos).map(Number);
  if (!S.re.d) S.re.d = S.f.d || (ds.includes(11) ? 11 : ds[0]);
  $('#reD').innerHTML = ds.map(d => `<option value="${d}">${esc(dname(d))}</option>`).join(''); $('#reD').value = S.re.d;
  const R = await getJSON(`red_${pad(S.re.d)}.json`);
  const ms = Object.keys(R.mpios).map(Number).sort((a, b) => R.mpios[b].pob.length - R.mpios[a].pob.length);
  if (!R.mpios[S.re.m]) S.re.m = S.f.m && R.mpios[S.f.m] ? S.f.m : ms[0];
  $('#reM').innerHTML = ms.map(m => `<option value="${m}">${esc(mname(m))} (${fmt(R.mpios[m].pob.length)} manzanas)</option>`).join(''); $('#reM').value = S.re.m;
  const sg = META.segregacion;
  $('#reV').innerHTML = Object.entries(sg).map(([k, s]) => `<option value="${k}">${esc(s.nombre)}</option>`).join(''); $('#reV').value = S.re.v;
  chips($('#reG'), [['delaunay', 'Delaunay'], ['podado', 'Delaunay podado'], ['knn', 'kNN'], ['mst', 'MST'], ['none', 'Sin aristas']], S.re.g, v => { S.re.g = v; drawMap(); }, true);
  const ord = sg[S.re.v].ordinal; if (!ord && S.re.c === 'score') S.re.c = 'may';
  chips($('#reC'), [['may', 'Grupo mayoritario']].concat(ord ? [['score', 'Puntaje ordinal']] : []), S.re.c, v => { S.re.c = v; S.re.hi = null; drawMap(); }, true);
  $('#reTitle').textContent = `Red de manzanas · ${mname(S.re.m)}`;
  setupMap(R.mpios[S.re.m]); sensTable(); cmpView();
  FD('re_map', `${esc(mname(S.re.m))} · ${fmt(R.mpios[S.re.m].pob.length)} manzanas · red: ${{delaunay: 'Delaunay', podado: 'Delaunay podado', knn: 'kNN (k = 6)', mst: 'MST', none: 'sin aristas'}[S.re.g]} · variable: ${esc(sg[S.re.v].nombre)} · color: ${S.re.c === 'score' ? 'puntaje ordinal' : 'grupo mayoritario'}.`);
}
$('#reD').onchange = e => { S.re.d = +e.target.value; S.re.m = 0; viewRedes(); };
$('#reM').onchange = e => { S.re.m = +e.target.value; viewRedes(); };
$('#reV').onchange = e => { S.re.v = e.target.value; S.re.hi = null; viewRedes(); };

let MAP = null;
function setupMap(N) {
  const lat0 = N.lat.reduce((a, b) => a + b, 0) / N.lat.length * Math.PI / 180, cl = Math.cos(lat0);
  const X = N.lon.map(x => x * cl), Y = N.lat.map(y => -y);
  const bx = [Math.min(...X), Math.max(...X)], by = [Math.min(...Y), Math.max(...Y)];
  // aristas podadas: Delaunay con longitud <= L metros
  const de = N.edges.delaunay, pod = [];
  for (let i = 0; i < de.length; i += 2) { const a = de[i], b = de[i + 1]; const dx = (N.lon[a] - N.lon[b]) * 111320 * cl, dy = (N.lat[a] - N.lat[b]) * 110540; if (dx * dx + dy * dy <= N.L_podado ** 2) pod.push(a, b); }
  MAP = {N, X, Y, bx, by, pod, k: 1, tx: 0, ty: 0};
  drawMap();
}
function nodeColors() {
  const {N} = MAP, s = META.segregacion[S.re.v], A = N.attr[S.re.v], g = s.grupos.length;
  const gray = col('--na');
  if (S.re.c === 'score') return {c: A.score.map(v => v < 0 ? gray : seq(0.15 + 0.85 * v / 100)), leg: [[0, 'Bajo', seq(.15)], [1, 'Medio', seq(.57)], [2, 'Alto', seq(1)]], score: true};
  const pal = g <= 8 && !s.ordinal ? s.grupos.map((_, i) => catCol(i)) : s.grupos.map((_, i) => seq(0.3 + 0.7 * i / Math.max(1, g - 1)));
  return {c: A.may.map(v => v < 0 ? gray : pal[v]), leg: s.grupos.map((l, i) => [i, l, pal[i]])};
}
function drawMap() {
  if (!MAP) return; const box = $('#reMap'); const {cv, ctx, W, H} = canvasIn(box); const {N, X, Y, bx, by} = MAP;
  const sc = Math.min((W - 30) / ((bx[1] - bx[0]) || 1e-6), (H - 30) / ((by[1] - by[0]) || 1e-6)) * MAP.k;
  const ox = W / 2 - (bx[0] + bx[1]) / 2 * sc + MAP.tx, oy = H / 2 - (by[0] + by[1]) / 2 * sc + MAP.ty;
  const px = i => X[i] * sc + ox, py = i => Y[i] * sc + oy; MAP.px = px; MAP.py = py;
  const E = S.re.g === 'delaunay' ? N.edges.delaunay : S.re.g === 'knn' ? N.edges.knn : S.re.g === 'podado' ? MAP.pod : S.re.g === 'mst' ? grafoAristas(N, 'mst') : [];
  ctx.strokeStyle = col('--mute'); ctx.globalAlpha = 0.35; ctx.lineWidth = 0.6; ctx.beginPath();
  for (let i = 0; i < E.length; i += 2) { ctx.moveTo(px(E[i]), py(E[i])); ctx.lineTo(px(E[i + 1]), py(E[i + 1])); }
  ctx.stroke(); ctx.globalAlpha = 1;
  const nc = nodeColors(), A = N.attr[S.re.v], zr = Math.min(3, Math.sqrt(MAP.k));
  MAP.r = N.pob.map(p => Math.max(1.4, Math.min(4.5, Math.sqrt(p) / 9)) * zr);
  for (let i = 0; i < N.pob.length; i++) {
    const x = px(i), y = py(i); if (x < -5 || y < -5 || x > W + 5 || y > H + 5) continue;
    const off = S.re.hi != null && !nc.score && A.may[i] !== S.re.hi;
    ctx.globalAlpha = off ? 0.12 : 1; ctx.fillStyle = nc.c[i]; ctx.beginPath(); ctx.arc(x, y, MAP.r[i], 0, 6.2832); ctx.fill();
  }
  ctx.globalAlpha = 1;
  $('#reLeg').innerHTML = nc.leg.map(([i, l, c]) => `<span class="${nc.score ? '' : 'click'} ${S.re.hi != null && S.re.hi !== i ? 'off' : ''}" data-i="${i}"><i class="sw" style="background:${c}"></i>${esc(l)}</span>`).join('') + `<span><i class="sw" style="background:var(--na)"></i>Sin población en el universo</span>`;
}
$('#reLeg').onclick = e => { const s = e.target.closest('.click'); if (!s) return; const i = +s.dataset.i; S.re.hi = S.re.hi === i ? null : i; drawMap(); };
{
  const box = $('#reMap'); let drag = null, raf = 0;
  box.addEventListener('wheel', e => { if (!MAP) return; e.preventDefault(); const b = box.getBoundingClientRect(), mx = e.clientX - b.left - b.width / 2, my = e.clientY - b.top - b.height / 2;
    const f = Math.exp(-e.deltaY * 0.0015), k = Math.max(0.5, Math.min(60, MAP.k * f)), r = k / MAP.k;
    MAP.tx = mx - (mx - MAP.tx) * r; MAP.ty = my - (my - MAP.ty) * r; MAP.k = k; drawMap(); }, {passive: false});
  const pts = new Map();
  box.addEventListener('pointerdown', e => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); drag = {x: e.clientX, y: e.clientY}; box.style.cursor = 'grabbing'; });
  box.addEventListener('pointermove', e => {
    if (!MAP) return;
    if (pts.has(e.pointerId) && pts.size === 2) { const [a, b] = [...pts.values()]; const d0 = Math.hypot(a.x - b.x, a.y - b.y); pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); const [c, d] = [...pts.values()]; const d1 = Math.hypot(c.x - d.x, c.y - d.y); if (d0 > 0) { MAP.k = Math.max(0.5, Math.min(60, MAP.k * d1 / d0)); } cancelAnimationFrame(raf); raf = requestAnimationFrame(drawMap); return; }
    if (drag) { MAP.tx += e.clientX - drag.x; MAP.ty += e.clientY - drag.y; drag = {x: e.clientX, y: e.clientY}; pts.set(e.pointerId, drag); cancelAnimationFrame(raf); raf = requestAnimationFrame(drawMap); return; }
    const b = box.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = -1, bd = 100;
    for (let i = 0; i < MAP.N.pob.length; i++) { const dx = MAP.px(i) - x, dy = MAP.py(i) - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    if (best < 0) return tip(e);
    const s = META.segregacion[S.re.v], A = MAP.N.attr[S.re.v];
    tip(e, `<b>Manzana ${esc(MAP.N.cod[best])}</b><br>${fmt(MAP.N.pob[best])} personas<br>${esc(s.nombre)}: ${A.may[best] < 0 ? 'sin población en el universo' : `${esc(s.grupos[A.may[best]])} (${A.pmay[best]} %)`}${A.score ? `<br>Puntaje ordinal: ${A.score[best] < 0 ? '–' : A.score[best]}` : ''}`);
  });
  const up = e => { pts.delete(e.pointerId); drag = null; box.style.cursor = ''; };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('pointerleave', e => tip(e));
  new ResizeObserver(() => drawMap()).observe(box);
}
function sensTable() {
  const rows = RM.filas.filter(r => r.mpio === S.re.m && r.var === S.re.v);
  const one = rows[0];
  $('#reSensN').textContent = one ? `${META.segregacion[S.re.v].nombre} · ${fmt(one.pob_universo)} personas o viviendas en el universo. Índices sin espacio: D = ${num(one.D)}, H = ${num(one.H)} (no dependen de la red).` : 'Sin datos para esta combinación.';
  FD('re_sens', one ? `${esc(mname(S.re.m))} · ${esc(META.segregacion[S.re.v].nombre)} · ${fmt(one.pob_universo)} en el universo · ${rows.length} redes.` : '');
  const ks = ['modularidad', 'modularidad_suave', 'asortatividad', 'freeman', 'asort_num', 'moran'];
  $('#reSens').innerHTML = `<table><thead><tr><th>Red</th>${ks.map(k => `<th class="n">${MET[k]}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td style="white-space:nowrap">${esc(GSHORT[r.grafo] || r.grafo)}</td>${ks.map(k => `<td class="n">${num(r[k], 3)}</td>`).join('')}</tr>`).join('')}</tbody></table>
  <table style="margin-top:12px"><thead><tr><th>Red</th>${Object.values(EST).map(l => `<th class="n">${l}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr><td style="white-space:nowrap">${esc(GSHORT[r.grafo] || r.grafo)}</td>${Object.keys(EST).map(k => `<td class="n">${k === 'gigante' ? pct(r[k]) : k === 'clustering' || k === 'grado_medio' ? num(r[k]) : fmt(r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function cmpView() {
  const opts = Object.entries(MET).map(([k, l]) => `<option value="${k}">${l}</option>`).join('');
  $('#reX').innerHTML = opts; $('#reY').innerHTML = opts; $('#reX').value = S.re.X; $('#reY').value = S.re.Y;
  const g = S.re.g === 'podado' ? 'delaunay_podado' : S.re.g === 'none' ? 'delaunay' : S.re.g;
  const rows = RM.filas.filter(r => r.var === S.re.v && r.grafo === g && r[S.re.X] != null && r[S.re.Y] != null);
  $('#reCmpT').textContent = `Comparación entre municipios · ${META.segregacion[S.re.v].nombre} · red ${RM.grafos[g]}`;
  FD('re_cmp', `${fmt(rows.length)} municipios · ${esc(META.segregacion[S.re.v].nombre)} · red: ${esc(RM.grafos[g])} · X = ${MET[S.re.X]}, Y = ${MET[S.re.Y]} · resaltado: ${esc(mname(S.re.m))}.`);
  const box = $('#reSc');
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight, m = {l: 48, r: 14, t: 12, b: 40};
    if (!rows.length) { box.innerHTML = '<p class="note">Sin datos.</p>'; return; }
    const xs = rows.map(r => r[S.re.X]), ys = rows.map(r => r[S.re.Y]);
    const ext = a => { let lo = Math.min(...a), hi = Math.max(...a); if (hi - lo < 1e-9) { lo -= .1; hi += .1; } const p = (hi - lo) * .06; return [lo - p, hi + p]; };
    const [x0, x1] = ext(xs), [y0, y1] = ext(ys), X = v => m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r), Y = v => H - m.b - (v - y0) / (y1 - y0) * (H - m.t - m.b);
    const ticks = (a, b) => { const st = Math.pow(10, Math.floor(Math.log10((b - a) / 4))); const s2 = [1, 2, 5].map(f => f * st).find(s => (b - a) / s <= 6) || st * 10; const o = []; for (let v = Math.ceil(a / s2) * s2; v <= b; v += s2) o.push(+v.toFixed(6)); return o; };
    const pmax = Math.max(...rows.map(r => r.pob_universo));
    box.innerHTML = `<svg>${ticks(y0, y1).map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--rule)"/><text class="m" x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${num(v)}</text>`).join('')}
      ${ticks(x0, x1).map((v, i) => W < 520 && i % 2 ? '' : `<text class="m" x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle">${num(v)}</text>`).join('')}
      <text class="m" x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle">${MET[S.re.X]}</text><text class="m" transform="translate(12 ${(m.t + H - m.b) / 2}) rotate(-90)" text-anchor="middle">${MET[S.re.Y]}</text>
      ${rows.map(r => `<circle data-m="${r.mpio}" cx="${X(r[S.re.X])}" cy="${Y(r[S.re.Y])}" r="${3 + 9 * Math.sqrt(r.pob_universo / pmax)}" fill="${r.mpio === S.re.m ? 'var(--acc)' : 'var(--s1)'}" fill-opacity="${r.mpio === S.re.m ? 1 : .55}" stroke="var(--panel)" stroke-width="1.5"/>`).join('')}</svg>`;
    box.querySelectorAll('circle').forEach(c => { const r = rows.find(x => x.mpio === +c.dataset.m);
      c.onmousemove = e => tip(e, `<b>${esc(mname(r.mpio))}</b><br>${MET[S.re.X]}: ${num(r[S.re.X], 3)}<br>${MET[S.re.Y]}: ${num(r[S.re.Y], 3)}<br>${fmt(r.nodos)} manzanas`);
      c.onmouseleave = e => tip(e); c.onclick = () => { const d = Math.floor(r.mpio / 1000); S.re.d = d; S.re.m = r.mpio; viewRedes(); }; });
  };
  draw(); obs(box, draw);
  S.reSort ??= {k: 'nodos', dir: -1};
  const ks = ['nodos', ...Object.keys(MET)], sk = S.reSort;
  const all = RM.filas.filter(r => r.var === S.re.v && r.grafo === g).sort((a, b) => sk.dir * ((a[sk.k] ?? -9) - (b[sk.k] ?? -9)));
  $('#reTab').innerHTML = `<table><thead><tr><th>Municipio</th>${ks.map(k => `<th class="n sort" data-k="${k}">${k === 'nodos' ? 'Manzanas' : MET[k]}</th>`).join('')}</tr></thead><tbody>${all.map(r => `<tr class="click${r.mpio === S.re.m ? ' sel' : ''}" data-m="${r.mpio}"><td>${esc(mname(r.mpio))}</td>${ks.map(k => `<td class="n">${k === 'nodos' ? fmt(r[k]) : num(r[k], 3)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  $('#reTab').querySelectorAll('th.sort').forEach(th => th.onclick = () => { const k = th.dataset.k; S.reSort = {k, dir: S.reSort.k === k ? -S.reSort.dir : -1}; cmpView(); });
  $('#reTab').querySelectorAll('tr[data-m]').forEach(tr => tr.onclick = () => { S.re.m = +tr.dataset.m; viewRedes(); });
}
$('#reX').onchange = e => { S.re.X = e.target.value; cmpView(); };
$('#reY').onchange = e => { S.re.Y = e.target.value; cmpView(); };

/* ============================================================ MODELO */
function viewModelo() {
  const enl = NAL.enlace, sum = k => (enl[k] || []).reduce((a, b) => a + b, 0);
  const P = sum('personas');
  const box = $('#moFig');
  const draw = () => {
    const W = Math.max(900, box.clientWidth), H = 400, bw = Math.min(210, W * 0.23), bh = 74;
    const B = {MGN: [0.01, 0], GEO: [0.385, 0], RED: [0.76, 0], VIV: [0.01, 0.5], HOG: [0.385, 0.5], PER: [0.76, 0.5], FALL: [0.385, 1]};
    const pos = k => [B[k][0] * W, B[k][1] * (H - bh)];
    const box1 = (k, t, l1, l2) => { const [x, y] = pos(k); return `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="5" fill="var(--panel)" stroke="var(--ink)"/><text x="${x + 10}" y="${y + 22}" style="font-weight:700;font-size:14px">${esc(t)}</text><text class="m" x="${x + 10}" y="${y + 42}">${esc(l1)}</text><text class="m" x="${x + 10}" y="${y + 60}">${esc(l2)}</text>`; };
    const link = (a, b, lab, dy = 0) => { const [xa, ya] = pos(a), [xb, yb] = pos(b); let x1, y1, x2, y2;
      if (Math.abs(ya - yb) < 5) { x1 = xa + bw; y1 = ya + bh / 2 + dy; x2 = xb; y2 = y1; } else if (Math.abs(xa - xb) < 5) { x1 = xa + bw / 2; y1 = ya < yb ? ya + bh : ya; x2 = x1; y2 = ya < yb ? yb : yb + bh; } else { x1 = xa + bw; y1 = ya + bh / 2; x2 = xb; y2 = yb + bh / 2; }
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--acc)" stroke-width="2" marker-end="url(#ar)"/><text x="${mx + (Math.abs(xa - xb) < 5 ? 8 : 0)}" y="${my - 7}" text-anchor="${Math.abs(xa - xb) < 5 ? 'start' : 'middle'}" style="paint-order:stroke;stroke:var(--panel);stroke-width:4px;font-size:12px">${esc(lab)}</text>`; };
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="min-width:900px"><defs><marker id="ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" fill="var(--acc)"/></marker></defs>
      ${link('VIV', 'HOG', 'COD_ENCUESTAS (1:n)')}${link('HOG', 'PER', '+ NROHOG (1:n)')}${link('VIV', 'MGN', 'COD_ENCUESTAS (1:1)')}${link('HOG', 'FALL', '+ F_NROHOG (1:n)')}${link('MGN', 'GEO', 'COD_DANE_ANM')}${link('GEO', 'RED', 'vecindad')}
      ${box1('VIV', 'Viviendas (1VIV)', `${fmt(sum('viviendas'))} unidades`, `${pct(sum('viv_ocupadas') / sum('viviendas'))} ocupadas con personas`)}
      ${box1('HOG', 'Hogares (2HOG)', `${fmt(sum('hogares'))} hogares`, 'varios por vivienda')}
      ${box1('PER', 'Personas (5PER)', `${fmt(P)} personas`, `${pct(sum('per_con_hogar') / P)} enlazadas a su hogar`)}
      ${box1('FALL', 'Fallecidos (3FALL)', 'muertes en el hogar, 2017', 'unidad: persona fallecida')}
      ${box1('MGN', 'Marco Geoestadístico', 'una fila por vivienda', 'código de manzana de 22 dígitos')}
      ${box1('GEO', 'Centroides de manzana', `${pct(sum('manzanas_con_centroide') / sum('manzanas'))} de manzanas`, `${pct(sum('per_con_centroide') / P)} de personas ubicables`)}
      ${box1('RED', 'Red de manzanas', 'Delaunay · kNN · radio', 'métricas de segregación')}</svg>`;
  };
  draw(); obs(box, draw);
  const rd = sum('per_rural_disperso'), cp = sum('per_cpoblado');
  const ndp = Object.keys(META.dptos).length;
  FD('mo_diag', `${ndp} departamentos · ${fmt(sum('viviendas'))} viviendas, ${fmt(sum('hogares'))} hogares, ${fmt(P)} personas.`);
  FD('mo_rural', `${ndp} departamentos · ${fmt(P)} personas.`);
  $('#moRural').innerHTML = `<div class="kpis" style="margin:10px 0">${[[pct(sum('per_cabecera') / P), 'en cabeceras'], [pct(cp / P), 'en centros poblados'], [pct(rd / P), 'en rural disperso'], [fmt(sum('secciones_rurales')), 'secciones rurales']].map(([b, s]) => `<div class="kpi"><b>${b}</b><span>${s}</span></div>`).join('')}</div>
    <p>Las manzanas de cabecera y de centros poblados tienen centroide; el rural disperso no tiene manzanas: su código sólo llega a sector y sección rural, por lo que hoy no entra en la red.</p>
    <p class="note">Las redes actuales usan sólo cabeceras municipales. Los centros poblados (${fmt(cp)} personas) podrían sumarse sin datos nuevos; el rural disperso (${fmt(rd)} personas) necesita la geometría de secciones rurales o la grilla de 1 km².</p>`;
}

/* ============================================================ DECISIONES */
function viewDecisiones() {
  const D = [
    ['Unidad espacial', 'Manzana de cabecera (actual), sumar centros poblados, o usar secciones/grilla para lo rural.', 'Ver "Modelo de datos y rural": proporción de población fuera de cabeceras por territorio.'],
    ['Construcción de la red', 'Delaunay (método original), Delaunay podado, k vecinos, radio fijo o árbol de expansión mínima (MST).', 'La tabla "Sensibilidad al método de red" muestra cuánto cambian las métricas; el radio fijo baja la modularidad porque conecta más allá de los vecinos inmediatos.'],
    ['Atributo de la manzana', 'Grupo mayoritario (pierde mezcla), proporciones (modularidad suave) o puntaje ordinal (Moran, asortatividad numérica).', 'Comparar modularidad con modularidad suave en el mismo municipio.'],
    ['Variable de segregación', 'Educación, estrato, etnia, migración, ocupación, internet, material del piso, edad, discapacidad.', 'Inicio: ranking de D por variable; Cruces: redundancia entre variables (p. ej. estrato con servicios).'],
    ['Universo poblacional', 'Educación de 25+ años o el enfoque previo de hombres de 30+.', 'Ambas versiones se calculan; ver la diferencia en la tabla de municipios.'],
    ['Métrica objetivo', 'Clásicas sin espacio (D, H) frente a métricas de red (Freeman, asortatividad, Moran, modularidad).', 'Gráfico de dispersión entre municipios: dónde coinciden y dónde divergen.'],
    ['Tarea de aprendizaje automático', '(a) predecir el índice municipal con variables de contexto; (b) clasificar manzanas con redes neuronales de grafos; (c) tipologías de municipios por perfil de segregación; (d) comunidades de la red frente a comunas/localidades.', 'Insumo: tabla de manzanas con conteos por categoría (manzanas/*.parquet) y métricas por municipio.'],
    ['Tratamiento de vacíos', 'NO APLICA es estructural (excluir del denominador); faltante real y "no informa" requieren imputar o excluir.', 'Completitud: faltante real casi nulo en la mayoría de variables; "no informa" pesa más.'],
    ['Municipios pequeños', 'Umbral mínimo de manzanas para que una métrica sea estable (hoy 10).', 'Dispersión: los municipios pequeños dan valores extremos.'],
  ];
  $('#deList').innerHTML = D.map(([t, o, d], i) => `<div class="panel"><h3>${i + 1}. ${esc(t)}</h3><p>${esc(o)}</p><p class="note">${esc(d)}</p></div>`).join('');
}

/* ============================================================ construcción de la red (4 paneles) */
const GRAFOS_CO = {delaunay: 'Triangulación de Delaunay', podado: 'Delaunay podado (≤ 400 m)', knn: 'k vecinos más cercanos (k = 6)', mst: 'Árbol de expansión mínima (MST)'};
const CO_PUR = '#7d5296', CO_GRN = '#5f9a5c', CO_GRN_D = '#2f5d2e';
let LEAF = null;
const loadLeaflet = () => LEAF || (LEAF = new Promise((ok, ko) => {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = ''; document.head.appendChild(css);
  const js = document.createElement('script'); js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; js.crossOrigin = '';
  js.onload = () => ok(window.L); js.onerror = () => { LEAF = null; ko(new Error('no se pudo cargar Leaflet')); }; document.head.appendChild(js);
}));
const mercX = lon => (lon + 180) / 360;
const mercY = lat => { const f = lat * Math.PI / 180; return (1 - Math.log(Math.tan(Math.PI / 4 + f / 2)) / Math.PI) / 2; };

// Aristas derivadas en el navegador a partir del Delaunay y kNN del archivo de red
function grafoAristas(N, tipo) {
  N._g = N._g || {};
  if (N._g[tipo]) return N._g[tipo];
  const cl = Math.cos(N.lat.reduce((a, b) => a + b, 0) / N.lat.length * Math.PI / 180);
  const len = (a, b) => Math.hypot((N.lon[a] - N.lon[b]) * 111320 * cl, (N.lat[a] - N.lat[b]) * 110540);
  const de = N.edges.delaunay; let E;
  if (tipo === 'delaunay') E = de;
  else if (tipo === 'knn') E = N.edges.knn;
  else if (tipo === 'podado') { E = []; for (let i = 0; i < de.length; i += 2) if (len(de[i], de[i + 1]) <= N.L_podado) E.push(de[i], de[i + 1]); }
  else if (tipo === 'mst') { // Kruskal sobre el Delaunay: contiene al MST euclidiano
    const m = de.length / 2, L = new Float64Array(m), ord = new Uint32Array(m);
    for (let i = 0; i < m; i++) { L[i] = len(de[2 * i], de[2 * i + 1]); ord[i] = i; }
    ord.sort((a, b) => L[a] - L[b]);
    const par = new Int32Array(N.lat.length).map((_, i) => i);
    const raiz = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    E = []; for (const i of ord) { const a = raiz(de[2 * i]), b = raiz(de[2 * i + 1]); if (a !== b) { par[a] = b; E.push(de[2 * i], de[2 * i + 1]); } }
  }
  // estructura básica
  const n = N.lat.length, m = E.length / 2, deg = new Uint32Array(n), par = new Int32Array(n).map((_, i) => i);
  const raiz = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  let sl = 0;
  for (let i = 0; i < E.length; i += 2) { deg[E[i]]++; deg[E[i + 1]]++; sl += len(E[i], E[i + 1]); const a = raiz(E[i]), b = raiz(E[i + 1]); if (a !== b) par[a] = b; }
  const cnt = new Map(); for (let i = 0; i < n; i++) { const r = raiz(i); cnt.set(r, (cnt.get(r) || 0) + 1); }
  E.st = {aristas: m, grado: 2 * m / n, comp: cnt.size, gig: Math.max(...cnt.values()) / n, long: m ? sl / m : null, hojas: deg.reduce((a, d) => a + (d === 1), 0) / n};
  return N._g[tipo] = E;
}

const CO = {map: null, N: null, P: null, raf: 0, key: ''};
S.co = {d: 0, m: 0, v: '', g1: 'delaunay', g2: 'mst'};
async function viewConstruccion() {
  const ds = Object.keys(META.dptos).map(Number);
  if (!S.co.d) S.co.d = ds.includes(73) ? 73 : ds.includes(11) ? 11 : ds[0];
  $('#cnD').innerHTML = ds.map(d => `<option value="${d}">${esc(dname(d))}</option>`).join(''); $('#cnD').value = S.co.d;
  const R = await getJSON(`red_${pad(S.co.d)}.json`);
  const ms = Object.keys(R.mpios).map(Number).sort((a, b) => R.mpios[b].pob.length - R.mpios[a].pob.length);
  if (!R.mpios[S.co.m]) S.co.m = ms[0];
  $('#cnM').innerHTML = ms.map(m => `<option value="${m}">${esc(mname(m))} (${fmt(R.mpios[m].pob.length)} manzanas)</option>`).join(''); $('#cnM').value = S.co.m;
  $('#cnV').innerHTML = `<option value="">Uniforme (como en la figura)</option>` + Object.entries(META.segregacion).map(([k, s]) => `<option value="${k}">${esc(s.nombre)}</option>`).join(''); $('#cnV').value = S.co.v;
  const og = Object.entries(GRAFOS_CO).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('');
  $('#cnG1').innerHTML = og; $('#cnG2').innerHTML = og; $('#cnG1').value = S.co.g1; $('#cnG2').value = S.co.g2;
  $('#cnTitle').textContent = `Construcción de la red · ${mname(S.co.m)}`;
  const N = R.mpios[S.co.m];
  const L = await loadLeaflet().catch(() => null);
  const key = `${S.co.m}`;
  if (CO.key !== key) {
    CO.key = key; CO.N = N; CO.P = null;
    CO.nx = Float64Array.from(N.lon, mercX); CO.ny = Float64Array.from(N.lat, mercY);
    const pol = await tryJSON(`poligonos/pol_${String(S.co.m).padStart(5, '0')}.json`);
    if (pol) { // decodificar a coordenadas Mercator unitarias con caja por polígono
      const [lon0, lat0] = pol.o, s = pol.s;
      CO.P = pol.p.map(rings => { let bx0 = 1, by0 = 1, bx1 = 0, by1 = 0;
        const rs = rings.map(r => { const out = new Float64Array(r.length); let x = r[0], y = r[1];
          for (let i = 0; i < r.length; i += 2) { if (i) { x += r[i]; y += r[i + 1]; }
            const mx = mercX(lon0 + x * s), my = mercY(lat0 + y * s); out[i] = mx; out[i + 1] = my;
            if (mx < bx0) bx0 = mx; if (mx > bx1) bx1 = mx; if (my < by0) by0 = my; if (my > by1) by1 = my; }
          return out; });
        return {rs, b: [bx0, by0, bx1, by1]}; });
    }
  }
  if (!CO.map && L) {
    CO.map = L.map('cnA', {zoomSnap: 0.25, zoomDelta: 0.5, wheelPxPerZoomLevel: 90, zoomAnimation: false, fadeAnimation: false, preferCanvas: true});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(CO.map);
    CO.map.on('move zoom resize', coDraw);
  } else if (!L && !CO.map) {
    $('#cnA').innerHTML = '<div class="msg">No se pudo cargar el mapa base (Leaflet/OpenStreetMap); los otros paneles funcionan igual.</div>';
  }
  CO.map?.invalidateSize();
  if (CO.lastView !== key) { CO.lastView = key; coCentro(); }
  coCaps(); coTabla(); coDraw();
}
function coCentro() {
  const N = CO.N; if (!N) return;
  const sl = [...N.lat].sort((a, b) => a - b), so = [...N.lon].sort((a, b) => a - b);
  const c = [sl[sl.length >> 1], so[so.length >> 1]];
  if (CO.map) CO.map.setView(c, 16.25); else CO.fake = {c, z: 16.25};
}
function coTodo() {
  const N = CO.N; if (!N) return;
  const b = [[Math.min(...N.lat), Math.min(...N.lon)], [Math.max(...N.lat), Math.max(...N.lon)]];
  if (CO.map) CO.map.fitBounds(b, {padding: [10, 10]});
}
const coView = () => { if (CO.map) { const c = CO.map.getCenter(); return {cx: mercX(c.lng), cy: mercY(c.lat), z: CO.map.getZoom()}; }
  const f = CO.fake || {c: [4.6, -74.1], z: 15}; return {cx: mercX(f.c[1]), cy: mercY(f.c[0]), z: f.z}; };
function coCaps() {
  $('#cnCapC').textContent = `c. ${GRAFOS_CO[S.co.g1]}`; $('#cnCapE').textContent = `d. ${GRAFOS_CO[S.co.g2]}`;
  if (CO.N) FD('cn_paneles', `${esc(mname(S.co.m))} · ${fmt(CO.N.lat.length)} nodos · ${CO.P ? fmt(CO.P.length) + ' polígonos de manzana' : 'sin polígonos para este municipio'} · (c) ${GRAFOS_CO[S.co.g1]} · (d) ${GRAFOS_CO[S.co.g2]} · centroides: ${S.co.v ? esc(META.segregacion[S.co.v].nombre) : 'color uniforme'}.`);
  $('#cnCapB').textContent = CO.P ? 'b. Manzanas censales del DANE y sus centroides' : 'b. Centroides de las manzanas (polígonos no disponibles para este municipio)';
}
function coColores() {
  const N = CO.N; if (!S.co.v) { $('#cnLeg').innerHTML = `<span><i class="sw" style="background:${CO_PUR}"></i>Manzana censal</span><span><i class="sw" style="background:${CO_GRN};border-radius:50%"></i>Centroide (nodo)</span>`; return null; }
  const s = META.segregacion[S.co.v], A = N.attr[S.co.v], g = s.grupos.length;
  const pal = g <= 8 && !s.ordinal ? s.grupos.map((_, i) => catCol(i)) : s.grupos.map((_, i) => seq(0.3 + 0.7 * i / Math.max(1, g - 1)));
  $('#cnLeg').innerHTML = s.grupos.map((l, i) => `<span><i class="sw" style="background:${pal[i]};border-radius:50%"></i>${esc(l)}</span>`).join('') + `<span><i class="sw" style="background:#b9b3ab;border-radius:50%"></i>Sin población en el universo</span>`;
  return A.may.map(v => v < 0 ? '#b9b3ab' : pal[v]);
}
function coDraw() { cancelAnimationFrame(CO.raf); CO.raf = requestAnimationFrame(coPaint); }
function coPaint() {
  if (!CO.N || current !== 'construccion') return;
  const {cx, cy, z} = coView(), SC = 256 * 2 ** z, N = CO.N, nc = coColores();
  const r = Math.max(1.6, Math.min(4.2, (z - 12.5) * 0.9));
  for (const [id, kind] of [['#cnB', 'pol'], ['#cnC', S.co.g1], ['#cnE', S.co.g2]]) {
    const box = $(id); const {ctx, W, H} = canvasIn(box);
    const X = mx => (mx - cx) * SC + W / 2, Y = my => (my - cy) * SC + H / 2;
    const x0 = cx - W / 2 / SC, x1 = cx + W / 2 / SC, y0 = cy - H / 2 / SC, y1 = cy + H / 2 / SC;
    ctx.fillStyle = '#fdfdfc'; ctx.fillRect(0, 0, W, H);
    if (kind === 'pol') {
      if (CO.P) { ctx.fillStyle = CO_PUR; ctx.strokeStyle = '#5d3a72'; ctx.lineWidth = 0.5; ctx.beginPath();
        for (const p of CO.P) { const b = p.b; if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
          for (const rr of p.rs) { ctx.moveTo(X(rr[0]), Y(rr[1])); for (let i = 2; i < rr.length; i += 2) ctx.lineTo(X(rr[i]), Y(rr[i + 1])); ctx.closePath(); } }
        ctx.fill('evenodd'); if (z >= 15) ctx.stroke(); }
    } else {
      const E = grafoAristas(N, kind);
      ctx.strokeStyle = kind === 'mst' ? '#4f8f4c' : '#8a5fa3'; ctx.globalAlpha = kind === 'mst' ? 0.95 : 0.8; ctx.lineWidth = kind === 'mst' ? 1 : 0.7; ctx.beginPath();
      for (let i = 0; i < E.length; i += 2) { const a = E[i], b = E[i + 1];
        if ((CO.nx[a] < x0 && CO.nx[b] < x0) || (CO.nx[a] > x1 && CO.nx[b] > x1) || (CO.ny[a] < y0 && CO.ny[b] < y0) || (CO.ny[a] > y1 && CO.ny[b] > y1)) continue;
        ctx.moveTo(X(CO.nx[a]), Y(CO.ny[a])); ctx.lineTo(X(CO.nx[b]), Y(CO.ny[b])); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    // centroides
    ctx.lineWidth = 0.7; ctx.strokeStyle = CO_GRN_D;
    for (let i = 0; i < CO.nx.length; i++) { const mx = CO.nx[i], my = CO.ny[i]; if (mx < x0 || mx > x1 || my < y0 || my > y1) continue;
      ctx.fillStyle = nc ? nc[i] : CO_GRN; ctx.beginPath(); ctx.arc(X(mx), Y(my), r, 0, 6.2832); ctx.fill(); if (r > 2) ctx.stroke(); }
    box._proj = {X, Y};
  }
}
function coTabla() {
  const N = CO.N; if (!N) return;
  const rows = Object.entries(GRAFOS_CO).map(([k, n]) => [n, grafoAristas(N, k).st]);
  FD('cn_tabla', `${esc(mname(S.co.m))} · ${fmt(N.lat.length)} manzanas con población.`);
  $('#cnTab').innerHTML = `<table><thead><tr><th>Grafo</th><th class="n">Nodos</th><th class="n">Aristas</th><th class="n">Grado medio</th><th class="n">Componentes</th><th class="n">Comp. gigante</th><th class="n">Hojas (grado 1)</th><th class="n">Long. media (m)</th></tr></thead><tbody>${rows.map(([n, s]) => `<tr><td>${esc(n)}</td><td class="n">${fmt(N.lat.length)}</td><td class="n">${fmt(s.aristas)}</td><td class="n">${num(s.grado, 2)}</td><td class="n">${fmt(s.comp)}</td><td class="n">${pct(s.gig)}</td><td class="n">${pct(s.hojas)}</td><td class="n">${num(s.long, 0)}</td></tr>`).join('')}</tbody></table>`;
}
$('#cnD').onchange = e => { S.co.d = +e.target.value; S.co.m = 0; viewConstruccion(); };
$('#cnM').onchange = e => { S.co.m = +e.target.value; viewConstruccion(); };
$('#cnV').onchange = e => { S.co.v = e.target.value; coCaps(); coDraw(); };
$('#cnG1').onchange = e => { S.co.g1 = e.target.value; coCaps(); coDraw(); };
$('#cnG2').onchange = e => { S.co.g2 = e.target.value; coCaps(); coDraw(); };
$('#cnCentro').onclick = coCentro; $('#cnTodo').onclick = coTodo;
for (const id of ['#cnB', '#cnC', '#cnE']) {
  const box = $(id); let drag = null; const pts = new Map();
  const ll = (e) => { const b = box.getBoundingClientRect(), {cx, cy, z} = coView(), SC = 256 * 2 ** z;
    const mx = cx + (e.clientX - b.left - b.width / 2) / SC, my = cy + (e.clientY - b.top - b.height / 2) / SC;
    return [Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180 / Math.PI, mx * 360 - 180]; };
  box.addEventListener('wheel', e => { if (!CO.map) return; e.preventDefault(); CO.map.setZoomAround(ll(e), Math.max(10, Math.min(19, CO.map.getZoom() - e.deltaY / 240))); }, {passive: false});
  box.addEventListener('pointerdown', e => { box.setPointerCapture(e.pointerId); pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); drag = {x: e.clientX, y: e.clientY}; box.style.cursor = 'grabbing'; });
  box.addEventListener('pointermove', e => {
    if (!CO.map) return;
    if (pts.has(e.pointerId) && pts.size === 2) { const [a, b] = [...pts.values()]; const d0 = Math.hypot(a.x - b.x, a.y - b.y); pts.set(e.pointerId, {x: e.clientX, y: e.clientY}); const [c, d] = [...pts.values()]; const d1 = Math.hypot(c.x - d.x, c.y - d.y);
      if (d0 > 0) CO.map.setZoom(Math.max(10, Math.min(19, CO.map.getZoom() + Math.log2(d1 / d0)))); return; }
    if (drag) { CO.map.panBy([drag.x - e.clientX, drag.y - e.clientY], {animate: false}); drag = {x: e.clientX, y: e.clientY}; pts.set(e.pointerId, drag); return; }
    const p = box._proj; if (!p || !CO.N) return; const b = box.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = -1, bd = 64;
    for (let i = 0; i < CO.nx.length; i++) { const dx = p.X(CO.nx[i]) - x, dy = p.Y(CO.ny[i]) - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
    if (best < 0) return tip(e);
    const N = CO.N, s = S.co.v && META.segregacion[S.co.v], A = s && N.attr[S.co.v];
    tip(e, `<b>Manzana ${esc(N.cod[best])}</b><br>${fmt(N.pob[best])} personas${s ? `<br>${esc(s.nombre)}: ${A.may[best] < 0 ? 'sin población en el universo' : `${esc(s.grupos[A.may[best]])} (${A.pmay[best]} %)`}` : ''}`);
  });
  const up = e => { pts.delete(e.pointerId); drag = null; box.style.cursor = ''; };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('pointerleave', e => tip(e));
  new ResizeObserver(() => coDraw()).observe(box);
}

/* ============================================================ enrutado */
const VIEWS = {inicio: viewInicio, catalogo: viewCatalogo, explorar: viewExplorar, completitud: viewCompletitud, cruces: viewCruces, redes: viewRedes, construccion: viewConstruccion, modelo: viewModelo, decisiones: viewDecisiones};
const WITH_FILT = new Set(['catalogo', 'explorar', 'completitud', 'cruces']);
let current = 'inicio';
async function render() {
  C0 = null;
  const v = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio'; current = v;
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  document.querySelectorAll('#nav a').forEach(a => a.toggleAttribute('aria-current', a.getAttribute('href') === '#' + v));
  document.querySelectorAll('#nav a').forEach(a => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); });
  $('#filt').style.display = WITH_FILT.has(v) ? '' : 'none';
  try { await VIEWS[v](); } catch (e) { console.error(e); $('#v-' + v).insertAdjacentHTML('afterbegin', `<div class="warn">No se pudo mostrar esta vista: ${esc(e.message)}</div>`); }
}
addEventListener('hashchange', render);
const rerender = () => render();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', rerender);
new MutationObserver(rerender).observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});

(async () => {
  try {
    META = await getJSON('meta.json'); NAL = await getJSON('nacional.json');
  } catch (e) { $('#iniTitle').textContent = 'No se encontraron los datos'; $('#iniLead').textContent = 'Ejecute el pipeline (ver README) para generar site/data/.'; $('#v-inicio').classList.add('on'); return; }
  META.catalogo.forEach(it => { CAT_BY[`${it.tabla}.${it.var}`] = it; if (it.tabla !== 'MGN' && !VAR_TAB[it.var]) VAR_TAB[it.var] = it.tabla; });
  if (typeof renderFichas === 'function') renderFichas();
  buildFilters(); buildVarSelect(); render();
})();
}
