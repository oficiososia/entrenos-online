/**
 * EL ALTA DE UN ATLETA — el único camino por el que nace una ficha: valida,
 * resuelve los catálogos de niveles, inserta `athletes` y, si el entrenador
 * pidió niveles iniciales, `athlete_discipline_levels`; y deshace el atleta si
 * esa segunda escritura falla. NO redirige ni revalida: devuelve un resultado
 * tipado y quien llama decide qué hacer con él.
 *
 * Lo llaman:
 *   · `createAthlete` (`app/(app)/athletes/actions.ts`), la ficha individual
 *     del diálogo «Nuevo atleta»: lee el `FormData`, llama aquí y hace
 *     `revalidatePath` + `redirect`.
 *   · el alta en bloque del importador de TrainingPeaks
 *     (`lib/importacion-tp/aplicar-core.ts`): una llamada por línea de la
 *     lista pegada.
 *
 * ## Por qué un solo sitio
 *
 * Una ficha creada «en bloque» tiene que ser EXACTAMENTE la que habría salido
 * del diálogo con los mismos tres campos. Dos caminos de alta serían dos
 * sitios donde un default cambia por separado (días disponibles, gimnasio,
 * modalidad) y los atletas del importador acabarían distintos de los demás.
 * Por eso lo que no viene en `datos` se trata como el formulario lo trata
 * cuando el campo va vacío (zod: `available_days` → los siete días,
 * `includes_gym` → false, `modality` → la de la columna).
 *
 * ## Qué escribe (verificado contra producción el 14-oct-2026)
 *
 *   1. `athletes` (una fila). No hay triggers sobre `athletes`: nada más se
 *      crea solo.
 *   2. `athlete_discipline_levels` (una fila por nivel pedido). Solo si se
 *      pidió alguno; sin niveles no se leen ni `disciplines` ni
 *      `athlete_levels`.
 *
 * NO crea umbrales (`athlete_thresholds`), fisiología ni zonas: nacen vacíos
 * y los pone él en la ficha.
 *
 * El cliente va tipado con `Database`: el payload de los INSERT se comprueba
 * en compilación, que es lo que perdería un cliente estructural.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { registrarError } from "@/lib/errores-registro";
import { athleteCreateSchema, firstZodMessage, validateAtpVolumeBand } from "@/lib/schemas";

/**
 * Lo que entra, con los nombres del formulario. Todo `unknown` porque se
 * valida aquí dentro: el `FormData` lo entrega en bruto (strings o null) y el
 * alta en bloque solo pone los que tiene. Una clave ausente es «el formulario
 * lo dejó vacío».
 */
export interface DatosAlta {
  first_name: unknown;
  last_name: unknown;
  email?: unknown;
  birthdate?: unknown;
  level_natacion?: unknown;
  level_ciclismo?: unknown;
  level_carrera?: unknown;
  available_days?: unknown;
  weekly_hours_target?: unknown;
  recovery_cycle_weeks?: unknown;
  min_weekly_hours?: unknown;
  max_weekly_hours?: unknown;
  modality?: unknown;
  includes_gym?: unknown;
  body_weight_kg?: unknown;
  performance_limiter_swim?: unknown;
  performance_limiter_bike?: unknown;
  performance_limiter_run?: unknown;
  gender?: unknown;
  menstrual_cycle_tracking?: unknown;
  intervals_icu_athlete_id?: unknown;
}

/** El correo ya lo tiene otro atleta (de cualquier entrenador). */
export const MENSAJE_EMAIL_REPETIDO = "Ese correo ya lo tiene otro atleta. Corrígelo.";

/**
 * Los dos rechazos de la BD sobre el id de intervals.icu
 * (migración 20261031120000_seguridad_altos), en palabras del entrenador.
 * `null` si el error es otro.
 */
export function mensajeDeErrorIcu(
  err: { code?: string; message?: string } | null | undefined,
): string | null {
  if (err?.code === "23505" && /athletes_icu_id_unico/.test(err.message ?? "")) {
    return "Ese id de intervals.icu ya está en otra ficha. Corrígelo.";
  }
  if (err?.code === "42501" && /intervals\.icu/.test(err.message ?? "")) {
    return "Una cuenta de prueba no puede enlazar fichas con intervals.icu.";
  }
  return null;
}

export type ResultadoAlta =
  | { ok: true; id: string; nombre: string }
  | {
      ok: false;
      error: string;
      /** El campo que hay que corregir: el correo o el id de intervals.icu repetidos. */
      campo?: "email" | "intervals_icu_athlete_id";
      /**
       * Solo en el único caso en que queda una fila suelta: los niveles
       * fallaron Y no se pudo borrar el atleta. Quien llama refresca la lista
       * para que él la encuentre.
       */
      atletaSueltoId?: string;
    };

type Cliente = SupabaseClient<Database>;

