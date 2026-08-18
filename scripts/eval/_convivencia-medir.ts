/**
 * CONVIVENCIA texto ↔ estructura — MEDICIÓN, SOLO LECTURA.
 *
 * Pregunta que contesta: para cada entreno guardado, ¿lo que dice su TEXTO
 * (`workouts.description`, lo que tecleó el entrenador) y lo que dice su
 * ESTRUCTURA (`workouts.structure`, el árbol parseado) siguen diciendo LO
 * MISMO hoy?
 *
 * Método: re-parsea el texto con el parser de HOY y compara, EN MEMORIA, el
 * resultado contra la estructura guardada. Es exactamente la comparación que
 * haría un guardado real (`parseCell` → `writeBaseVariation`), pero sin
 * escribir. Ni un UPDATE, ni un INSERT: solo SELECT.
 *
 * Se distingue a propósito PÉRDIDA de CAMBIO:
 *  - PÉRDIDA la mide `perdidaAlGuardar` (lib/workouts/structure-loss.ts) y es lo
 *    único que hoy PARA un guardado.
 *  - CAMBIO es cualquier diferencia, aunque no encoja nada: una zona distinta,
 *    un descanso reescrito, una anotación que desaparece. Nada de eso para
 *    ningún guardado hoy — y es justo lo que preocupa al entrenador.
 *
 * PostgREST corta en 1.000 filas (`db_max_rows`) y `.limit(20000)` NO lo
 * levanta: devuelve las mil primeras sin avisar. Por eso se pagina con
 * `.range()` en bucle.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-medir.ts
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { medirEstructura, perdidaAlGuardar } from "@/lib/workouts/structure-loss";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/** Paginación obligatoria: PostgREST corta en 1.000 y no avisa. */
async function pageAll<T>(table: string, cols: string): Promise<T[]> {
  const out: T[] = [];
  for (let f = 0; ; f += 1000) {
    const { data, error } = await db.from(table).select(cols).order("id").range(f, f + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

interface WRow {
  id: number;
  block_id: number;
  variation_index: number | null;
  description: string | null;
  structure: unknown;
  structure_status: string | null;
  execution_notes: string | null;
  source: string | null;
  zone_amount: number | null;
}
interface BRow {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  structure: unknown;
}

/* ── helpers de comparación ────────────────────────────────────────────────── */

/** Multiset de zonas que aparecen en la estructura, como texto ordenado. */
function zonasDe(st: WorkoutStructure | null): string {
  const acc: string[] = [];
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.target?.zone) acc.push(`${s.type[0]}:${s.target.zone}`);
      if (s.ramp_from?.zone) acc.push(`f:${s.ramp_from.zone}`);
      if (s.ramp_to?.zone) acc.push(`t:${s.ramp_to.zone}`);
      if (s.children) visit(s.children);
    }
  };
  if (st?.steps) visit(st.steps);
  return acc.sort().join(",");
}

/** Firma de los descansos: cómo están escritos (medida + zona + nota). */
function descansosDe(st: WorkoutStructure | null): string {
  const acc: string[] = [];
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.type === "rest") {
        acc.push(
          [
            s.distance_m !== undefined ? `d${s.distance_m}` : "",
            s.duration_s !== undefined ? `s${s.duration_s}` : "",
            s.target?.zone ?? "",
            s.note ? "N" : "",
          ].join("|"),
        );
      }
      if (s.children) visit(s.children);
    }
  };
  if (st?.steps) visit(st.steps);
  return acc.sort().join(" ; ");
}

/** Todas las `note` del árbol (el texto irreductible que el parser conservó). */
function notasDe(st: WorkoutStructure | null): string[] {
  const acc: string[] = [];
  const visit = (steps: Step[]) => {
    for (const s of steps) {
      if (s.note) acc.push(s.note);
      if (s.children) visit(s.children);
    }
  };
  if (st?.steps) visit(st.steps);
  return acc.sort();
}

/** Riqueza de natación (estilo/modo/material/salida-cada) como firma. */
function riquezaDe(st: WorkoutStructure | null): string {
  const m = medirEstructura(st);
  return `e${m.conEstilo}/m${m.conModo}/q${m.conMaterial}/s${m.conSendOff}`;
}

/** Forma del árbol: tipos + anidamiento + reps, sin medidas. */
function formaDe(st: WorkoutStructure | null): string {
  const out: string[] = [];
  const visit = (steps: Step[], d: number) => {
    for (const s of steps) {
      out.push(`${"  ".repeat(d)}${s.type}${s.reps ? `x${s.reps}` : ""}`);
      if (s.children) visit(s.children, d + 1);
    }
  };
  if (st?.steps) visit(st.steps, 0);
  return out.join("\n");
}

