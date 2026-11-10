// ESPEJO en entrenos-atleta/lib/grupo-social/contrato.ts — idéntico (ORIGINAL aquí, 1-nov-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * EL CONTRATO con la base de datos de la sección social: los nombres de las
 * RPC, la forma de lo que devuelven y los errores que lanzan. Lo definen las
 * funciones de `supabase/migrations/20261101160000_grupo_social.sql` (su
 * `comment on function` dice quién puede llamar cada una); esto es su lado
 * TypeScript para las dos apps (Nexo y el entrenador), sin depender de
 * `database.types.ts` hasta que se regenere.
 *
 * Los errores llegan de PostgREST como `{ code: "42501" | "22023", message:
 * "grupo_social: <motivo>" }`; `motivoDelError` saca el motivo. PURO.
 */

import type { Franja } from "@/lib/grupo-social/franja";
import type { ClaveInsignia } from "@/lib/grupo-social/insignias";

export const RPC_GRUPO = {
  misAjustes: "grupo_mis_ajustes",
  guardarAjustes: "grupo_guardar_ajustes",
  consentimientos: "grupo_consentimientos",
  feed: "grupo_feed",
  rankingsSemana: "grupo_rankings_semana",
  metaSemana: "grupo_meta_semana",
  aplaudir: "grupo_aplaudir",
  quitarAplauso: "grupo_quitar_aplauso",
  comentar: "grupo_comentar",
  borrarComentario: "grupo_borrar_comentario",
  comentariosDe: "grupo_comentarios_de",
  tablonLeer: "grupo_tablon_leer",
  tablonPublicar: "grupo_tablon_publicar",
  tablonFijar: "grupo_tablon_fijar",
  tablonBorrar: "grupo_tablon_borrar",
  insigniasDe: "grupo_insignias_de",
  estadisticasParaInsignias: "grupo_estadisticas_para_insignias",
  atletasParaInsignias: "grupo_atletas_para_insignias",
  misEstadisticasParaInsignias: "grupo_mis_estadisticas_para_insignias",
  otorgarInsignias: "grupo_otorgar_insignias",
  pushDestinosItem: "grupo_push_destinos_item",
  pushDestinosGrupo: "grupo_push_destinos_grupo",
  pushDestinosCron: "grupo_push_destinos_cron",
  pushSoltar: "grupo_push_soltar",
  pushSoltarCron: "grupo_push_soltar_cron",
  // Metas mensuales, fase 2 (20261109110000):
  metasHitos: "grupo_metas_hitos",
  metasAvisosMarcar: "grupo_metas_avisos_marcar",
  metasHistorial: "grupo_metas_historial",
  // Avisos de empujón y cierre del mes (20261109130000):
  metasAvisosEstado: "grupo_metas_avisos_estado",
  metasAvisosParametros: "grupo_metas_avisos_parametros",
} as const;

/** El bucket privado de la foto del tablón: `<group_id>/<uuid>.<ext>`. */
export const BUCKET_GRUPO = "grupo-adjuntos";

export type ItemTipo = "sesion" | "actividad" | "insignia";

/** `grupo_mis_ajustes()` — una fila por ficha del usuario. */
export interface FilaMisAjustes {
  athlete_id: string;
  group_id: string | null;
  group_nombre: string | null;
  comparte_entrenos: boolean;
  comparte_insignias: boolean;
  en_rankings: boolean;
  consentido_en: string | null;
  consentimiento_version: string | null;
  es_menor: boolean;
}

/** `grupo_consentimientos(p_group_id)` — entrenador. */
export interface FilaConsentimiento {
  athlete_id: string;
  nombre: string;
  comparte_entrenos: boolean;
  comparte_insignias: boolean;
  en_rankings: boolean;
  consentido_en: string | null;
  consentimiento_version: string | null;
  es_menor: boolean;
}

/** `grupo_feed(p_antes, p_limite, p_group_id)`. */
export interface FilaFeed {
  item_tipo: ItemTipo;
  item_id: string;
  athlete_id: string;
  /** «Ana G.» */
  nombre: string;
  es_mio: boolean;
  /** natacion | ciclismo | carrera | gimnasio | null (insignias, o sin deporte). */
  deporte: string | null;
  titulo: string | null;
  duracion_s: number | null;
  distancia_m: number | null;
  /** Día local «YYYY-MM-DD». */
  dia: string;
  /** Solo si la sesión está casada con una actividad real (o es una actividad suelta); si no, `null`. */
  franja: Franja | null;
  insignia_clave: ClaveInsignia | null;
  insignia_periodo: string | null;
  n_aplausos: number;
  yo_aplaudi: boolean;
  n_comentarios: number;
  /** Para pedir la página siguiente: `p_antes = última.cursor_feed`. */
  cursor_feed: string;
}

export type ClaveRanking = "constancia" | "racha" | "mejora" | "anima" | "horas";

/** `grupo_rankings_semana(p_semana, p_group_id)`. */
export interface FilaRanking {
  ranking: ClaveRanking;
  puesto: number;
  athlete_id: string;
  nombre: string;
  /** constancia %, racha semanas, mejora %, anima nº, horas h (1 decimal). Llega como número o texto (numeric). */
  valor: number | string;
  es_mio: boolean;
}