/**
 * Crea la ficha de un atleta de `coachId`. Sale entera o no sale: ver «SE
 * DESHACE» más abajo.
 */
export async function crearAtleta(
  supabase: Cliente,
  coachId: string,
  datos: DatosAlta,
): Promise<ResultadoAlta> {
  const parsed = athleteCreateSchema.safeParse(datos);
  if (!parsed.success) {
    return { ok: false, error: firstZodMessage(parsed.error) };
  }

  const bandError = validateAtpVolumeBand({
    weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    min_weekly_hours: parsed.data.min_weekly_hours ?? null,
    max_weekly_hours: parsed.data.max_weekly_hours ?? null,
  });
  if (bandError) {
    return { ok: false, error: bandError };
  }

  // Niveles pedidos por el entrenador en el formulario, ANTES de tocar la BD.
  const initialLevels: Array<{ code: string; n: number }> = [];
  if (parsed.data.level_natacion != null) {
    initialLevels.push({ code: "natacion", n: parsed.data.level_natacion });
  }
  if (parsed.data.level_ciclismo != null) {
    initialLevels.push({ code: "ciclismo", n: parsed.data.level_ciclismo });
  }
  if (parsed.data.level_carrera != null) {
    initialLevels.push({ code: "carrera", n: parsed.data.level_carrera });
  }

  /*
   * LOS CATÁLOGOS SE RESUELVEN ANTES DE CREAR NADA.
   *
   * Antes iban después del INSERT del atleta y en modo "best effort": si
   * `disciplines` o `athlete_levels` no se podían leer, el mapa salía vacío,
   * ningún `level_id` se resolvía, el insert de niveles se saltaba entero y el
   * atleta quedaba creado SIN los niveles que él acababa de elegir. Y no había
   * dónde decírselo: la acción termina en `redirect()`, así que no existe un
   * `{ ok: false }` que la pantalla pueda pintar — el entrenador aterrizaba
   * en la ficha del atleta nuevo sin saber que le faltaba lo que más manda (el
   * nivel por disciplina gobierna qué entrenos del catálogo recibe).
   *
   * Resolver primero convierte una escritura a medias en un "no se ha creado
   * nada y te digo por qué", que sí cabe en el `{ ok: false }` que el diálogo
   * ya sabe pintar — y el formulario conserva lo escrito porque el diálogo no
   * se cierra.
   */
  let levelIdByN = new Map<number, number>();
  let disciplineMap = new Map<string, number>();
  if (initialLevels.length > 0) {
    const { data: disciplineRows, error: disciplineErr } = await supabase
      .from("disciplines")
      .select("id, code");
    if (!disciplineErr && disciplineRows) {
      disciplineMap = new Map(disciplineRows.map((d) => [d.code, d.id]));
    }
    const { data: levelRows, error: levelRowsErr } = await supabase
      .from("athlete_levels")
      .select("id, n");
    if (levelRowsErr) {
      return {
        ok: false,
        error: registrarError("atletas.crear.leer_niveles", levelRowsErr, {
          userId: coachId,
          queIntentaba: "Leer el catálogo de niveles para guardar el nivel del atleta",
        }).mensaje,
      };
    }
    levelIdByN = new Map((levelRows ?? []).map((r) => [r.n, r.id]));

    const sinResolver = initialLevels.filter(
      (l) => disciplineMap.get(l.code) == null || levelIdByN.get(l.n) == null,
    );
    if (sinResolver.length > 0) {
      // El catálogo se leyó pero no contiene lo que él eligió. Crear el atleta
      // igualmente sería escribir a medias: se para aquí, sin nada escrito.
      return {
        ok: false,
        error:
          `No hemos podido guardar ${sinResolver.length === 1 ? "el nivel" : "los niveles"} de ` +
          `${sinResolver.map((l) => l.code).join(", ")}: no ${sinResolver.length === 1 ? "está" : "están"} ` +
          "en el catálogo de niveles. No se ha creado el atleta. Avísanos: esto es cosa nuestra.",
      };
    }
  }

  const insertPayload = {
    coach_id: coachId,
    first_name: parsed.data.first_name,
    last_name: parsed.data.last_name,
    email: parsed.data.email ?? null,
    birthdate: parsed.data.birthdate ?? null,
    available_days: parsed.data.available_days,
    weekly_hours_target: parsed.data.weekly_hours_target ?? null,
    recovery_cycle_weeks: parsed.data.recovery_cycle_weeks ?? null,
    min_weekly_hours: parsed.data.min_weekly_hours ?? null,
    max_weekly_hours: parsed.data.max_weekly_hours ?? null,
    // Sólo escribimos modality si se eligió una concreta. Si llega null el
    // form no lo tocó y dejamos el DEFAULT de la columna.
    ...(parsed.data.modality != null ? { modality: parsed.data.modality } : {}),
    includes_gym: parsed.data.includes_gym,
    // Fase 1 copiloto de individualizacion — vector rico del atleta.
    body_weight_kg: parsed.data.body_weight_kg ?? null,
    performance_limiter_swim: parsed.data.performance_limiter_swim ?? null,
    performance_limiter_bike: parsed.data.performance_limiter_bike ?? null,
    performance_limiter_run: parsed.data.performance_limiter_run ?? null,
    gender: parsed.data.gender ?? null,
    menstrual_cycle_tracking: parsed.data.menstrual_cycle_tracking,
    intervals_icu_athlete_id: parsed.data.intervals_icu_athlete_id ?? null,
  };

  const { data: created, error: insertErr } = await supabase
    .from("athletes")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insertErr || !created) {
    console.error("[crearAtleta] insert", insertErr);
    // El correo es único en TODA la base (`athletes_email_unico`, sobre
    // lower(email)), no por entrenador: puede chocar con un atleta que él no ve.
    if (insertErr?.code === "23505" && /athletes_email_unico/.test(insertErr.message ?? "")) {
      return { ok: false, campo: "email", error: MENSAJE_EMAIL_REPETIDO };
    }
    const icu = mensajeDeErrorIcu(insertErr);
    if (icu) return { ok: false, campo: "intervals_icu_athlete_id", error: icu };
    return {
      ok: false,
      error: "No hemos podido crear el atleta. Inténtalo de nuevo.",
    };
  }

  if (initialLevels.length > 0) {
    // Todo resuelto ya arriba: aquí no puede faltar ninguno (si faltaba, se
    // devolvió antes de crear el atleta).
    const inserts = initialLevels.map((lvl) => ({
      athlete_id: created.id,
      discipline_id: disciplineMap.get(lvl.code)!,
      level_id: levelIdByN.get(lvl.n)!,
    }));

    const { error: lvlErr } = await supabase
      .from("athlete_discipline_levels")
      .insert(inserts);
    if (lvlErr) {
      /*
       * SE DESHACE. Antes esto era `console.error` y seguía adelante con el
       * comentario "no se tumba la creación entera: el atleta ya existe" — y
       * ahí estaba la mentira: el atleta existía, sí, pero SIN el nivel que
       * gobierna qué entrenos del catálogo recibe, y el entrenador aterrizaba
       * en su ficha sin una sola señal. Un atleta a medias es peor que ningún
       * atleta, porque el que no existe se vuelve a crear y el que está mal
       * genera planes al nivel equivocado en silencio.
       *
       * Borrar aquí es seguro: el atleta se acaba de insertar en esta misma
       * llamada y no puede tener nada colgando todavía. Si el borrado tampoco
       * sale, se dice explícitamente en vez de fingir — es el único caso en
       * que sí queda una fila suelta, y él tiene que saberlo para borrarla.
       */
      const motivo = registrarError("atletas.crear.escribir_niveles", lvlErr, {
        userId: coachId,
        queIntentaba: "Guardar el nivel por disciplina del atleta nuevo",
        contexto: { athlete_id: created.id, niveles: inserts.length },
      }).mensaje;

      const { error: rollbackErr } = await supabase
        .from("athletes")
        .delete()
        .eq("id", created.id);
      if (rollbackErr) {
        registrarError("atletas.crear.deshacer", rollbackErr, {
          userId: coachId,
          queIntentaba: "Deshacer el atleta a medio crear",
          contexto: { athlete_id: created.id },
        });
        // AQUÍ NO SE PREFIJA CON `motivo`, A PROPÓSITO. Las frases genéricas de
        // la puerta única prometen "No se ha guardado nada a medias" — cierto
        // en la rama de abajo (el atleta se borró) y FALSO justo aquí, que es
        // el único caso en que de verdad queda una fila suelta. Pegar las dos
        // daba un mensaje que se desmiente a sí mismo en la frase siguiente,
        // y encima en el momento en que más falta hace que le crea. El detalle
        // técnico no se pierde: los dos `registrarError` ya lo anotaron.
        return {
          ok: false,
          atletaSueltoId: created.id,
          error:
            "No hemos podido guardar el nivel del atleta y tampoco hemos podido deshacer lo hecho: " +
            `el atleta "${parsed.data.first_name} ${parsed.data.last_name}" se ha quedado creado SIN niveles. ` +
            "Búscalo en la lista de atletas y ponle los niveles a mano, o bórralo y vuelve a crearlo. " +
            "Queda anotado por dentro con todo el detalle.",
        };
      }
      return { ok: false, error: `${motivo} El atleta no se ha creado: vuelve a intentarlo.` };
    }
  }

  return {
    ok: true,
    id: created.id,
    nombre: `${parsed.data.first_name} ${parsed.data.last_name}`,
  };
}
