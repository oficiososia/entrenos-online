/**
 * EN CUÁNTO TIEMPO SE LE QUEDA LA SESIÓN — calentamiento + principal + vuelta.
 *
 * ── EL DEFECTO QUE ARREGLA ──────────────────────────────────────────────────
 * Todo lo que hoy suma tiempo en la app suma `duration_s` y punto. En natación
 * el trabajo NO se mide en segundos: se mide en METROS. Lo único cronometrado
 * de una sesión de piscina suelen ser los descansos, así que sumar solo los
 * `duration_s` de `8x400 Z3 r=10"` da 80 s y la escalera enseñaba **«1 min»
 * para 3.200 m de nado**. No era un redondeo: era el 3% de la sesión servido
 * como si fuera la sesión.
 *
 * Aquí los metros SÍ cuentan: se convierten a tiempo con el ritmo de la zona
 *
 *     tiempo = (distancia / metrosDeLaUnidad) × ritmo_de_la_zona
 *
 * que es la MISMA fórmula que ya usaba `checkSendOffRestFloor`
 * (`lib/ai/swim/session-validity.ts`, `(repDistanceM / 100) * pace`) para
 * estimar cuánto se tarda en nadar una repetición — generalizada a la unidad de
 * la disciplina (100 m en piscina, 1.000 m en carrera) en vez de atada al /100.
 *
 * ── LAS TRES REGLAS DURAS (son del entrenador, y ya han costado caro) ────────
 *  1. **Nunca un dato parcial servido como si fuera el dato.** Si UNA sola
 *     parte de la sesión no está puesta, o un solo paso no se puede medir,
 *     `totalSegundos` es `null` y `porQueNoHayTotal` lo explica en una frase.
 *     Es la disciplina de `knownTotalDuration` (`components/library/
 *     block-ladder-view.tsx`): devolver `null` en cuanto hay un hueco, en vez
 *     de mentir con una suma parcial. Aquí esa regla se ESTIRA con el ritmo:
 *     lo que antes era un hueco irremediable (metros) ahora se puede estimar,
 *     pero cuando tampoco se puede, sigue siendo `null`.
 *  2. **Es el ritmo DEL NIVEL, no el del atleta.** Un peldaño del catálogo es
 *     del nivel N4, no de nadie: el ritmo con el que se estima sale de
 *     `level_thresholds`, no de lo que el atleta nada. Por eso
 *     `avisoDeProcedencia` viene SIEMPRE que hay estimación y lo dice con esas
 *     palabras. Venderlo como una medida del atleta sería el defecto de la casa.
 *  3. **Si falta el umbral, no se estima.** Se dice que no se puede calcular
 *     (`sin_umbral`). Nada de inventar un ritmo por defecto.
 *
 * ── MÓDULO PURO ─────────────────────────────────────────────────────────────
 * Sin `server-only`, sin DB, sin IO: importable desde cliente. El umbral llega
 * ya resuelto por parámetro (`ritmoDelNivelDesdeUmbral`), no se lee de
 * `level_thresholds` aquí.
 *
 * ── QUÉ REUTILIZA (y por qué no reimplementa nada) ───────────────────────────
 *  - `zonePaceSecondsPer100` (`lib/ai/swim/session-validity.ts`) para pasar de
 *    umbral + banda de zona a ritmo. Es un envoltorio fino de `computePaceZone`
 *    (`lib/zones.ts`) y su aritmética es `umbral / pct`: NO depende de la
 *    unidad. El «/100» de su nombre es la unidad de quien lo llamó primero
 *    (natación), no una constante suya — dándole un umbral en s/km devuelve
 *    s/km. Se usa para las dos disciplinas de ritmo a propósito, para que no
 *    nazca una cuarta lectura del mismo cálculo.
 *  - `zoneNumber` (`lib/zones.ts`), la FUENTE ÚNICA de lectura del código de
 *    zona: `"Z4-Z5"` → 5 (el extremo alto, lectura conservadora ya doctrinal).
 *  - `RAMP_SPLIT_FRACTION` (`lib/workouts/session-zone-split.ts`), la
 *    convención ya establecida para repartir la dosis de una rampa entre su
 *    zona de inicio y la de fin. Una rampa medida en metros se estima con esa
 *    misma mitad-y-mitad, para no tener dos convenciones de rampa en la app.
 *  - `isValidStructure` (`lib/workouts/structure.ts`) para leer `structure`
 *    jsonb, que llega como `unknown`.
 *  - `formatSessionDuration` (`lib/sessions/duration.ts`) para pintarlo: ya
 *    existe y da exactamente el formato que pide la pantalla («49 min»,
 *    «1 h 5 min»). Se REEXPORTA, no se duplica.
 */

