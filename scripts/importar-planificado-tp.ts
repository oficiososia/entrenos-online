/**
 * scripts/importar-planificado-tp.ts — mete lo PLANIFICADO de TrainingPeaks
 * (`corpus_sesiones`) de los atletas de un grupo en SU calendario, como
 * entrenos «Libre», colgados del plan del grupo.
 *
 * Decisión del entrenador, 22-oct-2026 (opción A, Adarraga): «esos entrenos
 * métetelos en los planes y así duplicamos y empezamos a funcionar». Las reglas
 * (qué texto, qué plan, idempotencia) están en
 * lib/importacion-tp/planificadas-al-calendario.ts; la escritura en
 * lib/importacion-tp/planificadas-al-calendario-escritura.ts. Este script solo
 * resuelve a quién y escribe la copia para deshacer.
 *
 * A quién: los miembros del grupo del plan `--grupo-plan` (o solo los
 * `--athlete=<id>` que se den); el que no tiene seudónimo en el corpus no
 * tiene nada que meter y sale vacío.
 * El nombre del plan que se crea: «<Nombre> · temporada <--temporada>».
 *
 * USO (por defecto NO escribe):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/importar-planificado-tp.ts \
 *     --grupo-plan=<uuid> --desde=2026-09-01 --hasta=2026-10-31 --temporada=26-27
 *   ... --apply --backup=<ruta.json>
 *
 * Re-ejecutar = 0 nuevas (misma fecha + mismo texto ya está).
 *
 * DESHACER (con la copia): borrar las `workout_assignments` de `creadas` y,
 * de cada plan con `planCreado: true`, la fila de `periodizations` (sus bloques
 * y semanas caen en cascada). Nada más se toca al escribir.
 */

import { writeFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { importarPlanificadasDelAtleta, type InformeDeAtleta } from "@/lib/importacion-tp/planificadas-al-calendario-escritura";
import type { SupabaseLike } from "@/lib/grupos/pertenencia";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const GRUPO_PLAN = arg("grupo-plan");
const DESDE = arg("desde");
const HASTA = arg("hasta");
const TEMPORADA = arg("temporada") ?? "26-27";
const BACKUP = arg("backup");
const SOLO = process.argv.filter((a) => a.startsWith("--athlete=")).map((a) => a.slice("--athlete=".length));

async function main() {
  if (!GRUPO_PLAN || !DESDE || !HASTA) throw new Error("Faltan --grupo-plan, --desde y --hasta");
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient<Database>(url, key, { auth: { persistSession: false } });

  const { data: plan, error: pErr } = await sb.from("periodizations").select("id, group_id, name").eq("id", GRUPO_PLAN).single();
  if (pErr || !plan?.group_id) throw new Error(`El plan ${GRUPO_PLAN} no es un plan de grupo`);
  const { data: miembros, error: mErr } = await sb
    .from("athlete_group_members")
    .select("athlete_id, athletes ( first_name )")
    .eq("group_id", plan.group_id);
  if (mErr) throw mErr;
  const ids = (miembros ?? []).map((m) => m.athlete_id).filter((id) => SOLO.length === 0 || SOLO.includes(id));

  const informes: Array<InformeDeAtleta & { nombre: string }> = [];
  for (const m of miembros ?? []) {
    if (!ids.includes(m.athlete_id)) continue;
    const a = (Array.isArray(m.athletes) ? m.athletes[0] : m.athletes) as { first_name?: string } | null;
    const nombre = a?.first_name ?? m.athlete_id;
    const inf = await importarPlanificadasDelAtleta(sb as unknown as SupabaseLike, {
      athleteId: m.athlete_id,
      nombrePlan: `${nombre} · temporada ${TEMPORADA}`,
      grupoPlanId: GRUPO_PLAN,
      desde: DESDE,
      hasta: HASTA,
      dryRun: !APPLY,
    });
    informes.push({ ...inf, nombre });
    console.log(`\n${nombre} (${m.athlete_id}) plan=${inf.planId ?? (Object.keys(inf.porSemana).length === 0 ? "(nada planificado en el corpus)" : "(se creará)")}${inf.planCreado ? " CREADO" : ""}${inf.error ? `  ERROR: ${inf.error}` : ""}`);
    for (const [ws, c] of Object.entries(inf.porSemana).sort()) console.log(`  ${ws}  ${JSON.stringify(c)}`);
    for (const s of inf.sinEntrar) console.log(`  sin entrar ${s.fecha}: ${s.motivo}`);
    if (APPLY) console.log(`  creadas: ${inf.creadas.length}`);
  }
  if (APPLY && BACKUP) {
    writeFileSync(
      BACKUP,
      JSON.stringify(
        { creado_en: new Date().toISOString(), grupoPlan: GRUPO_PLAN, desde: DESDE, hasta: HASTA, informes },
        null,
        2,
      ),
    );
    console.log(`\nCopia para deshacer: ${BACKUP}`);
  }
  if (informes.some((i) => i.error)) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
