"use server";

/**
 * EL AGENTE DE CALENTAMIENTOS — las actions, finas, para una pieza del catálogo.
 *
 * Patrón de `docs/ESTRUCTURA.md`: `app/` enruta y valida el borde; `lib/`
 * decide. Aquí no hay ni una regla de doctrina ni un prompt: viven en
 * `lib/ai/swim/warmup-understanding.ts`, `lib/ai/swim/warmup-modification.ts` y
 * `lib/library/warmup-checks.ts`, que son puros y testeables sin request.
 *
 * MODO PROPUESTA: CERO escrituras en el catálogo. Ni `workout_sessions`, ni
 * `session_segments`, ni el `default_warmup_session_id` de nadie. Lo único que
 * se escribe en toda la cadena es `ai_usage` (registro de coste). Guardar es
 * otra acción y la dispara el entrenador.
 *
 * Los avisos y los rechazos viajan TAL CUAL hasta la respuesta. Una
 * modificación `rechazada` llega con su motivo y con su texto: el entrenador
 * tiene que poder VER lo que se ha rechazado y por qué — esconderlo sería
 * decidir por él.
 */

import { z } from "zod";

import { requireCoach } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { errorSiCuotaAgotada } from "@/lib/ai/cuota";
import {
  entenderCalentamiento,
  type ResultadoEntender,
} from "@/lib/ai/swim/warmup-understanding";
import {
  modificarCalentamiento,
  CLAVES_INSTRUCCION,
  type ResultadoModificacion,
} from "@/lib/ai/swim/warmup-modification";
import {
  cargarPiezaDeCalentamiento,
  type PiezaDeCalentamiento,
} from "@/lib/ai/swim/warmup-piece-source";
import {
  entenderCalentamientoBikeRun,
  type ResultadoEntenderBikeRun,
} from "@/lib/ai/bike/warmup-understanding";
import {
  modificarCalentamientoBikeRun,
  CLAVES_INSTRUCCION_BIKE_RUN,
  type ClaveInstruccionBikeRun,
  type ResultadoModificacionBikeRun,
} from "@/lib/ai/bike/warmup-modification";
import type { DisciplinaTiempo } from "@/lib/ai/bike/warmup-proposals";

/**
 * DOS MOTORES, UNA PUERTA. Natación mide en metros, tiene técnica, material y
 * poyete; bici y carrera miden en segundos y no tienen nada de eso. Por eso son
 * dos motores y no uno con banderas — y por eso el resultado es una UNIÓN
 * DISCRIMINADA en vez de una forma común aplanada: aplanarlas obligaría a que
 * `metros` y `segundos` compartieran campo, que es exactamente el error que
 * produjo piezas de bici ordenadas como si fueran nados de 900 m.
 */
export type EntenderPiezaResult =
  | { ok: true; disciplina: "natacion"; pieza: PiezaDeCalentamiento; lectura: ResultadoEntender }
  | {
      ok: true;
      disciplina: DisciplinaTiempo;
      pieza: PiezaDeCalentamiento;
      lectura: ResultadoEntenderBikeRun;
    }
  | { ok: false; error: string };

export type ModificarPiezaResult =
  | {
      ok: true;
      disciplina: "natacion";
      pieza: PiezaDeCalentamiento;
      lectura: ResultadoEntender;
      modificacion: ResultadoModificacion;
    }
  | {
      ok: true;
      disciplina: DisciplinaTiempo;
      pieza: PiezaDeCalentamiento;
      lectura: ResultadoEntenderBikeRun;
      modificacion: ResultadoModificacionBikeRun;
    }
  | { ok: false; error: string };

const contextoSchema = {
  piece_id: z.string().uuid(),
  /**
   * Disciplina del BLOQUE, no de la pieza: las rampas de bici/carrera se
   * guardan compartidas (`discipline_id` NULL) y la misma pieza es ciclismo en
   * un bloque de bici y carrera en uno de carrera. Sin default: elegir por él
   * sería inventar la unidad de medida.
   */
  discipline_code: z.enum(["natacion", "ciclismo", "carrera"]),
  /** Zona del principal al que precede: manda sobre la activación. */
  main_zone: z.string().max(12).nullish(),
  /**
   * Tamaño del principal EN LA MEDIDA DE SU DISCIPLINA: metros en natación,
   * segundos en bici y carrera. Sin él no hay banda contra la que medir.
   */
  main_amount: z.number().int().positive().max(30_000).nullish(),
  level_n: z.number().int().min(1).max(10).nullish(),
  pool_length_m: z.union([z.literal(25), z.literal(50)]).optional(),
  /** Lo que viene detrás en su sesión, si se conoce (contexto de frontera). */
  texto_posterior: z.string().max(4000).nullish(),
};

const entenderSchema = z.object(contextoSchema);
const modificarSchema = z.object({
  ...contextoSchema,
  // Las claves de las dos familias: la validación fina (que `sin_poyete` no
  // existe en bici) la hace el despacho, que sí sabe la disciplina.
  instruccion: z.enum([...CLAVES_INSTRUCCION, ...CLAVES_INSTRUCCION_BIKE_RUN]),
  /** El foco nuevo, o el nivel destino. Obligatorio para algunas instrucciones. */
  argumento: z.string().max(200).nullish(),
});

export type EntenderPiezaInput = z.input<typeof entenderSchema>;
export type ModificarPiezaInput = z.input<typeof modificarSchema>;

