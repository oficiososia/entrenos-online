// ORIGINAL — ESPEJO idéntico (salvo esta línea) en entrenos-atleta/lib/grupo-chat/escrituras.ts, vigilado por espejo-nexo.test.ts.
/**
 * Las ESCRITURAS del chat del grupo con la sesión de quien escribe: enviar
 * (con foto ya subida), borrar, fijar, silenciar, marcar leído, elegir avisos y
 * las citas (crear o cambiar, cancelar, mover un día). Cada una valida antes
 * (`validar.ts`), llama a su RPC y traduce el error a una frase
 * (`MENSAJE_DE_ERROR_CHAT`). El push NO va aquí: lo programa la action de
 * cada app (el entrenador con su sesión; Nexo con el secreto del servidor).
 *
 * ORIGINAL de la app del entrenador; ESPEJO idéntico en Nexo
 * (`entrenos-atleta/lib/grupo-chat/escrituras.ts`), vigilado por
 * `espejo-nexo.test.ts`.
 */

import {
  esChatSinActivar,
  MENSAJE_DE_ERROR_CHAT,
  motivoDelErrorChat,
  RPC_CHAT,
  type AvisosDelChat,
  AVISOS_DEL_CHAT,
} from "@/lib/grupo-chat/contrato";
import type { ClienteDelChat, ErrorDeBd } from "@/lib/grupo-chat/lecturas";
import { esUuid, validarCita, validarFotoChat, validarTextoChat, type CitaEnviada, type FotoDelChat } from "@/lib/grupo-chat/validar";

export type Escrito<T = undefined> = { ok: true; datos: T } | { ok: false; error: string };

export const MENSAJE_CHAT_SIN_ACTIVAR = "El chat del grupo aún no está activado.";

type Rpc = Pick<ClienteDelChat, "rpc">;

function fallo(error: ErrorDeBd, que: string, porDefecto: string): { ok: false; error: string } {
  if (esChatSinActivar(error)) return { ok: false, error: MENSAJE_CHAT_SIN_ACTIVAR };
  const m = motivoDelErrorChat(error);
  if (m) return { ok: false, error: MENSAJE_DE_ERROR_CHAT[m] };
  console.error(`[grupo-chat] ${que}`, error?.code, error?.message);
  return { ok: false, error: porDefecto };
}

async function rpc(c: Rpc, fn: string, args: Record<string, unknown>): Promise<{ data: unknown; error: ErrorDeBd }> {
  try {
    return await c.rpc(fn, args);
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
  }
}

export interface MensajeAEnviar {
  /** null = el grupo del atleta (Nexo). */
  groupId: string | null;
  cuerpo: string;
  foto?: FotoDelChat | null;
  respuestaA?: string | null;
  fijar?: boolean;
}

/** Envía y devuelve el id del mensaje (para el push). */
export async function enviarAlChat(c: Rpc, m: MensajeAEnviar, groupIdParaFoto: string | null): Promise<Escrito<{ id: string; cuerpo: string }>> {
  let foto: FotoDelChat | null = null;
  if (m.foto) {
    if (!groupIdParaFoto) return { ok: false, error: "La foto no es válida." };
    const f = validarFotoChat(m.foto, groupIdParaFoto);
    if (!f.ok) return f;
    foto = f.valor;
  }
  const t = validarTextoChat(m.cuerpo, foto !== null);
  if (!t.ok) return t;
  if (m.respuestaA != null && !esUuid(m.respuestaA)) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.respuesta_no_valida };
  const { data, error } = await rpc(c, RPC_CHAT.enviar, {
    p_group_id: m.groupId,
    p_cuerpo: t.valor,
    p_adjunto_path: foto?.path ?? null,
    p_adjunto_mime: foto?.mime ?? null,
    p_adjunto_bytes: foto?.bytes ?? null,
    p_respuesta_a: m.respuestaA ?? null,
    p_fijar: m.fijar === true,
  });
  if (error || typeof data !== "string") return fallo(error, "enviar", "No se ha podido enviar.");
  return { ok: true, datos: { id: data, cuerpo: t.valor } };
}

export async function borrarDelChat(c: Rpc, id: string): Promise<Escrito> {
  if (!esUuid(id)) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.no_se_puede_borrar };
  const { error } = await rpc(c, RPC_CHAT.borrar, { p_id: id });
  if (error) return fallo(error, "borrar", "No se ha podido borrar.");
  return { ok: true, datos: undefined };
}

export async function fijarEnElChat(c: Rpc, id: string, fijado: boolean): Promise<Escrito> {
  if (!esUuid(id)) return { ok: false, error: "No encuentro ese mensaje." };
  const { error } = await rpc(c, RPC_CHAT.fijar, { p_id: id, p_fijado: fijado });
  if (error) return fallo(error, "fijar", "No se ha podido cambiar.");
  return { ok: true, datos: undefined };
}

