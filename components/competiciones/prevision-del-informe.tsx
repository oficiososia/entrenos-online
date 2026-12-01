import "server-only";

/**
 * La previsión de D-2 de UN informe (servidor): lee su foto (la pendiente, o
 * la abierta para revisar mientras su versión siga abierta) y pinta la
 * tarjeta «Previsión actualizada» (`prevision-actualizada.tsx`). Sin foto, o
 * sin la migración 47, no pinta nada. La monta `app/(app)/competiciones/[id]/page.tsx`.
 */
import { leerPrevisionDelInforme } from "@/lib/preparacion-carrera/prevision/servidor";
import type { ClienteDelCatalogo } from "@/lib/preparacion-carrera/catalogo-queries";
import { createClient } from "@/lib/supabase/server";

import { PrevisionActualizada } from "./prevision-actualizada";

export async function PrevisionDelInforme({ informeId, versionBorrador, porNexo }: { informeId: string; versionBorrador: number | null; porNexo: boolean }) {
  const r = await leerPrevisionDelInforme((await createClient()) as unknown as ClienteDelCatalogo, informeId);
  const p = r.ok ? r.datos : null;
  if (!p || (p.estado !== "pendiente" && p.estado !== "en_revision")) return null;
  // La que se abrió para revisar solo mientras esa versión siga abierta (si se aprobó o descartó, ya no toca).
  if (p.estado === "en_revision" && (p.version_n === null || p.version_n !== versionBorrador)) return null;
  return (
    <PrevisionActualizada
      datos={{
        id: p.id,
        informeId,
        estado: p.estado,
        tipo: p.tipo,
        diasAntes: p.dias_antes,
        consultadoAt: p.consultado_at,
        resumen: p.resumen,
        versionN: p.version_n,
        porNexo,
      }}
    />
  );
}
