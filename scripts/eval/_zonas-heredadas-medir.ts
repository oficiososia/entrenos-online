/**
 * ¿CUÁNTO MIENTE LA COLUMNA «ZONAS» DE «TUS PELDAÑOS»? Medida sobre el catálogo.
 * SOLO LECTURA — 0 escrituras.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/_zonas-heredadas-medir.ts
 *
 * El defecto: la columna lee las zonas ESCRITAS en la estructura. Él no repite
 * la zona cuando ya está en la celda (un 10x50 dentro de un bloque Z7 es Z7),
 * así que la columna pone «—» y la barra sale gris. El motor SÍ lo resuelve:
 * `canInheritZone` (lib/workouts/hardness.ts) hereda la zona de la celda cuando
 * ningún paso de TRABAJO declara otra.
 *
 * Se clasifica cada peldaño con la MISMA regla que el motor (los `rest` no
 * votan; una zona irreconocible bloquea):
 *   MUDO      — ningún paso de trabajo declara zona → hereda la de la celda.
 *   COINCIDE  — todos los que declaran, declaran la de la celda.
 *   CONFLICTO — alguno declara OTRA (b69-72: 95%RZ6 en celda Z5).
 *
 * Y se responde la pregunta que decide si la columna sobra: tras heredar,
 * ¿cuántas escaleras tienen la MISMA zona en todas sus filas?
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import { sessionZoneSplit } from "@/lib/workouts/session-zone-split";
import { summarizeZoneSplit } from "@/components/domain/zone-split-bar";
import { zonasDeTrabajo } from "@/components/library/block-ladder-view";
import { isValidStructure, type Step, type WorkoutStructure } from "@/lib/workouts/structure";

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

type Fila = {
  id: number;
  block_id: number | null;
  variation_index: number | null;
  description: string | null;
  structure: unknown;
};

async function traerPeldanos(): Promise<Fila[]> {
  const { count } = await db
    .from("workouts")
    .select("id", { count: "exact", head: true })
    .not("variation_index", "is", null);
  console.log(`count(exact) de peldanos = ${count}`);
  const filas: Fila[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workouts")
      .select("id, block_id, variation_index, description, structure")
      .not("variation_index", "is", null)
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    filas.push(...(data as Fila[]));
    if (data.length < PAGINA) break;
  }
  return filas;
}

async function traerZonasDeBloque(): Promise<Map<number, string>> {
  const m = new Map<number, string>();
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("workout_blocks")
      .select("id, zones(code)")
      .order("id", { ascending: true })
      .range(desde, desde + PAGINA - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    for (const b of data as unknown as Array<{ id: number; zones: { code: string } | null }>) {
      if (b.zones?.code) m.set(b.id, b.zones.code);
    }
    if (data.length < PAGINA) break;
  }
  return m;
}

/** Z4 -> 4; null si no parsea. MISMA regla que `zoneRank` del motor. */
function rango(z: string): number | null {
  const m = /^Z(\d+)$/i.exec(z.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Las zonas que declaran los pasos de TRABAJO (los `rest` no votan), tal como
 * las mira `canInheritZone`.
 */
function zonasDeTrabajoEscritas(steps: readonly Step[]): Set<string> {
  const out = new Set<string>();
  const visit = (list: readonly Step[]) => {
    for (const s of list) {
      if (s.type !== "rest") {
        const z = s.target?.zone;
        if (typeof z === "string") out.add(rango(z) === null ? `ILEGIBLE:${z}` : `Z${rango(z)}`);
      }
      if (s.children) visit(s.children);
    }
  };
  visit(steps);
  return out;
}

type Clase = "MUDO" | "COINCIDE" | "CONFLICTO" | "SIN_ESTRUCTURA" | "SIN_ZONA_DE_CELDA";

function clasificar(structure: unknown, zonaCelda: string | undefined): Clase {
  if (!isValidStructure(structure)) return "SIN_ESTRUCTURA";
  if (!zonaCelda) return "SIN_ZONA_DE_CELDA";
  const r = rango(zonaCelda);
  if (r === null) return "SIN_ZONA_DE_CELDA";
  const escritas = zonasDeTrabajoEscritas((structure as WorkoutStructure).steps);
  if (escritas.size === 0) return "MUDO";
  for (const z of escritas) if (z !== `Z${r}`) return "CONFLICTO";
  return "COINCIDE";
}

/** Lo que la columna pinta HOY (`zonasDeTrabajo` en block-ladder-view.tsx). */
function loQuePintaHoy(structure: unknown): string {
  if (!isValidStructure(structure)) return "";
  const split = sessionZoneSplit(structure as WorkoutStructure);
  if (split.total <= 0) return "";
  return summarizeZoneSplit(split).workZones.join("+");
}

async function main() {
  const [peldanos, zonaDe] = await Promise.all([traerPeldanos(), traerZonasDeBloque()]);
  console.log(`peldanos traidos = ${peldanos.length} | bloques con zona = ${zonaDe.size}`);

  const cuenta: Record<Clase, number> = {
    MUDO: 0,
    COINCIDE: 0,
    CONFLICTO: 0,
    SIN_ESTRUCTURA: 0,
    SIN_ZONA_DE_CELDA: 0,
  };
  let guionHoy = 0;
  let guionQueLaHerenciaResuelve = 0;
  let guionIrresoluble = 0;
  const porBloque = new Map<number, Clase[]>();

  for (const p of peldanos) {
    const zc = p.block_id != null ? zonaDe.get(p.block_id) : undefined;
    const c = clasificar(p.structure, zc);
    cuenta[c]++;
    if (p.block_id != null) {
      const l = porBloque.get(p.block_id) ?? [];
      l.push(c);
      porBloque.set(p.block_id, l);
    }
    if (loQuePintaHoy(p.structure) === "") {
      guionHoy++;
      if (c === "MUDO") guionQueLaHerenciaResuelve++;
      else guionIrresoluble++;
    }
  }

  const total = peldanos.length;
  const pct = (n: number) => `${((100 * n) / total).toFixed(1)}%`;
  console.log("\n-- CADA PELDANO, CLASIFICADO CON LA REGLA DEL MOTOR --");
  for (const k of Object.keys(cuenta) as Clase[]) {
    console.log(`  ${k.padEnd(18)} ${String(cuenta[k]).padStart(5)}  ${pct(cuenta[k])}`);
  }

  console.log("\n-- LA COLUMNA DE HOY --");
  console.log(`  peldanos que hoy salen guion          ${guionHoy} (${pct(guionHoy)})`);
  console.log(`    ...que la herencia SI resuelve      ${guionQueLaHerenciaResuelve}`);
  console.log(`    ...que siguen sin respuesta         ${guionIrresoluble}`);

  let constantes = 0;
  let conConflicto = 0;
  let otras = 0;
  for (const [, clases] of porBloque) {
    if (clases.every((c) => c === "MUDO" || c === "COINCIDE")) constantes++;
    else if (clases.some((c) => c === "CONFLICTO")) conConflicto++;
    else otras++;
  }
  const nB = porBloque.size;
  const pctB = (n: number) => `${((100 * n) / nB).toFixed(1)}%`;
  console.log("\n-- SOBRA LA COLUMNA? (por escalera, tras heredar) --");
  console.log(`  escaleras totales                      ${nB}`);
  console.log(`  TODAS sus filas = la zona de la celda   ${constantes} (${pctB(constantes)})  <- columna constante`);
  console.log(`  alguna fila en CONFLICTO                ${conConflicto} (${pctB(conConflicto)})`);
  console.log(`  resto (sin estructura / sin zona)       ${otras} (${pctB(otras)})`);

  let multiZona = 0;
  for (const p of peldanos) {
    if (!isValidStructure(p.structure)) continue;
    const e = zonasDeTrabajoEscritas((p.structure as WorkoutStructure).steps);
    if (e.size >= 2) multiZona++;
  }
  console.log(`\n  peldanos con DOS o mas zonas escritas   ${multiZona} (${pct(multiZona)})`);

  // ¿Dónde SOBREVIVE la columna? Escaleras cuyas zonas (ya heredadas) NO son
  // constantes. Y de esas, las que ademas tienen algun peldano MUDO: son las que
  // prueban en pantalla que la barra heredada se pinta en color y no en gris.
  const zonasPorBloque = new Map<number, string[]>();
  const mudosPorBloque = new Map<number, number>();
  for (const p of peldanos) {
    if (p.block_id == null) continue;
    const zc = zonaDe.get(p.block_id);
    const l = zonasPorBloque.get(p.block_id) ?? [];
    l.push(zonasDeTrabajo(p.structure, zc));
    zonasPorBloque.set(p.block_id, l);
    if (clasificar(p.structure, zc) === "MUDO") {
      mudosPorBloque.set(p.block_id, (mudosPorBloque.get(p.block_id) ?? 0) + 1);
    }
  }
  const sobrevive: number[] = [];
  const sobreviveConMudo: number[] = [];
  for (const [id, zs] of zonasPorBloque) {
    const constante = zs.length >= 2 && zs.every((z) => z === zs[0]) && zs[0] !== "" && !zs[0].includes("+");
    if (constante) continue;
    sobrevive.push(id);
    if ((mudosPorBloque.get(id) ?? 0) > 0) sobreviveConMudo.push(id);
  }
  // ¿POR QUE sobrevive? O hay conflicto, o la fila sale multi-zona. Y la
  // multi-zona puede venir de un DESCANSO con zona propia (`r=100Z2`), que
  // `summarizeZoneSplit` cuenta como zona de trabajo porque solo excluye Z1.
  // Eso seria la columna enseñando la zona de una recuperacion como si fuera
  // trabajo: el mismo defecto por el otro lado.
  let multiPorTrabajo = 0;
  let multiPorDescanso = 0;
  for (const p of peldanos) {
    const zc = p.block_id != null ? zonaDe.get(p.block_id) : undefined;
    const pintado = zonasDeTrabajo(p.structure, zc);
    if (!pintado.includes("+")) continue;
    const escritasTrabajo = new Set(
      [...zonasDeTrabajoEscritas(
        isValidStructure(p.structure) ? (p.structure as WorkoutStructure).steps : [],
      )].filter((z) => z !== "Z1"),
    );
    // Con herencia, un mudo aporta la zona de la celda.
    if (zc && escritasTrabajo.size === 0) escritasTrabajo.add(zc);
    if (escritasTrabajo.size >= 2) multiPorTrabajo++;
    else multiPorDescanso++;
  }
  console.log(`\n-- MULTI-ZONA: DE DONDE SALE --`);
  console.log(`  filas que se pintan multi-zona por TRABAJO   ${multiPorTrabajo}`);
  console.log(`  filas multi-zona SOLO por un DESCANSO        ${multiPorDescanso}`);

  console.log(`\n-- DONDE SOBREVIVE LA COLUMNA --`);
  console.log(`  escaleras con la columna en pantalla    ${sobrevive.length} de ${zonasPorBloque.size}`);
  console.log(`  ...y con algun peldano MUDO (barra heredada visible): ${sobreviveConMudo.length}`);
  console.log(`  ejemplos: ${sobreviveConMudo.slice(0, 8).join(", ")}`);

  for (const id of [214, 69, 70, 71, 72, 3, 21, 105, ...sobreviveConMudo.slice(0, 3)]) {
    const clases = porBloque.get(id);
    if (!clases) continue;
    const zc = zonaDe.get(id) ?? "?";
    console.log(`  bloque ${String(id).padStart(4)} (celda ${zc}): ${clases.join(", ")}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
