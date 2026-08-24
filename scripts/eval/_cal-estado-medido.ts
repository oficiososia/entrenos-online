/**
 * SOLO LECTURA — el estado MEDIDO de las piezas de calentamiento en producción.
 *
 * No inventa una definición nueva de «sin medida»: mide las que hoy están vivas
 * en el código, porque no dan lo mismo y confundirlas es lo que hace que el
 * número baile entre informes.
 *
 *   (A) LA DEL AVISO EN PANTALLA — `sinNingunaMedida()` de
 *       `components/library/block-warmup-cooldown-picker.tsx:226`. Mira UNA sola
 *       columna por serie, y cuál mira la decide la DISCIPLINA DEL BLOQUE
 *       (`app/(app)/library/blocks/[blockId]/page.tsx:421,608` → `scaling.measure`):
 *       natación = `volume_meters`, bici/carrera = `duration_seconds`.
 *       Sus DOS bordes: con CERO series devuelve `false` (no avisa), y compara
 *       contra `null` — un `0` guardado NO es null, así que tampoco avisa.
 *   (B) POR DISCIPLINA DE LA PIEZA — la misma columna, pero elegida por la
 *       disciplina de la propia pieza, y CERO series cuenta como sin medida.
 *   (C) LA CANÓNICA — `medidaDePieza()` de `lib/library/estantes-de-calentamiento.ts:194`:
 *       metros O segundos O `total_duration_estimate_s`. La más generosa.
 *
 * §7 mide el HUECO SILENCIOSO: `sinNingunaMedida()` exige que TODAS las series
 * estén sin medir para avisar, pero `scaleWarmupRows()`
 * (`app/(app)/library/blocks/[blockId]/page.tsx:478`) aborta el escalado entero
 * si CUALQUIER serie viene a null o a 0. Entre las dos reglas cabe una pieza a
 * medio medir: no avisa Y no escala, y su total parcial se sirve como si fuera
 * el total.
 *
 * La población son las piezas REFERENCIADAS desde `workout_blocks`, no las que
 * tienen `piece_kind`: son conjuntos distintos y el censo de ambos se imprime.
 *
 * Todo paginado con `.range()`: PostgREST corta en 1.000 filas (db_max_rows) y
 * `.limit()` NO lo levanta ni avisa. Cada tabla se contrasta contra su
 * `{ count: "exact", head: true }` y se grita si no cuadra.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_cal-estado-medido.ts
 */
import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { medidaDePieza } from "@/lib/library/estantes-de-calentamiento";

const PAGE = 1000;
const avisos: string[] = [];

/** Paginado + contraste contra el count exacto. Si no cuadra, se dice. */
async function traerTodo<T>(
  supa: SupabaseClient<Database>,
  tabla: string,
  columnas: string,
  orden: string,
): Promise<T[]> {
  const { count, error: eCount } = await supa
    .from(tabla as never)
    .select("*", { count: "exact", head: true });
  if (eCount) throw new Error(`${tabla} (count): ${eCount.message}`);

  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supa
      .from(tabla as never)
      .select(columnas)
      .order(orden as never)
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const page = (data ?? []) as unknown as T[];
    out.push(...page);
    if (page.length < PAGE) break;
  }
  if (count != null && out.length !== count) {
    const a = `!! ${tabla}: paginado ${out.length} filas pero el count exacto dice ${count}. CIFRA NO FIABLE.`;
    avisos.push(a);
    console.log(`   ${a}`);
  } else {
    console.log(
      `   ${tabla.padEnd(20)} ${String(out.length).padStart(6)} filas  (count exacto: ${count}) OK`,
    );
  }
  return out;
}

interface Sesion {
  id: string;
  name: string;
  piece_kind: string | null;
  discipline_id: number | null;
  total_duration_estimate_s: number | null;
  owner_user_id: string | null;
}
interface Segmento {
  session_id: string;
  position: number;
  segment_kind: string;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
  swim_role: string | null;
  workout_id: number | null;
}
interface Bloque {
  id: number;
  discipline_id: number;
  zone_id: number;
  objective_id: number;
  level_id: number;
  default_warmup_session_id: string | null;
  default_cooldown_session_id: string | null;
}

const pct = (n: number, d: number) => (d === 0 ? "  —" : `${((n / d) * 100).toFixed(1)}%`);
const R = (s: string | number, n: number) => String(s).padStart(n);
const L = (s: string | number, n: number) => String(s).padEnd(n);
const linea = (n = 80) => console.log("  " + "-".repeat(n));

/** natación mide en metros; bici y carrera en segundos (warmup-doctrine.ts:732). */
type Unidad = "metros" | "segundos" | "ambas";
function unidadDe(code: string): Unidad {
  if (code === "natacion") return "metros";
  if (code === "ciclismo" || code === "carrera") return "segundos";
  return "ambas"; // multidisciplina / desconocida
}

/** El `amount` que la pantalla pinta para una serie, dada la unidad. */
function amountDe(s: Segmento, u: Unidad): number | null {
  if (u === "metros") return s.volume_meters;
  if (u === "segundos") return s.duration_seconds;
  return s.volume_meters ?? s.duration_seconds;
}

/** Suma de una columna sobre las series. `null` = ninguna serie la declara > 0. */
function suma(segs: Segmento[], campo: "volume_meters" | "duration_seconds"): number | null {
  let t = 0;
  let hay = false;
  for (const s of segs) {
    const v = s[campo];
    if (v != null && v > 0) {
      t += v;
      hay = true;
    }
  }
  return hay ? t : null;
}

/* ========================================================================== */
/* §7 — LA TAXONOMÍA DEL HUECO                                                */
/* ========================================================================== */

type Cubo =
  | "SIN_SERIES"
  | "TODAS_NULL"
  | "SANA"
  | "PARCIAL_NULL"
  | "PARCIAL_CERO"
  | "PARCIAL_AMBOS"
  | "NADA_UTIL_CON_CERO";

interface Reparto {
  cubo: Cubo;
  nNull: number;
  nCero: number;
  nPos: number;
  total: number;
  /** El escalado aborta también si alguna serie referencia un workout con structure. */
  conWorkoutId: boolean;
}

