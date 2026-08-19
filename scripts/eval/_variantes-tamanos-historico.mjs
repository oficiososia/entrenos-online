/**
 * SOLO LECTURA — ¿de qué TAMAÑOS escribe él los calentamientos, por disciplina?
 *
 * La pregunta que contesta: si hay que ofrecer TRES variantes (corta, media,
 * larga), ¿de dónde salen los tres números? No de mi criterio: del suyo. Este
 * script los mide sobre su histórico crudo de TrainingPeaks (dos temporadas,
 * `historico-tp/y2425` + `y2526`), y —esto es lo importante— comprueba ANTES si
 * la distribución da de verdad para separar tres grupos, o si es un continuo.
 * Si es un continuo se dice, y los tres números se declaran como TERCILES de un
 * continuo, no como tres modas que no existen.
 *
 * Reutiliza EXACTAMENTE la cadena de recomposición de
 * `scripts/tmp-medir-eje-tamano-calentamiento.mjs` en natación (mismas
 * reagrupaciones, mismos descartes) para que las cifras sean comparables con las
 * que ya están en la doctrina; en bici y carrera aplica los descartes análogos.
 *
 *   node scripts/eval/_variantes-tamanos-historico.mjs
 */

import { loadAll, TYPE_TO_DISC } from "../../../historico-tp/extraccion/_script/csvlib.mjs";
import {
  classifySession,
  estimateVolume,
  maxZone,
  mainZoneOf,
} from "../../../historico-tp/extraccion/_script/segmenta.mjs";

/* ── la cadena de recomposición de natación, copiada del script hermano ───── */

