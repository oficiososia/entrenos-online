/**
 * scripts/medir-subidas.ts — MIDE, sobre salidas REALES, lo que saca el
 * detector de subidas (`lib/segmentos/subidas.ts`): lo que
 * `docs/specs/mis-rutas/MIS-SEGMENTOS.md` §9.7 dejó «NO VERIFICADO»
 * (`UMBRALES_DE_SUBIDA` y `SUBIDA_YA_GUARDADA.solapeMin`).
 *
 * SOLO LEE: sus consultas son `select` (de `actividad_trazas` y, para el
 * deporte y el día de cada una, las de `leerActividadesParaMedir`: la lectura
 * única de las dos fuentes); calcula en memoria y escribe en la consola. No
 * necesita que exista ningún segmento guardado.
 *
 * SOLO IMPRIME NÚMEROS: recuentos, metros, %, segundos y milisegundos. Ni un
 * nombre, ni un id, ni una coordenada.
 *
 * QUÉ CUENTA, por deporte (las cuentas, en `lib/segmentos/subidas-medida.ts`,
 * con su test):
 *   1. SUBIDAS POR SALIDA: el reparto, las salidas con 0, el máximo y cuántas
 *      chocan con el tope por actividad;
 *   2. CÓMO SON: largo, pendiente, desnivel y duración (percentiles);
 *   3. PEGADAS AL UMBRAL: qué parte es corta, tendida o de poco desnivel;
 *   4. LO QUE LA PANTALLA ENSEÑA: cuántas detectadas no se pueden proponer y
 *      cuántas se enseñan con una pendiente por debajo del mínimo (la tabla
 *      pinta las medidas de la forma, no las del perfil suavizado);
 *   5. CON OTROS UMBRALES: cuántas saldrían cambiando UNO cada vez;
 *   6. LA MISMA SUBIDA OTRO DÍA: cada subida de unas salidas de referencia se
 *      convierte en segmento en memoria y se busca, con el detector de pasos,
 *      en las demás salidas de ese atleta y deporte. Por cada vez que otra
 *      salida pasó por ahí: ¿la subida de ESE día tapa la guardada (la cuenta
 *      de `solapeMin`), se volvería a proponer, o ese día no sale ninguna? Y
 *      cuánto se mueven su pie y su cima (m). Lo mismo con las TRES reglas
 *      medidas (`REGLAS_DE_YA_GUARDADA`: la de la app, la que tuvo antes y la
 *      descartada), y de qué clase es cada subida que se propondría (un trozo
 *      de la guardada, la contiene, desplazada o solo la roza). Con estas
 *      cifras se adoptó la regla el 20-nov-2026: se siguen imprimiendo;
 *   7. LO QUE TARDA por traza (ms) lo que hace la pantalla (`subidasPropuestas`).
 *
 * Credenciales (del entorno, nunca se imprimen): `NEXT_PUBLIC_SUPABASE_URL` y
 * `SUPABASE_SERVICE_ROLE_KEY`, como `scripts/medir-segmentos.ts`.
 *
 * USO:
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/medir-subidas.ts
 *   …  scripts/medir-subidas.ts --athlete=<uuid> --referencias=120 --minutos=10
 *
 * `--referencias` (60) son las salidas de las que se toman subidas para el
 * punto 6, repartidas por todo el histórico; `--minutos` (4), lo que ese punto
 * puede tardar como mucho EN CADA DEPORTE (corta y dice hasta dónde llegó).
 * Con las 175 trazas del 20-nov-2026 no llega a cortar.
 *
 * Lo que salga se apunta en MIS-SEGMENTOS.md §9 y, si toca, se cambian los
 * umbrales (son parámetros con nombre) y su marca de «NO VERIFICADO».
 */
