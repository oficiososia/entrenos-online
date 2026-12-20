/**
 * lib/periodization/sesion-opcional.ts — LA MARCA «OPCIONAL» de una sesión
 * (decisión 15 de docs/auditoria-2026-12/DECISIONES-PERIODIZACION.md; fase 6
 * de docs/periodizacion-plan.md): una sesión opcional no cuenta como no hecha
 * ni suma a lo previsto; si se hace, lo hecho sí cuenta.
 *
 * Vive en dos columnas de la migración 20261220150000_periodizacion_rediseno:
 * `workout_assignments.opcional` (la del atleta) y `group_plan_slots.opcional`
 * (la del grupo, que viaja a cada atleta al «Aplicar»). FAIL-SOFT: sin la
 * migración, ninguna sesión es opcional. El primer 42703 / PGRST204 de un
 * cliente se anota y ese cliente ya no la pide (el patrón de
 * `lib/grupos/plan-del-grupo-queries.ts`); por cliente, no por proceso.
 *
 * Aquí, lo puro: leer la marca de una fila, los campos que «Aplicar» escribe
 * en la fila del atleta y la detección de la columna. Las escrituras de la
 * marca: `sesion-opcional-escritura.ts`.
 *
 * Lo llaman `asignaciones-de-semanas-queries.ts` (la lectura de la semana),
 * `lib/grupos/plan-del-grupo-queries.ts` (huecos y filas del atleta),
 * `lib/grupos/aplicar-plan.ts` (el planificador), `carga-del-plan.ts` y
 * `lib/grupos/mapa-del-grupo.ts` (lo puesto). Lo prueba `sesion-opcional.test.ts`.
 */

import { isMissingColumnError } from "@/lib/periodization/validation-queue";

export const COLUMNA_OPCIONAL = "opcional";

export const MIGRACION_OPCIONAL = "20261220150000_periodizacion_rediseno";

export const MENSAJE_FALTA_OPCIONAL = `Aún no se puede marcar una sesión como opcional: falta aplicar un cambio en la base de datos (${MIGRACION_OPCIONAL}).`;

type ErrorBD = { code?: string | null; message?: string | null } | null | undefined;

/** ¿Este error es «no existe la columna `opcional`»? */
export function faltaLaColumnaOpcional(error: ErrorBD): boolean {
  if (!error || !isMissingColumnError({ code: error.code ?? "", message: error.message ?? "" })) return false;
  return (error.message ?? "").includes(COLUMNA_OPCIONAL);
}

const clientesSinOpcional = new WeakSet<object>();

/** ¿Ya sabemos que en esta base falta `opcional`? */
export function sinOpcional(supabase: object): boolean {
  return clientesSinOpcional.has(supabase);
}

/** Anota que en esta base falta `opcional` (este cliente ya no la pide). */
export function anotarSinOpcional(supabase: object): void {
  clientesSinOpcional.add(supabase);
}

/**
 * La marca de una fila cruda: `true`/`false` si la consulta trajo la columna;
 * `undefined` si no la trajo (base sin la migración): «no se sabe», que en
 * pantalla y en las cuentas es «no opcional».
 */
export function leerOpcional(fila: object): boolean | undefined {
  if (!(COLUMNA_OPCIONAL in fila)) return undefined;
  return (fila as { opcional?: unknown }).opcional === true;
}

/**
 * Lo que «Aplicar» escribe de la marca en la fila del atleta («crear» y
 * «reemplazar», `lib/grupos/plan-del-grupo-escritura.ts`): la del hueco tal
 * cual. Sin marca conocida (el hueco se leyó sin la columna) no escribe nada:
 * así una base sin la migración no recibe una columna que no tiene. PURA.
 */
export function camposDeOpcional(a: { opcional?: boolean }): { opcional?: boolean } {
  return a.opcional === undefined ? {} : { opcional: a.opcional };
}

/**
 * ¿Suma esta sesión a lo previsto (horas, volumen, TSS)? Una opcional, no;
 * salvo que esté hecha: entonces lo hecho cuenta. PURA.
 */
export function sumaALoPrevisto(s: { opcional?: boolean | null; status?: string | null }): boolean {
  return s.opcional !== true || s.status === "completed";
}
