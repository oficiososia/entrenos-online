/**
 * scripts/eval/seed-warmup-bici-carrera-compartido.ts — DRY-RUN por defecto.
 *
 * Siembra las piezas de CALENTAMIENTO y VUELTA A LA CALMA **compartidas** por
 * bici y carrera (doctrina del coach: bici y carrera comparten un mismo
 * calentamiento — una rampa progresiva común; el nado NO, es propio).
 *
 * FORMA (anclada en el histórico del coach — ver más abajo):
 *   El calentamiento real de bici/carrera es una RAMPA PROGRESIVA CONTINUA:
 *     · carrera  → `10'Z1`, `2X 5'Z1`, `15'Z1`, `20'/30' z1` + a veces una
 *                  activación corta `6-8x40" prog a Z5`.
 *     · ciclismo → `10'Z1`, `50'Z1`, `2x(5'Z2+1'z1)`, `3x8'Z1` + a veces
 *                  `4x1'Z5/2'` de activación.
 *   La FORMA común entre ambas es simple e idéntica: subir suave por zonas
 *   (Z1→Z2→Z3). El toque a Z4/Z5 (la activación intensa) NO se siembra aquí:
 *   la Fase 0 del ensamblador (`enforceRampToMainZone`, lib/workouts/warmup-ramp.ts)
 *   ya inserta dinámicamente el PUENTE a la zona del main cuando el main es Z4+.
 *   Por eso la pieza sembrada es la ACTIVACIÓN BASE progresiva (Z1→Z2→Z3):
 *   estable por bloque (consistencia semanal), y el puente lo pone la rampa.
 *
 *   Warmup compartido  : 10' Z1 · 3' Z2 · 2' Z3   (15' total, sube por zonas)
 *   Cooldown compartido: 10' Z1                    (bajada suave)
 *
 * MODELO (patrón de escritura idéntico a seed-z4-swim-decomposed.ts):
 *   · Pieza = `workout_sessions` (kind='template', piece_kind='warmup'|'cooldown',
 *     owner NULL) + UN `session_segments` (segment_kind='warmup'|'cooldown',
 *     custom_description = notación legible, duration_seconds = volumen en seg).
 *   · discipline_id = **NULL** → pieza MULTIDISCIPLINA (compartible bici/carrera).
 *     Es la clave del arco: la migración `discipline_id nullable` ya está aplicada
 *     y el selector `getWarmupOrCooldownTemplatesRaw` incluye las piezas de
 *     disciplina NULL cuando se piden bici/carrera (no cuando se pide nado).
 *   · Idempotencia SELECT-primero por clave estable:
 *       (discipline_id IS NULL, kind='template', piece_kind, name) con owner NULL.
 *
 * CABLEADO: pone default_warmup_session_id / default_cooldown_session_id en los
 * bloques de bici que hoy no lo tienen — al menos la familia `tempo_z3_sostenido`
 * (ciclismo × Z3 × desarrollo_progresion, 10 bloques N1..N10). NO pisa lo que el
 * coach ya cableó. NO hace cableado masivo del resto del catálogo (solo lo cuenta
 * y lo reporta para un paso posterior).
 *
 * DRY-RUN por defecto (imprime qué crearía, con qué notación, y a qué bloques lo
 * cablearía). --apply escribe. owner_user_id = null (catálogo global).
 *
 *   npx --yes @dotenvx/dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/seed-warmup-bici-carrera-compartido.ts
 *   ... scripts/eval/seed-warmup-bici-carrera-compartido.ts --apply   (requiere OK del coach)
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import {
  isValidStructure,
  type Step,
  type WorkoutStructure,
} from "@/lib/workouts/structure";

/* ── Config ──────────────────────────────────────────────────────────────── */
const APPLY = process.argv.includes("--apply");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey)
  throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa: any = createClient<Database>(url, serviceKey, {
  auth: { persistSession: false },
});

/** Catálogo global: sin dueño (como el precedente z4-swim y z3-bici). */
const SEED_OWNER: string | null = null;

/* ── La(s) pieza(s) compartida(s) ────────────────────────────────────────────
 * Forma doctrinal derivada del histórico (rampa progresiva por zonas). Tiempo en
 * segundos (bici/carrera son disciplinas de tiempo). El puente a Z4+ NO va aquí:
 * lo añade `enforceRampToMainZone`.
 */
interface PieceSpec {
  kind: "warmup" | "cooldown";
  name: string;
  notation: string;
  structure: WorkoutStructure;
  totalSeconds: number;
}