import { performance } from "node:perf_hooks";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { ClienteActividades } from "@/lib/actividades/leer";
import { trazaDeLaFila, type FilaDeTraza, type TrazaResumida } from "@/lib/actividades/traza-resumida";
import { leerActividadesParaMedir } from "@/lib/segmentos/al-llegar";
import { deporteDeLaActividad } from "@/lib/segmentos/detectar";
import { SUBIDA_YA_GUARDADA, subidasPropuestas } from "@/lib/segmentos/en-la-actividad";
import { segmentoDeUnTrozo } from "@/lib/segmentos/precision";
import type { DeporteDeSegmento } from "@/lib/segmentos/segmento";
import { detectarSubidas, UMBRALES_DE_SUBIDA, type UmbralesDeSubida } from "@/lib/segmentos/subidas";
import {
  CERCA_DEL_UMBRAL,
  PUERTAS_CERCA_M,
  cercaDelUmbral,
  distribucion,
  laMismaSubidaOtroDia,
  lasQueSePropondrian,
  resumenDeLaCoherencia,
  resumenPorRegla,
  subidasDeUnaSalida,
  type Distribucion,
  type Desajuste,
  type PasoPorLaSubida,
  type ReglaDeYaGuardada,
  type SubidasDeUnaSalida,
} from "@/lib/segmentos/subidas-medida";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const ATLETA = arg("athlete");
const REFERENCIAS = Number(arg("referencias") ?? "60") || 60;
const MINUTOS = Number(arg("minutos") ?? "4") || 4;

const DEPORTES: readonly DeporteDeSegmento[] = ["bici", "carrera"];

/** Una salida: de quién (solo para no cruzar atletas; no se imprime), su día, su deporte y su traza. */
interface Salida {
  athleteId: string;
  dia: string;
  deporte: DeporteDeSegmento;
  traza: TrazaResumida;
}

/* ------------------------------------------------------------- La lectura */

const TRAZAS_POR_PAGINA = 100;

/** Todas las salidas de bici y carrera con traza, cada una UNA vez (la de TrainingPeaks con gemela de icu con traza no cuenta). */
async function leerSalidas(): Promise<{ salidas: Salida[]; trazas: number; deOtroDeporte: number; eclipsadas: number; ilegibles: number }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb: SupabaseClient = createClient(url, key, { auth: { persistSession: false } });
  const out = { salidas: [] as Salida[], trazas: 0, deOtroDeporte: 0, eclipsadas: 0, ilegibles: 0 };
  for (let desde = 0; ; desde += TRAZAS_POR_PAGINA) {
    let q = sb.from("actividad_trazas").select("actividad_id, athlete_id, version, polilinea, canales, min_lat, min_lon, max_lat, max_lon").order("actividad_id").range(desde, desde + TRAZAS_POR_PAGINA - 1);
    if (ATLETA) q = q.eq("athlete_id", ATLETA);
    const { data, error } = await q;
    if (error) throw new Error(`trazas: ${error.message}`);
    const filas = (data ?? []) as unknown as FilaDeTraza[];
    if (filas.length === 0) break;
    out.trazas += filas.length;
    const actividades = await leerActividadesParaMedir(sb as unknown as ClienteActividades, filas.map((f) => f.actividad_id));
    if (!actividades) throw new Error("No se han podido leer las actividades de esas trazas");
    for (const f of filas) {
      const actividad = actividades.get(f.actividad_id);
      const deporte = actividad ? deporteDeLaActividad(actividad) : null;
      if (!actividad || !deporte) out.deOtroDeporte++;
      else if (actividad.eclipsadaPor) out.eclipsadas++;
      else {
        const traza = trazaDeLaFila(f);
        if (traza) out.salidas.push({ athleteId: f.athlete_id, dia: actividad.dia ?? "", deporte, traza });
        else out.ilegibles++;
      }
    }
    if (filas.length < TRAZAS_POR_PAGINA) break;
  }
  return out;
}

/* ----------------------------------------------------------- Cómo se pinta */

const n1 = (x: number | null, decimales = 0) => (x == null ? "—" : x.toFixed(decimales));
const pct = (parte: number) => `${(parte * 100).toFixed(1)} %`;
const de = (k: number, total: number) => `${k} de ${total} (${total ? pct(k / total) : "—"})`;
const fila = (titulo: string, d: Distribucion, decimales = 0) =>
  `    ${titulo.padEnd(24)} n ${String(d.n).padStart(5)} · mín ${n1(d.min, decimales)} · p10 ${n1(d.p10, decimales)} · p25 ${n1(d.p25, decimales)} · p50 ${n1(d.p50, decimales)} · p75 ${n1(d.p75, decimales)} · p90 ${n1(d.p90, decimales)} · máx ${n1(d.max, decimales)} · media ${n1(d.media, decimales === 0 ? 1 : decimales)}`;

