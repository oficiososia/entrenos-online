/**
 * POBLAR CALENTAMIENTOS — de la COORDENADA de un bloque a 1-3 propuestas.
 *
 * Es la pieza que faltaba para que "poblar calentamientos" fuese una acción y
 * no dos motores sueltos: el de natación (`lib/ai/swim/warmup-proposals.ts`)
 * llevaba meses cableado al CHAT y a nada más, y bici y carrera no tenían
 * ninguno. Aquí entra un `workout_blocks.id` y sale lo mismo para las tres
 * disciplinas, con la misma forma y los mismos avisos.
 *
 * ── MODO PROPUESTA, SIEMPRE ──────────────────────────────────────────────────
 * CERO escrituras. Ni `workouts`, ni `workout_sessions`, ni `session_segments`,
 * ni el `default_warmup_session_id` del bloque. Lo único que se escribe en toda
 * la cadena es `ai_usage`, que es registro de coste. Guardar es otra acción
 * (`saveWarmupsToLibrary`) y la dispara el entrenador, no esto.
 *
 * ── QUÉ DECIDE ESTE MÓDULO Y QUÉ DELEGA ──────────────────────────────────────
 * DECIDE: qué disciplina, qué tamaño pide el peldaño (`bandaDeCalentamiento`
 * con la config de SU doctrina) y a qué motor llamar.
 * DELEGA: la escritura de la pieza (a los generadores) y el juicio de doctrina
 * (a `comprobarCalentamiento`, el mismo para las tres disciplinas).
 *
 * ── LA UNIDAD NO ES COSMÉTICA ────────────────────────────────────────────────
 * Natación mide en METROS y bici/carrera en SEGUNDOS. La precedencia de dónde
 * sacar el tamaño del principal (volumen canónico de zona del Excel antes que
 * el objetivo del bloque) NO se reimplementa: es `mainAmountForScaling`, que ya
 * sabe no mezclar segundos de una fila con metros de otra.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { proposeSwimWarmups } from "@/lib/ai/swim/warmup-proposals";
import {
  proposeBikeRunWarmups,
  type DisciplinaTiempo,
} from "@/lib/ai/bike/warmup-proposals";
import { sumarCostes, type CosteAgregado } from "@/lib/ai/usage-recorder";
import {
  notaDeRatioEnDisputa,
  factorNivelCalentamiento,
  objetivoConNivel,
  scalingConfigForDiscipline,
  type TamanoDeVariante,
  type WarmupMeasureUnit,
} from "@/lib/library/warmup-doctrine";
import {
  declararEleccion,
  opcionesParaElPlanificador,
  variantesDeCalentamiento,
  type OpcionParaElPlanificador,
  type VarianteDeCalentamiento,
} from "@/lib/library/warmup-variants";
import { mainAmountForScaling } from "@/lib/library/catalog-volume";
import {
  bandaDelPeldano,
  type Comprobacion,
  type DisciplinaCalentamiento,
} from "@/lib/library/warmup-checks";

type Db = SupabaseClient<Database>;

/* ========================================================================== */
/* La coordenada                                                              */
/* ========================================================================== */

/** Lo que hace falta saber de un bloque para proponerle un calentamiento. */
export interface CoordenadaDeBloque {
  blockId: number;
  disciplineCode: DisciplinaCalentamiento;
  /** Zona del principal (`"Z4"`). `null` si el bloque no la declara. */
  mainZone: string | null;
  /** Volumen (m) o duración (s) del principal, en la unidad de la disciplina. */
  mainAmount: number | null;
  measure: WarmupMeasureUnit;
  levelN: number;
  /** ¿Ya tiene calentamiento asociado? (Poblar es para los que no.) */
  tieneCalentamiento: boolean;
  nombre: string | null;
}

/** Códigos de disciplina que este camino sabe tratar. */
const DISCIPLINAS: readonly DisciplinaCalentamiento[] = ["natacion", "ciclismo", "carrera"];

function esDisciplinaConocida(code: string): code is DisciplinaCalentamiento {
  return (DISCIPLINAS as readonly string[]).includes(code);
}

/**
 * Lee la coordenada de un bloque. SOLO LECTURA.
 *
 * Devuelve `null` (y no lanza) si el bloque no existe o su disciplina no es una
 * de las tres: el llamante convierte eso en un mensaje, no en una excepción.
 */
