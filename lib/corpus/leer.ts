/**
 * LA ÚNICA PUERTA DE LECTURA DEL CORPUS — `paraAtleta(supabase, atletaId)`: lo
 * que el corpus puede contar al planificar a UN atleta (§3.6 de
 * docs/specs/importador-tp-atletas/propuesta.md, decisión C aprobada el 14-oct).
 *
 * La llamarán el copiloto y quien quiera contexto del corpus para un atleta.
 * Recibe el cliente del ENTRENADOR (la RLS del corpus: solo el que lo importó).
 * Quien lea `corpus_temporadas` para enseñarlo o pasarlo a un modelo lo hace
 * por aquí; las lecturas internas del importador (huellas, contar, deshacer) y
 * la del generador del resumen (una temporada de un perfil) no sacan contenido
 * de otros atletas y no pasan por aquí.
 *
 * ## Lo que sale
 *
 *   · `propias`: las temporadas del propio atleta, IDENTIFICADAS: fechas,
 *     perfil de entonces, resumen y veredicto tal como están.
 *   · `precedentes`: las temporadas CON RESUMEN de OTROS atletas del mismo
 *     entrenador, solo como precedente ANÓNIMO: `temporada` («24/25»),
 *     `perfil` (la lista blanca de `perfilEntoncesSeguro`), `resumen`
 *     anonimizado y el estado del `veredicto` (sin su texto ni su fecha). Sin
 *     nombre, email, grupo, ids de atleta o de perfil, ni fecha más fina que el
 *     mes. Tampoco nada que permita saber que dos precedentes son del mismo
 *     atleta (se ordenan por temporada y, dentro, por un id aleatorio que no sale).
 *
 * ## La garantía no es una instrucción a un modelo: el dato no sale de aquí
 *
 * El resumen lo escribe un modelo y puede citar lo que no debe. Antes de salir
 * como precedente pasa por `anonimizarResumen`, que recorre TODO el JSON:
 *
 *   · fuera las claves de identificador (`*_id`, `*Id`, `id`, `atleta…`,
 *     `perfil…`, `email`, `grupo…`) y cualquier UUID en cualquier texto (las citas a
 *     `corpus_sesiones.id` incluidas: llevarían a la fila con su día exacto);
 *   · las fechas, al MES: `2025-03-10` → `2025-03`, `10/03/2025` → `03/2025`,
 *     «10 de marzo» → «marzo», «lunes 10» → «lunes»;
 *   · los emails → «[email]» y los nombres y apellidos del roster del
 *     entrenador → «[atleta]» (sin tildes ni mayúsculas, palabra entera).
 *
 * Límite conocido: el nombre de alguien que NO está en el roster (un atleta que
 * se fue con otro entrenador, un compañero citado en una descripción) no se
 * conoce y no se quita; el resumen ya se genera con los nombres del roster
 * cambiados (§3.6.1).
 *
 * ## Quién NO puede recibir precedentes
 *
 * El borrador de mensajes al atleta (`lib/ai/messages/`) NUNCA debe recibir
 * precedentes de otros atletas: lo que llega al atleta no puede llevar el plan
 * de otro (§3.6.3; con 10-30 atletas en un club, «70.3, N6/N4, 8 h, 24/25»
 * puede reidentificar). `leer.test.ts` lo vigila: ningún fichero de
 * `lib/ai/messages/` importa este módulo.
 *
 * ## Un fallo se dice
 *
 * Una tabla que no se puede leer (también si la migración 20261015090000 no
 * está aplicada) es un error dicho y anotado: nunca «este atleta no tiene
 * corpus».
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerTodas } from "@/lib/actividades/leer";
import type { Database, Json } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { temporadaDe } from "@/lib/importacion-tp/temporada";
import { perfilDelAtleta, perfilEntoncesSeguro, type PerfilEntonces } from "./perfil";

type Cliente = SupabaseClient<Database>;

export type EstadoDelResumen = "pendiente" | "generado" | "error";
export type Veredicto = "pendiente" | "confirmado" | "corregido";

/** Una temporada del propio atleta: identificada. */
export interface TemporadaPropia {
  id: string;
  /** «24/25». */
  temporada: string;
  desde: string;
  hasta: string;
  perfilEntonces: PerfilEntonces;
  estado: EstadoDelResumen;
  resumen: Json | null;
  generadoAt: string | null;
  veredicto: Veredicto;
  veredictoTexto: string | null;
  veredictoAt: string | null;
}

