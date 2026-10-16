/**
 * foto-del-plan.ts — LA LECTURA de la Foto de SOLO LECTURA de un plan: la
 * Foto (`fetchPeriodizationFoto`), lo PUESTO en cada semana
 * (`weeks[].plan_puesto`) y lo único más que necesita para pintarse sola, si
 * el entrenador tiene encendida la fila «Test» (función en reserva).
 *
 * Lo puesto se lee con la lectura ÚNICA de las asignaciones de un plan
 * (`fetchAsignacionesDeSemanas`) y se cuenta con la cuenta única
 * (`totales-por-disciplina.ts`, vía `foto-plan-puesto.ts`): la Foto dice lo
 * mismo que la columna TOTAL de cada semana. Si esa lectura falla, las semanas
 * se quedan SIN `plan_puesto` y la Foto lleva el aviso `plan_puesto` en
 * `data_issues`: sus filas pintan «no disponible», nunca «0».
 *
 * Es el par de `components/periodization/foto-del-plan-solo-lectura.tsx`:
 * `cargarFotoDelPlan(planId)` en la página (servidor) y
 * `<FotoDelPlanSoloLectura leida={…} />` para pintarla. Hoy la monta el lado
 * «Foto» de `/athletes/[id]/temporada` (`?vista=foto`); no sabe de dueños ni
 * de rutas.
 *
 * Los estados son explícitos, como `leerMapaDelAtleta`: `no_existe`, `error`
 * (un fallo de lectura NO se pinta como «no hay foto») y `ok`.
 */

import "server-only";

import { esVisible } from "@/lib/ajustes/funciones-en-reserva";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { fetchAsignacionesDeSemanas, type SemanaConAsignaciones } from "./asignaciones-de-semanas-queries";
import { fetchPeriodizationFoto, type PeriodizationFoto } from "./fetch-foto";
import type { FotoDataIssue } from "./fetch-foto-core";
import { PLAN_PUESTO_VACIO, planPuestoPorSemana } from "./foto-plan-puesto";
import type { MapaDelAtletaLeido } from "./mapa-temporada/fuente-del-atleta";

export type FotoDelPlanLeida =
  | { estado: "ok"; foto: PeriodizationFoto; mostrarTest: boolean }
  | { estado: "no_existe" }
  | { estado: "error"; mensaje: string };

/**
 * La Foto con lo puesto en cada semana; si no se pudo leer, sin él y con su
 * aviso. Con `yaLeidas` (las asignaciones del plan que leyó el mapa para su
 * forma: `asignacionesDelPlan`) no se leen otra vez; `null` ahí = esa lectura
 * falló.
 */
async function conLoPuesto(
  planId: string,
  foto: PeriodizationFoto,
  yaLeidas?: SemanaConAsignaciones[] | null,
): Promise<PeriodizationFoto> {
  const bloques = [...new Set(foto.weeks.map((w) => w.mesocycle_id))];
  let fallo: string | null = null;
  let puesto: ReturnType<typeof planPuestoPorSemana> | null = null;
  try {
    if (yaLeidas !== undefined) {
      if (yaLeidas === null) fallo = "No se pudieron leer los entrenos puestos.";
      else puesto = planPuestoPorSemana(yaLeidas.flatMap((s) => s.assignments));
    } else {
      const leidas = await fetchAsignacionesDeSemanas(planId, bloques);
      if (leidas.dataIssues.length > 0) fallo = leidas.dataIssues.map((i) => i.message).join(" · ");
      else puesto = planPuestoPorSemana(leidas.semanas.flatMap((s) => s.assignments));
    }
  } catch (err) {
    console.error("[cargarFotoDelPlan] lo puesto", err);
    fallo = err instanceof Error ? err.message : "Error de lectura";
  }
  if (!puesto) {
    const issue: FotoDataIssue = { query: "plan_puesto", message: fallo ?? "" };
    return { ...foto, data_issues: [...(foto.data_issues ?? []), issue] };
  }
  const deLaSemana = puesto;
  return {
    ...foto,
    weeks: foto.weeks.map((w) => ({ ...w, plan_puesto: deLaSemana.get(w.microcycle_id) ?? PLAN_PUESTO_VACIO })),
  };
}

/**
 * La Foto del plan `planId`, lista para `<FotoDelPlanSoloLectura>`. Con
 * `opts.mapa` (el mapa de temporada del atleta, ya leído por la página) la
 * forma y lo puesto salen de él: ni el mapa ni las asignaciones se leen dos
 * veces. Nunca lanza.
 */
export async function cargarFotoDelPlan(
  planId: string,
  opts: { mapa?: MapaDelAtletaLeido | null } = {},
): Promise<FotoDelPlanLeida> {
  try {
    const delMapa = opts.mapa?.estado === "ok" && opts.mapa.plan?.id === planId ? opts.mapa : null;
    const [foto, reserva] = await Promise.all([
      fetchPeriodizationFoto(planId, delMapa ? { mapa: delMapa } : undefined),
      leerFuncionesEnReserva(),
    ]);
    if (!foto) return { estado: "no_existe" };
    return {
      estado: "ok",
      foto: await conLoPuesto(planId, foto, delMapa?.asignacionesDelPlan),
      mostrarTest: esVisible(reserva, "semana_test"),
    };
  } catch (err) {
    console.error("[cargarFotoDelPlan]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
