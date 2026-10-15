/**
 * INSERTAR SIN PISAR — el bucle que comparten lo HECHO (`sesiones-core.ts`, en
 * `trainingpeaks_activities`) y lo PLANIFICADO (`planificadas-core.ts`, en
 * `corpus_sesiones`): las dos tablas tienen una huella única y lo ya guardado
 * nunca se pisa.
 *
 * Recibe las filas que NO estaban (quien llama ya ha leído las huellas
 * guardadas), las inserta de `FILAS_POR_INSERT` en `FILAS_POR_INSERT` (un INSERT
 * de miles de filas se acerca al timeout) y, si un INSERT choca con el UNIQUE
 * de la huella (23505: otra pestaña, un reintento que se cruza), NO es un
 * error: un INSERT es atómico, así que no entró ninguna; relee las huellas y
 * sigue con las que faltan. Tras `REINTENTOS_POR_CHOQUE` choques seguidos, para.
 *
 * No anota nada en el registro ni redacta mensajes: devuelve qué escribió y,
 * si paró, en qué paso (`insertar` o `releer`) y con qué error, y quien llama
 * lo dice con sus palabras. Sin BD propia: las dos operaciones se le pasan.
 */

type ErrorPg = { code?: string | null; message?: string | null };

/** Filas por INSERT. */
export const FILAS_POR_INSERT = 500;

/** Cuántas veces se relee y se reintenta tras un 23505 antes de rendirse. */
export const REINTENTOS_POR_CHOQUE = 3;

export interface ResultadoInsertar<P> {
  /** Las que se han escrito, en orden. */
  escritas: P[];
  /** Las que resultaron estar ya guardadas (una carrera): no se han pisado. */
  yaEstaban: number;
  /** Dónde y por qué paró; `null` si escribió todas. */
  fallo: { donde: "insertar" | "releer"; error: ErrorPg } | null;
}

export async function insertarSinPisar<P extends { huella: string }>(
  nuevas: readonly P[],
  insertar: (trozo: P[]) => PromiseLike<{ error: ErrorPg | null }>,
  releerHuellas: () => PromiseLike<{ ok: true; huellas: ReadonlySet<string> } | { ok: false; error: ErrorPg }>,
): Promise<ResultadoInsertar<P>> {
  const escritas: P[] = [];
  let yaEstaban = 0;

  for (let i = 0; i < nuevas.length; i += FILAS_POR_INSERT) {
    let pendientes = nuevas.slice(i, i + FILAS_POR_INSERT);
    for (let intento = 0; pendientes.length > 0; intento++) {
      const { error } = await insertar(pendientes);
      if (!error) {
        escritas.push(...pendientes);
        break;
      }
      if (error.code === "23505" && intento < REINTENTOS_POR_CHOQUE) {
        const otra = await releerHuellas();
        if (!otra.ok) return { escritas, yaEstaban, fallo: { donde: "releer", error: otra.error } };
        const faltan = pendientes.filter((p) => !otra.huellas.has(p.huella));
        yaEstaban += pendientes.length - faltan.length;
        pendientes = faltan;
        continue;
      }
      return { escritas, yaEstaban, fallo: { donde: "insertar", error } };
    }
  }
  return { escritas, yaEstaban, fallo: null };
}