/** Cubos DISJUNTOS y EXHAUSTIVOS: la suma tiene que dar el total. */
function repartir(segs: Segmento[], u: Unidad): Reparto {
  let nNull = 0;
  let nCero = 0;
  let nPos = 0;
  for (const s of segs) {
    const a = amountDe(s, u);
    if (a == null) nNull += 1;
    else if (a === 0) nCero += 1;
    else if (a > 0) nPos += 1;
    else nCero += 1; // negativo: tampoco es utilizable
  }
  const total = segs.length;
  const conWorkoutId = segs.some((s) => s.workout_id != null);
  let cubo: Cubo;
  if (total === 0) cubo = "SIN_SERIES";
  else if (nNull === total) cubo = "TODAS_NULL";
  else if (nPos === total) cubo = "SANA";
  else if (nPos === 0) cubo = "NADA_UTIL_CON_CERO";
  else if (nNull > 0 && nCero > 0) cubo = "PARCIAL_AMBOS";
  else if (nNull > 0) cubo = "PARCIAL_NULL";
  else cubo = "PARCIAL_CERO";
  return { cubo, nNull, nCero, nPos, total, conWorkoutId };
}

/** ¿Sale hoy el aviso? Réplica exacta de `sinNingunaMedida()`. */
function avisaHoy(r: Reparto): boolean {
  return r.total > 0 && r.nNull === r.total;
}
/** ¿Escala hoy? Réplica de `scaleWarmupRows()`: aborta con cualquier null/0 o workout. */
function escalaHoy(r: Reparto): boolean {
  return r.total > 0 && r.nPos === r.total && !r.conWorkoutId;
}

const ORDEN_CUBOS: Cubo[] = [
  "SANA",
  "TODAS_NULL",
  "PARCIAL_NULL",
  "PARCIAL_CERO",
  "PARCIAL_AMBOS",
  "NADA_UTIL_CON_CERO",
  "SIN_SERIES",
];
const GLOSA: Record<Cubo, string> = {
  SANA: "todas las series medidas y > 0",
  TODAS_NULL: "todas las series a NULL",
  PARCIAL_NULL: "algunas medidas, alguna a NULL",
  PARCIAL_CERO: "algunas medidas, alguna a 0",
  PARCIAL_AMBOS: "algunas medidas, hay NULL y hay 0",
  NADA_UTIL_CON_CERO: "ninguna utilizable, pero no todas NULL",
  SIN_SERIES: "la pieza no tiene ni una serie",
};