export async function cargarCoordenadaDeBloque(
  supabase: Db,
  blockId: number,
): Promise<{ coordenada: CoordenadaDeBloque | null; error: string | null }> {
  const { data, error } = await supabase
    .from("workout_blocks")
    .select(
      "id, name, default_warmup_session_id, zone_volume_meters, zone_volume_seconds, target_volume_meters, target_duration_seconds, disciplines(code), zones(code), athlete_levels(n)",
    )
    .eq("id", blockId)
    .maybeSingle();

  // Un error de consulta NO se puede enseñar como "no hay datos": es el patrón
  // que este proyecto persigue (12 instancias catalogadas).
  if (error) {
    return { coordenada: null, error: `La consulta del bloque #${blockId} falló: ${error.message}` };
  }
  if (!data) {
    return { coordenada: null, error: `No existe el bloque #${blockId}.` };
  }

  const rel = data as unknown as {
    id: number;
    name: string | null;
    default_warmup_session_id: string | null;
    zone_volume_meters: number | null;
    zone_volume_seconds: number | null;
    target_volume_meters: number | null;
    target_duration_seconds: number | null;
    disciplines: { code: string } | null;
    zones: { code: string } | null;
    athlete_levels: { n: number } | null;
  };

  const code = rel.disciplines?.code ?? "";
  if (!esDisciplinaConocida(code)) {
    return {
      coordenada: null,
      error: `El bloque #${blockId} es de la disciplina "${code || "(sin código)"}", que no tiene doctrina de calentamiento medida.`,
    };
  }

  const { measure } = scalingConfigForDiscipline(code);

  return {
    coordenada: {
      blockId: rel.id,
      disciplineCode: code,
      mainZone: rel.zones?.code ?? null,
      mainAmount: mainAmountForScaling(rel, measure),
      measure,
      levelN: rel.athlete_levels?.n ?? 5,
      tieneCalentamiento: rel.default_warmup_session_id != null,
      nombre: rel.name,
    },
    error: null,
  };
}

/* ========================================================================== */
/* La propuesta, en una forma común a las tres disciplinas                    */
/* ========================================================================== */

export interface PropuestaDeCalentamiento {
  id: string;
  /** Etiqueta corta de la FORMA ("Técnica + progresivos", "Entrada larga + toques"). */
  etiqueta: string;
  /** Notación lista para leer. */
  texto: string;
  /** Metros (natación) o segundos (bici/carrera). */
  cantidad: number | null;
  rationale: string;
  /** La doctrina ejecutada sobre ESTA propuesta. */
  comprobaciones: Comprobacion[];
  warnings: string[];
}

export interface PropuestasParaBloque {
  status: "ok" | "faltan_metros" | "sin_coordenada";
  blockId: number;
  disciplineCode: DisciplinaCalentamiento | null;
  measure: WarmupMeasureUnit | null;
  mainZone: string | null;
  mainAmount: number | null;
  /** Tamaño al que apunta este peldaño (m o s). */
  objetivo: number | null;
  banda: { min: number; max: number } | null;
  /** Solo si `status !== "ok"`: qué hay que resolver antes. */
  question?: string;
  propuestas: PropuestaDeCalentamiento[];
  warnings: string[];
  /**
   * Lo que costó la tanda, para poder ENSEÑARLO. Hasta el 2026-08-16 el número
   * se escribía en `ai_usage` y no volvía: la pantalla tenía que decir «el
   * coste no lo devuelve la action». Null = no se pudo medir, que no es 0.
   */
  coste?: CosteAgregado | null;
  /** Milisegundos de la tanda, medidos en el servidor. */
  latenciaMs?: number;
  /** Qué tamaño se pidió. `null` = el de por defecto del peldaño. */
  tamano?: TamanoDeVariante | null;
  /**
   * LAS TRES VARIANTES de este bloque, con su criterio. Se calculan SIEMPRE
   * (son aritmética, no cuestan una llamada) aunque solo se haya generado una:
   * es lo que el que planifica la semana necesita para poder elegir, y hoy no
   * recibe absolutamente nada de calentamiento — verificado sobre el motor.
   */
  variantes?: OpcionParaElPlanificador[];
}

