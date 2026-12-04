/**
 * (55) LAS PROGRAMADAS, desde la app del entrenador (con SU sesión): la versión
 * que «Generar y entregar al recibir» dejó generada y validada, y que sale sola
 * a su hora (`informes_carrera_versiones.entregar_a`, migración 55) si él no la
 * detiene. La regla de «ya toca» vive en la base (`private.informe_auto_vencer`):
 *   · `leerProgramadas` pone al día lo suyo (entrega lo que ya estaba en hora) y
 *     da lo que sigue programado; va ANTES de leer la bandeja y el expediente;
 *   · `detenerEntrega`: se queda en borrador, esperando a que la apruebe él.
 * Sin la 55 en la base: nada programado y «detener» dice que falta activarlo.
 * Lo llaman `app/(app)/competiciones/page.tsx`, `[id]/page.tsx` y `actions.ts`.
 */
import type { Resultado } from "./servidor";

export const RPC_PROGRAMADAS = { alDia: "informe_auto_al_dia", detener: "informe_auto_detener" } as const;

export interface Programada {
  n: number;
  entregar_a: string;
}

interface ClienteConRpc {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
}

const sinLa55 = (code: string | undefined) => code === "PGRST202" || code === "42883";

/** Lo que sigue programado, por expediente; vacío sin la 55 (o si falla): la bandeja sale como siempre. */
export async function leerProgramadas(cliente: ClienteConRpc): Promise<Map<string, Programada>> {
  const fuera = new Map<string, Programada>();
  try {
    const { data, error } = await cliente.rpc(RPC_PROGRAMADAS.alDia);
    if (error) {
      if (!sinLa55(error.code)) console.error("[preparacion.al_dia]", error.code ?? "");
      return fuera;
    }
    for (const x of Array.isArray(data) ? data : []) {
      const f = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
      if (typeof f.informe_id === "string" && Number.isInteger(f.n) && typeof f.entregar_a === "string") {
        fuera.set(f.informe_id, { n: f.n as number, entregar_a: f.entregar_a });
      }
    }
  } catch {
    // Sin la función: como siempre.
  }
  return fuera;
}

/** «Detener»: `detenida` (espera a que la apruebe él), `ya_entregada` (ya era la hora) o `nada`. */
export async function detenerEntrega(cliente: ClienteConRpc, informeId: string): Promise<Resultado<"detenida" | "ya_entregada" | "nada">> {
  const { data, error } = await cliente.rpc(RPC_PROGRAMADAS.detener, { p_informe_id: informeId });
  if (error) {
    if (sinLa55(error.code)) return { ok: false, error: "Falta activar la entrega con retraso en la base.", sinActivar: true };
    return { ok: false, error: /no_es_tuyo/.test(error.message) ? "Ese informe no es tuyo." : "No se pudo detener." };
  }
  return { ok: true, datos: data === "detenida" || data === "ya_entregada" ? data : "nada" };
}