/** Un tramo continuo (interval) en una zona, `min` minutos. */
function leg(min: number, zone: string): Step {
  return { type: "interval", target: { zone }, duration_s: min * 60 };
}
function totalSeconds(structure: WorkoutStructure): number {
  const visit = (steps: Step[], mult: number): number =>
    steps.reduce((acc, s) => {
      if (s.type === "repeat" && s.children)
        return acc + visit(s.children, mult * (s.reps ?? 1));
      return acc + (s.duration_s ?? 0) * mult;
    }, 0);
  return visit(structure.steps, 1);
}

const WARMUP_STRUCT: WorkoutStructure = {
  version: 1,
  steps: [leg(10, "Z1"), leg(3, "Z2"), leg(2, "Z3")],
};
const COOLDOWN_STRUCT: WorkoutStructure = {
  version: 1,
  steps: [leg(10, "Z1")],
};

const PIECES: PieceSpec[] = [
  {
    kind: "warmup",
    name: "Calentamiento bici/carrera · rampa progresiva 15' (Z1→Z2→Z3)",
    notation: "10' Z1 · 3' Z2 · 2' Z3",
    structure: WARMUP_STRUCT,
    totalSeconds: totalSeconds(WARMUP_STRUCT),
  },
  {
    kind: "cooldown",
    name: "Vuelta a la calma bici/carrera · 10' Z1 suave",
    notation: "10' Z1",
    structure: COOLDOWN_STRUCT,
    totalSeconds: totalSeconds(COOLDOWN_STRUCT),
  },
];