export interface ProponerParams {
  blockId: number;
  /** Cuántas propuestas (2-3). Default 2. */
  count?: number;
  /**
   * Tamaño explícito del calentamiento (m o s). Si falta se usa el objetivo del
   * peldaño — y se DECLARA en los avisos que el número lo puso el sistema.
   */
  amount?: number | null;
  /**
   * Cuál de las TRES variantes se quiere (`corta` · `media` · `larga`).
   *
   * Sin esto se comporta como siempre (el objetivo del peldaño ajustado por
   * nivel = la variante `media`). Con esto, el tamaño sale de la variante y —lo
   * importante— la corta y la larga viajan con su `DeclaracionDeBanda`, así que
   * salirse de 1.300-2.100 deja de marcarse como error.
   *
   * `amount` MANDA sobre esto: si el entrenador escribe un número, es suyo.
   */
  tamano?: TamanoDeVariante | null;
  /**
   * POR QUÉ se pide una variante que no es la referencia. **Obligatorio con
   * `tamano: "corta"` o `"larga"`**: sin él la llamada se rechaza.
   *
   * Su instrucción del 2026-08-19: la media es la referencia del bloque y las
   * otras dos *«se piden, no salen solas»*. Si una excepción pudiera colarse en
   * silencio, se perdería la referencia con la que el calentamiento sirve de
   * sensor de fatiga y nadie sabría por qué. El candado vive en
   * `declararEleccion`, no en un comentario.
   */
  motivoDeLaVariante?: string | null;
  poolLengthM?: 25 | 50;
  methodologyCode?: string;
}

export interface ProponerOpts {
  modelId?: string;
  usageUserId?: string | null;
  usageMetadata?: Record<string, unknown> | null;
  timeoutMs?: number;
}

/**
 * Propone calentamientos para un bloque. NO ESCRIBE EN EL CATÁLOGO.
 *
 * Si no consta el tamaño del principal no se puede derivar el del calentamiento
 * y no se llama al modelo: se devuelve `faltan_metros` con la pregunta. Es la
 * misma mecánica que el coach pidió para el chat — un metraje inventado es una
 * decisión de entrenador fabricada — pero aquí se puede PROPONER a partir de la
 * celda, y por eso el número derivado se declara en los avisos en vez de
 * colarse como si lo hubiera dicho él.
 */
