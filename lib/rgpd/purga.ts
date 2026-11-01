/**
 * La pasada diaria de los plazos de conservación (RGPD): la llama el cron
 * `app/api/cron/rgpd/route.ts`, sin sesión de usuario.
 *
 * `rgpd_purga(secreto, cortes)` (migración 20261101180000), con las fechas de
 * corte de `lib/rgpd/plazos.ts`: vacía los datos de las altas resueltas, borra
 * por completo a los atletas de baja desde antes del corte (el mismo borrado
 * interno que «Eliminar atleta») y devuelve los ficheros que siguen en la cola.
 *
 * Esos ficheros NO se quitan aquí: el cron no tiene sesión, y la policy de la
 * cola solo deja quitarlos a la sesión que pidió el borrado (nunca a la clave
 * anon: son fotos y audios del chat, posiblemente de salud). Se devuelven y se
 * registran como PENDIENTES hasta que el responsable decida cómo quitarlos
 * (docs/legal/PENDIENTE-responsable.md).
 *
 * El secreto de la base (`RGPD_PURGA_DB_SECRET`) es el patrón de la traída de
 * intervals.icu: RPC SECURITY DEFINER que valida un secreto, no una clave de
 * servicio (`lib/supabase/no-service-role-in-runtime.test.ts`).
 */
import { leerFicheros, type ClienteDelBorrado, type FicheroCondenado } from "@/lib/rgpd/borrado-de-atleta";
import { limitesDeConservacion } from "@/lib/rgpd/plazos";

export type ResultadoDeLaPurga =
  | { ok: true; altasVaciadas: number; atletasBorrados: number; pendientes: FicheroCondenado[] }
  | { ok: false; mensaje: string };

export async function pasadaDeLaPurga({
  cliente,
  secreto,
  ahora,
}: {
  cliente: Pick<ClienteDelBorrado, "rpc">;
  secreto: string;
  ahora: Date;
}): Promise<ResultadoDeLaPurga> {
  const cortes = limitesDeConservacion(ahora);
  const { data, error } = await cliente.rpc("rgpd_purga", {
    p_secret: secreto,
    p_baja_antes_de: cortes.bajaAntesDe.toISOString(),
    p_alta_resuelta_antes_de: cortes.altaResueltaAntesDe.toISOString(),
  });
  if (error || !data || typeof data !== "object") {
    console.error("[rgpd.purga]", error?.code, error?.message);
    return { ok: false, mensaje: "La purga no ha podido hacerse." };
  }
  const d = data as Record<string, unknown>;
  const pendientes = leerFicheros(d.pendientes);
  if (pendientes.length > 0) {
    console.warn(
      `[rgpd.purga] ${pendientes.length} fichero(s) pendientes de quitar del almacén (docs/legal/PENDIENTE-responsable.md):`,
      pendientes.map((f) => `${f.bucket}/${f.path}`).join(", "),
    );
  }
  return {
    ok: true,
    altasVaciadas: Number(d.altas_vaciadas) || 0,
    atletasBorrados: Number(d.atletas_borrados) || 0,
    pendientes,
  };
}