import { zoneNumber } from "@/lib/zones";
import { zonePaceSecondsPer100 } from "@/lib/ai/swim/session-validity";
import { RAMP_SPLIT_FRACTION } from "@/lib/workouts/session-zone-split";
import { isValidStructure, type Step, type Target } from "@/lib/workouts/structure";

/**
 * El formateador del total. NO se escribe uno nuevo: `lib/sessions/duration.ts`
 * ya tiene el que pinta la pantalla («49 min», «1 h 5 min», «—» si no hay).
 * Se reexporta para que quien pinte el tiempo lo importe de un solo sitio.
 */
export { formatSessionDuration } from "@/lib/sessions/duration";

/* -------------------------------------------------------------------------- */
/* Disciplina y unidad del ritmo                                              */
/* -------------------------------------------------------------------------- */

/** Qué disciplina, y por tanto en qué unidad va el ritmo. */
export type DisciplinaDelTiempo = "natacion" | "ciclismo" | "carrera";

/**
 * Metros que cubre UNA unidad de ritmo de cada disciplina:
 *   natación → 100 m  (el ritmo va en segundos por 100 m)
 *   carrera  → 1.000 m (segundos por km)
 *   ciclismo → `null`: el umbral de bici son VATIOS (W/kg). De unos vatios y
 *              unos metros no sale un tiempo sin saber además el perfil, el
 *              viento y el peso. No se estima: se dice.
 */
export const METROS_DE_LA_UNIDAD: Record<DisciplinaDelTiempo, number | null> = {
  natacion: 100,
  carrera: 1000,
  ciclismo: null,
};

/* -------------------------------------------------------------------------- */
/* El ritmo del nivel                                                          */
/* -------------------------------------------------------------------------- */

/**
 * Banda de una zona tal y como vive en `zone_definitions`: fracción de la
 * VELOCIDAD umbral (no del tiempo), que es lo que espera `computePaceZone`.
 */
export interface BandaDeZona {
  zone_code: string;
  pct_low: number;
  pct_high: number;
}

/**
 * El ritmo del NIVEL, con su procedencia dicha.
 *
 * `nivelN` no es decorativo: se PINTA. Es lo que separa «la sesión dura 49 min»
 * (falso: nadie ha medido a este atleta) de «49 min al ritmo del nivel N4»
 * (cierto, y comprobable).
 */
export interface RitmoDelNivel {
  /**
   * Segundos por `metrosDeLaUnidad` de la zona pedida (natación: por 100 m;
   * carrera: por km). `null` = de esa zona no consta el ritmo de este nivel, y
   * entonces NO se estima (regla 3).
   */
  segundosPorUnidad: (zona: string | null) => number | null;
  /** 100 (natación) o 1000 (carrera). */
  metrosDeLaUnidad: number;
  /** El nivel del que sale. `null` si no consta de qué nivel es. */
  nivelN: number | null;
}

/**
 * Construye el ritmo del nivel a partir del umbral YA RESUELTO (este módulo no
 * lee la BD) y de las bandas de `zone_definitions`.
 *
 * `umbralSegundos` es el umbral de la disciplina en la unidad de su ritmo:
 * `level_thresholds.z4_pace_seconds` es s/100 m en natación y s/km en carrera.
 *
 * Devuelve `null` — y por tanto NO se estimará nada — cuando:
 *  - la disciplina es ciclismo (el umbral son vatios, ver `METROS_DE_LA_UNIDAD`);
 *  - no consta el umbral, o no es utilizable (regla 3: sin umbral no se estima).
 *
 * `puntoDeBanda` elige qué punto de la banda representa «el» ritmo de la zona;
 * por defecto `"mid"`, la misma decisión que ya tomó `zonePaceSecondsPer100`
 * para el guardarraíl de la salida.
 */
