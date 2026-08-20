/**
 * CENSO — SOLO LECTURA. Cero escrituras, cero llamadas a modelo.
 *
 * Cinco preguntas, medidas contra la base:
 *  1. ¿Cuántas piezas de borde hay y cuántas son de UNA sola serie?
 *  2. ¿Las piezas `warmup` quedan fuera del sorteo de `pickTemplateForSegment`?
 *  3. ¿Cuántas series y cuántos metros tienen las piezas suyas del histórico?
 *  4. ¿Tienen DURACIÓN? (de ahí el desempate de `pickTemplateForSegment`)
 *  5. ¿Hay piezas `warmup` de bici/carrera? (o sea: ¿les afecta el cambio?)
 *
 * PostgREST corta en 1.000 filas: se pagina con `.range()`.
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_series-cal-censo.ts
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const PAGINA = 1000;

async function todas<T>(tabla: string, select: string, filtra: (q: any) => any): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await filtra(db.from(tabla as never).select(select)).range(
      desde,
      desde + PAGINA - 1,
    );
    if (error) throw new Error(`${tabla}: ${error.message}`);
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < PAGINA) break;
  }
  return out;
}

const mediana = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  return n === 0 ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
};

type Sesion = {
  id: string;
  name: string | null;
  piece_kind: string | null;
  discipline_id: number | null;
  historical_uses: number | null;
  size_band: string | null;
  level_min: number | null;
  level_max: number | null;
  total_duration_estimate_s: number | null;
};
type Seg = {
  session_id: string;
  position: number;
  custom_description: string | null;
  volume_meters: number | null;
  duration_seconds: number | null;
  segment_kind: string | null;
  swim_role: string | null;
};

async function main() {
  const disc = await todas<{ id: number; code: string }>("disciplines", "id, code", (q) => q);
  const natId = disc.find((d) => d.code === "swim" || d.code === "natacion")?.id;
  console.log("disciplinas:", disc.map((d) => `${d.id}=${d.code}`).join(" "));

  const piezas = await todas<Sesion>(
    "workout_sessions",
    "id, name, piece_kind, discipline_id, historical_uses, size_band, level_min, level_max, total_duration_estimate_s",
    (q) => q.eq("kind", "template").is("owner_user_id", null),
  );
  console.log(`\nPiezas de catálogo (template, owner null): ${piezas.length}`);

  const porKind = new Map<string, Sesion[]>();
  for (const p of piezas) {
    const k = p.piece_kind ?? "(null)";
    if (!porKind.has(k)) porKind.set(k, []);
    porKind.get(k)!.push(p);
  }
  console.log("  por piece_kind:", [...porKind].map(([k, v]) => `${k}=${v.length}`).join(" "));

  // Segmentos de TODAS las piezas.
  const ids = piezas.map((p) => p.id);
  const segs: Seg[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    segs.push(
      ...(await todas<Seg>(
        "session_segments",
        "session_id, position, custom_description, volume_meters, duration_seconds, segment_kind, swim_role",
        (q) => q.in("session_id", ids.slice(i, i + 200)),
      )),
    );
  }
  const porSesion = new Map<string, Seg[]>();
  for (const s of segs) {
    if (!porSesion.has(s.session_id)) porSesion.set(s.session_id, []);
    porSesion.get(s.session_id)!.push(s);
  }

  const ROLES_BORDE = new Set(["preparation", "activation", "cooldown", "warmup"]);
  const borde = piezas.filter((p) => ROLES_BORDE.has(p.piece_kind ?? ""));
  const bordeNat = borde.filter((p) => p.discipline_id === natId);
  console.log(`\nPiezas de BORDE (prep/activ/cooldown/warmup): ${borde.length} — de natación: ${bordeNat.length}`);

  for (const [etq, grupo] of [
    ["TODAS las de borde", borde],
    ["…solo natación", bordeNat],
  ] as const) {
    const ns = grupo.map((p) => (porSesion.get(p.id) ?? []).length);
    const una = ns.filter((n) => n <= 1).length;
    console.log(
      `  ${etq}: n=${grupo.length} | de UNA sola serie: ${una} (${((100 * una) / grupo.length).toFixed(0)}%) | mediana series=${mediana(ns)}`,
    );
  }

  console.log("\n--- Desglose por piece_kind (natación) ---");
  for (const kind of ["preparation", "activation", "cooldown", "warmup"]) {
    const g = bordeNat.filter((p) => p.piece_kind === kind);
    if (g.length === 0) {
      console.log(`  ${kind}: 0`);
      continue;
    }
    const ns = g.map((p) => (porSesion.get(p.id) ?? []).length);
    const mm = g.map((p) =>
      (porSesion.get(p.id) ?? []).reduce((a, s) => a + (s.volume_meters ?? 0), 0),
    );
    const una = ns.filter((n) => n <= 1).length;
    const dist: Record<number, number> = {};
    for (const n of ns) dist[n] = (dist[n] ?? 0) + 1;
    console.log(
      `  ${kind}: n=${g.length} | 1 serie: ${una} (${((100 * una) / g.length).toFixed(0)}%) | mediana series=${mediana(ns)} | mediana m=${mediana(mm.filter((x) => x > 0))} | reparto ${Object.entries(dist)
        .sort((a, b) => Number(a[0]) - Number(b[0]))
        .map(([k, v]) => `${k}→${v}`)
        .join(" ")}`,
    );
  }

  // ¿Qué ve pickTemplateForSegment? Filtra piece_kind ∈ {preparation, activation, cooldown}
  const visibles = bordeNat.filter((p) =>
    ["preparation", "activation", "cooldown"].includes(p.piece_kind ?? ""),
  );
  const invisibles = bordeNat.filter((p) => p.piece_kind === "warmup");
  console.log(
    `\npickTemplateForSegment (natación): VE ${visibles.length} piezas, NO VE ${invisibles.length} marcadas "warmup".`,
  );
  if (invisibles.length > 0) {
    const ns = invisibles.map((p) => (porSesion.get(p.id) ?? []).length);
    const mm = invisibles.map((p) =>
      (porSesion.get(p.id) ?? []).reduce((a, s) => a + (s.volume_meters ?? 0), 0),
    );
    console.log(
      `  Las invisibles: mediana series=${mediana(ns)} | mediana m=${mediana(mm.filter((x) => x > 0))} | usos hist. total=${invisibles.reduce((a, p) => a + (p.historical_uses ?? 0), 0)}`,
    );
    console.log("  Muestra (3):");
    for (const p of invisibles.slice(0, 3)) {
      const ss = (porSesion.get(p.id) ?? []).sort((a, b) => a.position - b.position);
      console.log(`   · ${p.name} [${ss.length} series, ${ss.reduce((a, s) => a + (s.volume_meters ?? 0), 0)} m]`);
      for (const s of ss) console.log(`       ${s.position}. ${s.custom_description}`);
    }
  }

  // 4) ¿Tienen duración? Es la razón del desempate: sin ella el `score` de la
  //    preparación empata para TODAS y ganaba la primera del Map, o sea el azar.
  console.log("\n--- ¿Tienen duración escrita? (natación) ---");
  for (const kind of ["preparation", "activation", "cooldown", "warmup"]) {
    const g = bordeNat.filter((p) => p.piece_kind === kind);
    if (g.length === 0) continue;
    const conCabecera = g.filter((p) => p.total_duration_estimate_s != null).length;
    const conSerie = g.filter((p) =>
      (porSesion.get(p.id) ?? []).some((s) => s.duration_seconds != null),
    ).length;
    const conBanda = g.filter((p) => p.size_band != null).length;
    console.log(
      `  ${kind}: cabecera ${conCabecera}/${g.length} · alguna serie ${conSerie}/${g.length} · con size_band ${conBanda}/${g.length}`,
    );
  }

  // 5) ¿Le toca esto a bici/carrera? Ojo: una pieza con `discipline_id` NULL no
  //    la puede elegir NADIE (`pickTemplateForSegment` filtra por disciplina),
  //    así que se cuenta aparte y no como "de otra disciplina".
  const warmupSinDisc = piezas.filter(
    (p) => p.piece_kind === "warmup" && p.discipline_id == null,
  );
  const warmupNoNat = piezas.filter(
    (p) => p.piece_kind === "warmup" && p.discipline_id != null && p.discipline_id !== natId,
  );
  console.log(
    `\nPiezas \`warmup\` sin disciplina (inalcanzables para cualquier sorteo): ${warmupSinDisc.length}`,
  );
  console.log(
    `
Piezas \`warmup\` que NO son de natación: ${warmupNoNat.length} — si es 0, bici y carrera NO se ven afectadas por el cambio de \`pickTemplateForSegment\`.`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
