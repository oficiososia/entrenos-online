/**
 * SOLO LECTURA — zanja el número en disputa: ¿cuántas piezas NO llegan al reloj?
 *
 * Se dijo «20 sin medida»; el informe `_calentamientos-estado.md` §1 cuenta 13,
 * pero solo entre las 99 de calentamiento. Aquí se mide sobre las 112 y con las
 * DOS definiciones que están en juego, porque no dan lo mismo:
 *
 *   A) lo que hoy pinta la tarjeta como «Sin objetivo»  → total_duration_estimate_s
 *      de la sesión + suma de volume_meters de sus series.
 *   B) sin NINGUNA medida en ningún sitio               → + duration_seconds de
 *      las series, que la tarjeta no mira y que sí llega al reloj.
 *
 * Todo paginado con .range(): PostgREST corta en 1.000 filas y `.limit()` no lo
 * levanta.
 *
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_panel-cal-censo-medida.ts
 */
import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readPieceProvenance } from "@/lib/library/piece-provenance";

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
  piece_kind: string | null;
  notes: string | null;
  discipline_id: number | null;
  owner_user_id: string | null;
  total_duration_estimate_s: number | null;
}
interface Segmento {
  session_id: string;
  position: number;
  segment_kind: string;
  custom_description: string | null;
  duration_seconds: number | null;
  volume_meters: number | null;
}

