"use server";

/**
 * Server actions del CHAT DEL GRUPO en la bandeja `/mensajes` del entrenador
 * (spec `docs/specs/grupo-chat/DISENO.md`), finas: autentican, validan el
 * borde y delegan en `lib/grupo-chat/` (`lecturas.ts`, `escrituras.ts`). Lo
 * que publica algo (un mensaje, un cambio de cita) programa su aviso push con
 * la sesión del entrenador (`programarAvisoDelChat`, con `after()`: nunca
 * retrasa ni tumba la escritura; sin claves VAPID no hace nada).
 *
 * La foto la sube el navegador a `grupo-adjuntos/<group_id>/chat/…` con su
 * sesión; aquí solo se enlaza (y la RPC comprueba que existe).
 */

import { requireCoach } from "@/lib/auth";
import type { AnuncioFijado, Cita, ContextoDelChat, MensajeDelChat } from "@/lib/grupo-chat/contrato";
import {
  borrarDelChat,
  cancelarCita,
  enviarAlChat,
  fijarEnElChat,
  guardarCita,
  marcarChatLeido,
  moverCita,
  silenciarEnElChat,
  type Escrito,
} from "@/lib/grupo-chat/escrituras";
import {
  firmarFotos,
  leerAnunciosFijados,
  leerCitasDelGrupo,
  leerContextoDelChat,
  leerLeidoPor,
  leerNoLeidosDelChat,
  leerPaginaDelChat,
  type LecturaDelChat,
} from "@/lib/grupo-chat/lecturas";
import { esUuid, type CitaEnviada, type FotoDelChat } from "@/lib/grupo-chat/validar";
import { buscarMunicipios, type Municipio } from "@/lib/meteo/geocoding";
import { programarAvisoDelChat } from "@/lib/push/grupo-chat-push";
import { createClient } from "@/lib/supabase/server";

const INVALIDO = { ok: false as const, error: "Petición no válida." };

export interface PaginaDelGrupo {
  mensajes: MensajeDelChat[];
  /** path → URL firmada de las fotos de esta página. */
  fotos: Record<string, string>;
  /** id → leídos/total de los mensajes del entrenador. */
  leidoPor: Record<string, { leidos: number; total: number }>;
}

export interface ChatDelGrupoAbierto {
  contexto: ContextoDelChat;
  pagina: PaginaDelGrupo;
  citas: LecturaDelChat<Cita[]>;
  anuncios: LecturaDelChat<AnuncioFijado[]>;
}

async function pagina(
  supabase: Awaited<ReturnType<typeof createClient>>,
  groupId: string,
  antes: string | null,
): Promise<LecturaDelChat<PaginaDelGrupo>> {
  const p = await leerPaginaDelChat(supabase, groupId, antes);
  if (p.estado !== "ok") return p;
  const mios = p.datos.filter((m) => m.tipo === "texto" && m.esMio).map((m) => m.id);
  const [fotos, leido] = await Promise.all([
    firmarFotos(supabase, p.datos.map((m) => m.adjuntoPath ?? "").filter(Boolean)),
    mios.length ? leerLeidoPor(supabase, groupId, mios) : Promise.resolve(null),
  ]);
  return {
    estado: "ok",
    datos: {
      mensajes: p.datos,
      fotos,
      leidoPor: leido?.estado === "ok" ? Object.fromEntries(leido.datos) : {},
    },
  };
}

/** Abre el chat de un grupo: contexto, la última página, las citas y los anuncios. Lo marca leído. */
export async function abrirChatDelGrupoAction(groupId: string): Promise<LecturaDelChat<ChatDelGrupoAbierto>> {
  await requireCoach();
  if (!esUuid(groupId)) return { estado: "error", mensaje: "Petición no válida." };
  const supabase = await createClient();
  const contexto = await leerContextoDelChat(supabase, groupId);
  if (contexto.estado !== "ok") return contexto;
  const [p, citas, anuncios] = await Promise.all([
    pagina(supabase, groupId, null),
    leerCitasDelGrupo(supabase, groupId),
    leerAnunciosFijados(supabase, groupId),
  ]);
  if (p.estado !== "ok") return p;
  await marcarChatLeido(supabase, groupId);
  return { estado: "ok", datos: { contexto: contexto.datos, pagina: p.datos, citas, anuncios } };
}

/** Lo último (tras un evento en vivo o al volver a la pestaña) o lo anterior a `antes`. Marca leído si es lo último. */
export async function cargarPaginaDelGrupoAction(groupId: string, antes: string | null): Promise<LecturaDelChat<PaginaDelGrupo>> {
  await requireCoach();
  if (!esUuid(groupId) || (antes !== null && Number.isNaN(Date.parse(antes)))) return { estado: "error", mensaje: "Petición no válida." };
  const supabase = await createClient();
  const p = await pagina(supabase, groupId, antes);
  if (p.estado === "ok" && antes === null) await marcarChatLeido(supabase, groupId);
  return p;
}

