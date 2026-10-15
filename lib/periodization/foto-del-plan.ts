/**
 * foto-del-plan.ts — LA LECTURA de la Foto de SOLO LECTURA de un plan: la
 * Foto (`fetchPeriodizationFoto`, con lo PUESTO en cada semana en
 * `weeks[].plan_puesto`) y lo único más que necesita para pintarse sola, si el
 * entrenador tiene encendida la fila «Test» (función en reserva).
 *
 * Es el par de `components/periodization/foto-del-plan-solo-lectura.tsx`:
 * `cargarFotoDelPlan(planId)` en la página (servidor) y
 * `<FotoDelPlanSoloLectura leida={…} />` para pintarla. Pensado para colgarse de
 * cualquier pantalla que tenga el id del plan (hoy, el lado «Foto» del mapa de
 * temporada del atleta); no sabe de dueños ni de rutas.
 *
 * Los estados son explícitos, como `leerMapaDelAtleta`: `no_existe`, `error`
 * (un fallo de lectura NO se pinta como «no hay foto») y `ok`.
 */

import "server-only";

import { esVisible } from "@/lib/ajustes/funciones-en-reserva";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { fetchPeriodizationFoto, type PeriodizationFoto } from "./fetch-foto";

export type FotoDelPlanLeida =
  | { estado: "ok"; foto: PeriodizationFoto; mostrarTest: boolean }
  | { estado: "no_existe" }
  | { estado: "error"; mensaje: string };

/** La Foto del plan `planId`, lista para `<FotoDelPlanSoloLectura>`. Nunca lanza. */
export async function cargarFotoDelPlan(planId: string): Promise<FotoDelPlanLeida> {
  try {
    const [foto, reserva] = await Promise.all([fetchPeriodizationFoto(planId), leerFuncionesEnReserva()]);
    if (!foto) return { estado: "no_existe" };
    return { estado: "ok", foto, mostrarTest: esVisible(reserva, "semana_test") };
  } catch (err) {
    console.error("[cargarFotoDelPlan]", err);
    return { estado: "error", mensaje: err instanceof Error ? err.message : "Error de lectura" };
  }
}
