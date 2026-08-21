/**
 * LA CELDA DEL CASO, PIEZA A PIEZA: de dónde sale cada número del `r≈`.
 *
 * Para cada peldaño suyo de natacion·Z6·mantenimiento·N10 se separa:
 *   · la recuperación que viene de la SALIDA (`C/…`, el ciclo) — por repetición;
 *   · la que viene de la `R=…Z1` — por BLOQUE, no por repetición;
 * y se enseña qué `r≈` produce hoy la rejilla contra qué salida `C/` sería.
 *
 * SOLO LECTURA.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { estructuraDePeldano, medirPeldanos, type PeldanoDeCelda } from "@/lib/library/matriz-celda";
import { measureHardness } from "@/lib/workouts/hardness";
import { densidadDeFila } from "@/lib/workouts/cell-matrix";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

/**
 * Recorre EXPANDIENDO los `repeat`: un `3x(… R=200Z1)` son 3 recuperaciones de
 * 200 m, no una. Es lo que hace el parser aguas abajo y lo que suma
 * `measureHardness`; contarlo una sola vez fue mi propio error de lente.
 */
function* recorrer(steps: readonly Step[], veces = 1): Generator<{ s: Step; veces: number }> {
  for (const s of steps) {
    yield { s, veces };
    if (s.children) yield* recorrer(s.children, veces * (s.type === "repeat" ? (s.reps ?? 1) : 1));
  }
}

function seg(x: number): string {
  const m = Math.floor(x / 60);
  const s = Math.round(x % 60);
  return m > 0 ? `${m}'${String(s).padStart(2, "0")}"` : `${s}"`;
}

async function main() {
  const { data: bloque } = await db
    .from("workout_blocks")
    .select(
      "id, discipline_id, level_id, disciplines!inner(code), zones!inner(code), objectives!inner(code), athlete_levels!inner(n)",
    )
    .eq("disciplines.code", "natacion")
    .eq("zones.code", "Z6")
    .eq("objectives.code", "mantenimiento")
    .eq("athlete_levels.n", 10)
    .maybeSingle();
  if (!bloque) {
    console.log("celda no encontrada");
    return;
  }
  const b = bloque as unknown as { id: number; discipline_id: number; level_id: number };

  const [umbral, banda] = await Promise.all([
    db.from("level_thresholds").select("z4_pace_seconds").eq("discipline_id", b.discipline_id).eq("level_id", b.level_id).maybeSingle(),
    db.from("zone_definitions").select("pct_low, pct_high").eq("discipline_id", b.discipline_id).eq("zone_code", "Z6").maybeSingle(),
  ]);
  const ritmo = zonePaceSecondsPer100({
    thresholdPaceSeconds: umbral.data?.z4_pace_seconds ?? null,
    pctLow: banda.data?.pct_low ?? null,
    pctHigh: banda.data?.pct_high ?? null,
  });
  console.log(`ritmo Z6 N10 = ${ritmo?.toFixed(1)} s/100 m  (umbral ${umbral.data?.z4_pace_seconds}s, banda ${banda.data?.pct_low}-${banda.data?.pct_high})\n`);

  const { data: ws } = await db
    .from("workouts")
    .select("id, description, structure, variation_index")
    .eq("block_id", b.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });

  const peldanos: PeldanoDeCelda[] = (ws ?? []).map((w) => ({
    id: w.id,
    texto: (w.description ?? "").trim(),
    structure: w.structure,
    indice: w.variation_index,
  }));
  const medidos = medirPeldanos(peldanos, "natacion", "Z6", ritmo);

  console.log(
    "pel | volumen | cont   | descRel | dens     | recup total(m) | de SALIDA(m) | de R=(m) | r≈ sobre pieza 25 | equivale a C/",
  );
  for (const p of peldanos) {
    const st = estructuraDePeldano(p, "natacion", "Z6") as WorkoutStructure | null;
    if (!st) continue;
    const m = medirPeldanos([p], "natacion", "Z6", ritmo)[0];
    if (!m) continue;
    const dura = measureHardness(st, { targetZone: "Z6", swimPaceSecondsPer100: ritmo ?? undefined });

    // La recuperación escrita en METROS (`R=…Z1`), EXPANDIENDO los repeat: en
    // `3x(… R=200Z1)` son 600 m, no 200.
    let metrosR = 0;
    for (const { s, veces } of recorrer(st.steps)) {
      if (s.type === "rest" && typeof s.distance_m === "number" && s.distance_m > 0) {
        metrosR += s.distance_m * veces;
      }
    }
    // `recoverySeconds` viene en la unidad de la celda (metros en natación con
    // ritmo): lo confirma que `descansoRelativo = recovery / volumen` = 1,806
    // con volumen 900 m. Así que la resta es directa, sin convertir nada.
    const deSalida = Math.max(0, dura.recoverySeconds - metrosR);

    const drTotal = m.rasgos.descansoRelativo;
    const drSoloSalida = m.volumen > 0 ? deSalida / m.volumen : 0;
    const descanso25 = drTotal * 25;
    const descanso25Salida = drSoloSalida * 25;
    const nada25 = ritmo ? (25 * ritmo) / 100 : 0;
    const cicloHoy = nada25 + (ritmo ? (descanso25 * ritmo) / 100 : 0);
    const cicloSalida = nada25 + (ritmo ? (descanso25Salida * ritmo) / 100 : 0);

    console.log(
      `#${String(p.indice).padStart(2)}  | ${String(m.volumen).padStart(7)} | ${m.continuidad.toFixed(4)} | ${drTotal.toFixed(3).padStart(7)} | ${densidadDeFila(m.rasgos).toFixed(5)} | ` +
        `${dura.recoverySeconds.toFixed(0).padStart(14)} | ${deSalida.toFixed(0).padStart(12)} | ${String(metrosR).padStart(8)} | ` +
        `${descanso25.toFixed(0).padStart(6)} m (${descanso25Salida.toFixed(0)} m solo salida) | C/${seg(cicloHoy)} (solo salida C/${seg(cicloSalida)})`,
    );
  }

  console.log("\nSU TEXTO:");
  for (const p of peldanos) console.log(`  #${p.indice}: ${p.texto}`);
  void medidos;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
