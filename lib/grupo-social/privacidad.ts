// ESPEJO en entrenos-atleta/lib/grupo-social/privacidad.ts — idéntico (ORIGINAL aquí, 1-nov-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LO QUE NUNCA SE COMPARTE con el grupo (spec `docs/specs/grupo-social/PLAN.md`
 * «Restricciones que no se negocian»): pulso, potencia, ritmo, mapa/GPS, hora
 * exacta, RPE, sensaciones, notas al entrenador, lesiones, peso.
 *
 * Dos guardias, las dos puras (el test `privacidad.test.ts` las pasa sobre la
 * migración `20261101160000_grupo_social.sql`):
 *  1. `columnasProhibidas`: ninguna columna que DEVUELVE una RPC que ve otro
 *     atleta puede llamarse como un dato prohibido (por trozos de su nombre:
 *     `average_heartrate` cae por `heartrate`, `hora_inicio` por `hora`).
 *  2. `fuentesProhibidas`: el SQL (sin comentarios) no puede ni NOMBRAR las
 *     columnas de origen de esos datos (`average_watts`, `athlete_rpe`,
 *     `notes`…). Si algún día una RPC necesita una, que se rompa este test y
 *     se piense.
 *
 * Y `sinCamposProhibidos`, para filtrar cualquier objeto antes de pintarlo
 * (defensa en profundidad en las pantallas).
 */

/** Trozos de nombre de columna (separados por «_») que nunca salen hacia el grupo. */
export const TROZOS_PROHIBIDOS: readonly string[] = [
  "heart", "heartrate", "hr", "fc", "pulso", "bpm",
  "watts", "watt", "power", "potencia", "np", "ftp",
  "pace", "ritmo", "speed", "velocidad", "cadence", "cadencia",
  "lat", "lng", "lon", "latlng", "polyline", "gps", "mapa", "map", "ruta", "route",
  "elevation", "desnivel",
  "hora", "time", "timestamp",
  "rpe", "feel", "feeling", "sensacion", "sensaciones",
  "notes", "nota", "notas", "feedback",
  "lesion", "lesiones", "injury", "injuries",
  "peso", "weight", "kg",
];

/** Columnas de las tablas de origen que el SQL del grupo no puede nombrar. */
export const FUENTES_PROHIBIDAS: readonly string[] = [
  "average_heartrate", "max_heartrate", "has_heartrate",
  "average_watts", "weighted_average_watts", "max_watts", "device_watts", "kilojoules",
  "average_speed", "max_speed", "average_cadence", "total_elevation_gain",
  "perceived_exertion", "feel", "trimp", "decoupling", "efficiency_factor", "intensity",
  "training_load", "calories", "streams", "polyline", "latlng", "start_latlng",
  "athlete_rpe", "athlete_feeling", "athlete_feedback",
  "coach_notes", "notes", "nota_para_atleta", "description",
  "body_weight_kg", "start_date",
];

/** Las columnas de un nombre que caen en la lista (vacío = limpio). */
export function columnasProhibidas(columnas: readonly string[]): string[] {
  const prohibidos = new Set(TROZOS_PROHIBIDOS);
  return columnas.filter((c) => c.toLowerCase().split(/[^a-z0-9]+/).some((t) => prohibidos.has(t)));
}

/** El SQL sin comentarios de línea (`-- …`) ni literales de texto ('…'). */
export function sqlSinComentarios(sql: string): string {
  return sql
    .split("\n")
    // Sin `$`: con CRLF, el retorno de carro final impedía quitar el comentario.
    .map((linea) => linea.replace(/--.*/, ""))
    .join("\n")
    .replace(/'(?:[^']|'')*'/g, "''");
}

/** Las columnas de origen prohibidas que el SQL nombra (vacío = limpio). */
export function fuentesProhibidas(sql: string): string[] {
  const limpio = sqlSinComentarios(sql).toLowerCase();
  return FUENTES_PROHIBIDAS.filter((f) => new RegExp(`(?<![a-z0-9_])${f}(?![a-z0-9_])`).test(limpio));
}

/**
 * Las columnas que devuelve `returns table (…)` de una función de la
 * migración (`esquema.nombre` o solo `nombre`, que se busca en `public`).
 * `null` si no la encuentra o no devuelve tabla.
 */
export function columnasDevueltas(sql: string, funcion: string): string[] | null {
  const nombre = funcion.includes(".") ? funcion : `public.${funcion}`;
  const escapado = nombre.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const inicio = new RegExp(`create or replace function ${escapado}\\s*\\(`, "i").exec(sql);
  if (!inicio) return null;
  const resto = sql.slice(inicio.index);
  const hastaLanguage = resto.search(/\blanguage\b/i);
  const cabecera = hastaLanguage >= 0 ? resto.slice(0, hastaLanguage) : resto;
  const m = /returns\s+table\s*\(/i.exec(cabecera);
  if (!m) return null;
  let profundidad = 1;
  let i = m.index + m[0].length;
  const desde = i;
  for (; i < cabecera.length && profundidad > 0; i++) {
    if (cabecera[i] === "(") profundidad++;
    else if (cabecera[i] === ")") profundidad--;
  }
  const dentro = cabecera.slice(desde, i - 1);
  // Partir solo por las comas de primer nivel (numeric(4,1) lleva una dentro).
  const trozos: string[] = [];
  let actual = "";
  let nivel = 0;
  for (const ch of dentro) {
    if (ch === "(") nivel++;
    else if (ch === ")") nivel--;
    if (ch === "," && nivel === 0) {
      trozos.push(actual);
      actual = "";
    } else {
      actual += ch;
    }
  }
  trozos.push(actual);
  return trozos.map((c) => c.trim().split(/\s+/)[0]!).filter((c) => c.length > 0);
}

/** Una copia del objeto sin ninguna clave prohibida (defensa en profundidad al pintar). */
export function sinCamposProhibidos<T extends Record<string, unknown>>(fila: T): Partial<T> {
  const fuera = new Set(columnasProhibidas(Object.keys(fila)));
  return Object.fromEntries(Object.entries(fila).filter(([k]) => !fuera.has(k))) as Partial<T>;
}
