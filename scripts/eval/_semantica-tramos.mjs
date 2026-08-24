/**
 * TEMPORAL / SOLO LECTURA — vuelca los calentamientos de natación del histórico
 * TAL Y COMO ÉL LOS ESCRIBIÓ, partidos en TRAMOS (la misma cadena de
 * recomposición que `tmp-medir-eje-tamano-calentamiento.mjs`), para poder
 * derivar a mano el vocabulario de PAPELES.
 *
 * No toca BD, no llama al LLM, no escribe nada.
 *
 *   node scripts/eval/_semantica-tramos.mjs [--json]
 */

import {
  loadAll,
  TYPE_TO_DISC,
} from "../../../historico-tp/extraccion/_script/csvlib.mjs";
import {
  classifySession,
  estimateVolume,
  maxZone,
} from "../../../historico-tp/extraccion/_script/segmenta.mjs";

const DISC = "natacion";
const JSON_OUT = process.argv.includes("--json");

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
      lista.splice(i, 2, {
        texto: `${cur.texto} ${nxt.texto}`,
        roles: [...cur.roles, ...nxt.roles],
      });
      cambio = true;
    }
  }
  return lista;
}

const RE_SET = /(\d+\s*[xX]\s*\d+)/g;
function partirSetsPegados(series) {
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
    const validos = trozos.filter(
      (t) => t.length > 0 && estimateVolume(t, DISC)?.cantidad,
    );
    if (validos.length !== trozos.length) {
      salida.push(s);
      continue;
    }
    for (const t of trozos) salida.push({ texto: t, roles: s.roles });
  }
  return salida;
}

const RE_TIEMPO = /\d+\s*[xX]\s*\d+\s*'/;

const filas = loadAll().filter(
  (r) => TYPE_TO_DISC[r.workoutType] === DISC && r.description,
);

const casos = [];

for (const r of filas) {
  const res = classifySession(r.description, DISC);
  if (!(res.forma === "completa" || res.forma === "ritual_activacion")) continue;

  const islasCal = [];
  const islasMain = [];
  for (let i = 0; i < res.islands.length; i++) {
    const rol = res.roles[i];
    const texto = res.islands[i].text;
    if (rol === "preparation" || rol === "activation")
      islasCal.push({ texto, rol });
    else if (rol === "main") islasMain.push(texto);
  }
  if (islasCal.length === 0) continue;

  const series = partirSetsPegados(reagrupar(islasCal)).map((s) => ({
    texto: s.texto,
    metros: estimateVolume(s.texto, DISC)?.cantidad ?? null,
    zona: maxZone(s.texto),
    rolSeg: s.roles.includes("activation") ? "activacion" : "preparacion",
  }));

  if (series.some((s) => s.metros === null)) continue;
  if (series.some((s) => RE_TIEMPO.test(s.texto))) continue;
  if (series.some((s) => s.metros < 100)) continue;

  const calM = series.reduce((a, s) => a + s.metros, 0);
  if (r.plannedDistanceM != null && r.plannedDistanceM > 0 && calM > r.plannedDistanceM)
    continue;

  // El texto del calentamiento TAL CUAL él lo escribió: del inicio de la
  // primera isla de calentamiento al final de la última.
  const idxCal = res.roles
    .map((rol, i) => (rol === "preparation" || rol === "activation" ? i : -1))
    .filter((i) => i >= 0);
  const crudo = res.text
    .slice(res.islands[idxCal[0]].start, res.islands[idxCal[idxCal.length - 1]].end)
    .trim();

  const mainTexto = islasMain.join("  ·  ");

  casos.push({
    day: r.day,
    calM,
    crudo,
    series,
    mainTexto,
    zonaMainSoloMain: maxZone(mainTexto),
    sesionM: r.plannedDistanceM ?? null,
    descripcion: res.text,
  });
}

if (JSON_OUT) {
  console.log(JSON.stringify(casos, null, 1));
} else {
  console.log(`=== ${casos.length} calentamientos ===\n`);
  casos.forEach((c, n) => {
    console.log(`── [${n}] ${c.day}  cal=${c.calM}m  sesion=${c.sesionM}  zonaMain(soloMain)=${c.zonaMainSoloMain}`);
    console.log(`   CRUDO: ${c.crudo}`);
    c.series.forEach((s, i) => {
      console.log(
        `     t${i} [${s.rolSeg.padEnd(11)}] ${String(s.metros).padStart(5)}m z=${String(s.zona ?? "-").padEnd(2)} | ${s.texto}`,
      );
    });
    console.log(`   MAIN: ${c.mainTexto.slice(0, 160)}`);
    console.log("");
  });
}