/** `hasta`: ISO, «infinity» (hasta que lo quite) o null (quitar el silencio). */
export async function silenciarEnElChat(c: Rpc, athleteId: string, hasta: string | null): Promise<Escrito> {
  if (!esUuid(athleteId)) return { ok: false, error: "No encuentro a ese atleta." };
  if (hasta !== null && hasta !== "infinity" && Number.isNaN(Date.parse(hasta))) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.fecha_no_valida };
  const { error } = await rpc(c, RPC_CHAT.silenciar, { p_athlete_id: athleteId, p_hasta: hasta });
  if (error) return fallo(error, "silenciar", "No se ha podido cambiar.");
  return { ok: true, datos: undefined };
}

export async function marcarChatLeido(c: Rpc, groupId: string | null): Promise<Escrito> {
  const { error } = await rpc(c, RPC_CHAT.marcarLeido, { p_group_id: groupId });
  if (error) return fallo(error, "marcar leído", "No se ha podido marcar.");
  return { ok: true, datos: undefined };
}

export async function guardarAvisosDelChat(c: Rpc, avisos: AvisosDelChat): Promise<Escrito<AvisosDelChat>> {
  if (!AVISOS_DEL_CHAT.includes(avisos)) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.avisos_no_validos };
  const { error } = await rpc(c, RPC_CHAT.guardarAvisos, { p_avisos: avisos });
  if (error) return fallo(error, "guardar avisos", "No se ha podido guardar.");
  return { ok: true, datos: avisos };
}

/** Crea o cambia una cita; devuelve el aviso publicado (para el push). */
export async function guardarCita(c: Rpc, cita: CitaEnviada): Promise<Escrito<{ citaId: string; mensajeId: string }>> {
  const v = validarCita(cita);
  if (!v.ok) return v;
  const x = v.valor;
  const { data, error } = await rpc(c, RPC_CHAT.citasGuardar, {
    p_id: x.id ?? null,
    p_group_id: x.groupId,
    p_tipo: x.tipo,
    p_titulo: x.titulo,
    p_deporte: x.deporte,
    p_dias_semana: x.diasSemana,
    p_fecha: x.fecha,
    p_hora: x.hora,
    p_duracion_min: x.duracionMin,
    p_vigente_desde: x.vigenteDesde ?? null,
    p_vigente_hasta: x.vigenteHasta ?? null,
    p_lugar_nombre: x.lugarNombre ?? "",
    p_lugar_lat: x.lugarLat ?? null,
    p_lugar_lon: x.lugarLon ?? null,
    p_al_aire_libre: x.alAireLibre === true,
    p_nota: x.nota ?? "",
    p_recordar: x.recordar ?? "vispera",
  });
  const fila = (Array.isArray(data) ? data[0] : data) as { cita_id?: unknown; mensaje_id?: unknown } | null;
  if (error || typeof fila?.cita_id !== "string" || typeof fila.mensaje_id !== "string") {
    return fallo(error, "guardar cita", "No se ha podido guardar.");
  }
  return { ok: true, datos: { citaId: fila.cita_id, mensajeId: fila.mensaje_id } };
}

/** Cancela la cita entera (fecha null) o solo un día de un horario. Devuelve el aviso. */
export async function cancelarCita(c: Rpc, id: string, fecha: string | null, nota = ""): Promise<Escrito<{ mensajeId: string }>> {
  if (!esUuid(id)) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.cita_no_encontrada };
  if (fecha !== null && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.fecha_no_valida };
  const { data, error } = await rpc(c, RPC_CHAT.citasCancelar, { p_id: id, p_fecha: fecha, p_nota: nota.trim().slice(0, 300) });
  if (error || typeof data !== "string") return fallo(error, "cancelar cita", "No se ha podido cancelar.");
  return { ok: true, datos: { mensajeId: data } };
}

/** Mueve solo un día de un horario. Devuelve el aviso. */
export async function moverCita(
  c: Rpc,
  id: string,
  fecha: string,
  nuevaHora: string | null,
  nuevoLugar: string | null,
  nota = "",
): Promise<Escrito<{ mensajeId: string }>> {
  if (!esUuid(id)) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.cita_no_encontrada };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.fecha_no_valida };
  if (nuevaHora !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(nuevaHora)) return { ok: false, error: "La hora no es válida." };
  if (!nuevaHora && !nuevoLugar?.trim()) return { ok: false, error: MENSAJE_DE_ERROR_CHAT.cambio_no_valido };
  const { data, error } = await rpc(c, RPC_CHAT.citasMover, {
    p_id: id,
    p_fecha: fecha,
    p_nueva_hora: nuevaHora,
    p_nuevo_lugar: nuevoLugar?.trim() || null,
    p_nota: nota.trim().slice(0, 300),
  });
  if (error || typeof data !== "string") return fallo(error, "mover cita", "No se ha podido cambiar.");
  return { ok: true, datos: { mensajeId: data } };
}