const RE_CABEZA_COLGANTE = /^\d+\s*[xX]\s*\d+(?:\s*\/\s*\d+\s*["']?)?\s*[.,;:]*\s*$/;

function reagrupar(islas) {
  let lista = islas.map((x) => ({ texto: x.texto, roles: [x.rol] }));
  let cambio = true;
  while (cambio) {
    cambio = false;
    for (let i = lista.length - 2; i >= 0; i--) {
      if (!RE_CABEZA_COLGANTE.test(lista[i].texto)) continue;
      const cur = lista[i];
      const nxt = lista[i + 1];
      lista.splice(i, 2, { texto: `${cur.texto} ${nxt.texto}`, roles: [...cur.roles, ...nxt.roles] });
      cambio = true;
    }
  }
  return lista;
}

const RE_SET = /(\d+\s*[xX]\s*\d+)/g;
function partirSetsPegados(series, disc) {
  const salida = [];
  for (const s of series) {
    const marcas = [...s.texto.matchAll(RE_SET)].map((m) => m.index);
    if (marcas.length < 2) {
      salida.push(s);
      continue;
    }
    let prev = 0;
    const trozos = [];
    for (const idx of marcas.slice(1)) {
      trozos.push(s.texto.slice(prev, idx).trim());
      prev = idx;
    }
    trozos.push(s.texto.slice(prev).trim());
    const validos = trozos.filter((t) => t.length > 0 && estimateVolume(t, disc)?.cantidad);
    if (validos.length !== trozos.length) {
      salida.push(s);
      continue;
    }
    for (const t of trozos) salida.push({ texto: t, roles: s.roles });
  }
  return salida;
}

const RE_TIEMPO = /\d+\s*[xX]\s*\d+\s*'/;

/* ─────────────────────────── extracción por disciplina ──────────────────── */

/**
 * Un caso = un calentamiento medible de una sesión suya.
 * En natación la cantidad son METROS; en bici y carrera, SEGUNDOS.
 */
function extraer(disc) {
  const filas = loadAll().filter((r) => TYPE_TO_DISC[r.workoutType] === disc && r.description);
  const casos = [];
  const meta = {
    sesiones_con_texto: filas.length,
    emitibles: 0,
    sin_calentamiento: 0,
    descartados: 0,
  };

  for (const r of filas) {
    const res = classifySession(r.description, disc);
    if (!(res.forma === "completa" || res.forma === "ritual_activacion")) continue;
    meta.emitibles++;
    const forma = res.forma;

    const islasCal = [];
    const islasMain = [];
    for (let i = 0; i < res.islands.length; i++) {
      const rol = res.roles[i];
      const texto = res.islands[i].text;
      if (rol === "preparation" || rol === "activation") islasCal.push({ texto, rol });
      else if (rol === "main") islasMain.push(texto);
    }
    if (islasCal.length === 0) {
      meta.sin_calentamiento++;
      continue;
    }

    const series = partirSetsPegados(reagrupar(islasCal), disc).map((s) => ({
      texto: s.texto,
      cantidad: estimateVolume(s.texto, disc)?.cantidad ?? null,
      zona: maxZone(s.texto),
      rol: s.roles.includes("activation") ? "activacion" : "preparacion",
    }));

    if (series.some((s) => s.cantidad === null)) {
      meta.descartados++;
      continue;
    }

    if (disc === "natacion") {
      // Los tres descartes del script hermano: series en TIEMPO (estimateVolume
      // las mide en metros y devuelve basura), microserie < 100 m (es una CUENTA
      // leída como metros) y calentamiento > total declarado de la sesión.
      if (series.some((s) => RE_TIEMPO.test(s.texto))) { meta.descartados++; continue; }
      if (series.some((s) => s.cantidad < 100)) { meta.descartados++; continue; }
      const tot = series.reduce((a, s) => a + s.cantidad, 0);
      if (r.plannedDistanceM != null && r.plannedDistanceM > 0 && tot > r.plannedDistanceM) {
        meta.descartados++;
        continue;
      }
    } else {
      // Bici y carrera miden en SEGUNDOS. Los descartes análogos:
      //   · una serie de menos de 60" no es un tramo de calentamiento suyo: es
      //     un número leído como tiempo donde no lo era.
      //   · el calentamiento no puede durar más que la sesión declarada
      //     (`PlannedDuration` viene en HORAS).
      if (series.some((s) => s.cantidad < 60)) { meta.descartados++; continue; }
      const tot = series.reduce((a, s) => a + s.cantidad, 0);
      const sesionS = r.plannedDurationHours != null ? r.plannedDurationHours * 3600 : null;
      if (sesionS != null && sesionS > 0 && tot > sesionS) { meta.descartados++; continue; }
      // Un "calentamiento" de más de 45' fuera del agua no es un calentamiento:
      // es un rodaje entero mal clasificado. El tope de la literatura ya vive en
      // BIKE_RUN_WARMUP_SCALING.maxAbsolute (25'); aquí se corta MUY por encima
      // para no sesgar la medida, solo para tirar los artefactos.
      if (tot > 45 * 60) { meta.descartados++; continue; }
    }

    const cantidad = series.reduce((a, s) => a + s.cantidad, 0);
    // Mismo orden de precedencia que el script hermano: la zona declarada en la
    // sesión entera y, si no, la mayor que toquen las islas del principal.
    const zonaMain = mainZoneOf(r.description) ?? maxZone(islasMain.join(" · "));

    casos.push({
      day: r.day,
      forma,
      cantidad,
      nSeries: series.length,
      nAct: series.filter((s) => s.rol === "activacion").length,
      zonaMain: zonaMain == null ? null : String(zonaMain),
      textos: series.map((s) => s.texto),
    });
  }

  return { casos, meta };
}

/* ───────────────────────────── estadística ──────────────────────────────── */

function cuantil(xs, q) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (i - lo);
}

/** k-means 1D determinista (init por cuantiles, 200 iteraciones o punto fijo). */
function kmeans1d(xs, k) {
  const datos = [...xs].sort((a, b) => a - b);
  let centros = Array.from({ length: k }, (_, i) => cuantil(datos, (i + 0.5) / k));
  let asign = new Array(datos.length).fill(0);
  for (let it = 0; it < 200; it++) {
    let cambio = false;
    for (let i = 0; i < datos.length; i++) {
      let mejor = 0;
      let d = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = Math.abs(datos[i] - centros[c]);
        if (dd < d) { d = dd; mejor = c; }
      }
      if (asign[i] !== mejor) { asign[i] = mejor; cambio = true; }
    }
    const sumas = new Array(k).fill(0);
    const cuentas = new Array(k).fill(0);
    for (let i = 0; i < datos.length; i++) { sumas[asign[i]] += datos[i]; cuentas[asign[i]]++; }
    for (let c = 0; c < k; c++) if (cuentas[c] > 0) centros[c] = sumas[c] / cuentas[c];
    if (!cambio) break;
  }
  const grupos = Array.from({ length: k }, () => []);
  for (let i = 0; i < datos.length; i++) grupos[asign[i]].push(datos[i]);
  const wss = grupos.reduce((acc, g, c) => acc + g.reduce((a, x) => a + (x - centros[c]) ** 2, 0), 0);
  return { centros, grupos, wss };
}