/**
 * `grupo_meta_semana(p_semana, p_group_id)`. El agregado es de los mayores
 * que COMPARTEN sus entrenos. Si quien mira no tiene al menos
 * `metaMinimoParticipantes` (3) OTROS con plan dentro, `planificadas`,
 * `hechas`, `pct` y `participantes` llegan a `null` y solo valen
 * `alcanzada` y `meta_pct` (restando lo suyo, se vería lo de uno o dos). El
 * atleta solo puede pedir esta semana o la anterior (si no,
 * `semana_no_permitida`); el entrenador, cualquiera.
 */
export interface FilaMeta {
  semana: string;
  planificadas: number | null;
  hechas: number | null;
  /** % hecho (entero); `null` sin plan o en un grupo pequeño. */
  pct: number | null;
  meta_pct: number;
  alcanzada: boolean;
  /** Miembros con plan esa semana dentro del agregado; `null` por debajo del umbral. */
  participantes: number | null;
}

/** `grupo_comentarios_de(p_item_tipo, p_item_id)`. */
export interface FilaComentario {
  id: string;
  autor_nombre: string;
  autor_es_entrenador: boolean;
  es_mio: boolean;
  cuerpo: string;
  creado_en: string;
  puedo_borrar: boolean;
}

/** `grupo_tablon_leer(p_group_id, p_limite)`. */
export interface FilaTablon {
  id: string;
  group_id: string;
  cuerpo: string;
  adjunto_path: string | null;
  adjunto_mime: string | null;
  fijado: boolean;
  creado_en: string;
  coach_nombre: string;
}

/** `grupo_insignias_de(p_athlete_id)` y lo que devuelve `grupo_otorgar_insignias`. */
export interface FilaInsignia {
  id: string;
  athlete_id: string;
  clave: ClaveInsignia;
  periodo: string;
  ganada_en: string;
  detalle: Record<string, unknown>;
}

/** Una semana dentro de `semanas` de las estadísticas (jsonb, snake_case). */
export interface SemanaJson {
  semana: string;
  planificadas: number;
  hechas: number;
  nados_hechos: number;
  segundos_hechos: number;
  /** El grupo llegó a su meta Y él comparte sus entrenos (20261102210000). SOLO lo recibe el cron; al atleta le llega `null`. Sin lesiones ni cifras del grupo. */
  meta_alcanzada: boolean | null;
}

export interface MesJson {
  mes: string;
  /** El Total de LA medición de las metas (`private.grupo_mes_atleta`), en segundos (20261109110000). */
  segundos: number;
  planificadas: number;
  hechas: number;
  /** Lo de cada deporte en la unidad de su meta (natacion/carrera km, ciclismo h, fuerza sesiones); 20261109110000. */
  por_deporte?: Partial<Record<"natacion" | "ciclismo" | "carrera" | "fuerza", number>>;
}

export interface RecordJson {
  /** `desnivel_*` (20261108120000): récord de desnivel positivo de una salida (metros = D+), no de distancia. */
  deporte: "natacion" | "carrera" | "ciclismo" | "desnivel_carrera" | "desnivel_ciclismo";
  dia: string;
  metros: number;
}

/** `grupo_estadisticas_para_insignias` / `grupo_mis_estadisticas_para_insignias`. */
export interface FilaEstadisticas {
  athlete_id: string;
  group_id: string | null;
  semanas: SemanaJson[];
  meses: MesJson[];
  records: RecordJson[];
  ganadas: Array<{ clave: ClaveInsignia; periodo: string }>;
}

/**
 * `grupo_push_destinos_item` (con autores y título) y las otras de destinos
 * (sin ellos). `grupo_push_destinos_item(p_item_tipo, p_item_id, p_motivo,
 * p_secreto?, p_autor_user_id?)`: el ENTRENADOR del grupo con su sesión (sin
 * secreto) o el SERVIDOR de Nexo con el secreto `grupo_cron` y el user_id de
 * quien aplaudió/comentó; un atleta con su JWT recibe 42501. `titulo_item` lo
 * lee la base (el título del feed; `"insignia"` para una insignia).
 * `grupo_push_soltar(p_endpoint, p_secreto?)`: el entrenador del grupo del
 * dueño, o con secreto.
 */
export interface FilaDestinoPush {
  athlete_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  autores?: string[] | null;
  total_autores?: number | null;
  titulo_item?: string | null;
}

/** Los motivos de error de las RPC («grupo_social: <motivo>»). */
export const MOTIVOS_DE_ERROR = [
  "sin_sesion",
  "sin_grupo",
  "sin_atleta",
  "sin_consentimiento",
  "menor",
  "no_visible",
  "solo_entrenador",
  "solo_atletas",
  "propio",
  "sin_accion",
  "texto_no_valido",
  "adjunto_no_valido",
  "adjunto_no_subido",
  "version_no_valida",
  "motivo_no_valido",
  "insignias_no_validas",
  "semana_no_permitida",
] as const;

export type MotivoDeError = (typeof MOTIVOS_DE_ERROR)[number];

/** El motivo de un error de PostgREST de estas RPC, o `null` si es otro error. */
export function motivoDelError(error: { message?: string | null } | null | undefined): MotivoDeError | null {
  const m = /grupo_social:\s*([a-z_]+)/.exec(error?.message ?? "");
  if (!m) return null;
  return (MOTIVOS_DE_ERROR as readonly string[]).includes(m[1]!) ? (m[1] as MotivoDeError) : null;
}
