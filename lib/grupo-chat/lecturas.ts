// ORIGINAL — ESPEJO idéntico (salvo esta línea) en entrenos-atleta/lib/grupo-chat/lecturas.ts, vigilado por espejo-nexo.test.ts.
/**
 * Las LECTURAS del chat del grupo con la sesión de quien mira (el atleta en
 * Nexo, con `groupId` null = el suyo; el entrenador, con el id del grupo): el
 * contexto, una página de mensajes, los anuncios fijados, las citas, los no
 * leídos, «leído por» y las fotos firmadas.
 *
 * FAIL-SOFT: cada lectura vuelve `ok`, `no_activado` (la migración
 * 20261111100000 sin aplicar), `sin_grupo` o `error` con un mensaje legible —
 * un fallo nunca se pinta como «no hay mensajes».
 *
 * ORIGINAL de la app del entrenador; ESPEJO idéntico en Nexo
 * (`entrenos-atleta/lib/grupo-chat/lecturas.ts`), vigilado por
 * `espejo-nexo.test.ts`. Recibe el cliente por parámetro (forma mínima).
 */

import {
  BUCKET_CHAT,
  esChatSinActivar,
  leerCitas,
  leerContexto,
  leerFijados,
  leerMensajes,
  leerNoLeidos,
  motivoDelErrorChat,
  PAGINA_DEL_CHAT,
  RPC_CHAT,
  type AnuncioFijado,
  type Cita,
  type ContextoDelChat,
  type MensajeDelChat,
} from "@/lib/grupo-chat/contrato";

export type ErrorDeBd = { code?: string | null; message?: string | null } | null;

export interface ClienteDelChat {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: ErrorDeBd }>;
  storage: {
    from(bucket: string): {
      createSignedUrls(
        paths: string[],
        segundos: number,
      ): PromiseLike<{ data: { path: string | null; signedUrl: string | null; error?: string | null }[] | null; error: unknown }>;
    };
  };
}

export type LecturaDelChat<T> =
  | { estado: "ok"; datos: T }
  | { estado: "no_activado" }
  | { estado: "sin_grupo" }
  | { estado: "error"; mensaje: string };

/** Cuánto dura una URL firmada de una foto del chat. */
export const SEGUNDOS_FOTO_FIRMADA = 60 * 60;

async function llamar<T>(
  cliente: Pick<ClienteDelChat, "rpc">,
  fn: string,
  args: Record<string, unknown>,
  que: string,
  leer: (data: unknown) => T,
): Promise<LecturaDelChat<T>> {
  try {
    const { data, error } = await cliente.rpc(fn, args);
    if (error) {
      if (esChatSinActivar(error)) return { estado: "no_activado" };
      if (motivoDelErrorChat(error) === "sin_grupo") return { estado: "sin_grupo" };
      console.error(`[grupo-chat] ${que}`, error.code, error.message);
      return { estado: "error", mensaje: `No se ha podido leer ${que}.` };
    }
    return { estado: "ok", datos: leer(data) };
  } catch (e) {
    console.error(`[grupo-chat] ${que}`, e);
    return { estado: "error", mensaje: `No se ha podido leer ${que}.` };
  }
}

export function leerContextoDelChat(cliente: Pick<ClienteDelChat, "rpc">, groupId: string | null): Promise<LecturaDelChat<ContextoDelChat>> {
  return llamar(cliente, RPC_CHAT.contexto, { p_group_id: groupId }, "el chat del grupo", (d) => {
    const c = leerContexto(d);
    if (!c) throw new Error("contexto vacío");
    return c;
  }).then((r) => r);
}

/** Una página: lo último, o lo anterior a `antes` (creado_en del más antiguo que ya se tiene). En orden de lectura. */
export function leerPaginaDelChat(
  cliente: Pick<ClienteDelChat, "rpc">,
  groupId: string | null,
  antes: string | null = null,
  limite = PAGINA_DEL_CHAT,
): Promise<LecturaDelChat<MensajeDelChat[]>> {
  return llamar(cliente, RPC_CHAT.leer, { p_group_id: groupId, p_antes: antes, p_limite: limite }, "los mensajes", leerMensajes);
}

export function leerAnunciosFijados(cliente: Pick<ClienteDelChat, "rpc">, groupId: string | null): Promise<LecturaDelChat<AnuncioFijado[]>> {
  return llamar(cliente, RPC_CHAT.fijados, { p_group_id: groupId }, "los anuncios", leerFijados);
}

export function leerCitasDelGrupo(cliente: Pick<ClienteDelChat, "rpc">, groupId: string | null): Promise<LecturaDelChat<Cita[]>> {
  return llamar(cliente, RPC_CHAT.citasLeer, { p_group_id: groupId }, "el horario", leerCitas);
}

export function leerNoLeidosDelChat(cliente: Pick<ClienteDelChat, "rpc">): Promise<LecturaDelChat<Map<string, number>>> {
  return llamar(cliente, RPC_CHAT.noLeidos, {}, "los no leídos", leerNoLeidos);
}

/** Solo el entrenador: cuántos han leído cada uno de sus mensajes. */
export function leerLeidoPor(
  cliente: Pick<ClienteDelChat, "rpc">,
  groupId: string,
  ids: readonly string[],
): Promise<LecturaDelChat<Map<string, { leidos: number; total: number }>>> {
  return llamar(cliente, RPC_CHAT.leidoPor, { p_group_id: groupId, p_ids: [...ids] }, "las lecturas", (d) => {
    const m = new Map<string, { leidos: number; total: number }>();
    for (const raw of Array.isArray(d) ? d : []) {
      const f = raw as Record<string, unknown>;
      if (typeof f.mensaje_id === "string") m.set(f.mensaje_id, { leidos: Number(f.leidos) || 0, total: Number(f.total) || 0 });
    }
    return m;
  });
}

/** Las fotos de unos mensajes → URL firmada (una hora). Lo que falla queda sin URL (la burbuja dice «Foto no disponible»). */
export async function firmarFotos(cliente: Pick<ClienteDelChat, "storage">, paths: readonly string[]): Promise<Record<string, string>> {
  const unicos = [...new Set(paths.filter(Boolean))];
  if (unicos.length === 0) return {};
  try {
    const { data } = await cliente.storage.from(BUCKET_CHAT).createSignedUrls(unicos, SEGUNDOS_FOTO_FIRMADA);
    const fuera: Record<string, string> = {};
    for (const f of data ?? []) if (f.path && f.signedUrl) fuera[f.path] = f.signedUrl;
    return fuera;
  } catch (e) {
    console.error("[grupo-chat] firmar fotos", e);
    return {};
  }
}
