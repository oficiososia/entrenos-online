/**
 * Token de concurrencia optimista para el contenido "pisable" de un workout.
 *
 * "Pulir con experto" (Modo B, propone-no-pisa) revisa un workout, muestra una
 * propuesta y, si el coach la acepta, la aplica con `applySwimVariation`
 * (mode="replace"). Entre revisar y aceptar puede pasar tiempo: si el mismo
 * entreno se edita en otra pestaña, aceptar pisaría esa edición sin avisar.
 *
 * Como `workouts` NO tiene columna `updated_at`, capturamos un HASH del
 * contenido que el "replace" sobrescribe (`structure` + `description` +
 * `structure_status`) al abrir el diálogo y lo re-verificamos justo antes de
 * aplicar. Si el hash cambió → el entreno cambió → no pisamos.
 *
 * NO es un módulo "use server": exporta helpers síncronos que comparten la
 * server action de revisión y la de aplicación (así el hash se calcula IGUAL en
 * ambos lados y no hay falsos "cambió").
 */

import type { Json } from "@/lib/database.types";

/** Serialización estable (claves ordenadas) para un hash determinista. */
function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map(stableStringify).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return (
    "{" +
    keys.map((k) => JSON.stringify(k) + ":" + stableStringify(obj[k])).join(",") +
    "}"
  );
}

/** FNV-1a de 32 bits en hex — barato, estable y suficiente para detectar ediciones. */
function fnv1a(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Los campos que un "replace" sobrescribe — lo que hay que vigilar. */
export interface WorkoutContentSnapshot {
  structure: Json | null | undefined;
  description: string | null | undefined;
  structure_status: string | null | undefined;
}

/**
 * Hash del contenido "pisable" de un workout. Idéntico entrada → idéntico hash;
 * cualquier edición de structure/description/structure_status lo cambia.
 */
export function hashWorkoutContent(snap: WorkoutContentSnapshot): string {
  return fnv1a(
    stableStringify({
      structure: snap.structure ?? null,
      description: snap.description ?? "",
      structure_status: snap.structure_status ?? "",
    }),
  );
}