export function ritmoDelNivelDesdeUmbral(input: {
  disciplina: DisciplinaDelTiempo;
  umbralSegundos: number | null | undefined;
  bandas: readonly BandaDeZona[];
  nivelN?: number | null;
  puntoDeBanda?: "mid" | "fast" | "slow";
}): RitmoDelNivel | null {
  const metrosDeLaUnidad = METROS_DE_LA_UNIDAD[input.disciplina];
  if (metrosDeLaUnidad === null) return null;

  const umbral = input.umbralSegundos;
  if (typeof umbral !== "number" || !Number.isFinite(umbral) || umbral <= 0) {
    return null;
  }

  // Se precalcula: el mismo ritmo se pide una vez por paso, y así el código de
  // zona se normaliza (`"z4"`, `"Z4-Z5"`) una sola vez por banda.
  const porCodigo = new Map<string, number>();
  for (const banda of input.bandas) {
    const codigo = codigoDeZona(banda.zone_code);
    if (codigo === null) continue;
    const ritmo = zonePaceSecondsPer100({
      thresholdPaceSeconds: umbral,
      pctLow: banda.pct_low,
      pctHigh: banda.pct_high,
      bandPoint: input.puntoDeBanda ?? "mid",
    });
    if (ritmo !== null) porCodigo.set(codigo, ritmo);
  }

  return {
    segundosPorUnidad: (zona) => {
      const codigo = codigoDeZona(zona);
      if (codigo === null) return null;
      return porCodigo.get(codigo) ?? null;
    },
    metrosDeLaUnidad,
    nivelN: input.nivelN ?? null,
  };
}

/**
 * `"Z4"` → `"Z4"`, `"z4"` → `"Z4"`, `"Z4-Z5"` → `"Z5"` (el extremo alto).
 * `null` si no hay número de zona que leer.
 *
 * Delega en `zoneNumber`, que es la fuente única del criterio en toda la app.
 */
function codigoDeZona(zona: string | null | undefined): string | null {
  const n = zoneNumber(zona);
  return n === null ? null : `Z${n}`;
}

/* -------------------------------------------------------------------------- */
/* El resultado de medir una parte                                            */
/* -------------------------------------------------------------------------- */

/**
 * Por qué no se puede dar el total. Cada motivo se pinta tal cual (vía
 * `porQueNoHayTotal`): son razones para enseñar, no códigos internos.
 */
export type MotivoSinTiempo =
  /** No consta el ritmo de ese nivel y disciplina (regla 3: no se estima). */
  | "sin_umbral"
  /** Hay metros, pero el paso no dice en qué zona van: no hay ritmo que aplicar. */
  | "sin_zona"
  /** El paso no declara ni distancia ni duración (p. ej. `r':la bajada`). */
  | "sin_medida"
  /** En bici el umbral son vatios: de metros no sale tiempo. */
  | "ciclismo_en_metros"
  /**
   * La `structure` no es una `WorkoutStructure` válida. Añadido a los cuatro de
   * arriba porque la entrada llega como `unknown` (es `structure jsonb`), y
   * «no se puede leer» no es lo mismo que «no declara medida».
   */
  | "estructura_ilegible";

export interface TiempoDeUnaParte {
  /**
   * Segundos, sin redondear (redondea quien pinta). `null` = NO se puede dar.
   * Nunca un total a medias.
   */
  segundos: number | null;
  /**
   * Cuántos segundos venían DECLARADOS (`duration_s`) y cuántos son ESTIMADOS
   * a partir de los metros y del ritmo del nivel. Se rellenan también cuando
   * `segundos` es `null`: dicen cuánto se llegó a contar antes del hueco, y son
   * lo que decide si hay que enseñar el aviso de procedencia.
   */
  declarados: number;
  estimados: number;
  /** Vacío cuando `segundos != null`. Sin repetidos y en orden de aparición. */
  motivos: MotivoSinTiempo[];
}

/* -------------------------------------------------------------------------- */
/* El tiempo de UNA estructura                                                */
/* -------------------------------------------------------------------------- */

