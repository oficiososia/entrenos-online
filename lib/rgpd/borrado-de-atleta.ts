/**
 * EL borrado completo de un atleta (derecho de supresión, RGPD art. 17): una
 * sola función para las dos puertas con sesión.
 *
 * La llaman `deleteAthlete` (app del entrenador, «Eliminar atleta»,
 * `app/(app)/athletes/actions.ts`) y «Borrar mi cuenta» de Nexo, que tiene una
 * copia idéntica de este fichero (`entrenos-atleta/lib/rgpd/borrado-de-atleta.ts`,
 * «ESPEJO … idéntico», comprobada por `npm run espejo:check` y su test allí). El
 * cron de plazos (`lib/rgpd/purga.ts`) reutiliza `leerFicheros`.
 *
 * Qué hace, en este orden:
 *   1. `rgpd_borrar_atleta` (migración 20261101180000): en UNA transacción
 *      encola sus ficheros, borra sus invitaciones y altas, su ficha (y la
 *      cascada: sesiones, mensajes, lesiones, sitios del tiempo, push…) y su
 *      usuario de auth salvo que sea entrenador. Solo su entrenador o él mismo.
 *   2. Quita sus ficheros (`chat-adjuntos`, `athlete-photos`) por la API de
 *      Storage CON LA SESIÓN DE QUIEN BORRA: la policy de la cola solo deja
 *      verlos y quitarlos a esa sesión, 15 minutos, y nunca a la clave anon. Si
 *      falla, la ficha ya no existe y los ficheros siguen en la cola,
 *      inaccesibles: el cron los lista como pendientes
 *      (docs/legal/PENDIENTE-responsable.md del repo del entrenador). Por eso
 *      un fallo aquí NO es un fallo del borrado.
 *
 * Sin dependencias (ni Supabase ni `server-only`): recibe el cliente por
 * parámetro con la forma mínima que usa, para que el fichero sea el mismo en
 * los dos repos y se pruebe con un cliente falso.
 */

export type BucketRgpd = "chat-adjuntos" | "athlete-photos";

export interface FicheroCondenado {
  bucket: BucketRgpd;
  path: string;
}

/** Qué pasó con su usuario de auth. */
export type DestinoDelUsuario = "borrado" | "sin_usuario" | "conservado_entrenador" | "conservado_fk";

export interface ResultadoDelBorrado {
  athleteId: string;
  usuario: DestinoDelUsuario;
  ficheros: FicheroCondenado[];
}

/** La forma mínima del cliente de Supabase que usa este módulo. */
export interface ClienteDelBorrado {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
  storage: {
    from(bucket: string): {
      remove(paths: string[]): PromiseLike<{ data: unknown; error: { message: string } | null }>;
    };
  };
}

const BUCKETS: readonly BucketRgpd[] = ["chat-adjuntos", "athlete-photos"];
const DESTINOS: readonly DestinoDelUsuario[] = ["borrado", "sin_usuario", "conservado_entrenador", "conservado_fk"];

/** Storage acepta hasta 1000 rutas por `remove`; vamos holgados. */
export const RUTAS_POR_LOTE = 100;

/** La lista `ficheros` que devuelven las RPC → ficheros válidos (descarta lo que no tenga forma). */
export function leerFicheros(valor: unknown): FicheroCondenado[] {
  if (!Array.isArray(valor)) return [];
  const fuera: FicheroCondenado[] = [];
  for (const f of valor) {
    if (!f || typeof f !== "object") continue;
    const { bucket, path } = f as Record<string, unknown>;
    if (typeof path !== "string" || path.length === 0) continue;
    if (!BUCKETS.includes(bucket as BucketRgpd)) continue;
    fuera.push({ bucket: bucket as BucketRgpd, path });
  }
  return fuera;
}

/** La respuesta de `rgpd_borrar_atleta` → resultado, o `null` si no tiene la forma esperada. */
export function leerResultadoDelBorrado(data: unknown): ResultadoDelBorrado | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.borrado !== true || typeof d.athlete_id !== "string") return null;
  const usuario = DESTINOS.includes(d.usuario as DestinoDelUsuario) ? (d.usuario as DestinoDelUsuario) : "sin_usuario";
  return { athleteId: d.athlete_id, usuario, ficheros: leerFicheros(d.ficheros) };
}

/** Agrupa por bucket y parte en lotes de `RUTAS_POR_LOTE`. Sin duplicados. */
export function lotesPorBucket(ficheros: readonly FicheroCondenado[]): Array<{ bucket: BucketRgpd; paths: string[] }> {
  const lotes: Array<{ bucket: BucketRgpd; paths: string[] }> = [];
  for (const bucket of BUCKETS) {
    const paths = [...new Set(ficheros.filter((f) => f.bucket === bucket).map((f) => f.path))];
    for (let i = 0; i < paths.length; i += RUTAS_POR_LOTE) {
      lotes.push({ bucket, paths: paths.slice(i, i + RUTAS_POR_LOTE) });
    }
  }
  return lotes;
}

/** Quita los ficheros por la API de Storage. Devuelve cuántos NO se pudieron quitar (quedan pendientes en la cola). */
export async function quitarFicheros(cliente: ClienteDelBorrado, ficheros: readonly FicheroCondenado[]): Promise<number> {
  let pendientes = 0;
  for (const lote of lotesPorBucket(ficheros)) {
    try {
      const { error } = await cliente.storage.from(lote.bucket).remove(lote.paths);
      if (error) {
        console.error("[rgpd.quitarFicheros]", lote.bucket, error.message);
        pendientes += lote.paths.length;
      }
    } catch (e) {
      console.error("[rgpd.quitarFicheros]", lote.bucket, e);
      pendientes += lote.paths.length;
    }
  }
  return pendientes;
}

export type DesenlaceDelBorrado =
  | { ok: true; resultado: ResultadoDelBorrado; ficherosPendientes: number }
  | { ok: false; motivo: "sin_permiso" | "fallo" };

/**
 * Borra al atleta por completo. `ok: false` = no se ha borrado NADA (la RPC es
 * una transacción). `ficherosPendientes > 0` = la ficha ya no existe y quedan
 * ficheros pendientes en la cola (los lista el cron).
 */
export async function borrarAtletaPorCompleto(cliente: ClienteDelBorrado, athleteId: string): Promise<DesenlaceDelBorrado> {
  const { data, error } = await cliente.rpc("rgpd_borrar_atleta", { p_athlete_id: athleteId });
  if (error) {
    console.error("[rgpd.borrarAtletaPorCompleto]", error.code, error.message);
    return { ok: false, motivo: error.code === "42501" ? "sin_permiso" : "fallo" };
  }
  const resultado = leerResultadoDelBorrado(data);
  if (!resultado) return { ok: false, motivo: "fallo" };
  const ficherosPendientes = await quitarFicheros(cliente, resultado.ficheros);
  return { ok: true, resultado, ficherosPendientes };
}