/** Una temporada de OTRO atleta: anónima. Estas cuatro claves y ninguna más. */
export interface Precedente {
  /** «24/25»: la temporada, nada más fino. */
  temporada: string;
  perfil: PerfilEntonces;
  /** El resumen ya anonimizado (`anonimizarResumen`). */
  resumen: unknown;
  /** Si el entrenador lo confirmó o lo corrigió (sin su texto). */
  veredicto: Veredicto;
}

export type LecturaDelCorpus =
  | { ok: true; propias: TemporadaPropia[]; precedentes: Precedente[] }
  | { ok: false; error: string };

interface FilaTemporada {
  id: string;
  perfil_id: string;
  desde: string;
  hasta: string;
  perfil_entonces: Json;
  resumen: Json | null;
  estado: string;
  generado_at: string | null;
  veredicto: string;
  veredicto_texto: string | null;
  veredicto_at: string | null;
}

const COLUMNAS_TEMPORADA =
  "id, perfil_id, desde, hasta, perfil_entonces, resumen, estado, generado_at, veredicto, veredicto_texto, veredicto_at";

/** Perfiles por consulta de temporadas (la URL no se alarga sin límite). */
const PERFILES_POR_CONSULTA = 100;

const estadoDe = (v: string): EstadoDelResumen => (v === "generado" || v === "error" ? v : "pendiente");
const veredictoDe = (v: string): Veredicto => (v === "confirmado" || v === "corregido" ? v : "pendiente");

/* ------------------------------------------------------------------ */
/* Anonimizar (puro)                                                   */
/* ------------------------------------------------------------------ */

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();

/** Palabras de nombres que también son palabras corrientes y no identifican. */
const NO_SON_NOMBRES = new Set(["del", "las", "los", "san", "santa", "von", "van"]);

