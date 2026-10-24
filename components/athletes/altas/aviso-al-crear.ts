"use client";

/**
 * El aviso tras «Crear atleta» / «Completar ficha». El entrenador acaba en la
 * ficha del atleta, donde está el botón de su enlace de acceso
 * (`components/athletes/acceso-a-su-app.tsx`). Si algo no se guardó, lo dice.
 * Lo usan `ficha-del-alta.tsx` y `completar-la-ficha.tsx`.
 */

import { toast } from "sonner";

export function avisarAlCrear(e: { titulo: string; noGuardado: string[] }) {
  if (e.noGuardado.length === 0) {
    toast.success(`${e.titulo}.`, { duration: 6_000 });
    return;
  }
  toast.warning(`${e.titulo}. No se guardó: ${e.noGuardado.join(", ")}.`, { duration: 15_000 });
}
