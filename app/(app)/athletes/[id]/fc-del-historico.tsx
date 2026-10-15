import { createClient } from "@/lib/supabase/server";
import { leerFcDelHistorico } from "@/lib/athletes/fc-del-historico-queries";
import { proponerFc } from "@/lib/athletes/fc-del-historico";
import { FcDelHistorico } from "@/components/athletes/fc-del-historico";

/**
 * La FC del histórico en la ficha (server component): lee las actividades de
 * los 12 meses que acaban en la última (`leerFcDelHistorico`), decide qué
 * proponer (`proponerFc`) y lo pinta (`FcDelHistorico`).
 *
 * Va en un `<Suspense fallback={null}>` desde la ficha: el caso normal es no
 * tener nada que decir, y la ficha no espera a esta lectura.
 *
 * CALLA, sin decir «no hay datos», cuando la consulta falla (un fallo no es un
 * atleta sin histórico) o cuando el histórico no sostiene ninguna cifra. Quien
 * la pinta NO la pinta si no se pudo leer la FC guardada: sin saber qué hay, se
 * propondría encima de algo que quizá ya existe.
 *
 * Lo pinta `app/(app)/athletes/[id]/page.tsx`.
 */
export async function FcDelHistoricoDeLaFicha({
  athleteId,
  sexo,
  actual,
}: {
  athleteId: string;
  /** `athletes.gender`, texto libre. */
  sexo: unknown;
  actual: { maxHr: number | null; thresholdHr: number | null };
}) {
  const supabase = await createClient();
  const lectura = await leerFcDelHistorico(supabase, athleteId);
  if (!lectura.ok) {
    console.warn("[ficha.fcDelHistorico] no se pudo leer el histórico:", lectura.error);
    return null;
  }

  const propuesta = proponerFc({
    actividades: lectura.actividades,
    ultimaActividad: lectura.ultimaActividad,
    ahora: new Date(),
    sexo,
    actual,
  });
  if (!propuesta) return null;

  return <FcDelHistorico athleteId={athleteId} propuesta={propuesta} />;
}
