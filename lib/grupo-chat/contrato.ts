// ORIGINAL — ESPEJO idéntico (salvo esta línea) en entrenos-atleta/lib/grupo-chat/contrato.ts, vigilado por espejo-nexo.test.ts.
/**
 * EL CONTRATO del chat del grupo con la base (migración
 * `supabase/migrations/20261111100000_grupo_chat.sql`): los nombres de las
 * RPC, la forma de sus filas y los motivos de error («grupo_chat: <motivo>»),
 * con sus lectores PUROS (de `unknown` a tipos, sin lanzar).
 *
 * ORIGINAL de la app del entrenador; ESPEJO idéntico en Nexo
 * (`entrenos-atleta/lib/grupo-chat/contrato.ts`), vigilado por
 * `espejo-nexo.test.ts`. Un cambio aquí se lleva allí en el mismo paso.
 *
 * Lo usan las lecturas y escrituras de cada app, el cron
 * (`lib/grupo-chat/cron-chat.ts`) y el aviso push (`lib/push/grupo-chat-push.ts`).
 */

import { truncateForPush } from "@/lib/push/payload";

export const RPC_CHAT = {
  contexto: "grupo_chat_contexto",
  leer: "grupo_chat_leer",
  fijados: "grupo_chat_fijados",
  enviar: "grupo_chat_enviar",
  borrar: "grupo_chat_borrar",
  fijar: "grupo_chat_fijar",
  silenciar: "grupo_chat_silenciar",
  marcarLeido: "grupo_chat_marcar_leido",
  noLeidos: "grupo_chat_no_leidos",
  leidoPor: "grupo_chat_leido_por",
  guardarAvisos: "grupo_chat_guardar_avisos",
  citasLeer: "grupo_citas_leer",
  citasGuardar: "grupo_citas_guardar",
  citasCancelar: "grupo_citas_cancelar",
  citasMover: "grupo_citas_mover",
  cronCitas: "grupo_chat_cron_citas",
  sistema: "grupo_chat_sistema",
  pushDestinos: "grupo_push_destinos_chat",
  purgar: "grupo_chat_purgar",
} as const;

/** La tabla que escucha Realtime (solo lectura: se escribe por las RPC). */
export const TABLA_MENSAJES = "grupo_chat_mensajes";

/** El bucket de las fotos: `<group_id>/chat/<uuid>.jpg`. */
export const BUCKET_CHAT = "grupo-adjuntos";

/** Fotos: solo imagen, ≤ 2 MB tras comprimir (la base lo comprueba igual). */
export const MIMES_FOTO = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_BYTES_FOTO = 2 * 1024 * 1024;
export const MAX_TEXTO = 2000;
export const MAX_FIJADOS = 3;
export const PAGINA_DEL_CHAT = 50;

export type AvisosDelChat = "todo" | "entrenador" | "nada";
export const AVISOS_DEL_CHAT: readonly AvisosDelChat[] = ["todo", "entrenador", "nada"];

export type ClaveSistema =
  | "recordatorio"
  | "cita_nueva"
  | "cita_cambiada"
  | "cita_cancelada"
  | "tiempo_adverso"
  | "logro_insignia"
  | "logro_meta"
  | "silencio";

const CLAVES_SISTEMA: readonly ClaveSistema[] = [
  "recordatorio",
  "cita_nueva",
  "cita_cambiada",
  "cita_cancelada",
  "tiempo_adverso",
  "logro_insignia",
  "logro_meta",
  "silencio",
];

/** `grupo_chat_contexto` — quién mira y desde qué grupo. */
export interface ContextoDelChat {
  groupId: string;
  nombre: string;
  esEntrenador: boolean;
  athleteId: string | null;
  esMenor: boolean;
  silenciadoHasta: string | null;
  avisos: AvisosDelChat | null;
  miembros: number;
  entrenadorNombre: string;
}

