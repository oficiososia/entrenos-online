/**
 * scripts/rellenar-distancia-planificada-tp.ts — pone la DISTANCIA que el
 * entrenador planificó en TrainingPeaks (`corpus_sesiones.distancia_planificada_m`)
 * en los entrenos «Libre» que ya se metieron en el calendario con
 * `scripts/importar-planificado-tp.ts` antes de que existiera
 * `workout_assignments.planned_distance_m` (migración 20261023142638).
 *
 * Decisión del entrenador, 23-oct-2026: que el resumen de la semana enseñe
 * los metros de nado y los km de carrera planificados. En carrera, TP la
 * calcula desde el ritmo: se guarda igual (es lo que él planificó en TP).
 *
 * Casa cada sesión con su asignación por el MISMO criterio con que se creó
 * (misma fecha y mismo texto), y SOLO escribe donde la distancia es NULL:
 * re-ejecutar no cambia nada. Las reglas en
 * lib/importacion-tp/planificadas-al-calendario.ts (`distanciasARellenar`) y
 * la lectura/escritura en `rellenarDistanciasDelAtleta`
 * (planificadas-al-calendario-escritura.ts).
 *
 * A quién: los miembros del grupo del plan `--grupo-plan` (o los `--athlete=`).
 *
 * USO (por defecto NO escribe):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/rellenar-distancia-planificada-tp.ts \
 *     --grupo-plan=<uuid> --desde=2026-09-01 --hasta=2026-10-31
 *   ... --apply --backup=<ruta.json>
 *
 * DESHACER (con la copia): `update workout_assignments set planned_distance_m = null
 * where id in (<los de rellenadas>)` — antes eran todas NULL.
 */

import { writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { rellenarDistanciasDelAtleta, type InformeDeRelleno } from "@/lib/importacion-tp/planificadas-al-calendario-escritura";
import type { SupabaseLike } from "@/lib/grupos/pertenencia";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const GRUPO_PLAN = arg("grupo-plan");
const DESDE = arg("desde");
const HASTA = arg("hasta");
const BACKUP = arg("backup");
const SOLO = process.argv.filter((a) => a.startsWith("--athlete=")).map((a) => a.slice("--athlete=".length));

async function main() {
  if (!GRUPO_PLAN || !DESDE || !HASTA) throw new Error("Faltan --grupo-plan, --desde y --hasta");
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient<Database>(url, key, { auth: { persistSession: false } });

  const { data: plan, error: pErr } = await sb.from("periodizations").select("id, group_id").eq("id", GRUPO_PLAN).single();
  if (pErr || !plan?.group_id) throw new Error(`El plan ${GRUPO_PLAN} no es un plan de grupo`);
  const { data: miembros, error: mErr } = await sb
    .from("athlete_group_members")
    .select("athlete_id, athletes ( first_name )")
    .eq("group_id", plan.group_id);
  if (mErr) throw mErr;

  const informes: Array<InformeDeRelleno & { nombre: string }> = [];
  for (const m of miembros ?? []) {
    if (SOLO.length > 0 && !SOLO.includes(m.athlete_id)) continue;
    const a = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as { first_name?: string } | null;
    const nombre = a?.first_name ?? m.athlete_id;
    const inf = await rellenarDistanciasDelAtleta(sb as unknown as SupabaseLike, {
      athleteId: m.athlete_id,
      desde: DESDE,
      hasta: HASTA,
      dryRun: !APPLY,
    });
    informes.push({ ...inf, nombre });
    const porCabecera = new Map<string, { n: number; m: number }>();
    for (const r of inf.rellenadas) {
      const k = r.cabecera.split(" · ")[0] ?? r.cabecera;
      const c = porCabecera.get(k) ?? { n: 0, m: 0 };
      c.n++;
      c.m += r.distanciaM;
      porCabecera.set(k, c);
    }
    console.log(
      `\n${nombre} (${m.athlete_id}) ${APPLY ? "rellenadas" : "a rellenar"}: ${inf.rellenadas.length} · ambiguas: ${inf.ambiguas} · sin cambio: ${inf.sinCambio}${inf.error ? `  ERROR: ${inf.error}` : ""}`,
    );
    for (const [k, c] of porCabecera) console.log(`  ${k}: ${c.n} sesiones, ${Math.round(c.m)} m`);
  }
  if (APPLY && BACKUP) {
    writeFileSync(
      BACKUP,
      JSON.stringify({ creado_en: new Date().toISOString(), grupoPlan: GRUPO_PLAN, desde: DESDE, hasta: HASTA, antes: "NULL", informes }, null, 2),
    );
    console.log(`\nCopia para deshacer: ${BACKUP}`);
  }
  if (informes.some((i) => i.error)) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
