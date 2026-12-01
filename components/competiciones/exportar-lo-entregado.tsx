/**
 * LO ENTREGADO, PARA LLEVAR (servidor): de la fila del expediente —la que
 * `informe_copiar_a_la_fila` deja al entregar, la MISMA que lee Nexo— y de sus mapas
 * (el perfil por desnivel, `leerMapasDelA4(...).nexo`), el `PlanParaLlevar` que pinta
 * `para-llevar.tsx`. Solo con algo entregado (`estado = listo` y plan): un borrador o
 * una versión sin aprobar no se exporta nunca. Solo SELECT.
 *
 * Lo monta `app/(app)/competiciones/[id]/page.tsx` encima de la revisión.
 */
import { ParaLlevar } from "@/components/competiciones/para-llevar";
import { hayAlgoQueLlevar, planParaLlevar } from "@/lib/preparacion-carrera/exportar/plan-para-llevar";
import { leerMapasDelA4 } from "@/lib/preparacion-carrera/mapa/mapas-del-a4";
import type { InformeDeCarrera } from "@/lib/preparacion-carrera/modelo";
import { createClient } from "@/lib/supabase/server";

export async function ExportarLoEntregado({ expediente }: { expediente: Pick<InformeDeCarrera, "estado" | "version" | "fecha_carrera" | "entradas" | "cifras"> }) {
  const e = expediente;
  if (e.estado !== "listo" || !e.cifras?.plan) return null;
  const mapas = await leerMapasDelA4(await createClient(), { entradas: e.entradas, cifras: e.cifras });
  const plan = planParaLlevar(e, mapas.nexo);
  return hayAlgoQueLlevar(plan) ? <ParaLlevar plan={plan} version={e.version} /> : null;
}