/* ── Main ────────────────────────────────────────────────────────────────── */
async function main() {
  // Validación de estructura (falla temprano si algo no cuadra).
  for (const p of PIECES) {
    if (!isValidStructure(p.structure)) {
      throw new Error(`Estructura inválida para "${p.name}"`);
    }
  }

  /* ── Lookups read-only ──────────────────────────────────────────────────── */
  const { data: discs } = await supa
    .from("disciplines")
    .select("id, code");
  const bikeId = discs?.find((d: { code: string }) => d.code === "ciclismo")?.id;
  const runId = discs?.find((d: { code: string }) => d.code === "carrera")?.id;

  const { data: zones } = await supa
    .from("zones")
    .select("id, code, discipline_id")
    .eq("code", "Z3");
  const z3BikeId = zones?.find(
    (z: { discipline_id: number }) => z.discipline_id === bikeId,
  )?.id;
  const { data: objs } = await supa.from("objectives").select("id, code");
  const objProgId = objs?.find(
    (o: { code: string }) => o.code === "desarrollo_progresion",
  )?.id;

  // Recuento de bloques bici/carrera SIN warmup (para el reporte de cableado masivo posterior).
  const countMissing = async (
    discId: number | undefined,
  ): Promise<{ total: number; noWarmup: number; noCooldown: number }> => {
    if (!discId) return { total: 0, noWarmup: 0, noCooldown: 0 };
    const { data } = await supa
      .from("workout_blocks")
      .select("id, default_warmup_session_id, default_cooldown_session_id")
      .eq("discipline_id", discId);
    const rows = (data ?? []) as Array<{
      default_warmup_session_id: string | null;
      default_cooldown_session_id: string | null;
    }>;
    return {
      total: rows.length,
      noWarmup: rows.filter((r) => !r.default_warmup_session_id).length,
      noCooldown: rows.filter((r) => !r.default_cooldown_session_id).length,
    };
  };
  const bikeMissing = await countMissing(bikeId);
  const runMissing = await countMissing(runId);

  // Bloques diana del cableado ahora: la familia tempo_z3_sostenido (bici × Z3).
  const { data: z3Blocks } = await supa
    .from("workout_blocks")
    .select(
      "id, name, level_id, default_warmup_session_id, default_cooldown_session_id",
    )
    .eq("discipline_id", bikeId)
    .eq("zone_id", z3BikeId)
    .eq("objective_id", objProgId);
  const targetBlocks = ((z3Blocks ?? []) as Array<{
    id: number;
    name: string;
    default_warmup_session_id: string | null;
    default_cooldown_session_id: string | null;
  }>).sort((a, b) => a.id - b.id);

  /* ── Impresión del PLAN (dry-run) ───────────────────────────────────────── */
  const line = "═".repeat(78);
  console.log(line);
  console.log(
    `SEMBRADO CALENTAMIENTO/VUELTA A LA CALMA COMPARTIDO (bici+carrera) — ${
      APPLY ? "APPLY (escribe BD)" : "DRY-RUN (no escribe nada)"
    }`,
  );
  console.log(line);
  console.log(
    `Coordenada BD: ciclismo=${bikeId} · carrera=${runId} · Z3(bici)=${z3BikeId} · desarrollo_progresion=${objProgId}`,
  );
  console.log(
    `owner_user_id = ${SEED_OWNER === null ? "null (catálogo global)" : SEED_OWNER}`,
  );
  console.log(
    `discipline_id de las piezas = NULL (MULTIDISCIPLINA: compartida bici/carrera)`,
  );
  console.log("");

  console.log(
    "① PIEZAS COMPARTIDAS — workout_sessions (discipline_id NULL) + session_segments",
  );
  console.log("─".repeat(78));
  for (const p of PIECES) {
    const mins = (p.totalSeconds / 60).toFixed(0);
    console.log(
      `  [${p.kind}] ${p.name}`,
    );
    console.log(
      `      notación: "${p.notation}"  ·  ${p.totalSeconds}s (${mins}')  ·  segment_kind='${p.kind}'`,
    );
  }
  console.log("");

  console.log(
    "② CABLEADO AHORA — familia tempo_z3_sostenido (bici × Z3 × desarrollo_progresion)",
  );
  console.log("─".repeat(78));
  if (targetBlocks.length === 0) {
    console.log("  ! No se encontró la familia Z3 de bici — nada que cablear.");
  } else {
    for (const b of targetBlocks) {
      const w = b.default_warmup_session_id ? "ya tiene" : "→ cableará warmup";
      const c = b.default_cooldown_session_id
        ? "ya tiene"
        : "→ cableará cooldown";
      console.log(`  #${b.id} ${b.name}  ${w} · ${c}`);
    }
    const toWire = targetBlocks.filter(
      (b) => !b.default_warmup_session_id || !b.default_cooldown_session_id,
    ).length;
    console.log(
      `  → ${toWire}/${targetBlocks.length} bloques recibirán cableado (no se pisa lo ya puesto).`,
    );
  }
  console.log("");

  console.log("③ RESTO DEL CATÁLOGO SIN WARMUP (para cableado masivo POSTERIOR — no ahora)");
  console.log("─".repeat(78));
  console.log(
    `  ciclismo: ${bikeMissing.total} bloques · sin warmup=${bikeMissing.noWarmup} · sin cooldown=${bikeMissing.noCooldown}`,
  );
  console.log(
    `  carrera : ${runMissing.total} bloques · sin warmup=${runMissing.noWarmup} · sin cooldown=${runMissing.noCooldown}`,
  );
  const restoBike = Math.max(0, bikeMissing.noWarmup - targetBlocks.filter((b) => !b.default_warmup_session_id).length);
  console.log(
    `  → tras cablear la familia Z3, quedarían SIN warmup: ~${restoBike} de bici + ${runMissing.noWarmup} de carrera = ${restoBike + runMissing.noWarmup} bloques (paso masivo posterior).`,
  );
  console.log("");

  // Objeciones de coordenada.
  const coordErrs: string[] = [];
  if (!bikeId) coordErrs.push("disciplina ciclismo no resoluble");
  if (!runId) coordErrs.push("disciplina carrera no resoluble");
  if (!z3BikeId) coordErrs.push("zona Z3 de ciclismo no resoluble");
  if (!objProgId) coordErrs.push("objetivo desarrollo_progresion no resoluble");
  if (coordErrs.length) {
    console.log("OBJECIONES DE COORDENADA:");
    for (const e of coordErrs) console.log(`  ! ${e}`);
    console.log("");
  }

  if (!APPLY) {
    console.log("DRY-RUN: no se ha tocado la BD. Revisa el plan arriba.");
    console.log("Para sembrar de verdad: añade --apply (requiere OK del coach).");
    console.log(line);
    return;
  }

  /* ── APPLY: escritura real, IDEMPOTENTE ───────────────────────────────────
   * Precedente EXACTO: seed-z4-swim-decomposed.ts (validado por el coach).
   *   · Pieza compartida = workout_sessions (kind='template', piece_kind,
   *     owner NULL, discipline_id NULL) + UN session_segments (segment_kind,
   *     custom_description = notación, duration_seconds = segundos).
   *   · SELECT-primero por (discipline_id IS NULL, kind='template', piece_kind,
   *     name) con owner IS NULL. Re-ejecutar es seguro (reutiliza el id).
   *   · Cableado: UPDATE de default_warmup/cooldown_session_id SOLO si está NULL
   *     (no pisa lo del coach).
   */
  if (coordErrs.length) throw new Error(`Coordenada no resoluble: ${coordErrs.join("; ")}`);

  const line2 = "═".repeat(78);
  console.log(line2);
  console.log("APPLY — escribiendo en BD (idempotente)");
  console.log(line2);

  const stats = {
    sessionsCreated: 0,
    sessionsReused: 0,
    wiredWarmup: 0,
    wiredCooldown: 0,
  };

  // ① Piezas compartidas (dedup por nombre estable, discipline_id NULL).
  const sessionIdByKind = new Map<"warmup" | "cooldown", string>();
  for (const p of PIECES) {
    const { data: existing, error: selErr } = await supa
      .from("workout_sessions")
      .select("id")
      .is("discipline_id", null)
      .eq("kind", "template")
      .eq("piece_kind", p.kind)
      .eq("name", p.name)
      .is("owner_user_id", null)
      .maybeSingle();
    if (selErr) throw new Error(`SELECT workout_sessions "${p.name}": ${selErr.message}`);

    if (existing?.id) {
      sessionIdByKind.set(p.kind, existing.id as string);
      stats.sessionsReused += 1;
      continue;
    }

    const { data: created, error: insErr } = await supa
      .from("workout_sessions")
      .insert({
        kind: "template",
        piece_kind: p.kind,
        owner_user_id: SEED_OWNER,
        discipline_id: null, // MULTIDISCIPLINA: compartida bici/carrera
        name: p.name,
        notes:
          "Semilla compartida bici/carrera. Rampa progresiva base; el puente a Z4+ lo añade enforceRampToMainZone (Fase 0).",
        total_duration_estimate_s: p.totalSeconds,
      })
      .select("id")
      .single();
    if (insErr || !created)
      throw new Error(`INSERT workout_sessions "${p.name}": ${insErr?.message ?? "sin datos"}`);
    const sessionId = created.id as string;

    const { error: segErr } = await supa.from("session_segments").insert({
      session_id: sessionId,
      position: 1,
      segment_kind: p.kind,
      discipline_id: null, // segmento también multidisciplina
      workout_id: null,
      custom_description: p.notation,
      duration_seconds: p.totalSeconds > 0 ? p.totalSeconds : null,
      volume_meters: null,
      notes: null,
    });
    if (segErr) {
      // Rollback best-effort de la sesión huérfana.
      await supa.from("workout_sessions").delete().eq("id", sessionId);
      throw new Error(`INSERT session_segments de "${p.name}": ${segErr.message}`);
    }
    sessionIdByKind.set(p.kind, sessionId);
    stats.sessionsCreated += 1;
  }

  const warmupSessionId = sessionIdByKind.get("warmup") ?? null;
  const cooldownSessionId = sessionIdByKind.get("cooldown") ?? null;
  console.log(
    `① Piezas: ${stats.sessionsCreated} creadas · ${stats.sessionsReused} reutilizadas ` +
      `(warmup=${warmupSessionId} · cooldown=${cooldownSessionId}).`,
  );

  // ② Cableado de la familia tempo_z3_sostenido (bici × Z3): SOLO si el bloque no lo tiene.
  for (const b of targetBlocks) {
    const patch: Record<string, unknown> = {};
    if (warmupSessionId && !b.default_warmup_session_id)
      patch.default_warmup_session_id = warmupSessionId;
    if (cooldownSessionId && !b.default_cooldown_session_id)
      patch.default_cooldown_session_id = cooldownSessionId;
    if (Object.keys(patch).length === 0) continue;
    const { error: upErr } = await supa
      .from("workout_blocks")
      .update(patch)
      .eq("id", b.id);
    if (upErr) throw new Error(`UPDATE bloque #${b.id}: ${upErr.message}`);
    if ("default_warmup_session_id" in patch) stats.wiredWarmup += 1;
    if ("default_cooldown_session_id" in patch) stats.wiredCooldown += 1;
  }
  console.log(
    `② Cableado familia Z3 bici: ${stats.wiredWarmup} warmup · ${stats.wiredCooldown} cooldown aplicados.`,
  );

  console.log("\n" + line2);
  console.log("HECHO — resumen de escritura");
  console.log(line2);
  console.log(
    `  · Piezas compartidas: ${stats.sessionsCreated} creadas · ${stats.sessionsReused} reutilizadas (discipline_id NULL)`,
  );
  console.log(
    `  · Cableado familia Z3 bici: ${stats.wiredWarmup} warmup + ${stats.wiredCooldown} cooldown`,
  );
  console.log(
    `  · Resto del catálogo bici/carrera sin warmup (cableado masivo posterior): ${bikeMissing.noWarmup - stats.wiredWarmup} bici + ${runMissing.noWarmup} carrera`,
  );
  console.log(`  · Re-ejecutar --apply es seguro: reutiliza por clave estable, no duplica ni pisa.`);
  console.log(line2 + "\n");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