/** Una fila de `grupo_chat_leer`. */
export interface MensajeDelChat {
  id: string;
  groupId: string;
  tipo: "texto" | "sistema";
  autorAthleteId: string | null;
  autorNombre: string | null;
  autorEsEntrenador: boolean;
  esMio: boolean;
  cuerpo: string;
  sistemaClave: ClaveSistema | null;
  sistemaDatos: Record<string, unknown>;
  citaId: string | null;
  respuestaA: string | null;
  respuestaAutor: string | null;
  respuestaExtracto: string | null;
  adjuntoPath: string | null;
  adjuntoMime: string | null;
  fotoCaducada: boolean;
  fijadoEn: string | null;
  creadoEn: string;
  borradoEn: string | null;
  borradoPorEntrenador: boolean;
}

/** Un anuncio fijado (`grupo_chat_fijados`): lo que era el tablón. */
export interface AnuncioFijado {
  id: string;
  cuerpo: string;
  adjuntoPath: string | null;
  fijadoEn: string;
  creadoEn: string;
  autorNombre: string;
}

export type DeporteDeCita = "natacion" | "ciclismo" | "carrera" | "aguas_abiertas" | "fuerza" | "otro";
export const DEPORTES_DE_CITA: readonly DeporteDeCita[] = ["natacion", "ciclismo", "carrera", "aguas_abiertas", "fuerza", "otro"];

export interface ExcepcionDeCita {
  fecha: string;
  estado: "cancelada" | "movida";
  nuevaHora: string | null;
  nuevoLugar: string | null;
  nota: string;
}

/** Una cita (`grupo_citas_leer` / `grupo_chat_cron_citas`). Hora «HH:MM» de Madrid. */
export interface Cita {
  id: string;
  groupId: string;
  grupoNombre?: string;
  tipo: "horario" | "quedada";
  titulo: string;
  deporte: DeporteDeCita;
  diasSemana: number[] | null;
  fecha: string | null;
  hora: string;
  duracionMin: number;
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  lugarNombre: string;
  lugarLat: number | null;
  lugarLon: number | null;
  alAireLibre: boolean;
  nota: string;
  recordar: "vispera" | "no";
  excepciones: ExcepcionDeCita[];
}

/** Los motivos de error de las RPC («grupo_chat: <motivo>»). */
export const MOTIVOS_DE_ERROR_CHAT = [
  "sin_sesion",
  "sin_grupo",
  "menor_solo_lee",
  "silenciado",
  "solo_entrenador",
  "texto_no_valido",
  "demasiados",
  "adjunto_no_valido",
  "adjunto_no_subido",
  "respuesta_no_valida",
  "demasiados_fijados",
  "no_se_puede_borrar",
  "fecha_no_valida",
  "avisos_no_validos",
  "cita_no_encontrada",
  "cambio_no_valido",
] as const;

export type MotivoDeErrorChat = (typeof MOTIVOS_DE_ERROR_CHAT)[number];

export function motivoDelErrorChat(error: { message?: string | null } | null | undefined): MotivoDeErrorChat | null {
  const m = /grupo_chat:\s*([a-z_]+)/.exec(error?.message ?? "");
  if (!m) return null;
  return (MOTIVOS_DE_ERROR_CHAT as readonly string[]).includes(m[1]!) ? (m[1] as MotivoDeErrorChat) : null;
}

/** Lo que se dice en pantalla para cada motivo (tuteando a quien escribe). */
export const MENSAJE_DE_ERROR_CHAT: Record<MotivoDeErrorChat, string> = {
  sin_sesion: "Tu sesión ha caducado. Vuelve a entrar.",
  sin_grupo: "No encuentro el grupo.",
  menor_solo_lee: "Puedes leer el chat, pero no escribir en él.",
  silenciado: "El entrenador ha pausado tus mensajes.",
  solo_entrenador: "Eso solo lo puede hacer el entrenador del grupo.",
  texto_no_valido: "Escribe algo (como mucho 2000 caracteres).",
  demasiados: "Vas muy rápido. Espera un momento.",
  adjunto_no_valido: "La foto no es válida.",
  adjunto_no_subido: "La foto no llegó a subirse. Vuelve a intentarlo.",
  respuesta_no_valida: "Ese mensaje ya no está.",
  demasiados_fijados: "Ya hay 3 anuncios fijados. Suelta uno antes.",
  no_se_puede_borrar: "Ese mensaje no lo puedes borrar.",
  fecha_no_valida: "La fecha no es válida.",
  avisos_no_validos: "Esa opción no existe.",
  cita_no_encontrada: "Esa cita ya no existe.",
  cambio_no_valido: "Indica la nueva hora o el nuevo lugar.",
};

