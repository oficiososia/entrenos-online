/**
 * `describeQueryError` y `throwOnQueryError`: convierten un error de PostgREST
 * en una excepción con mensaje útil (el porqué, abajo).
 *
 * Lo llaman `lib/athletes/queries.ts` y `lib/athletes/roster-queries.ts`.
 */
import "server-only";

import type { PostgrestError } from "@supabase/supabase-js";

/**
 * query-errors.ts — UNA sola forma de convertir un error de PostgREST en una
 * excepción que diga algo.
 *
 * Antes vivían DOS copias idénticas de `throwOnQueryError`, una en
 * `lib/athletes/queries.ts` y otra en `lib/athletes/roster-queries.ts`, y las
 * dos producían el mismo mensaje inútil cuando PostgREST no devolvía cuerpo:
 *
 *     [countTestAthletes]:  (código ?)
 *
 * Un error que no dice nada es casi tan malo como un error tragado — la misma
 * familia que audit/errores-tragados-como-vacio (engram, proyecto
 * entrenos-online), donde "la consulta falló" se enseñaba como "no hay datos".
 *
 * POR QUÉ EL MENSAJE VENÍA VACÍO (medido contra el PostgREST real, no
 * deducido): una consulta de solo recuento (`{ count: "exact", head: true }`)
 * pide una respuesta SIN CUERPO. Si esa consulta falla, no hay JSON que
 * parsear, así que supabase-js entrega literalmente `{ message: "" }` — sin
 * `code`, sin `details`, sin `hint`. La MISMA consulta sin `head: true`
 * devuelve el diagnóstico entero. Comprobado:
 *
 *     head: true   → { count: null, status: 401, error: { message: "" } }
 *     head: false  → { count: null, status: 401, error: {
 *                        code: "PGRST301",
 *                        message: "No suitable key or wrong key type",
 *                        details: "None of the keys was able to decode the JWT" } }
 *
 * De ahí las dos consecuencias que gobiernan este fichero:
 *
 *   1. Cuando el cuerpo viene vacío, el ÚNICO dato que queda es el `status`
 *      HTTP de la respuesta. Por eso `origen.status` no es opcional: no se
 *      puede "olvidar" pasarlo, lo exige el compilador.
 *   2. Un 401/403 no es un fallo de lectura, es una sesión RECHAZADA. Se
 *      nombra como tal para que nadie vuelva a buscar el problema en la
 *      consulta, en la RLS o en los datos — como pasó con
 *      `[countTestAthletes]`, cuya consulta era correcta y devolvía 13 filas
 *      con permisos plenos.
 *
 * OJO — que no haya sesión NO produce este error: un cliente con la anon key y
 * sin sesión pasa la RLS y recibe `{ count: 0, error: null }`, porque la RLS
 * FILTRA, no rechaza. Para llegar a un 401 hace falta un JWT presente y
 * rechazado (caducado o inválido). Esa distinción está en las pruebas.
 */

/** Lo mínimo que necesitamos de un error de PostgREST. */
export type QueryErrorLike = Pick<PostgrestError, "code" | "message">;

/**
 * De dónde venía la consulta que falló. AMBOS campos son obligatorios a
 * propósito: son justo los que el mensaje necesita cuando el error viene
 * vacío, y una regla que el llamante tiene que ACORDARSE de aplicar acaba
 * divergiendo. Aquí se acuerda el compilador.
 */
export interface OrigenDeConsulta {
  /** Tabla (o vista) contra la que iba la consulta: `"athletes"`. */
  tabla: string;
  /**
   * `status` HTTP de la respuesta de PostgREST — el mismo objeto del que sale
   * `error`: `const { data, error, status } = await supabase.from(…)`.
   *
   * `number | undefined` y no `number?`: escribir `status` es obligatorio,
   * aunque el valor pueda no existir (por ejemplo en un test que solo simula
   * el error). Así nadie lo omite sin darse cuenta.
   */
  status: number | undefined;
}

/** 401/403: el JWT llegó y Supabase lo rechazó. No es un fallo de lectura. */
function esSesionRechazada(status: number | undefined): boolean {
  return status === 401 || status === 403;
}

/**
 * El texto del error, sin lanzarlo. Separado de `throwOnQueryError` para poder
 * probarlo directamente, sin `try`/`catch` alrededor.
 */
export function describeQueryError(
  context: string,
  error: QueryErrorLike,
  origen: OrigenDeConsulta,
): string {
  const detalle = error.message?.trim() ?? "";
  const cabecera = `[${context}] ${origen.tabla}`;

  // Caso normal: PostgREST sí mandó cuerpo. Se conserva el mensaje y el código
  // TAL CUAL — un 57014 (statement timeout) tiene que seguir siendo grepeable.
  if (detalle !== "") {
    return `${cabecera}: ${detalle} (código ${error.code ?? "?"})`;
  }

  // Cuerpo vacío: lo único que queda es el status.
  if (esSesionRechazada(origen.status)) {
    return (
      `${cabecera}: Supabase RECHAZÓ la sesión (HTTP ${origen.status}) — ` +
      `token caducado o inválido, hay que volver a iniciar sesión. ` +
      `La consulta y la RLS no tienen nada que ver. ` +
      `Sin cuerpo que parsear (consulta de solo recuento, head: true), ` +
      `por eso no hay mensaje ni código.`
    );
  }

  if (origen.status !== undefined) {
    return (
      `${cabecera}: la consulta falló SIN DETALLE (HTTP ${origen.status}) — ` +
      `respuesta sin cuerpo (consulta de solo recuento, head: true): ` +
      `no hay mensaje ni código que enseñar. ` +
      `Para verlo entero, repite la consulta sin \`head: true\`.`
    );
  }

  return (
    `${cabecera}: la consulta falló SIN DETALLE y sin status HTTP — ` +
    `ni mensaje, ni código, ni estado.`
  );
}

/**
 * Propaga un error GENUINO de PostgREST como excepción. `null`/`undefined` no
 * hacen nada: llamarla siempre, y que ella decida, es lo que evita que un
 * fallo se convierta en `[]`/`0` por descuido.
 *
 * Un `[]`/`0` queda reservado a "columna ausente" (`isMissingColumnError`,
 * degradación conocida) o a un cero CONFIRMADO.
 */
export function throwOnQueryError(
  context: string,
  error: QueryErrorLike | null | undefined,
  origen: OrigenDeConsulta,
): void {
  if (!error) return;
  const mensaje = describeQueryError(context, error, origen);
  // El objeto crudo va al log además del texto: cuando SÍ trae `details`/`hint`
  // (los que no caben en el mensaje) siguen estando a un vistazo.
  console.error(mensaje, { error, status: origen.status });
  throw new Error(mensaje);
}
