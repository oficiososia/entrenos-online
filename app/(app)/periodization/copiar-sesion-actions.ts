"use server";

/**
 * COPIAR UNA SESIÓN, UN DÍA O UNA SEMANA. **Solo lee.** Acciones finas: auth,
 * cliente con la RLS del entrenador, y el compositor de
 * `lib/publish/componer-sesion-core.ts` (el mismo que usa la publicación en
 * intervals.icu, para que lo que él copia y lo que llega al reloj sean lo
 * mismo). El texto final lo arma `lib/publish/sesion-para-pegar.ts` en el
 * navegador, con las asignaciones que la semana ya tiene en memoria.
 *
 * Los TIPOS se importan de `componer-sesion-core.ts`, no de aquí: un fichero
 * `"use server"` solo puede exportar funciones (un `export type { … }`
 * reexportado rompe el cargador de acciones de Next en ejecución, y tsc no lo ve).
 */

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  componerSesionConCliente,
  type ActionResult,
  type ComponerSesionInput,
  type SesionCompletaParaCopiar,
} from "@/lib/publish/componer-sesion-core";
import { atletaDelMicrociclo, biciEnRodilloDeLasFechas } from "@/lib/publish/bici-en-rodillo-queries";

/** Compone la sesión completa de una asignación (o de un entreno suelto) para copiarla. */
export async function componerSesionParaCopiar(
  entrada: ComponerSesionInput,
): Promise<ActionResult<SesionCompletaParaCopiar>> {
  try {
    await requireCoach();
  } catch {
    return { ok: false, error: "Sesión caducada: vuelve a entrar para copiar el entreno." };
  }
  const supabase = await createClient();
  return componerSesionConCliente(supabase, entrada);
}

/** Una entrada de `componerSesionesParaPegar`: la de una sesión + su clave (la asignación o el hueco). */
export type EntradaParaPegar = ComponerSesionInput & { clave: string };

/** Tope de sesiones por llamada: una semana real son 10-20; un mes entero no se copia de un toque. */
const MAXIMO_DE_SESIONES = 40;

/**
 * Las sesiones de un DÍA o de una SEMANA, compuestas de una vez (una sola
 * comprobación de sesión y un solo cliente). Cada una sale con su resultado:
 * un fallo de lectura de una no tumba las demás, y se devuelve tal cual para
 * que la pantalla lo diga —nunca como «no hay calentamiento»—.
 */
export async function componerSesionesParaPegar(
  entradas: EntradaParaPegar[],
): Promise<ActionResult<Record<string, ActionResult<SesionCompletaParaCopiar>>>> {
  if (!Array.isArray(entradas) || entradas.length === 0) return { ok: true, data: {} };
  if (entradas.length > MAXIMO_DE_SESIONES) {
    return { ok: false, error: `Demasiadas sesiones de una vez (${entradas.length}).` };
  }
  try {
    await requireCoach();
  } catch {
    return { ok: false, error: "Sesión caducada: vuelve a entrar para copiar." };
  }
  const supabase = await createClient();
  const resultados = await Promise.all(
    entradas.map(async ({ clave, ...entrada }) => {
      try {
        return [clave, await componerSesionConCliente(supabase, entrada)] as const;
      } catch (err) {
        console.error("[componerSesionesParaPegar] fallo componiendo", clave, err);
        return [clave, { ok: false as const, error: "No se pudo componer esta sesión." }] as const;
      }
    }),
  );
  return { ok: true, data: Object.fromEntries(resultados) };
}

/**
 * Las fechas de esa semana en las que su bici va SOLO en rodillo por lesión
 * (clavícula con rodillo, 24-oct): «Copiar» lleva entonces la línea «En
 * rodillo» en la bici de esos días, como lo que viaja al reloj. Misma regla y
 * misma lectura de lesiones (`lib/publish/bici-en-rodillo-queries.ts`). Si no
 * se pueden leer, error: no se copia sin saberlo.
 */
export async function biciEnRodilloParaCopiar(
  microcycleId: string,
  fechas: string[],
): Promise<ActionResult<string[]>> {
  if (typeof microcycleId !== "string" || !microcycleId || !Array.isArray(fechas)) {
    return { ok: false, error: "Semana no válida." };
  }
  if (fechas.length === 0) return { ok: true, data: [] };
  try {
    await requireCoach();
  } catch {
    return { ok: false, error: "Sesión caducada: vuelve a entrar para copiar." };
  }
  const supabase = await createClient();
  const NO_LEIDAS = "No he podido leer sus lesiones: no copio sin saber si la bici va en rodillo.";
  const atleta = await atletaDelMicrociclo(supabase, microcycleId);
  if (!atleta.ok) return { ok: false, error: NO_LEIDAS };
  if (!atleta.athleteId) return { ok: true, data: [] };
  const r = await biciEnRodilloDeLasFechas(supabase, atleta.athleteId, "entrenador", fechas);
  if (!r.ok) return { ok: false, error: NO_LEIDAS };
  return { ok: true, data: [...r.fechas].sort() };
}
