/**
 * plan-viejo.ts — ADÓNDE VA una dirección vieja de un plan
 * (`/periodization/[id]`, `/periodization/[id]/temporada`,
 * `/periodization/[id]/objetivos`, con o sin `?tab=`). La pantalla del plan
 * desapareció el 15-oct-2026: un plan vive en la pantalla de su dueño
 * (`rutaDelPlan`), así que esas rutas solo redirigen, y esto decide adónde:
 *   · plan de un atleta → su temporada (`?tab=foto` → la vista Foto);
 *   · plan de un grupo → la pestaña Temporada de su ficha;
 *   · `/objetivos` con «Objetivos de los bloques» encendida (función en
 *     reserva) → su sección de la página de reserva, como redirección
 *     TEMPORAL (el destino depende de un interruptor); el resto, PERMANENTE;
 *   · un plan que no existe (o no es tuyo, RLS) → `no_existe`; un fallo de
 *     lectura → `error` (nunca se pinta como «no existe»).
 *
 * Lo llaman las tres páginas de `app/(app)/periodization/[id]/`. Nunca lanza.
 */

import "server-only";

import { createClient } from "@/lib/supabase/server";
import { esVisible } from "@/lib/ajustes/funciones-en-reserva";
import { leerFuncionesEnReserva } from "@/lib/ajustes/funciones-en-reserva-queries";
import { duenoDelPlan } from "./mapa-temporada/fuente-del-atleta-queries";
import { rutaDeReservaDelPlan } from "./reserva-del-plan";
import { rutaDelPlan } from "./ruta-del-plan";

const UUID = /^[0-9a-f-]{36}$/i;

export type DestinoDelPlanViejo =
  | { tipo: "permanente" | "temporal"; destino: string }
  | "no_existe"
  | "error";

export async function destinoDelPlanViejo(
  planId: string,
  opts: { subruta?: "temporada" | "objetivos"; pestana?: string | string[] } = {},
): Promise<DestinoDelPlanViejo> {
  if (!UUID.test(planId)) return "no_existe";
  try {
    const dueno = await duenoDelPlan(await createClient(), planId);
    if (dueno === null) return "no_existe";
    if (dueno === "error") return "error";
    if (opts.subruta === "objetivos" && "athleteId" in dueno) {
      if (esVisible(await leerFuncionesEnReserva(), "objetivos_bloques")) {
        return { tipo: "temporal", destino: rutaDeReservaDelPlan(dueno.athleteId, planId, "objetivos_bloques") };
      }
    }
    const pestana = Array.isArray(opts.pestana) ? opts.pestana[0] : opts.pestana;
    const destino = rutaDelPlan(
      { id: planId, athleteId: "athleteId" in dueno ? dueno.athleteId : null, groupId: "grupoId" in dueno ? dueno.grupoId : null },
      { vista: pestana === "foto" ? "foto" : "mapa" },
    );
    return { tipo: "permanente", destino };
  } catch (err) {
    console.error("[destinoDelPlanViejo]", err);
    return "error";
  }
}
