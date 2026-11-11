// ORIGINAL — ESPEJO idéntico (salvo esta línea) en entrenos-atleta/lib/grupo-chat/validar.ts, vigilado por espejo-nexo.test.ts.
/**
 * Lo que se VALIDA antes de llamar a la base en el chat del grupo (PURO): el
 * texto, la foto ya subida y una cita. La base lo vuelve a comprobar; esto es
 * para decirlo bien en pantalla y no gastar una llamada.
 *
 * ORIGINAL de la app del entrenador; ESPEJO idéntico en Nexo
 * (`entrenos-atleta/lib/grupo-chat/validar.ts`), vigilado por
 * `espejo-nexo.test.ts`. Sustituye a la validación del tablón (fundido en el
 * chat el 11-nov-2026).
 */

import { DEPORTES_DE_CITA, MAX_BYTES_FOTO, MAX_TEXTO, MIMES_FOTO, type DeporteDeCita } from "@/lib/grupo-chat/contrato";

export type Validado<T> = { ok: true; valor: T } | { ok: false; error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function esUuid(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

/** El texto: recortado; vacío solo si lleva foto. */
export function validarTextoChat(cuerpo: unknown, conFoto: boolean): Validado<string> {
  const texto = typeof cuerpo === "string" ? cuerpo.trim() : "";
  if (Array.from(texto).length > MAX_TEXTO) return { ok: false, error: `Como mucho ${MAX_TEXTO} caracteres.` };
  if (texto === "" && !conFoto) return { ok: false, error: "Escribe algo." };
  return { ok: true, valor: texto };
}

export interface FotoDelChat {
  path: string;
  mime: (typeof MIMES_FOTO)[number];
  bytes: number;
}

/** La ruta de una foto nueva del chat: `<group_id>/chat/<uuid>.<ext>`. */
export function rutaDeFoto(groupId: string, id: string, mime: FotoDelChat["mime"]): string {
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  return `${groupId}/chat/${id}.${ext}`;
}

/** La foto ya subida: en la carpeta del grupo, imagen y como mucho 2 MB. */
export function validarFotoChat(foto: unknown, groupId: string): Validado<FotoDelChat> {
  const f = foto as Partial<FotoDelChat> | null;
  if (!f || typeof f.path !== "string" || typeof f.mime !== "string" || typeof f.bytes !== "number") {
    return { ok: false, error: "La foto no es válida." };
  }
  const m = new RegExp(`^${groupId}/chat/([0-9a-f-]{36})\\.(jpg|png|webp)$`).exec(f.path);
  if (!esUuid(groupId) || !m || !esUuid(m[1])) return { ok: false, error: "La foto no es válida." };
  if (!(MIMES_FOTO as readonly string[]).includes(f.mime)) return { ok: false, error: "Solo fotos (JPG, PNG o WebP)." };
  if (!Number.isInteger(f.bytes) || f.bytes <= 0 || f.bytes > MAX_BYTES_FOTO) return { ok: false, error: "La foto pesa demasiado (2 MB como mucho)." };
  return { ok: true, valor: { path: f.path, mime: f.mime as FotoDelChat["mime"], bytes: f.bytes } };
}

/** Lo que el formulario de una cita manda (ya en tipos de pantalla). */
export interface CitaEnviada {
  id?: string | null;
  groupId: string;
  tipo: "horario" | "quedada";
  titulo: string;
  deporte: DeporteDeCita;
  diasSemana?: number[] | null;
  fecha?: string | null;
  hora: string;
  duracionMin?: number | null;
  vigenteDesde?: string | null;
  vigenteHasta?: string | null;
  lugarNombre?: string | null;
  lugarLat?: number | null;
  lugarLon?: number | null;
  alAireLibre?: boolean;
  nota?: string | null;
  recordar?: "vispera" | "no";
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Una cita: título, deporte, hora, y días (horario) o fecha (quedada). */
export function validarCita(c: CitaEnviada): Validado<CitaEnviada> {
  if (!esUuid(c.groupId) || (c.id != null && !esUuid(c.id))) return { ok: false, error: "No encuentro el grupo." };
  const titulo = (c.titulo ?? "").trim();
  if (titulo.length < 1 || titulo.length > 80) return { ok: false, error: "Ponle un título (80 caracteres como mucho)." };
  if (!DEPORTES_DE_CITA.includes(c.deporte)) return { ok: false, error: "Elige un deporte." };
  if (!HORA.test(c.hora)) return { ok: false, error: "La hora no es válida." };
  const duracion = c.duracionMin ?? 60;
  if (!Number.isInteger(duracion) || duracion < 10 || duracion > 600) return { ok: false, error: "La duración va de 10 a 600 minutos." };
  const lugar = (c.lugarNombre ?? "").trim();
  if (lugar.length > 120) return { ok: false, error: "El lugar es demasiado largo." };
  const nota = (c.nota ?? "").trim();
  if (nota.length > 500) return { ok: false, error: "La nota es demasiado larga." };
  if ((c.lugarLat == null) !== (c.lugarLon == null)) return { ok: false, error: "El lugar no es válido." };
  if (c.tipo === "horario") {
    const dias = [...new Set(c.diasSemana ?? [])].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
    if (dias.length === 0) return { ok: false, error: "Elige al menos un día." };
    if (c.vigenteDesde && !FECHA.test(c.vigenteDesde)) return { ok: false, error: "La fecha de inicio no es válida." };
    if (c.vigenteHasta && !FECHA.test(c.vigenteHasta)) return { ok: false, error: "La fecha de fin no es válida." };
    if (c.vigenteDesde && c.vigenteHasta && c.vigenteHasta < c.vigenteDesde) return { ok: false, error: "El fin va después del inicio." };
    return { ok: true, valor: { ...c, titulo, lugarNombre: lugar, nota, diasSemana: dias, fecha: null, duracionMin: duracion } };
  }
  if (!c.fecha || !FECHA.test(c.fecha)) return { ok: false, error: "Elige el día de la quedada." };
  return {
    ok: true,
    valor: { ...c, titulo, lugarNombre: lugar, nota, diasSemana: null, vigenteDesde: null, vigenteHasta: null, duracionMin: duracion },
  };
}
