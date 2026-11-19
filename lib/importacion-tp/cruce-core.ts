/**
 * LEER LO QUE CADA ATLETA YA TIENE (F2b + F4a) — los datos de la pasada en
 * seco: sus sesiones vivas del rango (intervals.icu), las huellas que
 * ya tiene importadas de TrainingPeaks (lo hecho y lo planificado del corpus) y
 * los umbrales de hoy.
 *
 * Lo llama la server action fina `cruceAction`. Solo LEE: nada se escribe. Recibe
 * el cliente del entrenador (la RLS decide qué es suyo). La cuenta —qué se
 * funde, qué entra solo, qué tendrá TSS— la hace `cruce.ts` en el navegador con
 * las filas del ZIP, que no viajan al servidor.
 *
 * ## Qué viaja de vuelta
 *
 * Por sesión viva, solo `{ dia, deporte, duracionS }` (lo único que mira
 * `emparejarTp`: `vivaDeActividad` en `cruce.ts`), no decenas de campos. Las
 * sesiones vivas salen de `leerActividades` (`lib/actividades/leer.ts`): la
 * MISMA lectura que usa el resto de la app.
 *
 * ## Un fallo se dice, no se vuelve «no tiene nada»
 *
 * Si no se puede leer lo vivo de un atleta, devuelve error con su nombre: un
 * cruce con cero sesiones vivas por un fallo de lectura diría «nada se funde»
 * y luego el entrenador importaría una sesión por dos vías. Tampoco se tolera
 * que falle la lectura de las huellas ya importadas (`trainingpeaks_activities`
 * y `corpus_sesiones`): sin ellas no se sabe qué entraría repetido.
 *
 * Las huellas de lo planificado vuelven con el id del ATLETA delante (como las
 * calcula la pantalla), no con su seudónimo del corpus: el seudónimo no sale
 * del servidor (`huellasPlanificadasDelAtleta`).
 *
 * ## Los ficheros de entreno (F5)
 *
 * De los atletas en `conEntrenos` (los que traen ficheros .FIT) se leen además
 * sus sesiones de TrainingPeaks del rango y cuáles tienen ya su potencia
 * guardada (`leerSesionesParaEntrenos`): con eso la pantalla casa los ficheros
 * (`pasada-entrenos.ts`). Solo de esos: un import solo de CSV no toca la tabla
 * de la potencia. Un fallo (también la tabla sin crear) se dice igual que los
 * demás.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import { leerActividades, type ClienteActividades } from "@/lib/actividades/leer";
import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import type { PhysiologyThresholds } from "@/lib/actividades/metrics";
import { getAthleteThresholds } from "@/lib/actividades/metrics-sql";
import { vivaDeActividad, type VivaDelRango } from "./cruce";
import { fechasDeCarrerasDelAtleta } from "./competiciones-core";
import { leerSesionesParaEntrenos } from "./entrenos-core";
import type { SesionGuardada } from "./pasada-entrenos";
import { huellasPlanificadasDelAtleta } from "./planificadas-core";
import { leerHuellas } from "./sesiones-core";

type Cliente = SupabaseClient<Database>;

/** Cuántos atletas se leen a la vez (cada uno son varias consultas). */
const A_LA_VEZ = 4;

export interface CruceLeido {
  atletaId: string;
  vivas: VivaDelRango[];
  /** Las huellas de lo HECHO que ya tiene importadas (todas las importaciones). */
  huellas: string[];
  /** Las de lo PLANIFICADO que ya tiene en el corpus, con su id delante (no el seudónimo). */
  huellasPlanificadas: string[];
  umbrales: PhysiologyThresholds;
  /**
   * Sus sesiones de TrainingPeaks del rango y si ya tienen la potencia de su
   * fichero; solo si se pidió (`conEntrenos`), si no `undefined`.
   */
  sesionesTp?: SesionGuardada[];
  /** Con `sesionesTp`: la base aún no puede guardar recorridos (falta la migración 20261119120000). */
  recorridosSinMigracion?: boolean;
  /** Los días en que ya tiene una carrera (suya, también una baja, o de su grupo). */
  fechasDeCarreras?: string[];
}

export type ResultadoCruce =
  | { ok: true; atletas: CruceLeido[] }
  | { ok: false; error: string };