/**
 * SILUETA media (Rousseeuw) del agrupamiento en 1D. Es la prueba de si los tres
 * grupos EXISTEN o si son tres trozos de un continuo:
 *   > 0,50  estructura razonable   ·   0,25-0,50  débil   ·   < 0,25  no hay.
 */
function silueta(grupos) {
  const puntos = grupos.flatMap((g, c) => g.map((x) => ({ x, c })));
  if (grupos.filter((g) => g.length > 0).length < 2) return null;
  let suma = 0;
  for (const p of puntos) {
    const propio = grupos[p.c].filter((x) => x !== p.x);
    const a = propio.length ? propio.reduce((s, x) => s + Math.abs(x - p.x), 0) / propio.length : 0;
    let b = Infinity;
    for (let c = 0; c < grupos.length; c++) {
      if (c === p.c || grupos[c].length === 0) continue;
      const d = grupos[c].reduce((s, x) => s + Math.abs(x - p.x), 0) / grupos[c].length;
      if (d < b) b = d;
    }
    if (!Number.isFinite(b)) continue;
    suma += (b - a) / Math.max(a, b);
  }
  return suma / puntos.length;
}

/** El HUECO más grande entre valores consecutivos, en unidades de la mediana. */
function huecos(xs) {
  const s = [...xs].sort((a, b) => a - b);
  const gs = [];
  for (let i = 1; i < s.length; i++) gs.push({ desde: s[i - 1], hasta: s[i], hueco: s[i] - s[i - 1] });
  return gs.sort((a, b) => b.hueco - a.hueco).slice(0, 5);
}

function histograma(xs, ancho) {
  const s = [...xs].sort((a, b) => a - b);
  const max = s[s.length - 1];
  const filas = [];
  for (let lo = 0; lo <= max; lo += ancho) {
    const n = s.filter((x) => x >= lo && x < lo + ancho).length;
    filas.push({ lo, hi: lo + ancho, n });
  }
  return filas;
}

/* ───────────────────────────── informe ──────────────────────────────────── */

const ANCHO = { natacion: 200, ciclismo: 300, carrera: 300 };
const UNIDAD = { natacion: "m", ciclismo: "s", carrera: "s" };

/**
 * ⚠️ EL FILTRO QUE CAMBIA LAS CIFRAS. `classifySession` devuelve dos formas con
 * calentamiento: `completa` (hay principal detrás) y `ritual_activacion` (NO lo
 * hay — es el ritual del día previo: rodaje suave + progresivos, y ahí el
 * "calentamiento" ES la sesión entera). Medir el TAMAÑO DE UN CALENTAMIENTO
 * sobre los rituales infla el tercil largo con sesiones completas: en carrera,
 * `40' suaves + 6x40" progresivos` = 2.640 s se colaba como «calentamiento
 * largo» cuando es un entreno de 44 minutos. El script hermano
 * (`tmp-medir-eje-tamano-calentamiento.mjs`) mezcla las dos formas porque mide
 * otra cosa (la relación con el principal). Aquí se separan y se enseñan las dos.
 */