/** ¿El fallo es que la migración no está aplicada (función, tabla o columna que no existe)? */
export function esChatSinActivar(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  if (["42883", "PGRST202", "42P01", "PGRST205", "42703"].includes(error.code ?? "")) return true;
  return /function .* does not exist|could not find the function|relation .* does not exist|column .* does not exist/i.test(
    error.message ?? "",
  );
}

// ---------------------------------------------------------------------------
// Lectores puros
// ---------------------------------------------------------------------------

type Fila = Record<string, unknown>;
const texto = (v: unknown): string | null => (typeof v === "string" ? v : null);
const numero = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const hhmm = (v: unknown): string => (typeof v === "string" ? v.slice(0, 5) : "");

export function leerContexto(data: unknown): ContextoDelChat | null {
  const f = (Array.isArray(data) ? data[0] : data) as Fila | undefined;
  if (!f || typeof f.group_id !== "string") return null;
  const avisos = texto(f.chat_avisos);
  return {
    groupId: f.group_id,
    nombre: texto(f.nombre) ?? "Tu grupo",
    esEntrenador: f.es_entrenador === true,
    athleteId: texto(f.athlete_id),
    esMenor: f.es_menor === true,
    silenciadoHasta: texto(f.silenciado_hasta),
    avisos: AVISOS_DEL_CHAT.includes(avisos as AvisosDelChat) ? (avisos as AvisosDelChat) : null,
    miembros: numero(f.miembros) ?? 0,
    entrenadorNombre: texto(f.entrenador_nombre) ?? "Entrenador",
  };
}

export function leerMensaje(f: Fila): MensajeDelChat | null {
  if (typeof f.id !== "string" || typeof f.group_id !== "string" || typeof f.creado_en !== "string") return null;
  const clave = texto(f.sistema_clave);
  return {
    id: f.id,
    groupId: f.group_id,
    tipo: f.tipo === "sistema" ? "sistema" : "texto",
    autorAthleteId: texto(f.autor_athlete_id),
    autorNombre: texto(f.autor_nombre),
    autorEsEntrenador: f.autor_es_entrenador === true,
    esMio: f.es_mio === true,
    cuerpo: texto(f.cuerpo) ?? "",
    sistemaClave: CLAVES_SISTEMA.includes(clave as ClaveSistema) ? (clave as ClaveSistema) : null,
    sistemaDatos: f.sistema_datos && typeof f.sistema_datos === "object" ? (f.sistema_datos as Record<string, unknown>) : {},
    citaId: texto(f.cita_id),
    respuestaA: texto(f.respuesta_a),
    respuestaAutor: texto(f.respuesta_autor),
    respuestaExtracto: texto(f.respuesta_extracto),
    adjuntoPath: texto(f.adjunto_path),
    adjuntoMime: texto(f.adjunto_mime),
    fotoCaducada: f.foto_caducada === true,
    fijadoEn: texto(f.fijado_en),
    creadoEn: f.creado_en,
    borradoEn: texto(f.borrado_en),
    borradoPorEntrenador: f.borrado_por_entrenador === true,
  };
}

/** Las filas de `grupo_chat_leer` (que llegan de lo último a lo primero) → en orden de lectura. */
export function leerMensajes(data: unknown): MensajeDelChat[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((f) => leerMensaje(f as Fila))
    .filter((m): m is MensajeDelChat => m !== null)
    .sort((a, b) => a.creadoEn.localeCompare(b.creadoEn) || a.id.localeCompare(b.id));
}

export function leerFijados(data: unknown): AnuncioFijado[] {
  if (!Array.isArray(data)) return [];
  const fuera: AnuncioFijado[] = [];
  for (const raw of data) {
    const f = raw as Fila;
    if (typeof f.id !== "string" || typeof f.fijado_en !== "string") continue;
    fuera.push({
      id: f.id,
      cuerpo: texto(f.cuerpo) ?? "",
      adjuntoPath: texto(f.adjunto_path),
      fijadoEn: f.fijado_en,
      creadoEn: texto(f.creado_en) ?? f.fijado_en,
      autorNombre: texto(f.autor_nombre) ?? "Entrenador",
    });
  }
  return fuera;
}