export async function leerCruce(
  supabase: Cliente,
  coachId: string,
  atletaIds: readonly string[],
  desde: string,
  hasta: string,
  conEntrenos: readonly string[] = [],
): Promise<ResultadoCruce> {
  const unicos = [...new Set(atletaIds)];
  if (unicos.length === 0) return { ok: true, atletas: [] };

  // Solo los suyos (la RLS ya filtra; esta es la segunda llave) y con su nombre para los mensajes.
  const { data: suyos, error: errAtletas } = await supabase
    .from("athletes")
    .select("id, first_name, last_name")
    .eq("coach_id", coachId)
    .in("id", unicos);
  if (errAtletas) {
    return {
      ok: false,
      error: registrarError("importacion_tp.cruce.leer_atletas", errAtletas, {
        userId: coachId,
        queIntentaba: "Comprobar tus atletas antes de cruzar sus ficheros",
      }).mensaje,
    };
  }
  const nombres = new Map((suyos ?? []).map((a) => [a.id, `${a.first_name} ${a.last_name}`.trim()]));
  const ajenos = unicos.filter((id) => !nombres.has(id));
  if (ajenos.length > 0) {
    return { ok: false, error: "No encuentro a alguno de esos atletas entre los tuyos. Recarga la página." };
  }

  const atletas: CruceLeido[] = [];
  for (let i = 0; i < unicos.length; i += A_LA_VEZ) {
    const lote = unicos.slice(i, i + A_LA_VEZ);
    const leidos = await Promise.all(
      lote.map(async (atletaId): Promise<{ ok: true; cruce: CruceLeido } | { ok: false; error: string }> => {
        const nombre = nombres.get(atletaId) ?? atletaId;
        const [vivas, huellas, planificadas, umbrales, sesionesTp, carreras] = await Promise.all([
          leerActividades(supabase as unknown as ClienteActividades, { athleteIds: [atletaId], desde, hasta }),
          leerHuellas(supabase, atletaId),
          huellasPlanificadasDelAtleta(supabase, atletaId),
          getAthleteThresholds(supabase, atletaId),
          conEntrenos.includes(atletaId) ? leerSesionesParaEntrenos(supabase, atletaId, desde, hasta) : null,
          fechasDeCarrerasDelAtleta(supabase, atletaId),
        ]);
        if (!vivas.ok) {
          return {
            ok: false,
            error: `No he podido leer las sesiones de intervals.icu de ${nombre} (${vivas.error}). Sin ellas no puedo decirte cuáles se funden: reintenta.`,
          };
        }
        if (!huellas.ok) {
          return {
            ok: false,
            error: registrarError("importacion_tp.cruce.leer_huellas", huellas.error, {
              userId: coachId,
              queIntentaba: `Comprobar qué sesiones de TrainingPeaks tiene ya ${nombre}`,
            }).mensaje,
          };
        }
        if (!planificadas.ok) {
          return {
            ok: false,
            error: registrarError("importacion_tp.cruce.leer_planificadas", planificadas.error, {
              userId: coachId,
              queIntentaba: `Comprobar qué días planificados tiene ya ${nombre} en el corpus`,
            }).mensaje,
          };
        }
        if (sesionesTp && !sesionesTp.ok) {
          return {
            ok: false,
            error: registrarError("importacion_tp.cruce.leer_potencia", sesionesTp.error, {
              userId: coachId,
              queIntentaba: `Comprobar qué sesiones de ${nombre} tienen ya la potencia de su fichero de entreno`,
            }).mensaje,
          };
        }
        if (!carreras.ok) {
          return {
            ok: false,
            error: registrarError("importacion_tp.cruce.leer_carreras", carreras.error, {
              userId: coachId,
              queIntentaba: `Comprobar qué carreras tiene ya ${nombre}`,
            }).mensaje,
          };
        }
        return {
          ok: true,
          cruce: {
            atletaId,
            vivas: vivas.actividades.flatMap((a) => vivaDeActividad(a) ?? []),
            huellas: [...huellas.huellas],
            huellasPlanificadas: [...planificadas.huellas],
            umbrales,
            ...(sesionesTp ? { sesionesTp: sesionesTp.sesiones, recorridosSinMigracion: sesionesTp.recorridosSinMigracion } : {}),
            fechasDeCarreras: carreras.fechas,
          },
        };
      }),
    );
    for (const l of leidos) {
      if (!l.ok) return { ok: false, error: l.error };
      atletas.push(l.cruce);
    }
  }
  return { ok: true, atletas };
}