for (const disc of ["natacion", "ciclismo", "carrera"]) {
  const { casos: todos, meta } = extraer(disc);
  const casos = todos.filter((c) => c.forma === "completa");
  const rituales = todos.filter((c) => c.forma !== "completa");
  const xs = casos.map((c) => c.cantidad);
  console.log(`\n${"=".repeat(78)}`);
  console.log(`=== ${disc.toUpperCase()} — unidad ${UNIDAD[disc]}`);
  console.log(`${"=".repeat(78)}`);
  console.log(
    `POBLACIÓN: ${meta.sesiones_con_texto} sesiones con texto → ${meta.emitibles} emitibles → ` +
      `${todos.length} calentamientos medibles (sin calentamiento: ${meta.sin_calentamiento}, descartados: ${meta.descartados})`,
  );
  console.log(
    `  de esos: ${casos.length} con PRINCIPAL detrás (forma completa) ← la población que se mide` +
      `\n           ${rituales.length} rituales sin principal (el calentamiento ES la sesión) ← FUERA`,
  );
  if (rituales.length > 0) {
    const rs = rituales.map((c) => c.cantidad).sort((a, b) => a - b);
    console.log(`  rituales, para saber qué se ha quitado: mediana ${Math.round(cuantil(rs, 0.5))} ${UNIDAD[disc]}, rango [${rs[0]}, ${rs[rs.length - 1]}]`);
  }
  if (casos.length < 10) {
    console.log("  n < 10: NO hay población para separar nada. No se propone ningún tamaño.");
    continue;
  }

  console.log("\n-- cuantiles --");
  for (const q of [0, 0.1, 0.1667, 0.25, 0.3333, 0.5, 0.6667, 0.75, 0.8333, 0.9, 1]) {
    console.log(`  p${String(Math.round(q * 100)).padStart(3)}: ${Math.round(cuantil(xs, q))}`);
  }

  console.log("\n-- histograma --");
  for (const f of histograma(xs, ANCHO[disc])) {
    if (f.n === 0) { console.log(`  ${String(f.lo).padStart(5)}-${String(f.hi).padStart(5)}: ·`); continue; }
    console.log(`  ${String(f.lo).padStart(5)}-${String(f.hi).padStart(5)}: ${"#".repeat(f.n)} (${f.n})`);
  }

  console.log("\n-- valores MÁS REPETIDOS (su notación está cuantizada: minutos enteros, múltiplos de 50 m) --");
  const cuenta = new Map();
  for (const x of xs) cuenta.set(x, (cuenta.get(x) ?? 0) + 1);
  for (const [v, n] of [...cuenta.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 10)) {
    console.log(`  ${String(v).padStart(5)} ${UNIDAD[disc]}: ${n} veces (${((100 * n) / xs.length).toFixed(1)}%)`);
  }

  console.log("  ROBUSTEZ — los mismos valores SIN quitar los rituales (población del script hermano):");
  const cuentaTodos = new Map();
  for (const c of todos) cuentaTodos.set(c.cantidad, (cuentaTodos.get(c.cantidad) ?? 0) + 1);
  console.log(
    "    " +
      [...cuentaTodos.entries()]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, 5)
        .map(([v, n]) => `${v}×${n}`)
        .join("  "),
  );

  console.log("\n-- ¿hay TRES grupos, o es un continuo? --");
  for (const k of [2, 3, 4]) {
    const { centros, grupos, wss } = kmeans1d(xs, k);
    const sil = silueta(grupos);
    console.log(
      `  k=${k}: centros ${centros.map((c) => Math.round(c)).join(" · ")} | ` +
        `tamaños ${grupos.map((g) => g.length).join("/")} | wss ${Math.round(wss)} | silueta ${sil == null ? "—" : sil.toFixed(3)}`,
    );
  }
  const k3 = kmeans1d(xs, 3);
  console.log(
    `  k=3 fronteras: ` +
      k3.grupos
        .slice(0, -1)
        .map((g, i) => `${Math.round(g[g.length - 1])}|${Math.round(k3.grupos[i + 1][0])}`)
        .join("  "),
  );
  console.log("  5 huecos mayores: " + huecos(xs).map((g) => `${g.desde}→${g.hasta} (${g.hueco})`).join(", "));

  console.log("\n-- terciles (los tres tamaños si el reparto es un continuo) --");
  const t1 = cuantil(xs, 1 / 3);
  const t2 = cuantil(xs, 2 / 3);
  const corta = xs.filter((x) => x <= t1);
  const media = xs.filter((x) => x > t1 && x <= t2);
  const larga = xs.filter((x) => x > t2);
  for (const [nombre, g] of [["corta", corta], ["media", media], ["larga", larga]]) {
    console.log(
      `  ${nombre.padEnd(6)}: n=${String(g.length).padStart(3)}  mediana=${Math.round(cuantil(g, 0.5))}  ` +
        `[${Math.round(Math.min(...g))}, ${Math.round(Math.max(...g))}]`,
    );
  }
  console.log(`  cortes de tercil: ${Math.round(t1)} y ${Math.round(t2)}`);

  console.log("\n-- los tres tamaños como MULTIPLICADOR de la mediana (para componer con el nivel) --");
  const med = cuantil(xs, 0.5);
  const medCorta = cuantil(corta, 0.5);
  const medLarga = cuantil(larga, 0.5);
  console.log(`  mediana global = ${Math.round(med)} ${UNIDAD[disc]}`);
  console.log(`  corta/mediana = ${(medCorta / med).toFixed(3)}   larga/mediana = ${(medLarga / med).toFixed(3)}`);
  console.log(
    `  con centros k=3: ${(k3.centros[0] / k3.centros[1]).toFixed(3)} · 1 · ${(k3.centros[2] / k3.centros[1]).toFixed(3)}`,
  );

  console.log("\n-- ¿cuánto de SU práctica cae fuera de la banda vigente? --");
  const BANDA = { natacion: [1300, 2100], ciclismo: [600, 900], carrera: [600, 900] }[disc];
  const bajo = xs.filter((x) => x < BANDA[0]).length;
  const alto = xs.filter((x) => x > BANDA[1]).length;
  console.log(
    `  banda vigente [${BANDA[0]}, ${BANDA[1]}] ${UNIDAD[disc]} → por debajo ${bajo} (${((100 * bajo) / xs.length).toFixed(1)}%), ` +
      `dentro ${xs.length - bajo - alto} (${((100 * (xs.length - bajo - alto)) / xs.length).toFixed(1)}%), ` +
      `por encima ${alto} (${((100 * alto) / xs.length).toFixed(1)}%)`,
  );

  console.log("\n-- ¿el tamaño lo explica la ZONA del principal? --");
  const porZona = new Map();
  for (const c of casos) {
    const k = c.zonaMain == null ? "sin zona" : c.zonaMain;
    if (!porZona.has(k)) porZona.set(k, []);
    porZona.get(k).push(c.cantidad);
  }
  for (const [k, v] of [...porZona.entries()].sort()) {
    console.log(`  ${String(k).padEnd(26)}: n=${String(v.length).padStart(3)}  mediana=${Math.round(cuantil(v, 0.5))}  [${Math.min(...v)}, ${Math.max(...v)}]`);
  }

  console.log("\n-- LOS EXTREMOS, para poder desconfiar de ellos (5 más cortos / 5 más largos) --");
  const ord = [...casos].sort((a, b) => a.cantidad - b.cantidad);
  for (const c of ord.slice(0, 5)) {
    console.log(`  CORTO ${c.day}  ${c.cantidad} ${UNIDAD[disc]}  ${JSON.stringify(c.textos)}`);
  }
  for (const c of ord.slice(-5)) {
    console.log(`  LARGO ${c.day}  ${c.cantidad} ${UNIDAD[disc]}  ${JSON.stringify(c.textos)}`);
  }
}