/** Un umbral cambiado cada vez, alrededor de los de ahora. */
function variantes(deporte: DeporteDeSegmento): Array<{ nombre: string; u: UmbralesDeSubida }> {
  const u = UMBRALES_DE_SUBIDA[deporte];
  const con = (nombre: string, cambio: Partial<UmbralesDeSubida>) => ({ nombre, u: { ...u, ...cambio } });
  const largos = deporte === "bici" ? [300, 800, 1000, 1500] : [150, 300, 400, 600];
  const pendientes = deporte === "bici" ? [2, 4, 5] : [3, 5, 6];
  const desniveles = deporte === "bici" ? [15, 30, 40, 50] : [10, 20, 30, 40];
  return [
    con("los de ahora", {}),
    ...largos.map((x) => con(`largoMinM ${x}`, { largoMinM: x })),
    ...pendientes.map((x) => con(`pendienteMinPct ${x}`, { pendienteMinPct: x })),
    ...desniveles.map((x) => con(`subidaMinM ${x}`, { subidaMinM: x })),
    con("cierreM 20", { cierreM: 20 }),
    con("cierreM 5", { cierreM: 5 }),
    con("cierrePct 0,2", { cierrePct: 0.2 }),
  ];
}

/* --------------------------------------------------------------- La medida */

