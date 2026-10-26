/**
 * MEDIR UNA NOTACIÓN SUELTA — el `medir` que `unificarEntreno` recibe cuando
 * quien compone el fichero es el SERVIDOR.
 *
 * Vive aparte de `entreno-unificado.ts` por una sola razón, y es de peso:
 * importar `parseWorkoutDescription` arrastra ~2.900 líneas de parser, y el
 * unificador lo usan también componentes de cliente (el detalle de la
 * asignación predice ahí, sin ida y vuelta, si la sesión saldrá con gráfica).
 * Separando el fichero, el navegador se queda con el unificador y el parser no
 * cruza. Es el mismo cuidado que ya documenta `zwo-assignment.ts`… con la
 * diferencia de que aquí sí hace falta el parser, así que lo que se aparta es
 * el import, no la lógica.
 *
 * ── POR QUÉ SE PUEDE MEDIR AL EXPORTAR ──────────────────────────────────────
 * Sus piezas de calentamiento y vuelta a la calma **no guardan árbol**: los 231
 * segmentos de sus 124 piezas son los 231 texto suelto en `custom_description`
 * (medido el 2026-08-28, solo lectura). Sin medir ese texto, el calentamiento
 * que él asoció no puede dibujar un solo paso en el fichero.
 *
 * Y medir aquí es SEGURO porque **no escribe nada**: se compone en memoria y se
 * sirve. La regla de esta casa que hay que respetar es la otra —re-parsear al
 * GUARDAR machaca las estructuras sembradas a mano—, y ésta no la toca. Mismo
 * precedente, y por el mismo motivo, que `contexto-ejecucion.ts`.
 */

import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import type { MedirNotacion } from "@/lib/publish/entreno-unificado";
import type { Step } from "@/lib/workouts/structure";

/**
 * El `medir` de una disciplina: notación → pasos, o `null` si el parser no
 * saca nada medible.
 *
 * Devolver `null` NO es un fallo ni se traga nada: la notación sigue viajando
 * ENTERA en la descripción del fichero (ver `unificarEntreno`). De sus 231
 * segmentos de pieza, el parser mide 175 y se rinde en 54; esos 54 llegan
 * escritos y legibles, que es exactamente lo que él pidió — «la notación tal
 * cual» — en vez de un hueco.
 */
export function medirNotacion(discipline: DisciplineCode): MedirNotacion {
  return (notacion: string): Step[] | null => {
    const texto = notacion.trim();
    if (!texto) return null;
    const parseado = parseWorkoutDescription(texto, discipline);
    const pasos = parseado.structure?.steps;
    return pasos && pasos.length > 0 ? pasos : null;
  };
}

/**
 * El `medir` ESTRICTO: pasos solo si el lector lee el texto ENTERO
 * (`status: "parsed"`, la misma vara que `leerPrincipal` del marco,
 * `lib/workouts/marco-del-entreno.ts`); si deja algo sin leer, `null`.
 *
 * Es el de un Libre sin marco al publicarlo (`icu-payload.ts`): ahí el texto
 * es la sesión entera, y unos pasos a medias llegarían al reloj como si fueran
 * todo el entreno. Mejor sin pasos —tipo, duración y su texto— que con pasos
 * inventados por omisión.
 */
export function medirNotacionEntera(discipline: DisciplineCode): MedirNotacion {
  return (notacion: string): Step[] | null => {
    const texto = notacion.trim();
    if (!texto) return null;
    const parseado = parseWorkoutDescription(texto, discipline);
    if (parseado.status !== "parsed") return null;
    const pasos = parseado.structure?.steps;
    return pasos && pasos.length > 0 ? pasos : null;
  };
}