/**
 * El tiempo de UNA estructura (un calentamiento, un principal, una vuelta).
 *
 * Devuelve `segundos: null` en cuanto UN SOLO paso no se puede medir — la regla
 * de `knownTotalDuration`, extendida con el ritmo: los metros dejan de ser un
 * hueco cuando hay ritmo de su zona, y siguen siéndolo cuando no lo hay.
 *
 * Cómo se lee cada paso:
 *  - `repeat` → no aporta tiempo propio; multiplica a sus hijos por `reps`
 *    (anidado incluido: el multiplicador se acumula).
 *  - cualquier paso con `duration_s` → va TAL CUAL a `declarados`. Un descanso
 *    cronometrado es tiempo del atleta igual que un esfuerzo.
 *  - `interval`/`rest` con `distance_m` → `(distancia / metrosDeLaUnidad) ×
 *    ritmo(zona)` a `estimados`.
 *  - `ramp` con `distance_m` → la mitad de la distancia al ritmo de
 *    `ramp_from` y la otra mitad al de `ramp_to` (`RAMP_SPLIT_FRACTION`).
 *  - un paso sin ninguna medida → `sin_medida`. Ojo: el modelo admite el
 *    DESCANSO ABIERTO (`r':la bajada`) y es un descanso de verdad, pero dura lo
 *    que dure: no se puede sumar. `knownTotalDistance` sí lo perdona (un
 *    descanso aporta 0 m y eso es cierto); para el TIEMPO no se perdona.
 *  - estructura vacía o sin ningún paso medible → `sin_medida` también: no hay
 *    de dónde sacar un tiempo, y un 0 s se leería como «no dura nada».
 *
 * @param structure `structure jsonb` tal cual (llega como `unknown`).
 * @param disciplina decide la unidad del ritmo, y si los metros son medibles.
 * @param ritmo el ritmo del nivel, o `null` si no consta (entonces los metros
 *              no se estiman: regla 3).
 */
export function tiempoDeLaEstructura(
  structure: unknown,
  disciplina: DisciplinaDelTiempo,
  ritmo: RitmoDelNivel | null,
): TiempoDeUnaParte {
  if (!isValidStructure(structure)) {
    return { segundos: null, declarados: 0, estimados: 0, motivos: ["estructura_ilegible"] };
  }

  let declarados = 0;
  let estimados = 0;
  const motivos: MotivoSinTiempo[] = [];
  const anota = (motivo: MotivoSinTiempo) => {
    if (!motivos.includes(motivo)) motivos.push(motivo);
  };

  /**
   * Metros → segundos al ritmo de `zona`, o `null` anotando POR QUÉ no.
   * El orden de los tres motivos no es casual: primero la verdad más profunda
   * (en bici esto no se puede calcular de ninguna manera), luego la que
   * depende del paso (no dice zona), y solo al final la que depende del nivel.
   */
  const metrosASegundos = (metros: number, zona: string | null): number | null => {
    if (disciplina === "ciclismo") {
      anota("ciclismo_en_metros");
      return null;
    }
    if (codigoDeZona(zona) === null) {
      anota("sin_zona");
      return null;
    }
    if (ritmo === null) {
      anota("sin_umbral");
      return null;
    }
    const porUnidad = ritmo.segundosPorUnidad(zona);
    if (porUnidad === null || !Number.isFinite(porUnidad) || porUnidad <= 0) {
      anota("sin_umbral");
      return null;
    }
    return (metros / ritmo.metrosDeLaUnidad) * porUnidad;
  };

  let pasosMedidos = 0;

  const recorrer = (pasos: readonly Step[], multiplicador: number): void => {
    for (const paso of pasos) {
      if (paso.type === "repeat") {
        if (paso.children) recorrer(paso.children, multiplicador * (paso.reps ?? 1));
        continue;
      }

      if (paso.duration_s !== undefined) {
        declarados += paso.duration_s * multiplicador;
        pasosMedidos++;
        continue;
      }

      if (paso.distance_m !== undefined) {
        if (paso.type === "ramp") {
          // La rampa recorre un continuo: su distancia se reparte entre la zona
          // de salida y la de llegada con la MISMA convención que el reparto
          // por zona del entreno, para no tener dos rampas distintas en la app.
          const mitadDeSalida = paso.distance_m * RAMP_SPLIT_FRACTION;
          const mitadDeLlegada = paso.distance_m * (1 - RAMP_SPLIT_FRACTION);
          const salida = metrosASegundos(mitadDeSalida, zonaDe(paso.ramp_from));
          const llegada = metrosASegundos(mitadDeLlegada, zonaDe(paso.ramp_to));
          if (salida !== null && llegada !== null) {
            estimados += (salida + llegada) * multiplicador;
            pasosMedidos++;
          }
          continue;
        }

        const segundos = metrosASegundos(paso.distance_m, zonaDe(paso.target));
        if (segundos !== null) {
          estimados += segundos * multiplicador;
          pasosMedidos++;
        }
        continue;
      }

      // Ni distancia ni duración: ocupa tiempo del atleta y no sabemos cuánto.
      anota("sin_medida");
    }
  };

  recorrer(structure.steps ?? [], 1);

  // Estructura vacía (o solo `repeat` sin hojas): ni un paso del que sacar
  // tiempo Y ningún motivo que lo explique. Un 0 s se leería como «no dura
  // nada», que es otra mentira. Solo cuando NO hay motivos ya anotados: si los
  // pasos traían medida y no se pudo convertir, el motivo verdadero es ese
  // (`sin_umbral`, `ciclismo_en_metros`…), no «no declara medida».
  if (pasosMedidos === 0 && motivos.length === 0) anota("sin_medida");

  const total = declarados + estimados;
  const medible = motivos.length === 0 && total > 0;

  return {
    segundos: medible ? total : null,
    declarados,
    estimados,
    motivos,
  };
}

