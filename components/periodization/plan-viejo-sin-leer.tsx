/**
 * plan-viejo-sin-leer.tsx — lo que pintan las direcciones viejas de un plan
 * (`app/(app)/periodization/[id]/`) cuando no se pudo leer de quién es: el
 * aviso de lectura de siempre, nunca un «no existe».
 */

import { ReadErrorBanner } from "@/components/errores/read-error-banner";

export function PlanViejoSinLeer() {
  return (
    <div className="mx-auto w-full max-w-screen-2xl px-4 py-4 sm:px-6">
      <ReadErrorBanner titulo="No se pudo leer el plan" queNoConcluir="No significa que no exista." />
    </div>
  );
}