/**
 * Canonicaliza RECURSIVAMENTE (claves ordenadas a TODOS los niveles).
 *
 * OJO — esto no es cosmética, es la diferencia entre una cifra verdadera y una
 * falsa. Postgres `jsonb` NO conserva el orden en que se escribieron las claves:
 * las reordena por (longitud, bytes). Así que un `target` guardado sale como
 * `{"pct_low":…,"modifier":…,"pct_high":…}` mientras el parser lo construye como
 * `{"modifier":…,"pct_low":…,"pct_high":…}`. Son el MISMO objeto. Una
 * comparación que ordene solo el primer nivel los da por distintos y engorda la
 * cifra de divergencia con filas que no divergen en nada.
 */
function canon(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      const val = (v as Record<string, unknown>)[k];
      if (val === undefined) continue;
      o[k] = canon(val);
    }
    return o;
  }
  return v;
}

/** ¿Las dos estructuras son la misma, sin que importe el orden de las claves? */
function identicas(a: WorkoutStructure | null, b: WorkoutStructure | null): boolean {
  return JSON.stringify(canon(a ?? null)) === JSON.stringify(canon(b ?? null));
}

/* ── main ──────────────────────────────────────────────────────────────────── */

async function main() {
  const [workouts, blocks, discs, zones, objs, levels] = await Promise.all([
    pageAll<WRow>(
      "workouts",
      "id,block_id,variation_index,description,structure,structure_status,execution_notes,source,zone_amount",
    ),
    pageAll<BRow>("workout_blocks", "id,discipline_id,zone_id,objective_id,level_id,structure"),
    pageAll<{ id: number; code: string }>("disciplines", "id,code"),
    pageAll<{ id: number; code: string }>("zones", "id,code"),
    pageAll<{ id: number; code: string }>("objectives", "id,code"),
    pageAll<{ id: number; n: number }>("athlete_levels", "id,n"),
  ]);

  const discById = new Map(discs.map((d) => [d.id, d.code]));
  const zoneById = new Map(zones.map((z) => [z.id, z.code]));
  const objById = new Map(objs.map((o) => [o.id, o.code]));
  const lvlById = new Map(levels.map((l) => [l.id, l.n]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const L = "═".repeat(100);
  console.log(L);
  console.log("CONVIVENCIA TEXTO ↔ ESTRUCTURA — medición en seco (SOLO LECTURA)");
  console.log(L);
  console.log(`filas en \`workouts\`:        ${workouts.length}`);
  console.log(`filas en \`workout_blocks\`:  ${blocks.length}`);

  const espina = workouts.filter((w) => w.variation_index != null);
  const colgadas = workouts.filter((w) => w.variation_index == null);
  console.log(`  · espina (variation_index NOT NULL):   ${espina.length}`);
  console.log(`  · alternativas colgadas (NULL):        ${colgadas.length}`);

  /* Censo de partida: qué hay guardado en cada columna. */
  const porStatus = new Map<string, number>();
  let sinStructure = 0,
    sinDesc = 0,
    conExecNotes = 0;
  for (const w of espina) {
    porStatus.set(w.structure_status ?? "null", (porStatus.get(w.structure_status ?? "null") ?? 0) + 1);
    if (!w.structure || !Array.isArray((w.structure as WorkoutStructure).steps)) sinStructure++;
    if (!(w.description ?? "").trim()) sinDesc++;
    if ((w.execution_notes ?? "").trim()) conExecNotes++;
  }
  console.log("");
  console.log("── CENSO DE LA ESPINA ──");
  console.log(`structure_status guardado:`);
  for (const [k, v] of [...porStatus.entries()].sort((a, b) => b[1] - a[1]))
    console.log(`   ${k.padEnd(10)} ${String(v).padStart(5)}`);
  console.log(`sin \`structure\` utilizable:  ${sinStructure}`);
  console.log(`sin \`description\`:           ${sinDesc}`);
  console.log(`con \`execution_notes\`:       ${conExecNotes}   (la 2ª capa: prosa para el atleta)`);

  /* ── la comparación ───────────────────────────────────────────────────── */
  interface Caso {
    id: number;
    block_id: number;
    vi: number | null;
    disc: string;
    celda: string;
    status: string | null;
    source: string | null;
    desc: string;
    tipos: string[];
    perdida: string | null;
    m_ant: number;
    m_des: number;
    s_ant: number;
    s_des: number;
    zonas_ant: string;
    zonas_des: string;
    desc_ant: string;
    desc_des: string;
    notas_perdidas: string[];
    parser_status: string;
    exec_notes_hoy: string | null;
    flattened: number;
  }

  const casos: Caso[] = [];
  let comparables = 0,
    identicasN = 0,
    discDesconocida = 0;
  const tipoN = new Map<string, number>();
  const tipoPorDisc = new Map<string, Map<string, number>>();
  let bloqueaGuard = 0,
    cambiaSilencio = 0;

  for (const w of espina) {
    const stGuardada =
      w.structure && Array.isArray((w.structure as WorkoutStructure).steps)
        ? (w.structure as WorkoutStructure)
        : null;
    const desc = (w.description ?? "").trim();
    if (!desc) continue;
    const b = blockById.get(w.block_id);
    const disc = b ? discById.get(b.discipline_id) : undefined;
    if (disc !== "natacion" && disc !== "ciclismo" && disc !== "carrera") {
      discDesconocida++;
      continue;
    }
    if (!stGuardada) continue; // sin estructura guardada no hay dos cosas que comparar
    comparables++;

    const pr = parseWorkoutDescription(desc, disc as DisciplineCode);
    const nueva = pr.status === "parsed" || pr.status === "partial" ? pr.structure : null;

    if (identicas(stGuardada, nueva)) {
      identicasN++;
      continue;
    }

    const tipos: string[] = [];
    const a = medirEstructura(stGuardada);
    const d = medirEstructura(nueva);

    if (nueva === null) tipos.push("NO_PARSEA_HOY");
    if (Math.abs(a.metros - d.metros) > 0.5)
      tipos.push(a.metros > d.metros ? "VOLUMEN_MENOR_m" : "VOLUMEN_MAYOR_m");
    if (Math.abs(a.segundos - d.segundos) > 0.5)
      tipos.push(a.segundos > d.segundos ? "VOLUMEN_MENOR_s" : "VOLUMEN_MAYOR_s");
    const za = zonasDe(stGuardada);
    const zd = zonasDe(nueva);
    if (za !== zd) tipos.push("ZONA_DISTINTA");
    const ra = descansosDe(stGuardada);
    const rd = descansosDe(nueva);
    if (ra !== rd) tipos.push("DESCANSO_REESCRITO");
    const na = notasDe(stGuardada);
    const nd = notasDe(nueva);
    const notasPerdidas = na.filter((x) => !nd.includes(x));
    if (notasPerdidas.length > 0) tipos.push("ANOTACION_PERDIDA");
    if (riquezaDe(stGuardada) !== riquezaDe(nueva)) tipos.push("RIQUEZA_NADO");
    if (formaDe(stGuardada) !== formaDe(nueva)) tipos.push("FORMA_DISTINTA");
    if ((w.structure_status ?? "") !== pr.status) tipos.push(`STATUS_${w.structure_status}→${pr.status}`);
    if (tipos.length === 0) tipos.push("OTRO_DETALLE");

    const p = perdidaAlGuardar(stGuardada, nueva);
    if (p) bloqueaGuard++;
    else cambiaSilencio++;

    for (const t of tipos) {
      tipoN.set(t, (tipoN.get(t) ?? 0) + 1);
      const m = tipoPorDisc.get(t) ?? new Map<string, number>();
      m.set(disc, (m.get(disc) ?? 0) + 1);
      tipoPorDisc.set(t, m);
    }

    casos.push({
      id: w.id,
      block_id: w.block_id,
      vi: w.variation_index,
      disc,
      celda: b
        ? `${zoneById.get(b.zone_id) ?? "?"}·${objById.get(b.objective_id) ?? "?"}·N${lvlById.get(b.level_id) ?? "?"}`
        : "?",
      status: w.structure_status,
      source: w.source,
      desc: desc.slice(0, 200),
      tipos,
      perdida: p ? p.resumen : null,
      m_ant: a.metros,
      m_des: d.metros,
      s_ant: a.segundos,
      s_des: d.segundos,
      zonas_ant: za,
      zonas_des: zd,
      desc_ant: ra,
      desc_des: rd,
      notas_perdidas: notasPerdidas,
      parser_status: pr.status,
      exec_notes_hoy: pr.executionNotes ?? null,
      flattened: pr.flattened?.length ?? 0,
    });
  }

  console.log("");
  console.log("── ¿CUÁNTO DIVERGEN YA? (población: espina con texto Y estructura) ──");
  console.log(`comparables:                       ${comparables}`);
  console.log(`  · disciplina no resoluble:       ${discDesconocida}`);
  console.log(
    `IDÉNTICAS (el texto reproduce la estructura): ${identicasN}  (${((identicasN / comparables) * 100).toFixed(1)}%)`,
  );
  console.log(
    `DIVERGEN:                                     ${casos.length}  (${((casos.length / comparables) * 100).toFixed(1)}%)`,
  );
  console.log("");
  console.log(`de las que divergen:`);
  console.log(`  · el guardarraíl de HOY las PARA:         ${bloqueaGuard}`);
  console.log(`  · CAMBIARÍAN EN SILENCIO al guardar:      ${cambiaSilencio}   ← nadie las frena`);
  console.log("");
  console.log("tipo de discrepancia (una fila puede tener varios):");
  for (const [k, v] of [...tipoN.entries()].sort((a, b) => b[1] - a[1])) {
    const d = tipoPorDisc.get(k)!;
    const detalle = [...d.entries()].sort((x, y) => y[1] - x[1]).map(([kk, vv]) => `${kk.slice(0, 3)}=${vv}`).join(" ");
    console.log(`   ${String(v).padStart(5)}  ${k.padEnd(24)} ${detalle}`);
  }

  /* ── ¿cuántas romperían por disciplina? ───────────────────────────────── */
  console.log("");
  console.log("por disciplina:");
  const porDisc = new Map<string, { n: number; div: number; para: number; silencio: number }>();
  for (const w of espina) {
    const b = blockById.get(w.block_id);
    const disc = b ? discById.get(b.discipline_id) : undefined;
    if (!disc) continue;
    const e = porDisc.get(disc) ?? { n: 0, div: 0, para: 0, silencio: 0 };
    e.n++;
    porDisc.set(disc, e);
  }
  for (const c of casos) {
    const e = porDisc.get(c.disc)!;
    e.div++;
    if (c.perdida) e.para++;
    else e.silencio++;
  }
  for (const [k, v] of [...porDisc.entries()].sort((a, b) => b[1].div - a[1].div))
    console.log(
      `   ${k.padEnd(10)} filas=${String(v.n).padStart(5)}  divergen=${String(v.div).padStart(5)}  para=${String(v.para).padStart(4)}  silencio=${String(v.silencio).padStart(5)}`,
    );

  /* ── anotaciones entre paréntesis: ¿sobreviven? ──────────────────────── */
  console.log("");
  console.log("── LAS ANOTACIONES ENTRE PARÉNTESIS (el caso `(95%RZ6)`) ──");
  let conParen = 0,
    parenEnNota = 0,
    parenEnExec = 0,
    parenPerdida = 0;
  const ejemplosParen: string[] = [];
  for (const w of espina) {
    const desc = (w.description ?? "").trim();
    // Anotación de INTENCIÓN al final: `(...)` que no es un grupo de repeticiones
    // (los grupos siempre van precedidos de `Nx`).
    const m = desc.match(/\(([^()]*)\)\s*$/);
    if (!m) continue;
    const dentro = m[1]!;
    if (!/%|R Z|RZ|ritmo|sensac|al \d/i.test(dentro)) continue;
    conParen++;
    const b = blockById.get(w.block_id);
    const disc = b ? discById.get(b.discipline_id) : undefined;
    if (disc !== "natacion" && disc !== "ciclismo" && disc !== "carrera") continue;
    const st = w.structure && Array.isArray((w.structure as WorkoutStructure).steps) ? (w.structure as WorkoutStructure) : null;
    const enNota = notasDe(st).some((n) => n.includes(dentro.trim()));
    const enExec = (w.execution_notes ?? "").includes(dentro.trim());
    if (enNota) parenEnNota++;
    else if (enExec) parenEnExec++;
    else {
      parenPerdida++;
      if (ejemplosParen.length < 12)
        ejemplosParen.push(`#${w.id} ${disc} · ${desc.slice(0, 110)}  →  exec_notes=${JSON.stringify(w.execution_notes)}`);
    }
  }
  console.log(`descripciones con anotación de intención al final: ${conParen}`);
  console.log(`  · sobrevive dentro de la estructura (\`note\`):    ${parenEnNota}`);
  console.log(`  · sobrevive en \`execution_notes\`:                ${parenEnExec}`);
  console.log(`  · NO está en ninguna de las dos:                  ${parenPerdida}  ← solo vive en el texto`);
  for (const e of ejemplosParen) console.log(`      ${e}`);

  /* ── la cabecera del block (`workout_blocks.structure`) ───────────────── */
  console.log("");
  console.log("── LA TERCERA COPIA: `workout_blocks.structure` (cabecera del bloque) ──");
  let bConSt = 0,
    bCoincidePeldano1 = 0,
    bDifiere = 0,
    bSinPeldano1 = 0;
  const p1 = new Map<number, WRow>();
  for (const w of espina) if (w.variation_index === 1) p1.set(w.block_id, w);
  for (const b of blocks) {
    const st = b.structure && Array.isArray((b.structure as WorkoutStructure).steps) ? (b.structure as WorkoutStructure) : null;
    if (!st) continue;
    bConSt++;
    const w = p1.get(b.id);
    if (!w) {
      bSinPeldano1++;
      continue;
    }
    const wst = w.structure && Array.isArray((w.structure as WorkoutStructure).steps) ? (w.structure as WorkoutStructure) : null;
    if (identicas(st, wst)) bCoincidePeldano1++;
    else bDifiere++;
  }
  console.log(`bloques con \`structure\` en la cabecera:      ${bConSt} de ${blocks.length}`);
  console.log(`  · coincide con su peldaño 1:               ${bCoincidePeldano1}`);
  console.log(`  · DIFIERE de su peldaño 1:                 ${bDifiere}   ← copia desincronizada`);
  console.log(`  · sin peldaño 1 con el que comparar:       ${bSinPeldano1}`);

  /* ── ejemplos reales, uno por tipo ────────────────────────────────────── */
  console.log("");
  console.log(L);
  console.log("EJEMPLOS REALES (uno por tipo de discrepancia)");
  console.log(L);
  const vistos = new Set<string>();
  for (const t of [...tipoN.keys()]) {
    const ej = casos.filter((c) => c.tipos.includes(t)).sort((a, b) => Math.abs(b.m_ant - b.m_des) - Math.abs(a.m_ant - a.m_des));
    for (const c of ej.slice(0, 3)) {
      const k = `${t}#${c.id}`;
      if (vistos.has(k)) continue;
      vistos.add(k);
      console.log("");
      console.log(`[${t}]  #${c.id}  ${c.disc} ${c.celda}  bloque=${c.block_id} peldaño=${c.vi}  status=${c.status}→${c.parser_status}  source=${c.source}`);
      console.log(`   texto:      ${c.desc}`);
      console.log(`   metros:     guardado=${c.m_ant}  reparseo=${c.m_des}      segundos: ${c.s_ant} → ${c.s_des}`);
      if (c.zonas_ant !== c.zonas_des) {
        console.log(`   zonas:      guardado=[${c.zonas_ant}]`);
        console.log(`               reparseo=[${c.zonas_des}]`);
      }
      if (c.desc_ant !== c.desc_des) {
        console.log(`   descansos:  guardado=[${c.desc_ant}]`);
        console.log(`               reparseo=[${c.desc_des}]`);
      }
      if (c.notas_perdidas.length) console.log(`   notas que se pierden: ${JSON.stringify(c.notas_perdidas)}`);
      if (c.flattened) console.log(`   el parser APLANA ${c.flattened} forma(s) — la estructura no es fiel a lo que escribió`);
      console.log(`   guardarraíl: ${c.perdida ?? "NO LO PARA — cambiaría en silencio"}`);
    }
  }

  /* ── el caso vivo que él cita: bloques 69-72, nado Z5 habilidad ───────── */
  console.log("");
  console.log(L);
  console.log("EL CASO QUE ÉL CITA — natación · Z5 · habilidad (bloques 69-72), `(95%RZ6)`");
  console.log(L);
  for (const w of espina.filter((x) => x.block_id >= 69 && x.block_id <= 72).sort((a, b) => a.block_id - b.block_id || (a.variation_index ?? 0) - (b.variation_index ?? 0))) {
    const st = w.structure && Array.isArray((w.structure as WorkoutStructure).steps) ? (w.structure as WorkoutStructure) : null;
    const b = blockById.get(w.block_id);
    const celdaZona = b ? zoneById.get(b.zone_id) : "?";
    const z = zonasDe(st);
    if (!/95%|RZ/i.test(w.description ?? "") && !z.includes("Z6")) continue;
    console.log(`#${w.id} bloque=${w.block_id} peldaño=${w.variation_index} celda=Z${celdaZona}`);
    console.log(`   texto:  ${(w.description ?? "").slice(0, 150)}`);
    console.log(`   zonas en la estructura: [${z}]`);
    console.log(`   execution_notes: ${JSON.stringify(w.execution_notes)}`);
  }

  const OUT =
    "C:/Users/migue/AppData/Local/Temp/claude/C--Users-migue-Desktop-entrenos-online/f5ca59a1-d71c-445f-bbb4-94ad6c5112ed/scratchpad/convivencia.json";
  writeFileSync(OUT, JSON.stringify({ comparables, identicasN, divergen: casos.length, bloqueaGuard, cambiaSilencio, casos }, null, 1), "utf-8");
  console.log(`\nDetalle completo en ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