/** La zona declarada de un `target` (o de un extremo de rampa). */
function zonaDe(target: Target | undefined): string | null {
  return target?.zone ?? null;
}

/* -------------------------------------------------------------------------- */
/* El tiempo de la SESIÓN entera                                              */
/* -------------------------------------------------------------------------- */

/** Las tres partes de una sesión, en el orden en que se hacen. */
export type ClaveDeParte = "calentamiento" | "principal" | "vuelta";

/** Las tres, en orden. Fuente única del orden de lectura. */
export const CLAVES_DE_PARTE: readonly ClaveDeParte[] = [
  "calentamiento",
  "principal",
  "vuelta",
] as const;

/** Cómo se nombra cada parte cuando hay que decirle al coach qué falta. */
const NOMBRE_DE_PARTE: Record<ClaveDeParte, string> = {
  calentamiento: "el calentamiento",
  principal: "el bloque principal",
  vuelta: "la vuelta a la calma",
};

/** La frase de cada motivo, en español llano. Se pinta tal cual. */
const FRASE_DE_MOTIVO: Record<MotivoSinTiempo, string> = {
  sin_umbral: "no consta el ritmo de ese nivel",
  sin_zona: "hay metros que no dicen en qué zona van",
  sin_medida: "hay pasos que no declaran ni distancia ni duración",
  ciclismo_en_metros: "en bici el umbral son vatios y de metros no sale tiempo",
  estructura_ilegible: "la estructura no se puede leer",
};

export interface ParteDeLaSesion {
  clave: ClaveDeParte;
  /**
   * `null` = esa parte NO ESTÁ puesta. No es lo mismo que no poder medirse: una
   * parte que falta hace que el total no sea el total de la sesión, aunque todo
   * lo demás se mida perfectamente.
   */
  structure: unknown | null;
}

export interface TiempoDeLaSesion {
  /** El total, o `null`. NUNCA una suma parcial presentada como total. */
  totalSegundos: number | null;
  /** Lo medido parte a parte. `null` en las partes que no están puestas. */
  porParte: Record<ClaveDeParte, TiempoDeUnaParte | null>;
  /** Partes que NO están puestas. Si hay alguna, el total no es el total. */
  partesQueFaltan: ClaveDeParte[];
  /** La frase que se pinta cuando no hay total. `null` si lo hay. */
  porQueNoHayTotal: string | null;
  /**
   * SIEMPRE presente cuando algo se ha estimado del ritmo: dice de qué NIVEL
   * sale ese ritmo y que no es el del atleta (regla 2). `null` cuando todo el
   * tiempo venía declarado y no ha hecho falta estimar nada.
   */
  avisoDeProcedencia: string | null;
}

/**
 * El tiempo de la SESIÓN entera: calentamiento + principal + vuelta a la calma.
 *
 * Se apoya en `tiempoDeLaEstructura` para cada parte y aplica encima la regla
 * dura número 1: basta con que UNA parte falte o no se pueda medir para que
 * `totalSegundos` sea `null`. Lo medido de las demás sigue disponible en
 * `porParte` — se puede enseñar por partes, lo que no se puede es sumarlo y
 * llamarlo «la sesión».
 *
 * @param partes las partes que hay, con su `structure` (o `null` si no está).
 *               Las claves que no aparezcan cuentan igual que `structure: null`.
 * @param disciplina decide la unidad del ritmo (y si los metros son medibles).
 * @param ritmo el ritmo del nivel, o `null` si no consta.
 */