function leerExcepciones(v: unknown): ExcepcionDeCita[] {
  if (!Array.isArray(v)) return [];
  const fuera: ExcepcionDeCita[] = [];
  for (const raw of v) {
    const e = raw as Fila;
    if (typeof e.fecha !== "string" || (e.estado !== "cancelada" && e.estado !== "movida")) continue;
    fuera.push({
      fecha: e.fecha.slice(0, 10),
      estado: e.estado,
      nuevaHora: e.nueva_hora ? hhmm(e.nueva_hora) : null,
      nuevoLugar: texto(e.nuevo_lugar),
      nota: texto(e.nota) ?? "",
    });
  }
  return fuera.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

export function leerCitas(data: unknown): Cita[] {
  if (!Array.isArray(data)) return [];
  const fuera: Cita[] = [];
  for (const raw of data) {
    const f = raw as Fila;
    if (typeof f.id !== "string" || typeof f.group_id !== "string" || (f.tipo !== "horario" && f.tipo !== "quedada")) continue;
    const deporte = DEPORTES_DE_CITA.includes(f.deporte as DeporteDeCita) ? (f.deporte as DeporteDeCita) : "otro";
    fuera.push({
      id: f.id,
      groupId: f.group_id,
      grupoNombre: texto(f.grupo_nombre) ?? undefined,
      tipo: f.tipo,
      titulo: texto(f.titulo) ?? "",
      deporte,
      diasSemana: Array.isArray(f.dias_semana) ? (f.dias_semana as unknown[]).map(Number).filter((d) => d >= 1 && d <= 7) : null,
      fecha: texto(f.fecha)?.slice(0, 10) ?? null,
      hora: hhmm(f.hora),
      duracionMin: numero(f.duracion_min) ?? 60,
      vigenteDesde: texto(f.vigente_desde)?.slice(0, 10) ?? null,
      vigenteHasta: texto(f.vigente_hasta)?.slice(0, 10) ?? null,
      lugarNombre: texto(f.lugar_nombre) ?? "",
      lugarLat: numero(f.lugar_lat),
      lugarLon: numero(f.lugar_lon),
      alAireLibre: f.al_aire_libre === true,
      nota: texto(f.nota) ?? "",
      recordar: f.recordar === "no" ? "no" : "vispera",
      excepciones: leerExcepciones(f.excepciones),
    });
  }
  return fuera;
}

/** `grupo_chat_no_leidos` → mapa grupo → no leídos. */
export function leerNoLeidos(data: unknown): Map<string, number> {
  const m = new Map<string, number>();
  if (!Array.isArray(data)) return m;
  for (const raw of data) {
    const f = raw as Fila;
    if (typeof f.group_id === "string") m.set(f.group_id, numero(f.no_leidos) ?? 0);
  }
  return m;
}

// ---------------------------------------------------------------------------
// El aviso push (el mismo en las dos apps: lo mandan el entrenador, el cron y Nexo)
// ---------------------------------------------------------------------------

/** La ruta de Nexo del chat del grupo y el tag (un aviso nuevo sustituye al anterior). */
export const URL_AVISO_CHAT = "/grupo/chat";
export const TAG_AVISO_CHAT = "grupo-chat";

/**
 * El aviso de un mensaje del chat del grupo (`{ title, body, url, tag }`, el
 * contrato del service worker de Nexo): título = el grupo; cuerpo = «Autor:
 * texto» (un aviso del sistema, su texto tal cual; solo foto, «📷 Foto»).
 */
export function avisoDelChatDelGrupo(input: {
  grupoNombre: string | null | undefined;
  autorNombre: string | null | undefined;
  cuerpo: string;
  conFoto: boolean;
  esSistema: boolean;
}): { title: string; body: string; url: string; tag: string } {
  const text = truncateForPush(input.cuerpo);
  const contenido = text !== "" ? text : input.conFoto ? "📷 Foto" : "";
  const autor = input.autorNombre?.trim();
  return {
    title: input.grupoNombre?.trim() || "Tu grupo",
    body: contenido === "" ? "" : !input.esSistema && autor ? truncateForPush(`${autor}: ${contenido}`) : contenido,
    url: URL_AVISO_CHAT,
    tag: TAG_AVISO_CHAT,
  };
}