/** Las palabras (≥ 3 letras, sin tildes ni mayúsculas) de los nombres y apellidos del roster. */
export function palabrasDeNombres(personas: ReadonlyArray<{ nombre: string; apellidos: string }>): Set<string> {
  const out = new Set<string>();
  for (const p of personas) {
    for (const parte of `${p.nombre} ${p.apellidos}`.split(/[\s\-'’.]+/)) {
      const w = sinTildes(parte.trim());
      if (w.length >= 3 && !NO_SON_NOMBRES.has(w)) out.add(w);
    }
  }
  return out;
}

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const EMAIL = /[^\s@<>()[\]{}"',;:]+@[^\s@<>()[\]{}"',;:]+\.[^\s@<>()[\]{}"',;:]+/g;
const FECHA_ISO = /\b(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g;
const FECHA_DMA = /\b\d{1,2}[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/g;
const MESES = "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre";
const MESES_CORTOS = "ene|feb|mar|abr|may|jun|jul|ago|sept|sep|oct|nov|dic";
const DIA_DE_MES = new RegExp(`\\b\\d{1,2}\\s+de\\s+(${MESES})\\b`, "gi");
const DIA_MES_CORTO = new RegExp(`\\b\\d{1,2}[\\s-]+(${MESES}|${MESES_CORTOS})\\.?(?![\\p{L}])`, "giu");
const DIA_SEMANA_Y_NUMERO = /\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+(?:d[ií]a\s+)?\d{1,2}\b/gi;

/**
 * Un texto, sin lo que identifica: UUID fuera, emails y nombres del roster
 * tapados, fechas al mes. Puro.
 */
export function anonimizarTexto(texto: string, nombres: ReadonlySet<string>): string {
  let t = texto
    .replace(EMAIL, "[email]")
    .replace(UUID, "")
    .replace(FECHA_ISO, "$1-$2")
    .replace(FECHA_DMA, "$1/$2")
    .replace(DIA_DE_MES, "$1")
    .replace(DIA_MES_CORTO, "$1")
    .replace(DIA_SEMANA_Y_NUMERO, "$1");
  if (nombres.size > 0) {
    t = t
      .replace(/[\p{L}\p{M}]+/gu, (w) => (nombres.has(sinTildes(w)) ? "[atleta]" : w))
      .replace(/\[atleta\](?:\s+\[atleta\])+/g, "[atleta]");
  }
  return t;
}

/**
 * ¿Una clave que apunta a una fila o a una persona? (`nombre` no: en un resumen
 * nombra un bloque; los nombres de personas del valor ya se tapan.)
 */
function esClaveIdentificadora(clave: string): boolean {
  return (
    /^(id|ids|uuid)$/i.test(clave) ||
    /(_id|_ids|Id|Ids)$/.test(clave) ||
    /^(atleta|athlete|perfil|profile|coach|entrenador|grupo|group|email|correo|apellidos?)(_|$)/i.test(clave)
  );
}

const QUITAR = Symbol("quitar");

function anonimizarValor(v: unknown, nombres: ReadonlySet<string>): unknown {
  if (typeof v === "string") {
    const t = anonimizarTexto(v, nombres);
    // Lo que era solo un identificador (un UUID) no deja nada: fuera entero.
    return t.trim() === "" && v.trim() !== "" ? QUITAR : t;
  }
  if (Array.isArray(v)) {
    const out: unknown[] = [];
    const vistos = new Set<string>();
    for (const x of v) {
      const y = anonimizarValor(x, nombres);
      if (y === QUITAR) continue;
      // Dos fechas del mismo mes ya son la misma: una vez.
      if (typeof y === "string") {
        if (vistos.has(y)) continue;
        vistos.add(y);
      }
      out.push(y);
    }
    return out;
  }
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (esClaveIdentificadora(k)) continue;
      const y = anonimizarValor(x, nombres);
      if (y === QUITAR) continue;
      out[anonimizarTexto(k, nombres)] = y;
    }
    return out;
  }
  if (typeof v === "number" || typeof v === "boolean" || v === null) return v;
  return QUITAR;
}

/**
 * El resumen de una temporada de OTRO atleta, listo para salir como precedente
 * (ver la cabecera). Puro.
 */
export function anonimizarResumen(resumen: unknown, nombres: ReadonlySet<string>): unknown {
  const r = anonimizarValor(resumen, nombres);
  return r === QUITAR ? null : r;
}

/** El perfil de entonces de OTRO atleta: la lista blanca, y la distancia sin nombres. Puro. */
export function perfilComoPrecedente(crudo: unknown, nombres: ReadonlySet<string>): PerfilEntonces {
  const p = perfilEntoncesSeguro(crudo);
  if (p.distancia_objetivo !== undefined) {
    const d = anonimizarTexto(p.distancia_objetivo, nombres).trim();
    if (d === "" || d.includes("[atleta]")) delete p.distancia_objetivo;
    else p.distancia_objetivo = d;
  }
  return p;
}

/* ------------------------------------------------------------------ */
/* La lectura                                                           */
/* ------------------------------------------------------------------ */

export async function paraAtleta(supabase: Cliente, atletaId: string): Promise<LecturaDelCorpus> {
  const fallo = (evento: string, error: unknown, queIntentaba: string, userId: string | null): LecturaDelCorpus => ({
    ok: false,
    error: registrarError(evento, error, { userId, queIntentaba }).mensaje,
  });

  // 1 · El atleta y su entrenador: los precedentes son SOLO de ese entrenador.
  const { data: atleta, error: errAtleta } = await supabase
    .from("athletes")
    .select("id, coach_id")
    .eq("id", atletaId)
    .maybeSingle();
  if (errAtleta) return fallo("corpus.leer.atleta", errAtleta, "Leer el atleta para su corpus", null);
  if (!atleta) return { ok: false, error: "No encuentro a ese atleta entre los tuyos." };
  const coachId = atleta.coach_id;

  // 2 · Su seudónimo (puede no tenerlo: entonces no tiene temporadas propias).
  const propio = await perfilDelAtleta(supabase, atletaId);
  if (!propio.ok) return fallo("corpus.leer.identidad", propio.error, "Buscar el seudónimo del atleta en el corpus", coachId);

  // 3 · Los perfiles del entrenador (la RLS ya filtra; esta es la segunda llave).
  const perfiles = await leerTodas<{ id: string }>((desde, hasta) =>
    supabase
      .from("corpus_perfiles")
      .select("id")
      .eq("coach_id", coachId)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (perfiles.error) return fallo("corpus.leer.perfiles", perfiles.error, "Leer los perfiles de tu corpus", coachId);
  const ids = perfiles.filas.map((p) => p.id);

  // 4 · Sus temporadas.
  const filas: FilaTemporada[] = [];
  for (let i = 0; i < ids.length; i += PERFILES_POR_CONSULTA) {
    const lote = ids.slice(i, i + PERFILES_POR_CONSULTA);
    const r = await leerTodas<FilaTemporada>((desde, hasta) =>
      supabase
        .from("corpus_temporadas")
        .select(COLUMNAS_TEMPORADA)
        .in("perfil_id", lote)
        .order("id", { ascending: true })
        .range(desde, hasta),
    );
    if (r.error) return fallo("corpus.leer.temporadas", r.error, "Leer las temporadas de tu corpus", coachId);
    filas.push(...r.filas);
  }

  const propias: TemporadaPropia[] = filas
    .filter((f) => propio.perfilId !== null && f.perfil_id === propio.perfilId)
    .sort((a, b) => a.desde.localeCompare(b.desde))
    .map((f) => ({
      id: f.id,
      temporada: temporadaDe(f.desde).etiqueta,
      desde: f.desde,
      hasta: f.hasta,
      perfilEntonces: perfilEntoncesSeguro(f.perfil_entonces),
      estado: estadoDe(f.estado),
      resumen: f.resumen,
      generadoAt: f.generado_at,
      veredicto: veredictoDe(f.veredicto),
      veredictoTexto: f.veredicto_texto,
      veredictoAt: f.veredicto_at,
    }));

  const ajenas = filas
    .filter((f) => f.perfil_id !== propio.perfilId && f.estado === "generado" && f.resumen !== null)
    .sort((a, b) => b.desde.localeCompare(a.desde) || a.id.localeCompare(b.id));
  if (ajenas.length === 0) return { ok: true, propias, precedentes: [] };

  // 5 · Los nombres del roster, para taparlos en lo que salga.
  const roster = await leerTodas<{ first_name: string; last_name: string }>((desde, hasta) =>
    supabase
      .from("athletes")
      .select("first_name, last_name")
      .eq("coach_id", coachId)
      .order("id", { ascending: true })
      .range(desde, hasta),
  );
  if (roster.error) return fallo("corpus.leer.roster", roster.error, "Leer tus atletas para anonimizar el corpus", coachId);
  const nombres = palabrasDeNombres(roster.filas.map((a) => ({ nombre: a.first_name ?? "", apellidos: a.last_name ?? "" })));

  const precedentes: Precedente[] = ajenas.map((f) => ({
    temporada: temporadaDe(f.desde).etiqueta,
    perfil: perfilComoPrecedente(f.perfil_entonces, nombres),
    resumen: anonimizarResumen(f.resumen, nombres),
    veredicto: veredictoDe(f.veredicto),
  }));

  return { ok: true, propias, precedentes };
}