async function main() {
  const supa = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  console.log(`\n=== 0) POBLACIÓN CRUDA (paginada, contrastada con count exacto) ===`);
  const sesiones = await traerTodo<Sesion>(
    supa,
    "workout_sessions",
    "id, name, piece_kind, discipline_id, total_duration_estimate_s, owner_user_id",
    "id",
  );
  const segmentos = await traerTodo<Segmento>(
    supa,
    "session_segments",
    "session_id, position, segment_kind, custom_description, duration_seconds, volume_meters, swim_role, workout_id",
    "session_id",
  );
  const bloques = await traerTodo<Bloque>(
    supa,
    "workout_blocks",
    "id, discipline_id, zone_id, objective_id, level_id, default_warmup_session_id, default_cooldown_session_id",
    "id",
  );
  const discs = await traerTodo<{ id: number; code: string }>(supa, "disciplines", "id, code", "id");
  const discCode = new Map(discs.map((d) => [d.id, d.code]));

  const sesionPorId = new Map(sesiones.map((s) => [s.id, s]));
  const bloquePorId = new Map(bloques.map((b) => [b.id, b]));
  const segsPorSesion = new Map<string, Segmento[]>();
  for (const s of segmentos) {
    const l = segsPorSesion.get(s.session_id);
    if (l) l.push(s);
    else segsPorSesion.set(s.session_id, [s]);
  }
  for (const l of segsPorSesion.values()) l.sort((a, b) => a.position - b.position);

  /* ====================================================================== */
  /* 1) CUÁNTAS PIEZAS DISTINTAS                                            */
  /* ====================================================================== */
  const refWarmup = new Map<string, number[]>();
  const refCooldown = new Map<string, number[]>();
  for (const b of bloques) {
    if (b.default_warmup_session_id) {
      const a = refWarmup.get(b.default_warmup_session_id) ?? [];
      a.push(b.id);
      refWarmup.set(b.default_warmup_session_id, a);
    }
    if (b.default_cooldown_session_id) {
      const a = refCooldown.get(b.default_cooldown_session_id) ?? [];
      a.push(b.id);
      refCooldown.set(b.default_cooldown_session_id, a);
    }
  }

  console.log(`\n\n======================================================================`);
  console.log(`1) CUÁNTAS PIEZAS DISTINTAS`);
  console.log(`======================================================================`);
  console.log(`\n  A) POBLACIÓN POR REFERENCIA (lo pedido: quién cuelga de un bloque)`);
  console.log(`     piezas distintas como default_warmup_session_id:   ${refWarmup.size}`);
  console.log(`     piezas distintas como default_cooldown_session_id: ${refCooldown.size}`);
  const enAmbos = [...refWarmup.keys()].filter((id) => refCooldown.has(id));
  console.log(`     piezas que sirven de LAS DOS COSAS:                ${enAmbos.length}`);
  const rotas = [...refWarmup.keys(), ...refCooldown.keys()].filter((id) => !sesionPorId.has(id));
  if (rotas.length > 0) {
    const a = `${rotas.length} referencias apuntan a una workout_sessions que NO existe.`;
    avisos.push(a);
    console.log(`     !! ${a}`);
  }

  console.log(`\n  B) POBLACIÓN POR piece_kind (el otro censo, para contrastar)`);
  const KINDS_CAL = new Set(["warmup", "preparation", "activation"]);
  const porKind = new Map<string, number>();
  for (const s of sesiones)
    porKind.set(s.piece_kind ?? "(null)", (porKind.get(s.piece_kind ?? "(null)") ?? 0) + 1);
  for (const [k, n] of [...porKind].sort((a, b) => b[1] - a[1]))
    console.log(`     piece_kind=${L(k, 14)} ${R(n, 5)}`);
  const calPorKind = sesiones.filter((s) => s.piece_kind != null && KINDS_CAL.has(s.piece_kind));
  const vuePorKind = sesiones.filter((s) => s.piece_kind === "cooldown");
  console.log(`     -> calentamiento (warmup+preparation+activation): ${calPorKind.length}`);
  console.log(`     -> vuelta a la calma (cooldown):                  ${vuePorKind.length}`);

  console.log(`\n  C) EL SOLAPE entre los dos censos (calentamiento)`);
  const idsKindCal = new Set(calPorKind.map((s) => s.id));
  const refNoKind = [...refWarmup.keys()].filter((id) => !idsKindCal.has(id));
  const kindNoRef = calPorKind.filter((s) => !refWarmup.has(s.id));
  console.log(
    `     referenciadas Y con piece_kind de calentamiento: ${[...refWarmup.keys()].filter((id) => idsKindCal.has(id)).length}`,
  );
  console.log(`     referenciadas pero SIN piece_kind de cal.:       ${refNoKind.length}`);
  for (const id of refNoKind.slice(0, 10))
    console.log(
      `        piece_kind=${sesionPorId.get(id)?.piece_kind ?? "(no existe la fila)"}  ${(sesionPorId.get(id)?.name ?? id).slice(0, 60)}`,
    );
  console.log(`     con piece_kind pero SIN colgar de ningún bloque: ${kindNoRef.length}`);

  /* ====================================================================== */
  /* FICHAS                                                                 */
  /* ====================================================================== */
  interface Ficha {
    id: string;
    nombre: string;
    disc: string;
    unidad: Unidad;
    segs: Segmento[];
    nSeries: number;
    metros: number | null;
    segundos: number | null;
    estimadaS: number | null;
    medidaB: boolean;
    medidaC: boolean;
    rep: Reparto;
    bloques: number[];
  }

  function construirFichas(ref: Map<string, number[]>): Ficha[] {
    const out: Ficha[] = [];
    for (const [id, bl] of ref) {
      const s = sesionPorId.get(id);
      if (!s) continue;
      const segs = segsPorSesion.get(id) ?? [];
      const code =
        s.discipline_id == null
          ? "multidisciplina"
          : (discCode.get(s.discipline_id) ?? `?${s.discipline_id}`);
      const u = unidadDe(code);
      const metros = suma(segs, "volume_meters");
      const segundos = suma(segs, "duration_seconds");
      const medidaB =
        segs.length === 0
          ? false
          : u === "metros"
            ? metros != null
            : u === "segundos"
              ? segundos != null
              : metros != null || segundos != null;
      out.push({
        id,
        nombre: s.name,
        disc: code,
        unidad: u,
        segs,
        nSeries: segs.length,
        metros,
        segundos,
        estimadaS: s.total_duration_estimate_s,
        medidaB,
        medidaC: medidaDePieza({
          metros,
          segundos,
          duracionEstimadaS: s.total_duration_estimate_s,
        }).hayMedida,
        rep: repartir(segs, u),
        bloques: bl,
      });
    }
    return out;
  }

  const fichas = construirFichas(refWarmup);
  const fichasVuelta = construirFichas(refCooldown);

  /* ====================================================================== */
  /* 2) MEDIDA / SIN MEDIDA                                                 */
  /* ====================================================================== */
  console.log(`\n\n======================================================================`);
  console.log(`2) ¿TIENEN MEDIDA? — las ${fichas.length} piezas de calentamiento referenciadas`);
  console.log(`======================================================================`);
  console.log(`\n  Definición (B): la columna que le toca a SU disciplina; 0 series = sin medida.`);
  console.log(
    `  ${L("disciplina", 16)}${R("piezas", 7)}${R("unidad", 10)}${R("CON medida", 12)}${R("SIN medida", 12)}${R("% sin", 8)}`,
  );
  linea();
  const discsPresentes = [...new Set(fichas.map((f) => f.disc))].sort();
  for (const d of discsPresentes) {
    const g = fichas.filter((f) => f.disc === d);
    const con = g.filter((f) => f.medidaB).length;
    console.log(
      `  ${L(d, 16)}${R(g.length, 7)}${R(g[0]!.unidad, 10)}${R(con, 12)}${R(g.length - con, 12)}${R(pct(g.length - con, g.length), 8)}`,
    );
  }
  linea();
  const conB = fichas.filter((f) => f.medidaB).length;
  console.log(
    `  ${L("TOTAL", 16)}${R(fichas.length, 7)}${R("", 10)}${R(conB, 12)}${R(fichas.length - conB, 12)}${R(pct(fichas.length - conB, fichas.length), 8)}`,
  );

  console.log(`\n  Definición (C), la canónica de medidaDePieza() (+ total_duration_estimate_s):`);
  console.log(
    `  ${L("disciplina", 16)}${R("piezas", 7)}${R("CON medida", 12)}${R("SIN medida", 12)}${R("% sin", 8)}`,
  );
  linea();
  for (const d of discsPresentes) {
    const g = fichas.filter((f) => f.disc === d);
    const con = g.filter((f) => f.medidaC).length;
    console.log(
      `  ${L(d, 16)}${R(g.length, 7)}${R(con, 12)}${R(g.length - con, 12)}${R(pct(g.length - con, g.length), 8)}`,
    );
  }
  linea();
  const conC = fichas.filter((f) => f.medidaC).length;
  console.log(
    `  ${L("TOTAL", 16)}${R(fichas.length, 7)}${R(conC, 12)}${R(fichas.length - conC, 12)}${R(pct(fichas.length - conC, fichas.length), 8)}`,
  );

  console.log(`\n  De dónde sale la medida:`);
  console.log(`     con metros en alguna serie:          ${fichas.filter((f) => f.metros != null).length}`);
  console.log(`     con segundos en alguna serie:        ${fichas.filter((f) => f.segundos != null).length}`);
  console.log(`     con total_duration_estimate_s > 0:   ${fichas.filter((f) => (f.estimadaS ?? 0) > 0).length}`);
  console.log(`     con CERO series:                     ${fichas.filter((f) => f.nSeries === 0).length}`);
  console.log(`     sin ninguna de las tres:             ${fichas.filter((f) => !f.medidaC).length}`);

  const sinB = fichas.filter((f) => !f.medidaB);
  if (sinB.length > 0) {
    console.log(`\n  Las SIN MEDIDA (B), una a una:`);
    for (const f of sinB)
      console.log(
        `     [${L(f.disc, 14)}] ${R(f.nSeries, 2)} ser · ${R(f.bloques.length, 4)} bloq · ${f.nombre.slice(0, 62)}`,
      );
  }

  /* ====================================================================== */
  /* 3) HISTOGRAMA DE SERIES                                                */
  /* ====================================================================== */
  console.log(`\n\n======================================================================`);
  console.log(`3) ¿UNA SERIE O VARIAS? — histograma sobre las ${fichas.length} piezas referenciadas`);
  console.log(`======================================================================`);
  const hist = new Map<number, number>();
  for (const f of fichas) hist.set(f.nSeries, (hist.get(f.nSeries) ?? 0) + 1);
  console.log(`  ${L("nº series", 12)}${R("piezas", 8)}${R("%", 8)}${R("bloques", 10)}`);
  linea();
  for (const [k, n] of [...hist].sort((a, b) => a[0] - b[0])) {
    const bl = fichas.filter((f) => f.nSeries === k).reduce((a, f) => a + f.bloques.length, 0);
    console.log(`  ${L(k, 12)}${R(n, 8)}${R(pct(n, fichas.length), 8)}${R(bl, 10)}`);
  }
  linea();
  const una = fichas.filter((f) => f.nSeries === 1);
  const varias = fichas.filter((f) => f.nSeries >= 2);
  const cero = fichas.filter((f) => f.nSeries === 0);
  console.log(`  0 series:  ${R(cero.length, 4)}  (${pct(cero.length, fichas.length)})`);
  console.log(
    `  1 serie:   ${R(una.length, 4)}  (${pct(una.length, fichas.length)})  -> sirven a ${una.reduce((a, f) => a + f.bloques.length, 0)} bloques`,
  );
  console.log(
    `  2+ series: ${R(varias.length, 4)}  (${pct(varias.length, fichas.length)})  -> sirven a ${varias.reduce((a, f) => a + f.bloques.length, 0)} bloques`,
  );

  console.log(`\n  Por disciplina:`);
  console.log(
    `  ${L("disciplina", 16)}${R("piezas", 7)}${R("0 ser", 7)}${R("1 ser", 7)}${R("2+ ser", 8)}${R("% 2+", 8)}${R("máx", 6)}`,
  );
  linea();
  for (const d of discsPresentes) {
    const g = fichas.filter((f) => f.disc === d);
    const v = g.filter((f) => f.nSeries >= 2).length;
    console.log(
      `  ${L(d, 16)}${R(g.length, 7)}${R(g.filter((f) => f.nSeries === 0).length, 7)}${R(g.filter((f) => f.nSeries === 1).length, 7)}${R(v, 8)}${R(pct(v, g.length), 8)}${R(Math.max(...g.map((f) => f.nSeries)), 6)}`,
    );
  }

  console.log(`\n  Contraste — las ${calPorKind.length} piezas con piece_kind de calentamiento:`);
  const hist2 = new Map<number, number>();
  for (const s of calPorKind) {
    const n = (segsPorSesion.get(s.id) ?? []).length;
    hist2.set(n, (hist2.get(n) ?? 0) + 1);
  }
  console.log(
    `     ${[...hist2].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${k}s:${n}`).join("  ")}`,
  );
  const varias2 = calPorKind.filter((s) => (segsPorSesion.get(s.id) ?? []).length >= 2).length;
  console.log(`     2+ series: ${varias2} de ${calPorKind.length} (${pct(varias2, calPorKind.length)})`);

  /* ====================================================================== */
  /* 4) swim_role                                                           */
  /* ====================================================================== */
  console.log(`\n\n======================================================================`);
  console.log(`4) swim_role — las ${varias.length} piezas referenciadas con 2+ series`);
  console.log(`======================================================================`);
  const segsVarias = varias.flatMap((f) => f.segs);
  const conRol = segsVarias.filter((s) => s.swim_role != null).length;
  console.log(`  segmentos en esas piezas: ${segsVarias.length}`);
  console.log(`     con swim_role poblado: ${conRol}  (${pct(conRol, segsVarias.length)})`);
  console.log(
    `     con swim_role NULL:    ${segsVarias.length - conRol}  (${pct(segsVarias.length - conRol, segsVarias.length)})`,
  );

  console.log(`\n  Reparto de swim_role (esos ${segsVarias.length} segmentos):`);
  const rolCount = new Map<string, number>();
  for (const s of segsVarias)
    rolCount.set(s.swim_role ?? "(null)", (rolCount.get(s.swim_role ?? "(null)") ?? 0) + 1);
  for (const [k, n] of [...rolCount].sort((a, b) => b[1] - a[1]))
    console.log(`     ${L(k, 12)}${R(n, 6)}${R(pct(n, segsVarias.length), 9)}`);

  console.log(`\n  Piezas de 2+ series según cuánto rol llevan:`);
  const todasConRol = varias.filter((f) => f.segs.every((s) => s.swim_role != null)).length;
  const ningunaConRol = varias.filter((f) => f.segs.every((s) => s.swim_role == null)).length;
  console.log(`     TODAS sus series con rol: ${todasConRol}  (${pct(todasConRol, varias.length)})`);
  console.log(`     NINGUNA con rol:          ${ningunaConRol}  (${pct(ningunaConRol, varias.length)})`);
  console.log(`     mezcladas:                ${varias.length - todasConRol - ningunaConRol}`);

  console.log(`\n  Secuencias de rol más frecuentes (en orden de position):`);
  const seqs = new Map<string, number>();
  for (const f of varias) {
    const k = f.segs.map((s) => s.swim_role ?? "-").join(",");
    seqs.set(k, (seqs.get(k) ?? 0) + 1);
  }
  console.log(`  ${L("secuencia", 46)}${R("piezas", 8)}${R("bloques", 9)}`);
  linea();
  for (const [k, n] of [...seqs].sort((a, b) => b[1] - a[1])) {
    const bl = varias
      .filter((f) => f.segs.map((s) => s.swim_role ?? "-").join(",") === k)
      .reduce((a, f) => a + f.bloques.length, 0);
    console.log(`  ${L(k.slice(0, 44), 46)}${R(n, 8)}${R(bl, 9)}`);
  }

  console.log(`\n  Contraste — swim_role en TODA session_segments (${segmentos.length} filas):`);
  const rolGlobal = new Map<string, number>();
  for (const s of segmentos)
    rolGlobal.set(s.swim_role ?? "(null)", (rolGlobal.get(s.swim_role ?? "(null)") ?? 0) + 1);
  for (const [k, n] of [...rolGlobal].sort((a, b) => b[1] - a[1]))
    console.log(`     ${L(k, 12)}${R(n, 6)}${R(pct(n, segmentos.length), 9)}`);

  /* ====================================================================== */
  /* 5) BLOQUES                                                             */
  /* ====================================================================== */
  console.log(`\n\n======================================================================`);
  console.log(`5) LOS BLOQUES — cuántos llevan calentamiento y cómo se concentra`);
  console.log(`======================================================================`);
  const conWarmup = bloques.filter((b) => b.default_warmup_session_id != null);
  const conCooldown = bloques.filter((b) => b.default_cooldown_session_id != null);
  console.log(`  workout_blocks totales:                  ${bloques.length}`);
  console.log(
    `  con default_warmup_session_id NO NULL:   ${conWarmup.length}  (${pct(conWarmup.length, bloques.length)})`,
  );
  console.log(
    `  con default_warmup_session_id NULL:      ${bloques.length - conWarmup.length}  (${pct(bloques.length - conWarmup.length, bloques.length)})`,
  );
  console.log(
    `  con default_cooldown_session_id NO NULL: ${conCooldown.length}  (${pct(conCooldown.length, bloques.length)})`,
  );
  console.log(
    `  con default_cooldown_session_id NULL:    ${bloques.length - conCooldown.length}  (${pct(bloques.length - conCooldown.length, bloques.length)})`,
  );

  console.log(`\n  Por disciplina del BLOQUE:`);
  console.log(`  ${L("disciplina", 16)}${R("bloques", 9)}${R("c/warmup", 10)}${R("%", 8)}${R("piezas dist.", 14)}`);
  linea();
  const discBloques = [
    ...new Set(bloques.map((b) => discCode.get(b.discipline_id) ?? `?${b.discipline_id}`)),
  ].sort();
  for (const d of discBloques) {
    const g = bloques.filter((b) => (discCode.get(b.discipline_id) ?? `?${b.discipline_id}`) === d);
    const cw = g.filter((b) => b.default_warmup_session_id != null);
    console.log(
      `  ${L(d, 16)}${R(g.length, 9)}${R(cw.length, 10)}${R(pct(cw.length, g.length), 8)}${R(new Set(cw.map((b) => b.default_warmup_session_id!)).size, 14)}`,
    );
  }

  console.log(`\n  CONCENTRACIÓN — cuántos bloques sirve cada pieza de calentamiento:`);
  const orden = [...fichas].sort((a, b) => b.bloques.length - a.bloques.length);
  console.log(`     media bloques por pieza: ${(conWarmup.length / Math.max(1, refWarmup.size)).toFixed(1)}`);
  console.log(
    `     la MÁS reutilizada sirve a: ${orden[0]?.bloques.length ?? 0} bloques  (${pct(orden[0]?.bloques.length ?? 0, conWarmup.length)} de los que llevan calentamiento)`,
  );
  const top10 = orden.slice(0, 10).reduce((a, f) => a + f.bloques.length, 0);
  console.log(`     las 10 más reutilizadas suman: ${top10} bloques  (${pct(top10, conWarmup.length)})`);
  console.log(`     piezas que sirven a UN SOLO bloque: ${fichas.filter((f) => f.bloques.length === 1).length}`);
  console.log(`\n  ${L("bloques", 9)}${L("disc", 15)}${L("ser", 5)}${L("medida", 8)}nombre`);
  linea();
  for (const f of orden.slice(0, 20))
    console.log(
      `  ${L(f.bloques.length, 9)}${L(f.disc, 15)}${L(f.nSeries, 5)}${L(f.medidaB ? "sí" : "NO", 8)}${f.nombre.slice(0, 52)}`,
    );

  /* ====================================================================== */
  /* 6) EL CRUCE                                                            */
  /* ====================================================================== */
  console.log(`\n\n======================================================================`);
  console.log(`6) EL CRUCE — bloques donde HOY sale el aviso «no tiene ninguna medida»`);
  console.log(`======================================================================`);

  let avisoA = 0;
  let ceroSeriesMudas = 0;
  const porDiscBloqueA = new Map<string, { total: number; aviso: number }>();
  const piezasQueDisparan = new Map<string, number>();
  for (const b of conWarmup) {
    const dcode = discCode.get(b.discipline_id) ?? `?${b.discipline_id}`;
    const acc = porDiscBloqueA.get(dcode) ?? { total: 0, aviso: 0 };
    acc.total += 1;
    const segs = segsPorSesion.get(b.default_warmup_session_id!) ?? [];
    const r = repartir(segs, unidadDe(dcode));
    if (r.total === 0) ceroSeriesMudas += 1;
    else if (avisaHoy(r)) {
      avisoA += 1;
      acc.aviso += 1;
      piezasQueDisparan.set(
        b.default_warmup_session_id!,
        (piezasQueDisparan.get(b.default_warmup_session_id!) ?? 0) + 1,
      );
    }
    porDiscBloqueA.set(dcode, acc);
  }

  console.log(`\n  (A) LA CIFRA DEL AVISO REAL — regla de block-warmup-cooldown-picker.tsx:226,`);
  console.log(`      con la unidad que fija la disciplina del BLOQUE:`);
  console.log(`      bloques con calentamiento:          ${conWarmup.length}`);
  console.log(
    `      -> CON el aviso en pantalla:        ${avisoA}   (${pct(avisoA, conWarmup.length)} de los que llevan calentamiento; ${pct(avisoA, bloques.length)} de todos)`,
  );
  console.log(`      -> piezas distintas que lo disparan: ${piezasQueDisparan.size}`);
  console.log(
    `      -> bloques con pieza de CERO series: ${ceroSeriesMudas}   (el aviso NO sale: sinNingunaMedida() da false con 0 series)`,
  );
  console.log(`\n      ${L("disciplina del bloque", 22)}${R("c/warmup", 10)}${R("con aviso", 11)}${R("%", 8)}`);
  linea();
  for (const [d, v] of [...porDiscBloqueA].sort((a, b) => b[1].aviso - a[1].aviso))
    console.log(`      ${L(d, 22)}${R(v.total, 10)}${R(v.aviso, 11)}${R(pct(v.aviso, v.total), 8)}`);

  const avisoB = fichas.filter((f) => !f.medidaB).reduce((a, f) => a + f.bloques.length, 0);
  const avisoC = fichas.filter((f) => !f.medidaC).reduce((a, f) => a + f.bloques.length, 0);
  console.log(`\n  (B) por disciplina de la PIEZA (0 series = sin medida):`);
  console.log(
    `      bloques apuntando a pieza sin medida: ${avisoB}   (${pct(avisoB, conWarmup.length)} de los que llevan calentamiento)`,
  );
  console.log(`\n  (C) definición canónica medidaDePieza() (+ estimada):`);
  console.log(
    `      bloques apuntando a pieza sin medida: ${avisoC}   (${pct(avisoC, conWarmup.length)} de los que llevan calentamiento)`,
  );

  if (piezasQueDisparan.size > 0) {
    console.log(`\n  Las piezas que disparan el aviso (A), y a cuántos bloques afectan:`);
    console.log(`  ${L("bloques", 9)}${L("disc pieza", 15)}${L("ser", 5)}nombre`);
    linea();
    for (const [id, n] of [...piezasQueDisparan].sort((a, b) => b[1] - a[1])) {
      const f = fichas.find((x) => x.id === id);
      console.log(`  ${L(n, 9)}${L(f?.disc ?? "?", 15)}${L(f?.nSeries ?? "?", 5)}${(f?.nombre ?? id).slice(0, 52)}`);
    }
  }

  const cruzadas = fichas.filter((f) => {
    const codes = new Set(f.bloques.map((id) => discCode.get(bloquePorId.get(id)!.discipline_id)));
    return codes.size > 1 || (f.disc !== "multidisciplina" && !codes.has(f.disc));
  });
  console.log(
    `\n  Piezas colgadas de bloques de MÁS DE UNA disciplina (o de otra distinta a la suya): ${cruzadas.length}`,
  );
  for (const f of cruzadas.slice(0, 12)) {
    const codes = [...new Set(f.bloques.map((id) => discCode.get(bloquePorId.get(id)!.discipline_id)))];
    console.log(`     pieza[${f.disc}] -> bloques[${codes.join(", ")}]  ${f.nombre.slice(0, 46)}`);
  }

  /* ====================================================================== */
  /* 7) EL HUECO SILENCIOSO                                                 */
  /* ====================================================================== */
  console.log(`\n\n======================================================================`);
  console.log(`7) EL HUECO SILENCIOSO — avisa vs escala`);
  console.log(`======================================================================`);
  console.log(`  sinNingunaMedida() avisa solo si TODAS las series están a NULL.`);
  console.log(`  scaleWarmupRows() aborta si CUALQUIER serie viene a NULL, a 0, o trae workout_id.`);
  console.log(`  Entre las dos reglas cabe la pieza a medio medir: NO avisa y NO escala.\n`);

  function tabla7(pop: Ficha[], titulo: string, escalaAplica: boolean) {
    console.log(`\n  --- ${titulo} (n=${pop.length}, unidad por disciplina de la PIEZA) ---`);
    console.log(
      `  ${L("cubo", 21)}${R("piezas", 7)}${R("%", 8)}${R("bloques", 9)}  ${L("avisa", 7)}${L("escala", 7)}glosa`,
    );
    linea(96);
    let sumPiezas = 0;
    let sumBloques = 0;
    for (const c of ORDEN_CUBOS) {
      const g = pop.filter((f) => f.rep.cubo === c);
      if (g.length === 0) continue;
      const bl = g.reduce((a, f) => a + f.bloques.length, 0);
      sumPiezas += g.length;
      sumBloques += bl;
      const av = avisaHoy(g[0]!.rep) ? "SÍ" : "no";
      const es = !escalaAplica ? "n/a" : escalaHoy(g[0]!.rep) ? "sí" : "NO";
      console.log(
        `  ${L(c, 21)}${R(g.length, 7)}${R(pct(g.length, pop.length), 8)}${R(bl, 9)}  ${L(av, 7)}${L(es, 7)}${GLOSA[c]}`,
      );
    }
    linea(96);
    const totalBloques = pop.reduce((a, f) => a + f.bloques.length, 0);
    console.log(`  ${L("TOTAL", 21)}${R(sumPiezas, 7)}${R("", 8)}${R(sumBloques, 9)}`);
    if (sumPiezas !== pop.length || sumBloques !== totalBloques) {
      const a = `${titulo}: los cubos suman ${sumPiezas}/${sumBloques} y el total es ${pop.length}/${totalBloques}. NO CUADRA.`;
      avisos.push(a);
      console.log(`  !! ${a}`);
    } else {
      console.log(`  (cuadra: los cubos son disjuntos y exhaustivos)`);
    }

    // Las cuatro cifras que se pidieron, con el solape nombrado.
    const a_ = pop.filter((f) => f.rep.cubo === "TODAS_NULL");
    const b_ = pop.filter((f) => f.rep.nPos > 0 && f.rep.nNull > 0);
    const c_ = pop.filter((f) => f.rep.nCero > 0);
    const d_ = pop.filter((f) => f.rep.cubo === "SANA");
    const bc = pop.filter((f) => f.rep.nPos > 0 && f.rep.nNull > 0 && f.rep.nCero > 0);
    const blq = (g: Ficha[]) => g.reduce((a, f) => a + f.bloques.length, 0);
    console.log(`\n  Las cuatro cifras pedidas (NO disjuntas: b y c se solapan):`);
    console.log(`     (a) todas las series a NULL — HOY SÍ AVISA:       ${R(a_.length, 4)} piezas · ${R(blq(a_), 5)} bloques`);
    console.log(`     (b) medida PARCIAL (>=1 medida y >=1 NULL):       ${R(b_.length, 4)} piezas · ${R(blq(b_), 5)} bloques   <- NO avisa${escalaAplica ? " y NO escala" : ""}`);
    console.log(`     (c) alguna serie a 0 exacto (no null):            ${R(c_.length, 4)} piezas · ${R(blq(c_), 5)} bloques   <- NO avisa`);
    console.log(`     (d) todas medidas y > 0 — sanas:                  ${R(d_.length, 4)} piezas · ${R(blq(d_), 5)} bloques`);
    console.log(`     solape (b)∩(c) = cubo PARCIAL_AMBOS:              ${R(bc.length, 4)} piezas · ${R(blq(bc), 5)} bloques`);
    console.log(`     (a)+(b)+(c)-solape+(d) = ${a_.length + b_.length + c_.length - bc.length + d_.length}  ·  faltan por cubrir: SIN_SERIES y NADA_UTIL_CON_CERO`);

    // Cuánto número está mal SIN que nadie avise.
    const mudas = pop.filter((f) => !avisaHoy(f.rep) && !(f.rep.cubo === "SANA"));
    console.log(
      `\n     ==> PIEZAS CON EL NÚMERO MAL Y SIN AVISO: ${mudas.length} piezas · ${blq(mudas)} bloques  (${pct(blq(mudas), totalBloques)} de los bloques de esta población)`,
    );
    const conAviso = pop.filter((f) => avisaHoy(f.rep));
    console.log(
      `     ==> con aviso:                            ${conAviso.length} piezas · ${blq(conAviso)} bloques  (${pct(blq(conAviso), totalBloques)})`,
    );

    // Desglose por disciplina
    console.log(`\n     Por disciplina de la pieza:`);
    console.log(
      `     ${L("disciplina", 16)}${R("piezas", 7)}${R("sanas", 7)}${R("avisan", 8)}${R("mudas", 7)}${R("bloq.mudos", 12)}`,
    );
    linea(70);
    for (const d of [...new Set(pop.map((f) => f.disc))].sort()) {
      const g = pop.filter((f) => f.disc === d);
      const m = g.filter((f) => !avisaHoy(f.rep) && f.rep.cubo !== "SANA");
      console.log(
        `     ${L(d, 16)}${R(g.length, 7)}${R(g.filter((f) => f.rep.cubo === "SANA").length, 7)}${R(g.filter((f) => avisaHoy(f.rep)).length, 8)}${R(m.length, 7)}${R(blq(m), 12)}`,
      );
    }

    // El otro aborto del escalado, que tampoco avisa.
    if (escalaAplica) {
      const conWid = pop.filter((f) => f.rep.conWorkoutId);
      const sanasConWid = conWid.filter((f) => f.rep.cubo === "SANA");
      console.log(
        `\n     Aborto extra del escalado (alguna serie con workout_id): ${conWid.length} piezas · ${blq(conWid)} bloques`,
      );
      console.log(
        `        de ellas SANAS de medida (medidas pero igualmente sin escalar): ${sanasConWid.length} piezas · ${blq(sanasConWid)} bloques`,
      );
      const escalan = pop.filter((f) => escalaHoy(f.rep));
      console.log(
        `\n     ==> PIEZAS QUE HOY SÍ ESCALAN: ${escalan.length} de ${pop.length} · ${blq(escalan)} de ${totalBloques} bloques (${pct(blq(escalan), totalBloques)})`,
      );
    }

    // El detalle de las parciales, que es el número que más importa.
    const detalle = pop.filter((f) => f.rep.nPos > 0 && (f.rep.nNull > 0 || f.rep.nCero > 0));
    if (detalle.length > 0) {
      console.log(`\n     Las PARCIALES, una a una (medidas / null / cero):`);
      console.log(`     ${L("bloq", 6)}${L("disc", 14)}${L("ser", 5)}${L("pos", 5)}${L("null", 6)}${L("cero", 6)}nombre`);
      linea(84);
      for (const f of detalle.sort((a, b) => b.bloques.length - a.bloques.length))
        console.log(
          `     ${L(f.bloques.length, 6)}${L(f.disc, 14)}${L(f.rep.total, 5)}${L(f.rep.nPos, 5)}${L(f.rep.nNull, 6)}${L(f.rep.nCero, 6)}${f.nombre.slice(0, 46)}`,
        );
    }
  }

  tabla7(fichas, "CALENTAMIENTO", true);
  tabla7(fichasVuelta, "VUELTA A LA CALMA (no se escala: el eje de tamaño está apagado)", false);

  // La misma taxonomía con la unidad del BLOQUE — que es la que decide en pantalla.
  console.log(`\n\n  --- CONTRASTE: la misma taxonomía pero por bloque (unidad = disciplina del BLOQUE) ---`);
  const cuboPorBloque = new Map<Cubo, number>();
  for (const b of conWarmup) {
    const dcode = discCode.get(b.discipline_id) ?? `?${b.discipline_id}`;
    const r = repartir(segsPorSesion.get(b.default_warmup_session_id!) ?? [], unidadDe(dcode));
    cuboPorBloque.set(r.cubo, (cuboPorBloque.get(r.cubo) ?? 0) + 1);
  }
  console.log(`  ${L("cubo", 21)}${R("bloques", 9)}${R("%", 8)}  ${L("avisa", 7)}${L("escala", 7)}`);
  linea(60);
  let sumB = 0;
  for (const c of ORDEN_CUBOS) {
    const n = cuboPorBloque.get(c) ?? 0;
    if (n === 0) continue;
    sumB += n;
    const modelo = fichas.find((f) => f.rep.cubo === c)?.rep ?? { total: c === "SIN_SERIES" ? 0 : 1, nNull: c === "TODAS_NULL" ? 1 : 0, nCero: 0, nPos: c === "SANA" ? 1 : 0, cubo: c, conWorkoutId: false };
    console.log(
      `  ${L(c, 21)}${R(n, 9)}${R(pct(n, conWarmup.length), 8)}  ${L(avisaHoy(modelo as Reparto) ? "SÍ" : "no", 7)}${L(escalaHoy(modelo as Reparto) ? "sí" : "NO", 7)}`,
    );
  }
  linea(60);
  console.log(`  ${L("TOTAL", 21)}${R(sumB, 9)}   (bloques con calentamiento: ${conWarmup.length})`);
  if (sumB !== conWarmup.length) {
    const a = `contraste por bloque: los cubos suman ${sumB} y los bloques con calentamiento son ${conWarmup.length}. NO CUADRA.`;
    avisos.push(a);
    console.log(`  !! ${a}`);
  }
  const bloquesMudos = conWarmup.filter((b) => {
    const dcode = discCode.get(b.discipline_id) ?? `?${b.discipline_id}`;
    const r = repartir(segsPorSesion.get(b.default_warmup_session_id!) ?? [], unidadDe(dcode));
    return !avisaHoy(r) && r.cubo !== "SANA";
  }).length;
  console.log(
    `\n  ==> FICHAS DE BLOQUE CON EL NÚMERO MAL Y SIN AVISO: ${bloquesMudos} de ${conWarmup.length} (${pct(bloquesMudos, conWarmup.length)})`,
  );
  console.log(`  ==> FICHAS DE BLOQUE CON AVISO:                     ${avisoA} de ${conWarmup.length} (${pct(avisoA, conWarmup.length)})`);

  /* ====================================================================== */
  /* 8) EL CATÁLOGO ENTERO — el que él ve en /library/piezas                */
  /* ====================================================================== */
  console.log(`\n\n======================================================================`);
  console.log(`8) EL CATÁLOGO ENTERO (población por piece_kind, colgada o no)`);
  console.log(`======================================================================`);
  console.log(`  Es la población de la que salen los «20 de sus 190» del comentario de`);
  console.log(`  block-warmup-cooldown-picker.tsx:222 y los «13» de estantes-de-calentamiento.\n`);

  function censoCatalogo(pop: Sesion[], titulo: string) {
    interface FichaCat {
      s: Sesion;
      disc: string;
      u: Unidad;
      segs: Segmento[];
      rep: Reparto;
      medidaC: boolean;
      colgada: boolean;
    }
    const fs: FichaCat[] = pop.map((s) => {
      const segs = segsPorSesion.get(s.id) ?? [];
      const disc =
        s.discipline_id == null
          ? "multidisciplina"
          : (discCode.get(s.discipline_id) ?? `?${s.discipline_id}`);
      const u = unidadDe(disc);
      return {
        s,
        disc,
        u,
        segs,
        rep: repartir(segs, u),
        medidaC: medidaDePieza({
          metros: suma(segs, "volume_meters"),
          segundos: suma(segs, "duration_seconds"),
          duracionEstimadaS: s.total_duration_estimate_s,
        }).hayMedida,
        colgada: refWarmup.has(s.id) || refCooldown.has(s.id),
      };
    });
    console.log(`  --- ${titulo} (n=${fs.length}) ---`);
    console.log(`  ${L("cubo", 21)}${R("piezas", 7)}${R("%", 8)}${R("colgadas", 10)}  ${L("avisa", 7)}glosa`);
    linea(84);
    let sum = 0;
    for (const c of ORDEN_CUBOS) {
      const g = fs.filter((f) => f.rep.cubo === c);
      if (g.length === 0) continue;
      sum += g.length;
      console.log(
        `  ${L(c, 21)}${R(g.length, 7)}${R(pct(g.length, fs.length), 8)}${R(g.filter((x) => x.colgada).length, 10)}  ${L(avisaHoy(g[0]!.rep) ? "SÍ" : "no", 7)}${GLOSA[c]}`,
      );
    }
    linea(84);
    console.log(`  ${L("TOTAL", 21)}${R(sum, 7)}`);
    if (sum !== fs.length) {
      const a = `${titulo}: cubos suman ${sum} y el total es ${fs.length}. NO CUADRA.`;
      avisos.push(a);
      console.log(`  !! ${a}`);
    }
    const sinMedidaB = fs.filter((f) => f.rep.cubo === "TODAS_NULL" || f.rep.cubo === "SIN_SERIES" || f.rep.cubo === "NADA_UTIL_CON_CERO");
    const sinMedidaC = fs.filter((f) => !f.medidaC);
    console.log(
      `\n  sin medida (B: columna de su disciplina, 0 series cuenta): ${sinMedidaB.length} de ${fs.length}  (${pct(sinMedidaB.length, fs.length)})`,
    );
    console.log(
      `  sin medida (C: medidaDePieza canónica, + estimada):        ${sinMedidaC.length} de ${fs.length}  (${pct(sinMedidaC.length, fs.length)})`,
    );
    console.log(`  de esas sin medida (C), colgadas de algún bloque:          ${sinMedidaC.filter((f) => f.colgada).length}`);
    console.log(`\n  ${L("disciplina", 16)}${R("piezas", 7)}${R("sanas", 7)}${R("avisan", 8)}${R("mudas", 7)}${R("colgadas", 10)}`);
    linea(60);
    for (const d of [...new Set(fs.map((f) => f.disc))].sort()) {
      const g = fs.filter((f) => f.disc === d);
      console.log(
        `  ${L(d, 16)}${R(g.length, 7)}${R(g.filter((f) => f.rep.cubo === "SANA").length, 7)}${R(g.filter((f) => avisaHoy(f.rep)).length, 8)}${R(g.filter((f) => !avisaHoy(f.rep) && f.rep.cubo !== "SANA").length, 7)}${R(g.filter((f) => f.colgada).length, 10)}`,
      );
    }
    const parciales = fs.filter((f) => f.rep.nPos > 0 && (f.rep.nNull > 0 || f.rep.nCero > 0));
    console.log(`\n  PARCIALES (no avisan y no escalan): ${parciales.length}`);
    for (const f of parciales.slice(0, 25))
      console.log(
        `     ${L(f.disc, 14)}${L(f.rep.total, 4)}ser ${L(f.rep.nPos, 3)}pos ${L(f.rep.nNull, 3)}null ${L(f.rep.nCero, 3)}cero  ${f.colgada ? "COLGADA " : "        "}${f.s.name.slice(0, 44)}`,
      );
    console.log();
  }

  censoCatalogo(calPorKind, "CALENTAMIENTO por piece_kind");
  censoCatalogo(vuePorKind, "VUELTA A LA CALMA por piece_kind");

  /* ====================================================================== */
  console.log(`\n======================================================================`);
  console.log(`AVISOS (cifras NO fiables)`);
  console.log(`======================================================================`);
  if (avisos.length === 0) console.log(`  ninguno: todas las tablas cuadraron con su count exacto.`);
  else for (const a of avisos) console.log(`  !! ${a}`);
  console.log();
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