export async function proponerCalentamientosParaBloque(
  supabase: Db,
  params: ProponerParams,
  opts: ProponerOpts = {},
): Promise<PropuestasParaBloque> {
  const { coordenada, error } = await cargarCoordenadaDeBloque(supabase, params.blockId);
  if (!coordenada) {
    return {
      status: "sin_coordenada",
      blockId: params.blockId,
      disciplineCode: null,
      measure: null,
      mainZone: null,
      mainAmount: null,
      objetivo: null,
      banda: null,
      question: error ?? "No se ha podido leer el bloque.",
      propuestas: [],
      warnings: error ? [error] : [],
    };
  }

  const { config, measure } = scalingConfigForDiscipline(coordenada.disciplineCode);

  // EL EJE POR DISCIPLINA (decisión suya, 2026-08-16). Natación: SU banda
  // absoluta (1.300-2.100, objetivo 1.600). Bici/carrera: la ZONA del principal
  // manda — el tamaño es mal predictor —, y el ratio queda solo de respaldo
  // cuando la zona no consta. La elección ya NO se hace aquí: la hace
  // `bandaDelPeldano`, el mismo sitio al que llaman el valorador de piezas y el
  // proponedor de bici/carrera. Cuando estaba escrita aquí, el proponedor usaba
  // otra y el tamaño que se pedía caía fuera de la banda con la que se juzgaba.
  const resuelta = bandaDelPeldano(
    { disciplineCode: coordenada.disciplineCode, mainZone: coordenada.mainZone },
    coordenada.mainAmount,
  );
  const banda = resuelta?.banda ?? null;
  const bandaZona = resuelta?.porZona ?? null;
  const warnings: string[] = [];

  if (bandaZona?.opcional) {
    warnings.push(
      "Principal Z1-Z2: la pieza de calentamiento es OPCIONAL — el inicio progresivo de la propia sesión ya " +
        "hace de calentamiento (dos estudios nulos a 20-30' y uno en triatlón sprint). La propuesta existe para " +
        "quien prefiere el ritual; no proponerla también es correcto.",
    );
  }
  if (bandaZona?.priming) {
    warnings.push(`El remate que pide esta zona: ${bandaZona.priming}.`);
  }

  // LAS TRES VARIANTES: aritmética pura sobre la MISMA banda que se acaba de
  // resolver, con el factor de nivel dentro. Se calculan siempre —no cuestan una
  // llamada— porque son el dato que el planificador necesita y hoy no tiene.
  const tresVariantes = variantesDeCalentamiento(
    { disciplineCode: coordenada.disciplineCode, mainZone: coordenada.mainZone },
    { mainAmount: coordenada.mainAmount, levelN: coordenada.levelN },
  );
  const variante: VarianteDeCalentamiento | null = params.tamano
    ? (tresVariantes.variantes.find((v) => v.tamano === params.tamano) ?? null)
    : null;

  // UNA EXCEPCIÓN SIN MOTIVO NO PASA. Es el candado de su decisión del
  // 2026-08-19: la media es la referencia del bloque y corta/larga se piden. Se
  // comprueba ANTES de gastar una llamada al modelo.
  const eleccion = params.tamano
    ? declararEleccion({ tamano: params.tamano, motivo: params.motivoDeLaVariante })
    : { eleccion: null, error: null };

  const base = {
    blockId: coordenada.blockId,
    disciplineCode: coordenada.disciplineCode,
    measure,
    mainZone: coordenada.mainZone,
    mainAmount: coordenada.mainAmount,
    objetivo: banda?.objetivo ?? null,
    banda: banda ? { min: banda.min, max: banda.max } : null,
    tamano: params.tamano ?? null,
    variantes: opcionesParaElPlanificador(tresVariantes),
  };

  if (eleccion.error) {
    return {
      ...base,
      status: "faltan_metros",
      question: eleccion.error,
      propuestas: [],
      warnings: [...warnings, eleccion.error],
    };
  }
  if (eleccion.eleccion?.papel === "excepcion") {
    warnings.push(
      `Este bloque se sale de su calentamiento de REFERENCIA (el medio) a propósito: ${eleccion.eleccion.motivo}. ` +
        "Ojo: la referencia existe para poder comparar el pulso del calentamiento de una semana a otra, así que " +
        "una excepción es una medida que ese día no se toma.",
    );
  }

  if (coordenada.tieneCalentamiento) {
    warnings.push(
      "Este bloque YA tiene calentamiento asociado: lo que salga de aquí es una alternativa, no un hueco que rellenar.",
    );
  }
  if (!coordenada.mainZone) {
    warnings.push(
      "El bloque no declara zona de principal: la regla de activación no puede decidir, así que no se juzgará (ni se quitará nada por si acaso).",
    );
  }

  // EL NIVEL adapta TODO el volumen (su corrección, 2026-08-16: no solo la
  // activación). La fórmula ya no se copia aquí: vive en `objetivoConNivel`.
  const factorNivel = factorNivelCalentamiento(coordenada.levelN);
  const objetivoDelNivel = objetivoConNivel(banda, coordenada.levelN);

  // PRECEDENCIA, de más suya a menos: el número que él escribe > el tamaño de la
  // variante pedida > el objetivo del peldaño. El orden importa: si la variante
  // pisara un `amount` explícito, el sistema estaría corrigiendo al entrenador.
  const cantidad = params.amount ?? variante?.objetivo ?? objetivoDelNivel ?? null;
  if (cantidad == null) {
    return {
      ...base,
      status: "faltan_metros",
      question:
        measure === "meters"
          ? "¿De cuántos metros quieres el calentamiento? El bloque no declara volumen de principal, así que no hay de dónde derivarlo."
          : "¿De cuántos minutos quieres el calentamiento? El bloque no declara duración de principal, así que no hay de dónde derivarla.",
      propuestas: [],
      warnings,
    };
  }
  if (params.amount == null) {
    // La procedencia sale de la MISMA resolución que dio la banda: si se
    // escribiera aparte podría acabar diciendo «banda por zona» junto a un
    // número del ratio, que es la clase de aviso que miente.
    const fuente =
      resuelta?.fuente === "banda_por_zona"
        ? `la banda por ZONA del principal (${coordenada.mainZone})`
        : resuelta?.fuente === "banda_absoluta" && config.bandaAbsoluta
          ? `SU banda absoluta (${config.bandaAbsoluta.min}-${config.bandaAbsoluta.max}, objetivo ${config.bandaAbsoluta.objetivo})`
          : `el ratio ${config.targetRatio} de respaldo`;
    const notaNivel =
      coordenada.levelN != null && factorNivel !== 1
        ? ` Ajustado por nivel N${coordenada.levelN} (factor ${factorNivel.toFixed(2)} sobre TODO el volumen — su corrección del 2026-08-16).`
        : "";
    warnings.push(
      `El tamaño (${cantidad} ${measure === "meters" ? "m" : "s"}) sale de ${
        variante ? `la variante ${variante.etiqueta.toUpperCase()} de ${fuente}` : fuente
      }.${notaNivel} ${notaDeRatioEnDisputa(coordenada.disciplineCode)}`,
    );
  }
  if (variante) {
    warnings.push(`Variante ${variante.etiqueta.toLowerCase()}: ${variante.porQue}`);
    warnings.push(...variante.avisos);
  }
  warnings.push(...tresVariantes.avisos);

  // La instrucción de TAMAÑO que se le pasa al modelo. Usa SU mecánica —crecer
  // es añadir series, encoger es quitarlas o bajar repeticiones—, la misma que
  // ya dice `escalar_a_nivel`: si aquí se escribiera otra, el calentamiento
  // largo del proponedor y el del modificador no se parecerían.
  const notaDeVariante = variante
    ? `TAMAÑO DE ESTA VARIANTE (${variante.etiqueta.toUpperCase()}): ${variante.porQue} ` +
      (variante.tamano === "larga"
        ? "Para crecer, AÑADE series enteras o sube repeticiones — nunca alargues cada serie hasta desfigurarla."
        : variante.tamano === "corta"
          ? "Para encoger, QUITA una serie entera o baja repeticiones — conserva siempre la primera serie (el soltar) y la activación si la hay."
          : "Es el tamaño por defecto de este peldaño.")
    : null;

  const count = Math.max(2, Math.min(3, params.count ?? 2));

  /* ── Natación ─────────────────────────────────────────────────────────── */
  if (coordenada.disciplineCode === "natacion") {
    const res = await proposeSwimWarmups(
      supabase,
      {
        kind: "warmup",
        meters_m: cantidad,
        mainZone: coordenada.mainZone,
        mainVolumeM: coordenada.mainAmount ?? 0,
        level_n: coordenada.levelN,
        pool_length_m: params.poolLengthM ?? 25,
        count,
        methodologyCode: params.methodologyCode,
        bandaSuperada: variante?.bandaSuperada ?? null,
        notaDeVariante,
        // EL TOPE DE ACTIVACIÓN NO CRECE CON LA VARIANTE. Sale del objetivo POR
        // DEFECTO del peldaño, así que la larga añade rodaje suave y no trabajo
        // duro — la corrección que pide la literatura (Tomaras 2011: lo que
        // fatiga son los sprints, no los minutos suaves).
        topeActivacionM: tresVariantes.variantes[0]?.topeDeActivacion ?? null,
      },
      {
        usageTool: "poblar_calentamientos",
        modelId: opts.modelId,
        usageUserId: opts.usageUserId,
        usageMetadata: opts.usageMetadata,
      },
    );

    return {
      ...base,
      coste: res.coste ?? null,
      latenciaMs: res.latenciaMs,
      status: res.status === "ok" ? "ok" : "faltan_metros",
      question: res.question,
      propuestas: res.proposals.map((p) => ({
        id: p.id,
        etiqueta: p.variantLabel,
        texto: p.text,
        cantidad: p.totalVolumeM,
        rationale: p.rationale,
        comprobaciones: p.comprobaciones,
        warnings: p.warnings,
      })),
      warnings: [...warnings, ...res.warnings],
    };
  }

  /* ── Bici y carrera ───────────────────────────────────────────────────── */
  const res = await proposeBikeRunWarmups(
    supabase,
    {
      discipline: coordenada.disciplineCode as DisciplinaTiempo,
      mainZone: coordenada.mainZone,
      mainDurationS: coordenada.mainAmount,
      targetDurationS: cantidad,
      count,
      bandaSuperada: variante?.bandaSuperada ?? null,
      notaDeVariante,
    },
    {
      usageTool: "poblar_calentamientos",
      modelId: opts.modelId,
      usageUserId: opts.usageUserId,
      usageMetadata: opts.usageMetadata,
      timeoutMs: opts.timeoutMs,
    },
  );

  return {
    ...base,
    // Una sola llamada, pero se envuelve en el MISMO agregado que natación
    // para que la pantalla no tenga que distinguir dos formas de coste.
    coste: sumarCostes([res.coste]),
    latenciaMs: res.latenciaMs,
    status: "ok",
    propuestas: res.proposals.map((p) => ({
      id: p.id,
      etiqueta: p.etiqueta,
      texto: p.texto,
      cantidad: p.totalDurationS,
      rationale: p.rationale,
      comprobaciones: p.comprobaciones,
      warnings: p.warnings,
    })),
    warnings: [...warnings, ...res.warnings],
  };
}