export async function enviarAlGrupoAction(entrada: {
  groupId: string;
  cuerpo: string;
  foto: FotoDelChat | null;
  respuestaA: string | null;
  fijar: boolean;
}): Promise<Escrito<{ id: string }>> {
  await requireCoach();
  if (!esUuid(entrada.groupId)) return INVALIDO;
  const supabase = await createClient();
  const r = await enviarAlChat(
    supabase,
    { groupId: entrada.groupId, cuerpo: entrada.cuerpo, foto: entrada.foto, respuestaA: entrada.respuestaA, fijar: entrada.fijar },
    entrada.groupId,
  );
  if (!r.ok) return r;
  programarAvisoDelChat(supabase, r.datos.id);
  return { ok: true, datos: { id: r.datos.id } };
}

export async function borrarDelGrupoAction(id: string): Promise<Escrito> {
  await requireCoach();
  return borrarDelChat(await createClient(), id);
}

export async function fijarEnElGrupoAction(id: string, fijado: boolean): Promise<Escrito> {
  await requireCoach();
  return fijarEnElChat(await createClient(), id, fijado === true);
}

/** `hasta`: «1h» · «24h» · «7d» · «siempre» · «quitar». */
export async function silenciarEnElGrupoAction(athleteId: string, hasta: "1h" | "24h" | "7d" | "siempre" | "quitar"): Promise<Escrito> {
  await requireCoach();
  const horas = { "1h": 1, "24h": 24, "7d": 168 } as const;
  const valor =
    hasta === "quitar" ? null : hasta === "siempre" ? "infinity" : hasta in horas ? new Date(Date.now() + horas[hasta as keyof typeof horas] * 3_600_000).toISOString() : undefined;
  if (valor === undefined) return INVALIDO;
  return silenciarEnElChat(await createClient(), athleteId, valor);
}

/** Lecturas de la bandeja: no leídos por grupo (para la lista). */
export async function noLeidosDeGruposAction(): Promise<Record<string, number>> {
  await requireCoach();
  const r = await leerNoLeidosDelChat(await createClient());
  return r.estado === "ok" ? Object.fromEntries(r.datos) : {};
}

/** Los anuncios fijados (tras fijar o soltar). */
export async function anunciosDelGrupoAction(groupId: string): Promise<LecturaDelChat<AnuncioFijado[]>> {
  await requireCoach();
  if (!esUuid(groupId)) return { estado: "error", mensaje: "Petición no válida." };
  return leerAnunciosFijados(await createClient(), groupId);
}

// ---------------------------------------------------------------------------
// Citas
// ---------------------------------------------------------------------------

async function conCitas(
  supabase: Awaited<ReturnType<typeof createClient>>,
  groupId: string,
  r: Escrito<{ mensajeId: string }>,
): Promise<Escrito<Cita[] | null>> {
  if (!r.ok) return r;
  programarAvisoDelChat(supabase, r.datos.mensajeId);
  const citas = await leerCitasDelGrupo(supabase, groupId);
  return { ok: true, datos: citas.estado === "ok" ? citas.datos : null };
}

export async function guardarCitaAction(cita: CitaEnviada): Promise<Escrito<Cita[] | null>> {
  await requireCoach();
  if (!esUuid(cita.groupId)) return INVALIDO;
  const supabase = await createClient();
  const r = await guardarCita(supabase, cita);
  return conCitas(supabase, cita.groupId, r.ok ? { ok: true, datos: { mensajeId: r.datos.mensajeId } } : r);
}

export async function cancelarCitaAction(groupId: string, id: string, fecha: string | null, nota: string): Promise<Escrito<Cita[] | null>> {
  await requireCoach();
  if (!esUuid(groupId)) return INVALIDO;
  const supabase = await createClient();
  return conCitas(supabase, groupId, await cancelarCita(supabase, id, fecha, nota));
}

export async function moverCitaAction(
  groupId: string,
  id: string,
  fecha: string,
  nuevaHora: string | null,
  nuevoLugar: string | null,
): Promise<Escrito<Cita[] | null>> {
  await requireCoach();
  if (!esUuid(groupId)) return INVALIDO;
  const supabase = await createClient();
  return conCitas(supabase, groupId, await moverCita(supabase, id, fecha, nuevaHora, nuevoLugar));
}

/** El municipio de una cita al aire libre (para mirar el tiempo a su hora). */
export async function buscarMunicipioAction(texto: string): Promise<{ ok: true; municipios: Municipio[] } | { ok: false; error: string }> {
  await requireCoach();
  if (typeof texto !== "string") return { ok: false, error: "Petición no válida." };
  return buscarMunicipios(texto);
}