/**
 * Lee una pieza de calentamiento del catálogo Y LA ENTIENDE ENTERA (una llamada
 * al modelo). No la modifica ni la guarda.
 */
export async function entenderCalentamientoDePieza(
  input: EntenderPiezaInput,
): Promise<EntenderPiezaResult> {
  const user = await requireCoach();

  const parsed = entenderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = await createClient();
  const { pieza, error } = await cargarPiezaDeCalentamiento(supabase, parsed.data.piece_id);
  if (!pieza) return { ok: false, error: error ?? "No se ha podido leer la pieza." };
  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };

  const d = parsed.data;
  try {
    if (d.discipline_code !== "natacion") {
      const lectura = await entenderCalentamientoBikeRun(supabase, {
        textoCrudo: pieza.textoCrudo,
        disciplineCode: d.discipline_code,
        mainZone: d.main_zone ?? null,
        // En bici y carrera `main_amount` son SEGUNDOS: es la misma cifra en
        // la unidad de la disciplina, no una conversión.
        mainDurationS: d.main_amount ?? null,
        textoPosterior: d.texto_posterior ?? null,
      });
      return { ok: true, disciplina: d.discipline_code, pieza, lectura };
    }

    const lectura = await entenderCalentamiento(supabase, {
      textoCrudo: pieza.textoCrudo,
      mainZone: d.main_zone ?? null,
      textoPosterior: d.texto_posterior ?? null,
      poolLengthM: d.pool_length_m,
      levelN: d.level_n ?? null,
    });
    return { ok: true, disciplina: "natacion", pieza, lectura };
  } catch (err) {
    // Un fallo del modelo es un fallo REAL y se dice como tal: devolver una
    // lectura vacía se leería como "esta pieza no tiene nada dentro".
    console.error("[entenderCalentamientoDePieza]", err);
    return {
      ok: false,
      error: `No se ha podido entender el calentamiento: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }
}

/**
 * Entiende la pieza y DESPUÉS la modifica (dos llamadas al modelo, en ese
 * orden: es lo que pidió el entrenador). Devuelve las dos cosas, más las
 * verificaciones deterministas de la modificación.
 */
export async function modificarCalentamientoDePieza(
  input: ModificarPiezaInput,
): Promise<ModificarPiezaResult> {
  const user = await requireCoach();

  const parsed = modificarSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const d = parsed.data;

  const supabase = await createClient();
  const { pieza, error } = await cargarPiezaDeCalentamiento(supabase, d.piece_id);
  if (!pieza) return { ok: false, error: error ?? "No se ha podido leer la pieza." };
  const cuota = await errorSiCuotaAgotada(supabase, user.id);
  if (cuota) return { ok: false, error: cuota };

  try {
    if (d.discipline_code !== "natacion") {
      // Las instrucciones no son las mismas: `cambiar_foco_tecnico` y
      // `sin_poyete` son de piscina. Se rechaza DICIENDO cuál falta, en vez de
      // dejar que el motor la interprete como pueda.
      if (!(CLAVES_INSTRUCCION_BIKE_RUN as readonly string[]).includes(d.instruccion)) {
        return {
          ok: false,
          error: `La instrucción «${d.instruccion}» no existe en ${d.discipline_code}: es de natación. Aquí solo hay ${CLAVES_INSTRUCCION_BIKE_RUN.join(", ")}.`,
        };
      }
      const lectura = await entenderCalentamientoBikeRun(supabase, {
        textoCrudo: pieza.textoCrudo,
        disciplineCode: d.discipline_code,
        mainZone: d.main_zone ?? null,
        mainDurationS: d.main_amount ?? null,
        textoPosterior: d.texto_posterior ?? null,
      });
      const modificacion = await modificarCalentamientoBikeRun(supabase, {
        textoCrudo: pieza.textoCrudo,
        disciplineCode: d.discipline_code,
        lectura: lectura.lectura,
        instruccion: {
          clave: d.instruccion as ClaveInstruccionBikeRun,
          argumento: d.argumento ?? null,
        },
        mainZone: d.main_zone ?? null,
        mainDurationS: d.main_amount ?? null,
        levelN: d.level_n ?? null,
      });
      return { ok: true, disciplina: d.discipline_code, pieza, lectura, modificacion };
    }

    if (!(CLAVES_INSTRUCCION as readonly string[]).includes(d.instruccion)) {
      return {
        ok: false,
        error: `La instrucción «${d.instruccion}» no existe en natación.`,
      };
    }

    const lectura = await entenderCalentamiento(supabase, {
      textoCrudo: pieza.textoCrudo,
      mainZone: d.main_zone ?? null,
      textoPosterior: d.texto_posterior ?? null,
      poolLengthM: d.pool_length_m,
      levelN: d.level_n ?? null,
    });

    const modificacion = await modificarCalentamiento(supabase, {
      textoCrudo: pieza.textoCrudo,
      lectura: lectura.lectura,
      instruccion: {
        clave: d.instruccion as (typeof CLAVES_INSTRUCCION)[number],
        argumento: d.argumento ?? null,
      },
      mainZone: d.main_zone ?? null,
      mainVolumeM: d.main_amount ?? null,
      levelN: d.level_n ?? null,
      poolLengthM: d.pool_length_m,
    });

    return { ok: true, disciplina: "natacion", pieza, lectura, modificacion };
  } catch (err) {
    console.error("[modificarCalentamientoDePieza]", err);
    return {
      ok: false,
      error: `No se ha podido modificar el calentamiento: ${
        err instanceof Error ? err.message : "error desconocido"
      }`,
    };
  }
}
