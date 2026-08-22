/**
 * CORRER UNA PASADA — y no dejar que un fallo se disfrace de cero.
 *
 * Todo lo que hace este módulo cabe en una frase: llamar a cada comprobación,
 * cronometrarla, y convertir una excepción en `estado: "rota"` **con su texto**.
 * Nunca en un cero, nunca en un hueco, nunca en un silencio.
 *
 * Es la regla de siempre —un error se ve como error, jamás como «no hay
 * datos»— aplicada a la propia medición. Esta semana hubo 12 sitios donde «la
 * consulta falló» se enseñaba como «no hay datos»; aquí eso no puede pasar
 * porque el tipo no lo permite: una comprobación rota no tiene medidas que
 * enseñar, tiene un fallo que enseñar.
 */
import type { Clase, Comprobacion, Pasada, Resultado } from "./tipos";

export interface OpcionesDePasada {
  /** Solo estas claves. Vacío = todas las que corren solas. */
  solo?: readonly string[];
  /** Dónde ha corrido: `local`, `programada`, `empuje`. Va al histórico. */
  donde: string;
  /** El commit que produjo estos números. */
  commit: string | null;
  /** Se llama al empezar cada comprobación, para poder pintar el progreso. */
  alEmpezar?: (c: { clave: string; titulo: string; clase: Clase; tardaAprox: string }) => void;
  /** Se llama al terminar cada una. */
  alTerminar?: (r: Resultado) => void;
}

function texto(e: unknown): string {
  if (e instanceof Error) return e.message;
  return String(e);
}

/** Corre UNA comprobación. No lanza: devuelve el resultado, roto si hizo falta. */
export async function correrUna<Ctx>(
  comprobacion: Comprobacion<Ctx>,
  ctx: Ctx,
): Promise<Resultado> {
  const t0 = Date.now();
  const cuando = new Date().toISOString();
  try {
    const medidas = await comprobacion.correr(ctx);
    if (medidas.length === 0) {
      // Medir y no devolver nada no es medir. Se marca roto a propósito.
      return {
        clave: comprobacion.clave,
        titulo: comprobacion.titulo,
        clase: comprobacion.clase,
        estado: "rota",
        fallo: "la comprobación no ha devuelto ninguna medida",
        medidas: [],
        cuando,
        duracionMs: Date.now() - t0,
      };
    }
    for (const m of medidas) {
      if (m.poblacion.n < 0 || m.n < 0) {
        return {
          clave: comprobacion.clave,
          titulo: comprobacion.titulo,
          clase: comprobacion.clase,
          estado: "rota",
          fallo: `la medida «${m.clave}» trae números imposibles (n=${m.n}, población=${m.poblacion.n})`,
          medidas: [],
          cuando,
          duracionMs: Date.now() - t0,
        };
      }
    }
    return {
      clave: comprobacion.clave,
      titulo: comprobacion.titulo,
      clase: comprobacion.clase,
      estado: "medida",
      medidas,
      cuando,
      duracionMs: Date.now() - t0,
    };
  } catch (e) {
    return {
      clave: comprobacion.clave,
      titulo: comprobacion.titulo,
      clase: comprobacion.clase,
      estado: "rota",
      fallo: texto(e),
      medidas: [],
      cuando,
      duracionMs: Date.now() - t0,
    };
  }
}

/**
 * Corre una tanda de comprobaciones, una detrás de otra.
 *
 * En serie a propósito: las de lectura barren el catálogo entero y lanzarlas a
 * la vez solo conseguiría que la base tardara lo mismo y que el progreso no se
 * pudiera contar.
 */
export async function correrPasada<Ctx>(
  comprobaciones: ReadonlyArray<Comprobacion<Ctx>>,
  ctx: Ctx,
  opciones: OpcionesDePasada,
): Promise<Pasada> {
  const elegidas =
    opciones.solo && opciones.solo.length > 0
      ? comprobaciones.filter((c) => opciones.solo!.includes(c.clave))
      : comprobaciones;

  const resultados: Resultado[] = [];
  for (const c of elegidas) {
    opciones.alEmpezar?.({
      clave: c.clave,
      titulo: c.titulo,
      clase: c.clase,
      tardaAprox: c.tardaAprox,
    });
    const r = await correrUna(c, ctx);
    opciones.alTerminar?.(r);
    resultados.push(r);
  }

  return {
    cuando: new Date().toISOString(),
    commit: opciones.commit,
    donde: opciones.donde,
    resultados,
  };
}