export function tiempoDeLaSesion(
  partes: readonly ParteDeLaSesion[],
  disciplina: DisciplinaDelTiempo,
  ritmo: RitmoDelNivel | null,
): TiempoDeLaSesion {
  const estructuras = new Map<ClaveDeParte, unknown>();
  for (const parte of partes) {
    if (parte.structure != null) estructuras.set(parte.clave, parte.structure);
  }

  const porParte = {
    calentamiento: null,
    principal: null,
    vuelta: null,
  } as Record<ClaveDeParte, TiempoDeUnaParte | null>;

  const partesQueFaltan: ClaveDeParte[] = [];

  for (const clave of CLAVES_DE_PARTE) {
    const structure = estructuras.get(clave);
    if (structure === undefined) {
      partesQueFaltan.push(clave);
      continue;
    }
    porParte[clave] = tiempoDeLaEstructura(structure, disciplina, ritmo);
  }

  // El aviso mira TODO lo estimado, incluso en partes que acabaron sin total:
  // si en alguna se ha usado el ritmo del nivel, hay que decirlo. Sobra-avisar
  // es el lado seguro del error.
  const hayEstimacion = CLAVES_DE_PARTE.some((c) => (porParte[c]?.estimados ?? 0) > 0);

  const medibles = CLAVES_DE_PARTE.map((c) => porParte[c]).filter(
    (t): t is TiempoDeUnaParte => t !== null,
  );
  const hayHueco =
    partesQueFaltan.length > 0 || medibles.some((t) => t.segundos === null);

  const totalSegundos = hayHueco
    ? null
    : medibles.reduce((suma, t) => suma + (t.segundos ?? 0), 0);

  return {
    totalSegundos,
    porParte,
    partesQueFaltan,
    porQueNoHayTotal: hayHueco ? fraseDelHueco(partesQueFaltan, porParte) : null,
    avisoDeProcedencia: hayEstimacion ? fraseDeProcedencia(ritmo) : null,
  };
}

/**
 * «Ritmo del nivel N4, no el del atleta» — la regla 2, dicha con sus palabras.
 *
 * La app tutea al ENTRENADOR, y quien nada es su atleta: por eso «el de tu
 * atleta» y no «el tuyo». Si no consta de qué nivel sale el ritmo, se dice
 * igual que es del nivel: lo importante del aviso no es el número, es que el
 * tiempo NO está medido sobre esta persona.
 */
function fraseDeProcedencia(ritmo: RitmoDelNivel | null): string {
  const nivel = ritmo?.nivelN;
  const delNivel = typeof nivel === "number" ? `del nivel N${nivel}` : "del nivel";
  return `Tiempo estimado con el ritmo ${delNivel}, no con el de tu atleta.`;
}

/** La frase que explica el hueco. Una sola, en español llano, para pintarla. */
function fraseDelHueco(
  partesQueFaltan: readonly ClaveDeParte[],
  porParte: Record<ClaveDeParte, TiempoDeUnaParte | null>,
): string {
  const trozos: string[] = [];

  if (partesQueFaltan.length > 0) {
    const nombres = partesQueFaltan.map((c) => NOMBRE_DE_PARTE[c]);
    const verbo = nombres.length > 1 ? "faltan" : "falta";
    trozos.push(`${verbo} ${enumerar(nombres)}`);
  }

  for (const clave of CLAVES_DE_PARTE) {
    const parte = porParte[clave];
    if (!parte || parte.segundos !== null || parte.motivos.length === 0) continue;
    const razones = parte.motivos.map((m) => FRASE_DE_MOTIVO[m]);
    trozos.push(`en ${NOMBRE_DE_PARTE[clave]}, ${enumerar(razones)}`);
  }

  return `No se puede dar el tiempo de la sesión: ${trozos.join("; ")}.`;
}

/** `["a", "b", "c"]` → `"a, b y c"`. */
function enumerar(trozos: readonly string[]): string {
  if (trozos.length === 0) return "";
  if (trozos.length === 1) return trozos[0];
  return `${trozos.slice(0, -1).join(", ")} y ${trozos[trozos.length - 1]}`;
}
