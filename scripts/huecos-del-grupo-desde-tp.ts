/**
 * scripts/huecos-del-grupo-desde-tp.ts — mete lo COMÚN de lo planificado en
 * TrainingPeaks como huecos del plan de un GRUPO y, si hace falta, adelanta el
 * plan con un bloque nuevo de base para que esas semanas existan.
 *
 * Decisiones del entrenador (22-oct-2026, Adarraga): el plan del grupo se
 * adelanta con un bloque NUEVO de base (sin descarga) desde `--desde` hasta la
 * víspera del plan actual, sin tocar los bloques ni las semanas que ya tiene;
 * los huecos son lo común entre la referencia (`--referencia`) y otro atleta
 * (`--comparar`) (`huecosComunes`, lib/importacion-tp/comun-al-grupo.ts); no se
 * pone un hueco donde el grupo ya tiene uno de la misma disciplina ese día (no
 * se pisan los que él puso).
 *
 * Caminos de la app, no inserts a mano: el bloque con `guardarBloquesDelPlan`
 * (el mismo que el mapa de temporada, con su vista previa en seco) y cada hueco
 * con `ponerHueco` (el de la pantalla del grupo; un hueco sin entreno del
 * catálogo lleva su texto en `titulo` y «Aplicar» lo lleva al atleta).
 *
 * Idempotente: si el plan ya empieza en `--desde` no toca bloques, y un hueco
 * que ya está (misma semana, día y título, vivo) no se repite.
 *
 * USO (por defecto NO escribe):
 *   npx dotenvx run -f .env.local -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/huecos-del-grupo-desde-tp.ts \
 *     --plan=<plan del grupo> --desde=2026-09-28 --hasta=2026-10-25 --referencia=<athlete_id> --comparar=<athlete_id>
 *   ... --apply --backup=<ruta.json>
 *
 * RELLENAR LA DISTANCIA (`--rellenar-distancia`, 25-oct): los huecos que este
 * script ya puso no guardaban sus metros de TP (no había columna). Con el MISMO
 * casado (lo común → hueco vivo de esa semana, día y título) se escribe
 * `distancia_pedida_m` SOLO donde es null y TP los fijó. No pone huecos ni toca
 * bloques. Por defecto en seco; con `--apply --backup=<ruta.json>` escribe, y la
 * copia guarda los ids (deshacer: `update ... set distancia_pedida_m = null
 * where id in (...)`).
 *
 * DESHACER (con la copia): quitar los huecos de `huecosCreados` (borrado lógico,
 * `quitarHueco`) y volver a guardar `bloquesAntes` con `guardarBloquesDelPlan`
 * (quita el bloque nuevo y sus semanas; sus huecos caen en cascada, por eso se
 * quitan antes).
 */

import { writeFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { perfilDelAtleta } from "@/lib/corpus/perfil";
import { leerSesionesDelPerfil } from "@/lib/corpus/sesiones";
import { guardarBloquesDelPlan, vistaPreviaDeBloques } from "@/lib/grupos/bloques-del-plan-escritura";
import { leerPlanDelMapa } from "@/lib/grupos/bloques-del-plan-queries";
import { lunesDe } from "@/lib/grupos/estructura-del-plan";
import type { SupabaseLike } from "@/lib/grupos/pertenencia";
import { ponerHueco } from "@/lib/grupos/plan-del-grupo-escritura";
import { huecosComunes } from "@/lib/importacion-tp/comun-al-grupo";
import type { SesionPlanificada } from "@/lib/importacion-tp/planificadas-al-calendario";
import type { BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import { borradorDesdeGuardado } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";

const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const APPLY = process.argv.includes("--apply");
const PLAN = arg("plan");
const DESDE = arg("desde");
const HASTA = arg("hasta");
const REFERENCIA = arg("referencia");
const COMPARAR = arg("comparar");
const BACKUP = arg("backup");
const RELLENAR_DISTANCIA = process.argv.includes("--rellenar-distancia");

async function main() {
  if (!PLAN || !DESDE || !HASTA || !REFERENCIA || !COMPARAR) throw new Error("Faltan --plan, --desde, --hasta, --referencia y --comparar");
  if (lunesDe(DESDE) !== DESDE) throw new Error("--desde tiene que ser lunes");
  if (APPLY && !BACKUP) throw new Error("--apply exige --backup=<ruta.json>");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const db = sb as unknown as SupabaseLike;
  const cliente = sb as unknown as Parameters<typeof perfilDelAtleta>[0];

  // 1 · El plan del grupo y su ciclo (como lo lee el mapa de temporada).
  const { data: p, error: pErr } = await sb
    .from("periodizations")
    .select("id, name, start_date, end_date, group_id, recovery_cycle_weeks_override, athlete_groups ( recovery_cycle_weeks )")
    .eq("id", PLAN)
    .single();
  if (pErr || !p?.group_id) throw new Error(`El plan ${PLAN} no es de un grupo`);
  const g = (Array.isArray(p.athlete_groups) ? p.athlete_groups[0] : p.athlete_groups) as { recovery_cycle_weeks?: number | null } | null;
  const ciclo = (p.recovery_cycle_weeks_override as number | null) ?? g?.recovery_cycle_weeks ?? null;

  if (RELLENAR_DISTANCIA) return rellenarDistancia(sb, cliente);

  // 2 · El bloque nuevo delante (solo si el plan empieza después de --desde).
  let bloquesAntes: BorradorDelMapa | null = null;
  const creados: Array<{ id: string; fecha: string; disciplina: string; categoria: string }> = [];
  // La copia se escribe tras cada paso que escribe: si algo falla a medias,
  // lo hecho hasta ahí queda apuntado para deshacer.
  const copia = () => {
    if (APPLY && BACKUP) writeFileSync(BACKUP, JSON.stringify({ creado_en: new Date().toISOString(), plan: PLAN, desde: DESDE, hasta: HASTA, bloquesAntes, huecosCreados: creados }, null, 2));
  };
  if (p.start_date > DESDE) {
    const avisos: string[] = [];
    const actual = await leerPlanDelMapa(db, { id: p.id, name: p.name, start_date: p.start_date, end_date: p.end_date }, avisos);
    if (!actual) throw new Error(avisos.join(" ") || "No se pudieron leer los bloques");
    const antes = borradorDesdeGuardado(actual.guardado, ciclo);
    const semanas = Math.round((Date.parse(`${p.start_date}T00:00:00Z`) - Date.parse(`${DESDE}T00:00:00Z`)) / (7 * 86_400_000));
    const nuevo: BorradorDelMapa = {
      ...antes,
      inicio: DESDE,
      bloques: [
        { clave: "n-tp", id: null, semanas, objetivo: null, horas_semana: null, fase_sugerida: "base", tipos: {}, patron: "sin", factor_descarga: null },
        ...antes.bloques,
      ],
    };
    const previa = await vistaPreviaDeBloques(db, PLAN, nuevo);
    if (!previa.ok) throw new Error(previa.error);
    console.log("BLOQUES:", previa.data.frases.join(" "), previa.data.bloqueos.length ? `BLOQUEOS: ${previa.data.bloqueos.join(" ")}` : "");
    if (previa.data.bloqueos.length > 0) throw new Error("La vista previa de bloques tiene bloqueos");
    if (APPLY) {
      const r = await guardarBloquesDelPlan(db, PLAN, nuevo);
      if (!r.ok) throw new Error(r.error);
      bloquesAntes = r.data.antes;
      copia();
      console.log("  bloques guardados");
    }
  } else console.log(`BLOQUES: el plan ya empieza el ${p.start_date}; no se tocan.`);

  // 3 · Lo común.
  const leer = async (athleteId: string) => {
    const per = await perfilDelAtleta(cliente, athleteId);
    if (!per.ok || !per.perfilId) throw new Error(`Sin seudónimo en el corpus: ${athleteId}`);
    const r = await leerSesionesDelPerfil<SesionPlanificada>(cliente, per.perfilId, "workout_day, tipo, titulo, descripcion, duracion_planificada_h, distancia_planificada_m", {
      desde: DESDE,
      hasta: HASTA,
    });
    if (r.error) throw new Error(r.error.message ?? "leer sesiones");
    return r.filas;
  };
  const huecos = huecosComunes(await leer(REFERENCIA), await leer(COMPARAR));

  // 4 · Semanas y huecos que ya tiene el grupo.
  const { data: mesos } = await sb.from("mesocycles").select("id").eq("periodization_id", PLAN);
  const { data: micros } = await sb
    .from("microcycles")
    .select("id, week_start")
    .in("mesocycle_id", (mesos ?? []).map((m) => m.id));
  const semanaId = new Map((micros ?? []).map((m) => [m.week_start as string, m.id as string] as const));
  const { data: vivos, error: vErr } = await sb
    .from("group_plan_slots")
    .select("id, microcycle_id, day_of_week, discipline, titulo")
    .eq("periodization_id", PLAN)
    .is("borrado_en", null);
  if (vErr) throw vErr;

  const porSemana: Record<string, Record<string, number>> = {};
  for (const h of huecos) {
    const ws = lunesDe(h.fecha);
    const c = (porSemana[ws] ??= {});
    const mc = semanaId.get(ws) ?? null;
    const yaEsta = mc != null && (vivos ?? []).some((v) => v.microcycle_id === mc && v.day_of_week === h.dia && v.titulo === h.titulo);
    const choca = mc != null && !yaEsta && (vivos ?? []).some((v) => v.microcycle_id === mc && v.day_of_week === h.dia && v.discipline === h.disciplina);
    const estado = yaEsta ? "ya_estaba" : choca ? "choca_con_uno_suyo" : mc == null && APPLY ? "sin_semana" : "nuevo";
    c[estado] = (c[estado] ?? 0) + 1;
    if (estado === "nuevo") c[h.categoria] = (c[h.categoria] ?? 0) + 1;
    if (estado === "choca_con_uno_suyo") console.log(`  no se pone (choca): ${h.fecha} ${h.disciplina} ${JSON.stringify(h.titulo.slice(0, 60))}`);
    if (!APPLY || estado !== "nuevo" || !mc) continue;
    const r = await ponerHueco(db, { planId: PLAN, microcycleId: mc, dia: h.dia, titulo: h.titulo, disciplina: h.disciplina, duracionPedidaS: h.duracionS, distanciaPedidaM: h.distanciaM });
    if (!r.ok) throw new Error(`poner el hueco del ${h.fecha}: ${r.error}`);
    creados.push({ id: r.data.id, fecha: h.fecha, disciplina: h.disciplina, categoria: h.categoria });
    copia();
  }
  for (const [ws, c] of Object.entries(porSemana).sort()) console.log(`  ${ws}  ${JSON.stringify(c)}`);
  if (APPLY && BACKUP) {
    copia();
    console.log(`\n${creados.length} huecos creados. Copia para deshacer: ${BACKUP}`);
  }
}

/** Lo común de los dos atletas, con el mismo casado que al poner los huecos. */
async function loComun(cliente: Parameters<typeof perfilDelAtleta>[0]) {
  const leer = async (athleteId: string) => {
    const per = await perfilDelAtleta(cliente, athleteId);
    if (!per.ok || !per.perfilId) throw new Error(`Sin seudónimo en el corpus: ${athleteId}`);
    const r = await leerSesionesDelPerfil<SesionPlanificada>(
      cliente,
      per.perfilId,
      "workout_day, tipo, titulo, descripcion, duracion_planificada_h, distancia_planificada_m",
      { desde: DESDE!, hasta: HASTA! },
    );
    if (r.error) throw new Error(r.error.message ?? "leer sesiones");
    return r.filas;
  };
  return huecosComunes(await leer(REFERENCIA!), await leer(COMPARAR!));
}

/** `--rellenar-distancia`: los metros de TP en los huecos que ya están (ver la cabecera). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function rellenarDistancia(sb: SupabaseClient<any>, cliente: Parameters<typeof perfilDelAtleta>[0]) {
  const huecos = await loComun(cliente);
  const { data: mesos } = await sb.from("mesocycles").select("id").eq("periodization_id", PLAN!);
  const { data: micros } = await sb
    .from("microcycles")
    .select("id, week_start")
    .in("mesocycle_id", (mesos ?? []).map((m) => m.id as string));
  const semanaId = new Map((micros ?? []).map((m) => [m.week_start as string, m.id as string] as const));
  const { data: vivos, error } = await sb
    .from("group_plan_slots")
    .select("id, microcycle_id, day_of_week, titulo, distancia_pedida_m")
    .eq("periodization_id", PLAN!)
    .is("borrado_en", null);
  if (error) throw error;
  const usados = new Set<string>();
  const cambios: Array<{ id: string; fecha: string; distancia: number }> = [];
  const cuenta: Record<string, number> = {};
  for (const h of huecos) {
    const mc = semanaId.get(lunesDe(h.fecha));
    const v = (vivos ?? []).find(
      (x) => !usados.has(x.id as string) && x.microcycle_id === mc && x.day_of_week === h.dia && x.titulo === h.titulo,
    );
    const estado = !v ? "sin_hueco" : v.distancia_pedida_m != null ? "ya_tenia" : h.distanciaM == null ? "tp_sin_metros" : "rellenar";
    cuenta[estado] = (cuenta[estado] ?? 0) + 1;
    if (v) usados.add(v.id as string);
    if (estado === "rellenar") cambios.push({ id: v!.id as string, fecha: h.fecha, distancia: h.distanciaM! });
  }
  console.log("DISTANCIA:", JSON.stringify(cuenta));
  for (const c of cambios) console.log(`  ${c.fecha}  ${c.id}  ${c.distancia} m`);
  if (!APPLY) return;
  writeFileSync(BACKUP!, JSON.stringify({ creado_en: new Date().toISOString(), plan: PLAN, distanciaRellenada: cambios }, null, 2));
  for (const c of cambios) {
    const { error: uErr } = await sb
      .from("group_plan_slots")
      .update({ distancia_pedida_m: c.distancia })
      .eq("id", c.id)
      .is("distancia_pedida_m", null);
    if (uErr) throw uErr;
  }
  console.log(`
${cambios.length} huecos con su distancia. Copia: ${BACKUP}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