function medirDeporte(deporte: DeporteDeSegmento, salidas: readonly Salida[]): void {
  const u = UMBRALES_DE_SUBIDA[deporte];
  console.log(`\n════════════ ${deporte.toUpperCase()} · ${salidas.length} salidas de ${new Set(salidas.map((s) => s.athleteId)).size} atleta(s) ════════════`);
  console.log(`  umbrales: largo ≥ ${u.largoMinM} m · pendiente ≥ ${u.pendienteMinPct} % · desnivel ≥ ${u.subidaMinM} m · cierre ${u.cierreM} m o ${u.cierrePct * 100} % · tope ${u.maximasPorActividad} por salida`);
  if (salidas.length === 0) return;
  console.log(fila("km de cada salida", distribucion(salidas.map((s) => s.traza.d_m[s.traza.d_m.length - 1] / 1000)), 1));
  console.log(fila("vértices de su traza", distribucion(salidas.map((s) => s.traza.t_s.length))));

  // 7. Lo que tarda lo que hace la pantalla, antes de nada (una pasada en frío no se cuenta).
  subidasPropuestas(salidas[0].traza, deporte, []);
  const ms: number[] = [];
  for (const s of salidas) {
    const t0 = performance.now();
    subidasPropuestas(s.traza, deporte, []);
    ms.push(performance.now() - t0);
  }

  const medidas: SubidasDeUnaSalida[] = salidas.map((s) => subidasDeUnaSalida(s.traza, deporte, u));
  const conAltitud = medidas.filter((m) => m.conAltitud);
  console.log(`\n  1 · SUBIDAS POR SALIDA (${conAltitud.length} con altitud; ${medidas.length - conAltitud.length} sin ella, que no cuentan)`);
  const porSalida = conAltitud.map((m) => m.detectadas.length);
  const cubos: Array<[string, (k: number) => boolean]> = [
    ["0", (k) => k === 0],
    ["1", (k) => k === 1],
    ["2", (k) => k === 2],
    ["3-5", (k) => k >= 3 && k <= 5],
    ["6-10", (k) => k >= 6 && k <= 10],
    [`11-${u.maximasPorActividad - 1}`, (k) => k >= 11 && k < u.maximasPorActividad],
    [`${u.maximasPorActividad} (el tope)`, (k) => k >= u.maximasPorActividad],
  ];
  for (const [nombre, es] of cubos) console.log(`    ${nombre.padEnd(14)} ${de(porSalida.filter(es).length, porSalida.length)}`);
  console.log(fila("por salida", distribucion(porSalida)));
  console.log(`    salidas con más de ${u.maximasPorActividad} antes del tope: ${de(conAltitud.filter((m) => m.sinTope > u.maximasPorActividad).length, conAltitud.length)} · la que más, ${Math.max(0, ...conAltitud.map((m) => m.sinTope))}`);
  const kmTotales = salidas.reduce((s, x) => s + x.traza.d_m[x.traza.d_m.length - 1], 0) / 1000;
  const todas = conAltitud.flatMap((m) => m.detectadas);
  console.log(`    en total: ${todas.length} subidas en ${kmTotales.toFixed(0)} km → ${kmTotales > 0 ? ((todas.length / kmTotales) * 100).toFixed(1) : "—"} por cada 100 km`);

  console.log(`\n  2 · CÓMO SON (las ${todas.length}, con las medidas del perfil suavizado: las que miran los umbrales)`);
  console.log(fila("largo (m)", distribucion(todas.map((s) => s.largoM))));
  console.log(fila("pendiente (%)", distribucion(todas.map((s) => s.pendientePct)), 1));
  console.log(fila("desnivel (m)", distribucion(todas.map((s) => s.subidaM))));
  const propuestas = conAltitud.flatMap((m) => m.propuestas);
  console.log(fila("duración (s)", distribucion(propuestas.map((p) => p.duracionS ?? NaN))));

  console.log(`\n  3 · PEGADAS AL UMBRAL (corta: < ${u.largoMinM * CERCA_DEL_UMBRAL.largo} m · tendida: < ${u.pendienteMinPct + CERCA_DEL_UMBRAL.pendientePts} % · poco desnivel: < ${u.subidaMinM * CERCA_DEL_UMBRAL.desnivel} m)`);
  const cerca = todas.map((s) => cercaDelUmbral(s, u));
  console.log(`    cortas          ${de(cerca.filter((c) => c.corta).length, todas.length)}`);
  console.log(`    tendidas        ${de(cerca.filter((c) => c.tendida).length, todas.length)}`);
  console.log(`    de poco desnivel ${de(cerca.filter((c) => c.pocoDesnivel).length, todas.length)}`);
  console.log(`    alguna de las tres ${de(cerca.filter((c) => c.corta || c.tendida || c.pocoDesnivel).length, todas.length)} · las tres a la vez ${de(cerca.filter((c) => c.corta && c.tendida && c.pocoDesnivel).length, todas.length)}`);
  console.log(`    cortas Y tendidas ${de(cerca.filter((c) => c.corta && c.tendida).length, todas.length)}`);

  console.log(`\n  4 · LO QUE LA PANTALLA ENSEÑA (medidas de la forma que se guardaría)`);
  console.log(`    detectadas que no se pueden proponer (su forma no vale): ${de(todas.length - propuestas.length, todas.length)}`);
  console.log(`    se enseñan con una pendiente por debajo del mínimo (${u.pendienteMinPct} %): ${de(propuestas.filter((p) => p.pendientePct < u.pendienteMinPct).length, propuestas.length)}`);
  console.log(`    se enseñan con un largo por debajo del mínimo (${u.largoMinM} m): ${de(propuestas.filter((p) => p.largoM < u.largoMinM).length, propuestas.length)}`);
  console.log(fila("pendiente enseñada (%)", distribucion(propuestas.map((p) => p.pendientePct)), 1));
  console.log(fila("desnivel enseñado (m+)", distribucion(propuestas.map((p) => p.subidaM))));

  console.log(`\n  5 · CON OTROS UMBRALES (uno cambiado cada vez; subidas por salida, sin el tope)`);
  const trazasConAltitud = salidas.map((s) => s.traza).filter((t) => t.alt_m);
  for (const v of variantes(deporte)) {
    const cuantas = trazasConAltitud.map((t) => detectarSubidas(t.d_m, t.alt_m!, { ...v.u, maximasPorActividad: Number.POSITIVE_INFINITY }).length);
    const d = distribucion(cuantas);
    console.log(`    ${v.nombre.padEnd(20)} total ${String(cuantas.reduce((s, x) => s + x, 0)).padStart(6)} · media ${n1(d.media, 1).padStart(5)} · p50 ${n1(d.p50)} · p90 ${n1(d.p90)} · máx ${n1(d.max)} · salidas con 0: ${pct(cuantas.filter((k) => k === 0).length / Math.max(1, cuantas.length))}`);
  }

  // 6. La misma subida otro día.
  console.log(`\n  6 · LA MISMA SUBIDA OTRO DÍA (solapeMin = ${SUBIDA_YA_GUARDADA.solapeMin}, sobre la subida de ese día)`);
  const ordenadas = salidas.map((s, i) => ({ s, m: medidas[i] })).sort((a, b) => a.s.dia.localeCompare(b.s.dia));
  const conSubidas = ordenadas.filter((x) => x.m.detectadas.length > 0);
  const salto = Math.max(1, Math.ceil(conSubidas.length / REFERENCIAS));
  const referencias = conSubidas.filter((_, i) => i % salto === 0);
  const limite = performance.now() + MINUTOS * 60_000;
  const pasos: PasoPorLaSubida[] = [];
  let miradas = 0;
  let subidasMiradas = 0;
  let conOtroDia = 0;
  let sinSegmento = 0;
  const propiaMal = { sinPaso: 0, variosPasos: 0, sinTapar: 0 };
  let cortada = false;
  for (const ref of referencias) {
    if (performance.now() > limite) {
      cortada = true;
      break;
    }
    miradas++;
    for (const subida of ref.m.detectadas) {
      const segmento = segmentoDeUnTrozo(ref.s.traza, deporte, subida.desdeM, subida.hastaM);
      if (!segmento) {
        sinSegmento++;
        continue;
      }
      subidasMiradas++;
      const propia = laMismaSubidaOtroDia(segmento, ref.s.traza, ref.m.detectadas, subida.desdeM);
      // En su propia salida tiene que dar UN paso, tapado por ella misma.
      if (propia.length === 0) propiaMal.sinPaso++;
      else if (propia.length > 1) propiaMal.variosPasos++;
      else if (propia[0].solape < SUBIDA_YA_GUARDADA.solapeMin) propiaMal.sinTapar++;
      let alguna = false;
      for (const otra of ordenadas) {
        if (otra.s === ref.s || otra.s.athleteId !== ref.s.athleteId || otra.s.dia === ref.s.dia) continue;
        const suyos = laMismaSubidaOtroDia(segmento, otra.s.traza, otra.m.detectadas);
        if (suyos.length > 0) {
          alguna = true;
          pasos.push(...suyos);
        }
      }
      if (alguna) conOtroDia++;
    }
  }
  console.log(`    salidas de referencia miradas: ${miradas} de ${referencias.length}${cortada ? ` (cortado a los ${MINUTOS} min: sube --minutos)` : ""} · sus subidas: ${subidasMiradas} · de las que no sale un segmento: ${sinSegmento}`);
  console.log(
    `    subidas cuya PROPIA salida no da un paso tapado por ella: ${de(propiaMal.sinPaso + propiaMal.variosPasos + propiaMal.sinTapar, subidasMiradas)} → sin paso: ${propiaMal.sinPaso} · con dos o más pasos: ${propiaMal.variosPasos} · con uno sin tapar: ${propiaMal.sinTapar}`,
  );
  console.log(`    subidas por las que se pasó algún otro día: ${de(conOtroDia, subidasMiradas)} · pasos de otros días: ${pasos.length}`);
  const r = resumenDeLaCoherencia(pasos);
  if (r.pasos === 0) {
    console.log("    Sin pasos de otros días: no hay nada que comparar.");
  } else {
    const limpios = resumenDeLaCoherencia(pasos.filter((p) => p.calidad === "ok"));
    console.log(`    la subida de ese día TAPA la guardada (no se propone otra vez): ${pct(r.tapada)} · solo con los pasos «ok» (${limpios.pasos}): ${pct(limpios.tapada)}`);
    console.log(`    ese día sale una subida ahí y el paso no llega a cubrirla: SE PROPONE: ${pct(r.repetida)} · «ok»: ${pct(limpios.repetida)}`);
    console.log(`    ese día el detector no ve ninguna subida ahí: ${pct(r.sinSubida)} · «ok»: ${pct(limpios.sinSubida)}`);
    console.log(`    ese día la subida salió partida en dos o más: ${pct(r.partida)}`);
    console.log(fila("solape (0-1)", r.solape, 2));
    console.log(fila("|pie| movido (m)", r.pieM));
    console.log(fila("|cima| movida (m)", r.cimaM));
    console.log(`    con el pie Y la cima a menos de ${PUERTAS_CERCA_M} m (la regla que el diseño proponía): ${pct(r.puertasCerca)} de los pasos con subida ese día`);
    console.log(`    parte de los pasos que quedaría tapada con cada solapeMin: ${r.tapadaCon.map((x) => `${x.solapeMin} → ${pct(x.parte)}`).join(" · ")}`);

    // La regla de la app, la de antes y la descartada, sobre los MISMOS pasos.
    const reglas: Array<[ReglaDeYaGuardada, string]> = [
      ["elMasLargo", "sobre el más largo (la de la app hasta el 20-nov-2026)"],
      ["laPropuesta", "sobre la subida de ese día (LA DE LA APP)"],
      ["elMasCorto", "sobre el más corto (descartada; tapa el puerto que contiene una rampa guardada)"],
    ];
    console.log(`\n    POR REGLA — tapada / se propondría / sin subida ese día (${r.pasos} pasos)`);
    for (const [regla, nombre] of reglas) {
      console.log(`      ${nombre}`);
      for (const solapeMin of [0.5, 0.6, 0.7, 0.8]) {
        const x = resumenPorRegla(pasos, regla, solapeMin);
        console.log(`        solapeMin ${solapeMin.toFixed(1)}: ${pct(x.tapada).padStart(7)} / ${pct(x.repetida).padStart(7)} / ${pct(x.sinSubida).padStart(7)}`);
      }
    }
    const clases: Array<[Desajuste, string]> = [
      ["trozo", "un trozo de la guardada (ese día salió más corta)"],
      ["contiene", "contiene la guardada (ese día salió más larga)"],
      ["desplazada", "desplazada"],
      ["roce", "solo la roza (una vecina)"],
      ["igual", "casi la misma"],
    ];
    for (const [regla, nombre] of reglas.slice(0, 2)) {
      const quedan = lasQueSePropondrian(pasos, regla);
      console.log(`\n    LO QUE SE PROPONDRÍA con «${nombre}» (solapeMin ${SUBIDA_YA_GUARDADA.solapeMin}): ${quedan.length} subidas`);
      for (const [clase, texto] of clases) {
        const suyas = quedan.filter((q) => q.desajuste === clase);
        if (suyas.length === 0) continue;
        console.log(`      ${texto}: ${de(suyas.length, quedan.length)}`);
        console.log(fila("  dura (× el paso)", distribucion(suyas.map((q) => q.vecesElPaso)), 2));
      }
    }
  }

  console.log(`\n  7 · LO QUE TARDA la pantalla en sacar las subidas de una traza (ms)`);
  console.log(fila("ms por traza", distribucion(ms), 2));
  console.log(`    en total: ${ms.reduce((s, x) => s + x, 0).toFixed(0)} ms para ${ms.length} trazas`);
}

async function main() {
  const { salidas, ...leido } = await leerSalidas();
  console.log(`Trazas guardadas: ${leido.trazas} · de bici o carrera al aire libre: ${salidas.length} · de otro deporte o sin actividad: ${leido.deOtroDeporte} · de TrainingPeaks con gemela de icu (no cuentan): ${leido.eclipsadas} · ilegibles: ${leido.ilegibles}`);
  const dias = salidas.map((s) => s.dia).filter(Boolean).sort();
  if (dias.length > 0) console.log(`Del ${dias[0]} al ${dias[dias.length - 1]} · ${new Set(salidas.map((s) => s.athleteId)).size} atleta(s)`);
  for (const deporte of DEPORTES) medirDeporte(deporte, salidas.filter((s) => s.deporte === deporte));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
