/**
 * ¿PUEDE LA TUBERÍA LEER LA GRAMÁTICA QUE ÉL ESCRIBE?
 *
 * Antes de soltarle la forma al modelo hay que saber si lo que escribiría —
 * bloques encadenados con piezas y salidas distintas, `3x(… )R=200Z1`— pasa por
 * el parser, por `readComposition` y por `measureHardness` con el volumen y la
 * continuidad correctos. Si no pasa, soltarle la forma solo produce casillas
 * rechazadas.
 *
 * Se mide sobre SUS DIEZ PELDAÑOS de natación·Z6·mantenimiento·N10 (la celda
 * del caso) y sobre textos sintéticos de la misma familia.
 *
 * SOLO LECTURA. No escribe en la base ni llama a ningún modelo.
 */
import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { WorkoutStructure } from "@/lib/workouts/structure";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { isValidStructure } from "@/lib/workouts/structure";
import { readComposition } from "@/lib/workouts/composition";
import { measureHardness } from "@/lib/workouts/hardness";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";

const db = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

function leer(texto: string, ritmo: number | null) {
  const parsed = parseWorkoutDescription(texto, "natacion");
  if (parsed.status !== "parsed" || !parsed.structure || !isValidStructure(parsed.structure)) {
    return { ok: false as const, motivo: `no parsea (status=${parsed.status})` };
  }
  const st = parsed.structure as WorkoutStructure;
  const m = measureHardness(st, { targetZone: "Z6", swimPaceSecondsPer100: ritmo ?? undefined });
  const comp = readComposition(st, "Z6", m.unit ?? "m");
  return {
    ok: true as const,
    volumen: m.measurable ? m.zoneSeconds : null,
    continuidad: m.measurable ? m.shapeContinuity : null,
    unidad: m.unit,
    partes: comp ? comp.parts.map((p) => `${p.reps}x${p.piece}${p.sendOffSeconds ? `/c${p.sendOffSeconds}"` : p.restSeconds ? `/r${p.restSeconds}"` : ""}`).join(" + ") : "—",
    compVolumen: comp?.volume ?? null,
    compContinuidad: comp?.continuity ?? null,
  };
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
  if (!bloque) throw new Error("celda del caso no encontrada");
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
  console.log(`bloque ${b.id} · ritmo Z6 N10 = ${ritmo?.toFixed(1)} s/100 m\n`);

  const { data: ws } = await db
    .from("workouts")
    .select("description, variation_index")
    .eq("block_id", b.id)
    .not("variation_index", "is", null)
    .order("variation_index", { ascending: true });

  console.log("=".repeat(110));
  console.log("SUS DIEZ PELDAÑOS — ¿los lee la tubería?");
  console.log("=".repeat(110));
  for (const w of ws ?? []) {
    const texto = (w.description ?? "").trim();
    const r = leer(texto, ritmo);
    console.log(`\n#${w.variation_index}: ${texto}`);
    if (!r.ok) {
      console.log(`    ✗ ${r.motivo}`);
      continue;
    }
    console.log(
      `    vol=${r.volumen} cont=${r.continuidad?.toFixed(4)} unidad=${r.unidad} | comp: vol=${r.compVolumen} cont=${r.compContinuidad?.toFixed(4)}`,
    );
    console.log(`    partes: ${r.partes}`);
  }

  console.log("\n" + "=".repeat(110));
  console.log("TEXTOS SINTÉTICOS DE SU FAMILIA — lo que el modelo escribiría si se le suelta la forma");
  console.log("=".repeat(110));
  const candidatos = [
    // un bloque, dos piezas, dos salidas — su forma más común
    `1x100Z6 C/1'45 + 8x25Z6 C/30"`,
    `6x50Z6 C/1' + 12x25Z6 C/30"`,
    // repeat con dos piezas dentro y R= entre bloques
    `3x(2x50Z6 C/1' + 4x25Z6 C/30")R=200Z1`,
    `3x(1x100Z6 C/1'45 + 2x50Z6 C/1' + 4x25Z6 C/30")R=200Z1`,
    // bloques encadenados con R= en medio (su #1 literal, reescrito)
    `6x50Z6 C/1' R=150Z1 + 12x25Z6 C/30" R=100Z1 + 6x50Z6 C/1'`,
    // apóstrofo TIPOGRÁFICO — el que él usa 957 veces
    `3x(2x50Z6 C/1’ + 4x25Z6 C/30")R=200Z1`,
    // recupero clásico r= por si acaso
    `12x50Z6 r=15"`,
    // separador con punto medio (la notación que usa el motor de composiciones)
    `1x100Z6 C/1'45 · R=100Z1 · 8x25Z6 C/30"`,
  ];
  for (const texto of candidatos) {
    const r = leer(texto, ritmo);
    console.log(`\n«${texto}»`);
    if (!r.ok) {
      console.log(`    ✗ ${r.motivo}`);
      continue;
    }
    console.log(
      `    vol=${r.volumen} cont=${r.continuidad?.toFixed(4)} unidad=${r.unidad} | comp: vol=${r.compVolumen} cont=${r.compContinuidad?.toFixed(4)}`,
    );
    console.log(`    partes: ${r.partes}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
