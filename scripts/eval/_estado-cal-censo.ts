/**
 * SOLO LECTURA — censo del catálogo de calentamientos y vueltas a la calma.
 *
 * Contesta: cuántas piezas hay, cuántas SERIES tiene cada una, qué volumen,
 * de dónde salió cada una y si su nombre dice algo o es la coordenada otra vez.
 *
 * Se pagina TODO con .range(): PostgREST corta en 1.000 filas (db_max_rows) y
 * `.limit(20000)` no lo levanta — devuelve las mil primeras sin avisar.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_estado-cal-censo.ts
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readPieceProvenance } from "@/lib/library/piece-provenance";
import { esNotacionCruda, esNombreAutogenerado } from "@/lib/library/nombre-de-celda";

const PAGE = 1000;

async function traerTodo<T>(
  supa: SupabaseClient<Database>,
  tabla: string,
  columnas: string,
  orden: string,
): Promise<T[]> {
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
  return out;
}

interface Sesion {
  id: string;
  name: string;
  kind: string;
  piece_kind: string | null;
  notes: string | null;
  discipline_id: number | null;
  owner_user_id: string | null;
  total_duration_estimate_s: number | null;
  historical_uses: number | null;
  size_band: string | null;
  level_min: number | null;
  level_max: number | null;
  created_at: string;
}
interface Segmento {
  id: string;
  session_id: string;
  position: number;
  segment_kind: string;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
  workout_id: number | null;
  swim_role: string | null;
}
interface Disciplina {
  id: number;
  code: string;
  name: string;
}
interface Bloque {
  id: number;
  default_warmup_session_id: string | null;
  default_cooldown_session_id: string | null;
}

/** Distribución completa: cuántas piezas con 1 serie, con 2, con 3… */
function distribucion(valores: number[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const v of valores) m.set(v, (m.get(v) ?? 0) + 1);
  return new Map([...m].sort((a, b) => a[0] - b[0]));
}
function mediana(v: number[]): number {
  if (v.length === 0) return 0;
  const s = [...v].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

async function main() {
  const supa = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const sesiones = await traerTodo<Sesion>(
    supa,
    "workout_sessions",
    "id, name, kind, piece_kind, notes, discipline_id, owner_user_id, total_duration_estimate_s, historical_uses, size_band, level_min, level_max, created_at",
    "id",
  );
  const segmentos = await traerTodo<Segmento>(
    supa,
    "session_segments",
    "id, session_id, position, segment_kind, custom_description, duration_seconds, volume_meters, workout_id, swim_role",
    "id",
  );
  const discs = await traerTodo<Disciplina>(supa, "disciplines", "id, code, name", "id");
  const bloques = await traerTodo<Bloque>(
    supa,
    "workout_blocks",
    "id, default_warmup_session_id, default_cooldown_session_id",
    "id",
  );

  console.log(`### POBLACIÓN CRUDA (paginada, sin tope de mil)`);
  console.log(`workout_sessions: ${sesiones.length}`);
  console.log(`session_segments: ${segmentos.length}`);
  console.log(`workout_blocks:   ${bloques.length}`);
  console.log(`disciplines:      ${discs.length}`);

  const discById = new Map(discs.map((d) => [d.id, d]));

  // ---- segmentos por sesión, en orden --------------------------------------
  const segsPorSesion = new Map<string, Segmento[]>();
  for (const s of segmentos) {
    const l = segsPorSesion.get(s.session_id);
    if (l) l.push(s);
    else segsPorSesion.set(s.session_id, [s]);
  }
  for (const l of segsPorSesion.values()) l.sort((a, b) => a.position - b.position);

  // ---- reparto de segment_kind y piece_kind en TODA la tabla ---------------
  const porPieceKind = new Map<string, number>();
  for (const s of sesiones) {
    const k = s.piece_kind ?? "(null)";
    porPieceKind.set(k, (porPieceKind.get(k) ?? 0) + 1);
  }
  console.log(`\n### workout_sessions.piece_kind (las ${sesiones.length} filas)`);
  for (const [k, n] of [...porPieceKind].sort((a, b) => b[1] - a[1]))
    console.log(`  ${k.padEnd(16)} ${n}`);

  const porSegKind = new Map<string, number>();
  for (const s of segmentos) porSegKind.set(s.segment_kind, (porSegKind.get(s.segment_kind) ?? 0) + 1);
  console.log(`\n### session_segments.segment_kind (los ${segmentos.length} segmentos)`);
  for (const [k, n] of [...porSegKind].sort((a, b) => b[1] - a[1]))
    console.log(`  ${k.padEnd(16)} ${n}`);

  // ---- LA POBLACIÓN: piezas de calentamiento / vuelta a la calma -----------
  const PIEZAS_CAL = new Set(["warmup", "preparation", "activation"]);
  const PIEZAS_VUE = new Set(["cooldown"]);

  interface Ficha {
    s: Sesion;
    segs: Segmento[];
    familia: "calentamiento" | "vuelta";
    disc: string;
    nSeries: number;
    volumenM: number | null;
    duracionS: number | null;
    medida: boolean;
    prov: ReturnType<typeof readPieceProvenance>;
    usadaPorBloques: number;
  }

  const usoWarmup = new Map<string, number>();
  const usoCooldown = new Map<string, number>();
  for (const b of bloques) {
    if (b.default_warmup_session_id)
      usoWarmup.set(b.default_warmup_session_id, (usoWarmup.get(b.default_warmup_session_id) ?? 0) + 1);
    if (b.default_cooldown_session_id)
      usoCooldown.set(b.default_cooldown_session_id, (usoCooldown.get(b.default_cooldown_session_id) ?? 0) + 1);
  }

  const fichas: Ficha[] = [];
  for (const s of sesiones) {
    const pk = s.piece_kind ?? "";
    const esCal = PIEZAS_CAL.has(pk);
    const esVue = PIEZAS_VUE.has(pk);
    if (!esCal && !esVue) continue;
    const segs = segsPorSesion.get(s.id) ?? [];
    const vols = segs.map((x) => x.volume_meters).filter((v): v is number => v != null);
    const durs = segs.map((x) => x.duration_seconds).filter((v): v is number => v != null);
    const volumenM = vols.length > 0 ? vols.reduce((a, b) => a + b, 0) : null;
    const duracionS = durs.length > 0 ? durs.reduce((a, b) => a + b, 0) : s.total_duration_estimate_s;
    fichas.push({
      s,
      segs,
      familia: esCal ? "calentamiento" : "vuelta",
      disc: s.discipline_id == null ? "multidisciplina" : (discById.get(s.discipline_id)?.code ?? `?${s.discipline_id}`),
      nSeries: segs.length,
      volumenM,
      duracionS,
      medida: volumenM != null || duracionS != null,
      prov: readPieceProvenance(s.notes, s.historical_uses),
      usadaPorBloques: (usoWarmup.get(s.id) ?? 0) + (usoCooldown.get(s.id) ?? 0),
    });
  }

  console.log(`\n\n========================================================`);
  console.log(`1) CENSO POR DISCIPLINA — población: ${fichas.length} piezas`);
  console.log(`   (workout_sessions con piece_kind en warmup/preparation/activation/cooldown)`);
  console.log(`========================================================`);

  for (const familia of ["calentamiento", "vuelta"] as const) {
    const sub = fichas.filter((f) => f.familia === familia);
    console.log(`\n--- ${familia.toUpperCase()} (${sub.length} piezas) ---`);
    const discsPresentes = [...new Set(sub.map((f) => f.disc))].sort();
    console.log(
      `disciplina      piezas  1serie  2+ser   medidas  sin-medir  vol.med(m)  dur.med`,
    );
    for (const d of discsPresentes) {
      const g = sub.filter((f) => f.disc === d);
      const una = g.filter((f) => f.nSeries <= 1).length;
      const varias = g.filter((f) => f.nSeries > 1).length;
      const med = g.filter((f) => f.medida).length;
      const vols = g.map((f) => f.volumenM).filter((v): v is number => v != null);
      const durs = g.map((f) => f.duracionS).filter((v): v is number => v != null);
      console.log(
        `${d.padEnd(15)} ${String(g.length).padStart(5)}  ${String(una).padStart(5)}  ${String(varias).padStart(5)}  ${String(med).padStart(7)}  ${String(g.length - med).padStart(9)}  ${(vols.length ? Math.round(mediana(vols)) : "—").toString().padStart(10)}  ${durs.length ? `${Math.round(mediana(durs) / 60)}'` : "—"}`,
      );
    }
    // Desglose por piece_kind
    console.log(`\n  por piece_kind:`);
    const pks = [...new Set(sub.map((f) => f.s.piece_kind ?? "(null)"))].sort();
    for (const pk of pks) {
      const g = sub.filter((f) => (f.s.piece_kind ?? "(null)") === pk);
      console.log(`    ${pk.padEnd(14)} ${String(g.length).padStart(4)}  (1 serie: ${g.filter((f) => f.nSeries <= 1).length})`);
    }
  }

  console.log(`\n\n========================================================`);
  console.log(`2) DISTRIBUCIÓN DE SERIES — la queja del entrenador`);
  console.log(`========================================================`);
  for (const familia of ["calentamiento", "vuelta"] as const) {
    const sub = fichas.filter((f) => f.familia === familia);
    console.log(`\n--- ${familia.toUpperCase()} ---`);
    const discsPresentes = [...new Set(sub.map((f) => f.disc))].sort();
    for (const d of discsPresentes) {
      const g = sub.filter((f) => f.disc === d);
      const dist = distribucion(g.map((f) => f.nSeries));
      const linea = [...dist].map(([k, v]) => `${k}s:${v}`).join("  ");
      const una = g.filter((f) => f.nSeries <= 1).length;
      console.log(
        `  ${d.padEnd(15)} n=${String(g.length).padStart(4)}  mediana=${mediana(g.map((f) => f.nSeries))}  UNA SOLA SERIE=${una} (${Math.round((una / g.length) * 100)}%)  ·  ${linea}`,
      );
    }
  }

  console.log(`\n\n========================================================`);
  console.log(`3) PROCEDENCIA — ¿suyo o se lo pusimos nosotros?`);
  console.log(`   (leída con lib/library/piece-provenance.ts, la misma que pinta la ficha)`);
  console.log(`========================================================`);
  for (const familia of ["calentamiento", "vuelta"] as const) {
    const sub = fichas.filter((f) => f.familia === familia);
    console.log(`\n--- ${familia.toUpperCase()} ---`);
    const discsPresentes = [...new Set(sub.map((f) => f.disc))].sort();
    const kinds = ["historico", "escrito", "compuesto", "copia", "app"];
    console.log(`disciplina      ${kinds.map((k) => k.padStart(10)).join("")}`);
    for (const d of discsPresentes) {
      const g = sub.filter((f) => f.disc === d);
      console.log(
        `${d.padEnd(15)} ${kinds.map((k) => String(g.filter((f) => f.prov.kind === k).length).padStart(10)).join("")}`,
      );
    }
    // cruce procedencia × nº de series
    console.log(`\n  cruce procedencia × series (${familia}):`);
    for (const k of kinds) {
      const g = sub.filter((f) => f.prov.kind === k);
      if (g.length === 0) continue;
      const dist = distribucion(g.map((f) => f.nSeries));
      console.log(
        `    ${k.padEnd(11)} n=${String(g.length).padStart(4)}  mediana=${mediana(g.map((f) => f.nSeries))}  ·  ${[...dist].map(([a, b]) => `${a}s:${b}`).join("  ")}`,
      );
    }
  }

  // Fechas de creación: qué migración las puso
  console.log(`\n### FECHAS DE CREACIÓN (created_at por día) — piezas de cal/vuelta`);
  const porDia = new Map<string, number>();
  for (const f of fichas) {
    const d = f.s.created_at.slice(0, 10);
    porDia.set(d, (porDia.get(d) ?? 0) + 1);
  }
  for (const [d, n] of [...porDia].sort()) console.log(`  ${d}  ${n}`);

  console.log(`\n### OWNER (owner_user_id null = semilla del sistema)`);
  const sistema = fichas.filter((f) => f.s.owner_user_id === null).length;
  console.log(`  sistema (owner null): ${sistema}`);
  console.log(`  de un usuario:        ${fichas.length - sistema}`);

  console.log(`\n\n========================================================`);
  console.log(`4) LOS NOMBRES — ¿nombre o coordenada?`);
  console.log(`   regla reutilizada: lib/library/nombre-de-celda.ts`);
  console.log(`========================================================`);

  // (a) La regla existente, aplicada tal cual.
  let notacionCruda = 0;
  let autogenerado = 0;
  for (const f of fichas) {
    if (esNotacionCruda(f.s.name)) notacionCruda++;
    // No hay zona/objetivo en una pieza: se prueba el patrón de bloque por si
    // alguna arrastrase el backfill.
    if (esNombreAutogenerado(f.s.name, "Z1", "generico")) autogenerado++;
  }
  console.log(`  esNotacionCruda()      → ${notacionCruda} de ${fichas.length}`);
  console.log(`  esNombreAutogenerado() → ${autogenerado} de ${fichas.length}`);

  // (b) La coordenada de ESTA familia: el nombre contiene su propio contenido.
  //     `Calentamiento natacion · 1200 m en 2 series · 8x100/10" AL…`
  const normaliza = (t: string) =>
    t.toLowerCase().replace(/\s+/g, " ").replace(/[’‘]/g, "'").trim();

  let conPrefijoDisciplina = 0;
  let conVolumenEnNombre = 0;
  let conSeriesEnNombre = 0;
  let nombreContieneSuLiteral = 0;
  let sinTilde = 0;
  const ejemplos: string[] = [];

  for (const f of fichas) {
    const n = f.s.name;
    const nn = normaliza(n);
    if (/^(calentamiento|preparación|preparacion|activación|activacion|vuelta a la calma|suave|enfriamiento)\s+(natacion|natación|ciclismo|carrera)/i.test(n))
      conPrefijoDisciplina++;
    if (/·\s*\d+(?:[.,]\d+)?\s*(?:m|km|metros)\b/i.test(n) || /\b\d{2,5}\s*m\s+en\s+\d+\s+series/i.test(n))
      conVolumenEnNombre++;
    if (/\ben\s+\d+\s+series?\b/i.test(n)) conSeriesEnNombre++;
    if (/\b(natacion|activacion|preparacion)\b/.test(n)) sinTilde++;
    // ¿el nombre repite, literal, el texto de alguna de sus series?
    const repite = f.segs.some((sg) => {
      const t = sg.custom_description?.trim();
      if (!t || t.length < 8) return false;
      return nn.includes(normaliza(t));
    });
    if (repite) {
      nombreContieneSuLiteral++;
      if (ejemplos.length < 12) ejemplos.push(`${f.disc.padEnd(12)} ${n}`);
    }
  }

  console.log(`\n  La coordenada de ESTA familia (medida aparte, la regla de arriba no la ve):`);
  console.log(`    empieza por «<Rol> <disciplina>»           ${conPrefijoDisciplina} de ${fichas.length}`);
  console.log(`    lleva el volumen dentro del nombre         ${conVolumenEnNombre}`);
  console.log(`    lleva «en N series» dentro del nombre      ${conSeriesEnNombre}`);
  console.log(`    el nombre REPITE literal una de sus series ${nombreContieneSuLiteral}`);
  console.log(`    escribe «natacion/activacion» sin tilde    ${sinTilde}`);
  console.log(`\n  ejemplos de nombre que repite su propio contenido:`);
  for (const e of ejemplos) console.log(`    ${e}`);

  // ¿queda ALGÚN nombre que no sea ni prefijo-disciplina ni repetición?
  const nombresLibres = fichas.filter((f) => {
    const n = f.s.name;
    const nn = normaliza(n);
    const repite = f.segs.some((sg) => {
      const t = sg.custom_description?.trim();
      return t && t.length >= 8 && nn.includes(normaliza(t));
    });
    const prefijo =
      /^(calentamiento|preparación|preparacion|activación|activacion|vuelta a la calma|suave|enfriamiento)\s+(natacion|natación|ciclismo|carrera)/i.test(n);
    return !repite && !prefijo;
  });
  console.log(`\n  nombres que NO son ni prefijo-de-rol ni repetición: ${nombresLibres.length}`);
  for (const f of nombresLibres.slice(0, 30)) console.log(`    [${f.disc}] ${f.s.name}`);

  console.log(`\n\n========================================================`);
  console.log(`5) VOLUMEN Y MEDIDA`);
  console.log(`========================================================`);
  for (const familia of ["calentamiento", "vuelta"] as const) {
    const sub = fichas.filter((f) => f.familia === familia);
    for (const d of [...new Set(sub.map((f) => f.disc))].sort()) {
      const g = sub.filter((f) => f.disc === d);
      const vols = g.map((f) => f.volumenM).filter((v): v is number => v != null).sort((a, b) => a - b);
      const durs = g.map((f) => f.duracionS).filter((v): v is number => v != null).sort((a, b) => a - b);
      console.log(
        `  ${familia.padEnd(14)} ${d.padEnd(15)} n=${String(g.length).padStart(4)}  con volumen=${vols.length}  con duración=${durs.length}  SIN NINGUNA MEDIDA=${g.filter((f) => !f.medida).length}`,
      );
      if (vols.length)
        console.log(`      volumen (m):  min=${vols[0]}  p25=${vols[Math.floor(vols.length * 0.25)]}  mediana=${mediana(vols)}  p75=${vols[Math.floor(vols.length * 0.75)]}  max=${vols[vols.length - 1]}`);
      if (durs.length)
        console.log(`      duración ('): min=${Math.round(durs[0]! / 60)}  mediana=${Math.round(mediana(durs) / 60)}  max=${Math.round(durs[durs.length - 1]! / 60)}`);
    }
  }

  // banda 1300-2100 de nado
  const nadoCal = fichas.filter((f) => f.familia === "calentamiento" && f.disc === "natacion");
  const enBanda = nadoCal.filter((f) => f.volumenM != null && f.volumenM >= 1300 && f.volumenM <= 2100);
  console.log(`\n  BANDA 1.300–2.100 m (nado, calentamientos): ${enBanda.length} de ${nadoCal.length}`);
  console.log(`  (con volumen declarado: ${nadoCal.filter((f) => f.volumenM != null).length})`);

  console.log(`\n\n========================================================`);
  console.log(`6) USO REAL — ¿a qué bloques apuntan?`);
  console.log(`========================================================`);
  console.log(`  bloques con default_warmup:   ${bloques.filter((b) => b.default_warmup_session_id).length} de ${bloques.length}`);
  console.log(`  bloques con default_cooldown: ${bloques.filter((b) => b.default_cooldown_session_id).length} de ${bloques.length}`);
  console.log(`  piezas de calentamiento distintas referenciadas: ${usoWarmup.size}`);
  console.log(`  piezas de vuelta distintas referenciadas:        ${usoCooldown.size}`);
  console.log(`\n  top piezas más referenciadas como calentamiento:`);
  for (const [id, n] of [...usoWarmup].sort((a, b) => b[1] - a[1]).slice(0, 15)) {
    const f = fichas.find((x) => x.s.id === id);
    console.log(`    ${String(n).padStart(4)} bloques  [${f?.disc ?? "?"}] ${f?.s.name ?? id} (${f?.nSeries ?? "?"} series)`);
  }
  console.log(`\n  top piezas más referenciadas como vuelta a la calma:`);
  for (const [id, n] of [...usoCooldown].sort((a, b) => b[1] - a[1]).slice(0, 10)) {
    const f = fichas.find((x) => x.s.id === id);
    console.log(`    ${String(n).padStart(4)} bloques  [${f?.disc ?? "?"}] ${f?.s.name ?? id} (${f?.nSeries ?? "?"} series)`);
  }
  const huerfanas = fichas.filter((f) => f.usadaPorBloques === 0);
  console.log(`\n  piezas que NO usa ningún bloque: ${huerfanas.length} de ${fichas.length}`);
  for (const familia of ["calentamiento", "vuelta"] as const) {
    const g = huerfanas.filter((f) => f.familia === familia);
    console.log(`    ${familia}: ${g.length}  ·  por disciplina: ${[...new Set(g.map((x) => x.disc))].sort().map((d) => `${d}=${g.filter((x) => x.disc === d).length}`).join(" ")}`);
  }

  // volcado para inspección manual
  writeFileSync(
    process.argv[2] ?? "scripts/eval/_estado-cal-censo.json",
    JSON.stringify(
      fichas.map((f) => ({
        id: f.s.id,
        nombre: f.s.name,
        familia: f.familia,
        piece_kind: f.s.piece_kind,
        disc: f.disc,
        nSeries: f.nSeries,
        volumenM: f.volumenM,
        duracionS: f.duracionS,
        proc: f.prov.kind,
        veces: f.prov.timesWritten,
        owner: f.s.owner_user_id,
        creado: f.s.created_at,
        notes: f.s.notes,
        usadaPorBloques: f.usadaPorBloques,
        series: f.segs.map((s) => ({
          pos: s.position,
          kind: s.segment_kind,
          txt: s.custom_description,
          m: s.volume_meters,
          s: s.duration_seconds,
          rol: s.swim_role,
          workout_id: s.workout_id,
        })),
      })),
      null,
      1,
    ),
    "utf-8",
  );
  console.log(`\n(volcado en ${process.argv[2] ?? "scripts/eval/_estado-cal-censo.json"})`);
}

main().catch((e) => {
  console.error("ERROR:", e);
  process.exit(1);
});