const KINDS_CAL = new Set(["warmup", "preparation", "activation"]);

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const supa = createClient<Database>(url, key, {
    auth: { persistSession: false },
  });

  const sesiones = await traerTodo<Sesion>(
    supa,
    "workout_sessions",
    "id, name, piece_kind, notes, discipline_id, owner_user_id, total_duration_estimate_s",
    "id",
  );
  const segmentos = await traerTodo<Segmento>(
    supa,
    "session_segments",
    "session_id, position, segment_kind, custom_description, duration_seconds, volume_meters",
    "session_id",
  );
  const discs = await traerTodo<{ id: number; code: string }>(
    supa,
    "disciplines",
    "id, code",
    "id",
  );
  const bloques = await traerTodo<{ id: number }>(
    supa,
    "workout_blocks",
    "id",
    "id",
  );
  const discById = new Map(discs.map((d) => [d.id, d.code]));

  const porSesion = new Map<string, Segmento[]>();
  for (const s of segmentos) {
    const a = porSesion.get(s.session_id) ?? [];
    a.push(s);
    porSesion.set(s.session_id, a);
  }

  const piezas = sesiones.filter(
    (s) =>
      s.piece_kind != null &&
      (KINDS_CAL.has(s.piece_kind) || s.piece_kind === "cooldown"),
  );

  console.log(`\n== POBLACIÓN ==`);
  console.log(`workout_sessions totales:      ${sesiones.length}`);
  console.log(`session_segments totales:      ${segmentos.length}`);
  console.log(`workout_blocks totales:        ${bloques.length}`);
  const segWarmup = segmentos.filter((s) => s.segment_kind === "warmup").length;
  const segCooldown = segmentos.filter((s) => s.segment_kind === "cooldown").length;
  console.log(`segmentos segment_kind=warmup:   ${segWarmup}`);
  console.log(`segmentos segment_kind=cooldown: ${segCooldown}`);
  console.log(`piezas (piece_kind cal|cooldown): ${piezas.length}`);

  let sinA = 0;
  let sinB = 0;
  const sinAList: string[] = [];
  const sinBList: string[] = [];
  const porTipo = { warmup: { a: 0, b: 0, n: 0 }, cooldown: { a: 0, b: 0, n: 0 } };

  for (const p of piezas) {
    const series = porSesion.get(p.id) ?? [];
    const metros = series.reduce((acc, s) => acc + (s.volume_meters ?? 0), 0);
    const segs = series.reduce((acc, s) => acc + (s.duration_seconds ?? 0), 0);
    const est = p.total_duration_estimate_s ?? 0;
    const tipo = p.piece_kind === "cooldown" ? "cooldown" : "warmup";
    porTipo[tipo].n += 1;

    const a = metros <= 0 && est <= 0;
    const b = metros <= 0 && segs <= 0 && est <= 0;
    if (a) {
      sinA += 1;
      porTipo[tipo].a += 1;
      sinAList.push(
        `[${discById.get(p.discipline_id ?? -1) ?? "multi"}/${p.piece_kind}] ${p.name.slice(0, 90)}`,
      );
    }
    if (b) {
      sinB += 1;
      porTipo[tipo].b += 1;
      sinBList.push(
        `[${discById.get(p.discipline_id ?? -1) ?? "multi"}/${p.piece_kind}] ${p.name.slice(0, 90)}`,
      );
    }
  }

  console.log(`\n== EL NÚMERO EN DISPUTA ==`);
  console.log(
    `A) «Sin objetivo» como lo pinta HOY la tarjeta (est_s + metros): ${sinA}`,
  );
  console.log(
    `   · calentamientos ${porTipo.warmup.a} de ${porTipo.warmup.n} · vueltas ${porTipo.cooldown.a} de ${porTipo.cooldown.n}`,
  );
  console.log(`B) SIN NINGUNA medida (metros + segundos + estimada):            ${sinB}`);
  console.log(
    `   · calentamientos ${porTipo.warmup.b} de ${porTipo.warmup.n} · vueltas ${porTipo.cooldown.b} de ${porTipo.cooldown.n}`,
  );
  console.log(`\n-- A, una a una --`);
  for (const l of sinAList) console.log(`   ${l}`);
  console.log(`\n-- B, una a una --`);
  for (const l of sinBList) console.log(`   ${l}`);

  /* ---- Estantes: enteros vs sueltas, y cuántas sueltas viven dentro ---- */
  const cals = piezas.filter((p) => KINDS_CAL.has(p.piece_kind!));
  const prov = new Map<string, string>();
  for (const p of piezas) {
    prov.set(p.id, readPieceProvenance(p.notes ?? null).kind);
  }
  const enteros = cals.filter(
    (p) => (porSesion.get(p.id) ?? []).length >= 2,
  );
  const sueltas = cals.filter((p) => (porSesion.get(p.id) ?? []).length <= 1);
  console.log(`\n== ESTANTES (solo calentamientos, n=${cals.length}) ==`);
  console.log(`enteros (2+ series): ${enteros.length}`);
  console.log(`sueltas (0-1 serie): ${sueltas.length}`);
  const porProv = new Map<string, number>();
  for (const p of cals) {
    const k = prov.get(p.id)!;
    porProv.set(k, (porProv.get(k) ?? 0) + 1);
  }
  console.log(`por procedencia: ${[...porProv].map(([k, v]) => `${k}=${v}`).join(" · ")}`);

  const norm = (t: string) =>
    t.toLowerCase().replace(/\s+/g, " ").replace(/["'`´]/g, '"').trim();
  const textosDeEnteros = new Map<string, string[]>();
  for (const e of enteros) {
    textosDeEnteros.set(
      e.id,
      (porSesion.get(e.id) ?? []).map((s) => norm(s.custom_description ?? "")),
    );
  }
  let dentro = 0;
  for (const s of sueltas) {
    const t = norm((porSesion.get(s.id) ?? [])[0]?.custom_description ?? "");
    if (!t) continue;
    for (const [, textos] of textosDeEnteros) {
      if (textos.includes(t)) {
        dentro += 1;
        break;
      }
    }
  }
  console.log(`sueltas cuyo texto es LITERAL una serie de un entero: ${dentro}`);

  /* ---- Sin colgar ---- */
  const bloquesConPieza = await traerTodo<{
    id: number;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
  }>(
    supa,
    "workout_blocks",
    "id, default_warmup_session_id, default_cooldown_session_id",
    "id",
  );
  const usadas = new Set<string>();
  for (const b of bloquesConPieza) {
    if (b.default_warmup_session_id) usadas.add(b.default_warmup_session_id);
    if (b.default_cooldown_session_id) usadas.add(b.default_cooldown_session_id);
  }
  const sinColgar = piezas.filter((p) => !usadas.has(p.id)).length;
  console.log(`\n== SIN COLGAR ==`);
  console.log(`piezas que no apunta ningún bloque: ${sinColgar} de ${piezas.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
