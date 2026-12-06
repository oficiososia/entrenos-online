/**
 * ORIGINAL desde el motor único (D9: nace en entrenos-online); `entrenos-atleta/
 * lib/preparacion-carrera/reglas.ts` es su ESPEJO idéntico (`npm run
 * espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * LAS REGLAS DEL INFORME «PREPARAR CARRERA» (R1–R13 del brief
 * docs/investigacion/preparar-carrera-evidencia.md §9; R13, «después de meta», con su brief
 * corto docs/investigacion/despues-de-meta-evidencia.md; y H1–H2, las bandas de
 * bebida y sodio del brief docs/investigacion/hidratacion-y-calor-evidencia.md
 * §10). Puro: sin red, sin base, sin reloj (la fecha de hoy entra como dato).
 *
 * Cada número sale de un PARÁMETRO con nombre (`PARAMETROS_POR_DEFECTO`), con
 * su valor por defecto, su grado de evidencia y su fuente, como los dejó el
 * brief. Todos son del entrenador y configurables (`parametros` en la entrada,
 * norma del proyecto «parámetros de doctrina configurables»); aquí no se
 * recalibra ninguno. Cada salida lleva su `regla` y su `grado`: el informe los
 * guarda (en `cifras.plan`) aunque al atleta no se le enseñen.
 *
 * Lo que NO hace, a propósito (brief §10, «Lo que el informe nunca dice»):
 *   · hidratos en g/kg/h (en carrera NO dependen del peso), ni más de 90 g/h;
 *   · el PESO no entra (es dato de salud y no se pide): la carga de hidratos y
 *     el desayuno del día D van en GRAMOS, comida a comida y con raciones de
 *     ejemplo (R3 y R4, `carga-de-hidratos.ts`). El g/kg de la fuente se queda
 *     en la traza. Con SU peso, la cuenta la hace su navegador
 *     (`cargaConMiPeso`, VALIDACION-PESO): el peso nunca llega aquí;
 *   · la cafeína, «hasta 200 mg» en TODA la carrera, antes de la salida más
 *     las tomas (sin peso no hay 3 mg/kg), y solo si la quiere y ya la probó;
 *   · nunca un ritmo único: siempre un RANGO; nada desde el ritmo umbral; el
 *     ajuste por calor, solo con la PREVISIÓN (nunca con la climatología);
 *   · el % de FTP de la bici NO tiene valor por defecto: si el entrenador no lo
 *     fija, el informe dice que se acuerde con él;
 *   · nunca L/h ni mg de sodio por hora: bandas baja · moderada · alta;
 *   · después de meta (R13), una línea general y dos ideas SIN cantidades: ni g/kg,
 *     ni proteína, ni cuánto beber (VALIDACION-BIBLIOTECAS §9, CB12); a un menor, nada.
 *
 * Lo llaman `informe.ts` (las cifras y los textos por reglas) y sus pruebas.
 */

import type { Banda, BandaDelInforme, ClimaDelInforme, RangoGramosHora, RespuestasDelFormulario } from "./modelo";
import type { Oleada } from "./logistica";
import type { LatLon } from "./mapa/trazado";
import type { ProductoDeLaCarrera, ProductoDelPlan, TipoDeProducto } from "./productos";
import RACIONES from "./raciones-de-hidratos.json";

/**
 * Sube al cambiar cualquier regla o valor por defecto (`informes_carrera.reglas_version`).
 * 1.1: la regla TM (las tomas) y R11 con las dos respuestas de cafeína (NUTRICION-TOMAS, 29-nov).
 * 1.2 (juicio de calidad 29-nov): la salida de SU oleada; R1 larga según lo que ya
 * entrena; R3/R4 en gramos por comida, sin peso; las tomas junto al agua; los
 * pasos, el plan B (R8) y el calentamiento (CA); RD con `rango_editable`.
 * 1.3 (decisión del dueño, 1-dic: UN plan de ritmo): la meta es su objetivo ±
 * `R7.banda_objetivo_s` (antes ±2 %, `tolerancia_objetivo_pct`, retirado) y el calor
 * previsto ya no la mueve (avisa); el ritmo de cada tramo sale del desnivel Y del viento
 * a su paso (`plan-de-ritmo.ts`, RD), y los pasos, las tomas y el día D salen de él.
 * 1.4 (decisiones del dueño, 3-dic: docs/investigacion/carga-de-hidratos-decisiones.md):
 * la carga de hidratos COMIDA A COMIDA desde su salida (36 h o 48 h según la duración; sin
 * carga hasta 90 min), en gramos al día por nivel (`base`/`alto`, por dos respuestas de
 * entreno), con raciones de USDA FoodData Central; el desayuno del día D 3 h antes (nunca
 * antes de las 04:00) con gramos según el margen; el reparto solo a adultos
 * (`carga-de-hidratos.ts`; legal: VALIDACION-PLAN-COMIDAS).
 * R13 (A7, 3-dic) entra en 1.4 sin subirla: no cambia ninguna cifra de antes; es una sección
 * nueva que una versión anterior no trae (`plan.despues_de_meta` ausente: no se pinta).
 * El horizonte de la previsión a 15 días (R10, 3-dic) tampoco la sube: no cambia cómo se
 * calcula nada, solo desde cuándo se pide el tiempo previsto.
 * 1.5 (4-dic: docs/investigacion/entrenar-el-intestino-y-tirada-larga.md): R1 limita la banda
 * a lo que YA toma en entrenos + un escalón (`R1.escalon_sobre_lo_tolerado_gh`; sin respuesta,
 * como antes) y R2 dice cuántas semanas hacen falta para llegar a la banda entera, y si da
 * tiempo; R8 avisa cuando su sesión más larga se queda corta para el tiempo previsto
 * (`R8.tirada_larga_min_pct`): solo el aviso, el plan de ritmo no se mueve.
 * 1.6 (6-dic: la media de Sevilla con 6–14 °C decía «Calor previsto» y hablaba de banderas): el
 * plan habla de calor (la línea del ajuste, el plan B del calor) solo desde la banda MODERADA de
 * H1 en la ventana de carrera (`tiempoEnCarrera`, `plan.tiempo_en_carrera`); con frío en la
 * salida (`CA.frio_aire_c`), la línea del frío. Ningún umbral nuevo: los de H1 y CA.
 */
export const REGLAS_VERSION = "pc-reglas-1.6";

/* ── Grados y parámetros ─────────────────────────────────────────────────── */

/** Certeza del brief (estilo GRADE). `ausente`: no hay estudio; el valor es extrapolado o propuesta. */
export type Grado = "alta" | "moderada" | "baja" | "muy_baja" | "ausente";

export const IDS_DE_REGLA = ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11", "R12", "R13", "H1", "H2", "AV", "TM", "RD", "CA"] as const;
export type IdDeRegla = (typeof IDS_DE_REGLA)[number];

export interface Parametro<T> {
  valor: T;
  grado: Grado;
  /** De dónde sale (cita corta del brief). */
  fuente: string;
  /** PROPUESTA del brief, sin estudio que la fije. */
  propuesta?: boolean;
  /** Extrapolado de otra población o distancia. */
  extrapolado?: boolean;
  /**
   * Lo que el entrenador puede poner desde la revisión (MOTOR-UNICO.md §3.3,
   * enmienda `parametro.<regla>.<clave>`): cada número del valor tiene que caer
   * dentro. SIN rango = no se edita desde la revisión. Son límites de
   * seguridad del brief (nunca más de 90 g/h, ni más de 200 mg de cafeína por
   * toma…), no una recalibración: el valor por defecto no cambia.
   */
  rango_editable?: Rango;
}

const p = <T>(valor: T, grado: Grado, fuente: string, marcas: { propuesta?: boolean; extrapolado?: boolean; rango_editable?: Rango } = {}): Parametro<T> => ({
  valor,
  grado,
  fuente,
  ...marcas,
});

export interface Rango {
  min: number;
  max: number;
}

/**
 * Un alimento de las raciones de ejemplo de R3/R4 (`raciones-de-hidratos.json`,
 * USDA FoodData Central, dominio público): sus hidratos disponibles por 100 g y
 * cómo se dice una ración. `fija` es la ración cuando no es el alimento que se
 * ajusta; `paso` y `tope`, cómo se ajusta cuando lo es (en g, ml o piezas).
 */
export interface RacionDeHidratos {
  clave: string;
  hidratos_100: number;
  unidad: "g" | "ml" | "pieza";
  /** Solo con `unidad` «pieza»: lo que pesa una (un plátano pelado, una cucharada). */
  g_por_pieza?: number;
  fija: number;
  paso: number;
  tope: number;
  /** «{x} g de arroz blanco, pesado en crudo» o, por piezas, «{n} plátanos medianos». */
  texto: string;
  texto_una?: string;
  /** Cómo se dice la ración `fija` («un vaso de zumo de naranja (250 ml)»). */
  texto_fija?: string;
  /**
   * Su ficha oficial de USDA FoodData Central (la comprobación, en `comprobacion` del JSON).
   * Sin ella, una ración «según etiqueta» de una biblioteca del entrenador (copiada del envase,
   * `bibliotecas/biblioteca.ts`): el motor no la lee, solo los hidratos, la unidad y los textos.
   */
  usda?: { fdc_id: number; conjunto: string; nombre_en: string };
}

/** Los tipos de comida del reparto de la carga (R3) y, con el desayuno del día D, sus plantillas de ejemplo. */
export const COMIDAS_DEL_DIA = ["desayuno", "media_manana", "comida", "merienda", "cena"] as const;
export type ComidaDelDia = (typeof COMIDAS_DEL_DIA)[number];
export type PlantillasDeRaciones = Record<ComidaDelDia | "desayuno_d0" | "desayuno_d0_liquido", string[][]>;

/** Las plantillas de la carga y del día D (R3) y las ideas de después de meta (R13), del JSON. */
const { despues_de_meta: IDEAS_DESPUES_DE_META, ...PLANTILLAS_DE_LA_CARGA } = RACIONES.plantillas;

/** Los tramos del margen entre el desayuno del día D y la salida (R4). */
export const TRAMOS_DEL_DESAYUNO = ["desde_3h", "de_2_a_3h", "de_1_a_2h", "menos_de_1h"] as const;
export type TramoDelDesayuno = (typeof TRAMOS_DEL_DESAYUNO)[number];

/**
 * CONSTANTE LEGAL, no un parámetro del entrenador (VALIDACION-PLAN-COMIDAS C10):
 * el reparto comida a comida y la calculadora, solo a quien consta adulto.
 */
export const REPARTO_SOLO_ADULTOS = true;

export const CODIGOS_DE_CALENTAMIENTO = ["CA1", "CA2", "CA3", "CA4", "CA5", "CT1", "CT4"] as const;
export type CodigoDeCalentamiento = (typeof CODIGOS_DE_CALENTAMIENTO)[number];

/** Una fila del calentamiento: minutos suaves, esfuerzos (cuántos y de cuántos segundos) y cuánto antes de la salida acabar. */
export interface FilaDeCalentamiento {
  suave_min: Rango;
  esfuerzos: Rango;
  esfuerzo_s: Rango;
  fin_min: Rango;
}

/** Las distancias que el motor sabe tratar (vocabulario de `carreras.distance`). */
export const DISTANCIAS_DEL_MOTOR = ["5k", "10k", "half_marathon", "marathon", "sprint", "olympic", "70.3", "ironman"] as const;
export type DistanciaDelMotor = (typeof DISTANCIAS_DEL_MOTOR)[number];

export const ES_TRIATLON: Record<DistanciaDelMotor, boolean> = {
  "5k": false,
  "10k": false,
  half_marathon: false,
  marathon: false,
  sprint: true,
  olympic: true,
  "70.3": true,
  ironman: true,
};

/** Metros de carrera a pie de las distancias de asfalto (la de un triatlón sale del recorrido). */
export const METROS_DE_CARRERA: Partial<Record<DistanciaDelMotor, number>> = {
  "5k": 5000,
  "10k": 10000,
  half_marathon: 21097.5,
  marathon: 42195,
};

/** Metros de la marca reciente (`respuestas.marca_distancia`). */
export const METROS_DE_LA_MARCA = { "5k": 5000, "10k": 10000, media: 21097.5, maraton: 42195 } as const;

export const PARAMETROS_POR_DEFECTO = {
  /** Duración prevista cuando la persona no da objetivo ni marca (un popular a ritmo de terminar). */
  duracion: {
    tipica_min: p<Record<DistanciaDelMotor, number>>(
      { "5k": 30, "10k": 60, half_marathon: 125, marathon: 270, sprint: 85, olympic: 165, "70.3": 360, ironman: 780 },
      "muy_baja",
      "estimación genérica de un popular; mejor con tu objetivo o una marca",
      { propuesta: true },
    ),
    /** Reparto natación · bici · carrera a pie del tiempo total de un triatlón (para los avituallamientos). */
    reparto_triatlon: p<Record<"sprint" | "olympic" | "70.3" | "ironman", { natacion: number; bici: number; carrera: number }>>(
      {
        sprint: { natacion: 0.15, bici: 0.5, carrera: 0.35 },
        olympic: { natacion: 0.15, bici: 0.5, carrera: 0.35 },
        "70.3": { natacion: 0.11, bici: 0.5, carrera: 0.39 },
        ironman: { natacion: 0.1, bici: 0.52, carrera: 0.38 },
      },
      "muy_baja",
      "reparto típico de un grupo de edad",
      { propuesta: true },
    ),
  },
  R1: {
    corte_nada_min: p(45, "baja", "ACSM 2016 (no verificada en primaria)"),
    corte_poco_min: p(75, "moderada", "Jeukendrup 2014; Burke 2011"),
    corte_ultra_min: p(150, "moderada", "ACSM 2016; Jeukendrup 2014"),
    banda_media_gh: p<Rango>({ min: 30, max: 60 }, "moderada", "ACSM 2016; Burke 2011", { rango_editable: { min: 20, max: 60 } }),
    banda_larga_gh: p<Rango>({ min: 60, max: 90 }, "moderada", "ACSM 2016; Jeukendrup 2014", { rango_editable: { min: 30, max: 90 } }),
    /**
     * Decisión del dueño (29-nov): en la prueba LARGA, la banda va según lo que YA
     * toma en entrenos (`hidratos_entreno_g_h`). Las cifras de partida son de la
     * fuente (30–60 g/h de 1 a 2,5 h; hasta 90 en más de 2,5 h, el máximo con el
     * intestino entrenado); el corte por respuesta es propuesta. Sin respuesta,
     * `banda_larga_gh` con los recortes de siempre.
     */
    banda_larga_por_entreno: p<Record<"nunca" | "hasta_30" | "30_a_60" | "mas_de_60", Rango>>(
      { nunca: { min: 30, max: 45 }, hasta_30: { min: 30, max: 45 }, "30_a_60": { min: 45, max: 60 }, mas_de_60: { min: 60, max: 90 } },
      "baja",
      "Jeukendrup 2014 (PMID 24791914, DOI 10.1007/s40279-014-0148-z): 30–60 g/h y hasta 90 g/h en más de 2,5 h; Jeukendrup 2017 (PMID 28332114, DOI 10.1007/s40279-017-0690-6), Cox 2010 (PMID 20466803, DOI 10.1152/japplphysiol.00950.2009), Costa 2017 (PMID 28177715, DOI 10.1139/apnm-2016-0453) y Miall 2018 (PMID 28508559, DOI 10.1111/sms.12912): lo que se tolera y se oxida sube con la práctica; el corte por respuesta es propuesta",
      { propuesta: true, rango_editable: { min: 20, max: 90 } },
    ),
    techo_una_fuente_gh: p(60, "moderada", "Jeukendrup 2014; Rowlands 2015", { rango_editable: { min: 30, max: 60 } }),
    techo_absoluto_gh: p(90, "moderada", "ACSM 2016", { rango_editable: { min: 60, max: 90 } }),
    techo_sin_intestino_gh: p(60, "baja", "brief §9 R1", { rango_editable: { min: 30, max: 60 } }),
    carrera_a_pie_tope_inicial_gh: p(60, "baja", "Hansen 2014 (maratón)", { rango_editable: { min: 30, max: 90 } }),
    ratio_fructosa_glucosa: p("0,8:1", "moderada", "Rowlands 2015"),
    /**
     * pc-reglas-1.5: el día de la carrera, como mucho lo que YA toma en entrenos
     * (`R2.tolerado_por_entreno_gh`) + esto. Ningún estudio mide cuánto se puede subir sin
     * practicarlo: es PROPUESTA (medio tramo del formulario; el mismo salto que ya hacía
     * `banda_larga_por_entreno`, hasta_30 → 45). Sin respuesta, no se aplica.
     */
    escalon_sobre_lo_tolerado_gh: p(
      15,
      "ausente",
      "PROPUESTA sin estudio que la fije: Jeukendrup 2017 (PMID 28332114, DOI 10.1007/s40279-017-0690-6) y la ISSN, Tiller 2019 (PMID 31699159, DOI 10.1186/s12970-019-0312-9), piden subir de forma progresiva y practicada, sin cifra; docs/investigacion/entrenar-el-intestino-y-tirada-larga.md §1",
      { propuesta: true, rango_editable: { min: 0, max: 30 } },
    ),
    /**
     * Con el recorte de arriba, el techo nunca baja de esto (quien nunca toma nada en
     * entrenos: 0 + 15 se queda en 30). La banda baja hasta `techo − escalón` (15–30 g/h).
     */
    techo_minimo_sin_practica_gh: p(
      30,
      "baja",
      "el extremo bajo de la ACSM, Thomas 2016 (PMID 26891166, DOI 10.1249/MSS.0000000000000852); en maratón se toman 35 ± 26 g/h con un 4 % de molestias serias (Pfeiffer 2012, PMID 21775906, DOI 10.1249/MSS.0b013e31822dc809); 15 g/h ya rinden (Smith 2010, PMID 20299609, DOI 10.1152/japplphysiol.91394.2008)",
      { propuesta: true, rango_editable: { min: 15, max: 60 } },
    ),
  },
  R2: {
    dias_min_intestino: p(14, "moderada", "Miall 2018; Costa 2017"),
    antelacion_aviso_dias: p(28, "baja", "14 de práctica + margen", { propuesta: true }),
    /**
     * Lo que ya tolera según su respuesta (g/h): el extremo alto de cada tramo del formulario
     * (era la constante `TOLERA`; pc-reglas-1.5 la hace parámetro, mismos valores).
     */
    tolerado_por_entreno_gh: p<Record<TramoDeEntreno, number>>(
      { nunca: 0, hasta_30: 30, "30_a_60": 60, mas_de_60: 90 },
      "ausente",
      "el extremo alto de cada respuesta del formulario (PROPUESTA)",
      { propuesta: true, rango_editable: { min: 0, max: 90 } },
    ),
    /**
     * Cuánto se sube por cada semana de práctica en las sesiones largas (g/h). La práctica de
     * entrenadores es +10 g/h por semana; los estudios usan 1–2 semanas de práctica DIARIA para
     * tolerar ~90 g/h (Costa 2017, Miall 2018; Martinez 2025: 7 días ya bajan las molestias).
     */
    subida_por_semana_gh: p(
      10,
      "muy_baja",
      "práctica de entrenadores (+10 g/h por semana, sin ensayo); Costa 2017 (PMID 28177715), Miall 2018 (PMID 28508559) y Martinez 2025 (PMID 39914376, DOI 10.1123/ijsnem.2024-0145): 7–14 días de práctica diaria a ~90 g/h; docs/investigacion/entrenar-el-intestino-y-tirada-larga.md §2",
      { propuesta: true, rango_editable: { min: 5, max: 30 } },
    ),
    /** La última semana no se estrena nada («nada nuevo la última semana»): la práctica acaba antes. */
    dias_sin_estrenar: p(7, "alta", "IOC, Maughan 2018; DGE, König 2020: nada nuevo antes de la prueba", { rango_editable: { min: 0, max: 14 } }),
  },
  /*
   * R3 · LA CARGA, comida a comida (pc-reglas-1.4; docs/investigacion/carga-de-hidratos-decisiones.md
   * §3.1 y §5.1; legal: VALIDACION-PLAN-COMIDAS). Retirados en 1.4: `g_por_comida`, `tentempies` y
   * `g_por_tentempie` (los sustituye `g_dia_por_nivel` repartido con `reparto_pct`).
   */
  R3: {
    umbral_min: p(90, "moderada", "Thomas 2016 (ACSM, tabla 1); DGE 2020; Hawley 1997", { rango_editable: { min: 75, max: 120 } }),
    banda_gkg_dia: p<Rango>({ min: 8, max: 10 }, "moderada", "Jones 2026 (> 8); Thomas 2016, ACSM (10–12); el 8–10 de la posición de la ISSN sobre el momento de comer", { rango_editable: { min: 7, max: 12 } }),
    horas: p<Rango>({ min: 36, max: 48 }, "moderada", "Thomas 2016 (ACSM); Burke 2019 (IAAF); DGE 2020; Jones 2026"),
    /** Dentro de 36–48 h, la duración elige: 36 h hasta `corte_min`, 48 h por encima. El corte es nuestro. */
    corte_min: p(180, "baja", "PROPUESTA dentro de la banda de R3.horas (Hawley 1997; Fortis 2026)", { propuesta: true, rango_editable: { min: 150, max: 240 } }),
    horas_hasta_corte: p(36, "baja", "Thomas 2016 (ACSM); Burke 2019 (IAAF); DGE 2020 (36–48 h)", { propuesta: true, rango_editable: { min: 36, max: 48 } }),
    horas_desde_corte: p(48, "baja", "Thomas 2016 (ACSM); Burke 2019 (IAAF); DGE 2020 (36–48 h)", { propuesta: true, rango_editable: { min: 36, max: 48 } }),
    /** Solo en SU dispositivo (la calculadora): las mitades de la banda por nivel. */
    nivel_gkg: p<Record<"base" | "alto", Rango>>({ base: { min: 8, max: 9 }, alto: { min: 9, max: 10 } }, "muy_baja", "Mitades de R3.banda_gkg_dia (PROPUESTA)", {
      propuesta: true,
      rango_editable: { min: 7, max: 12 },
    }),
    /** Sin peso (no se pide): la banda en gramos al día, para unos 50–75 kg. */
    g_dia_por_nivel: p<Record<"base" | "alto", Rango>>(
      { base: { min: 420, max: 550 }, alto: { min: 550, max: 690 } },
      "muy_baja",
      "8–10 g/kg/día en gramos para 50–75 kg, sin pedir el peso (PROPUESTA)",
      { propuesta: true, rango_editable: { min: 300, max: 900 } },
    ),
    /** `por_respuestas` · `base` · `alto`. */
    nivel_modo: p<"por_respuestas" | "base" | "alto">("por_respuestas", "muy_baja", "carga-de-hidratos-decisiones §2 (PROPUESTA)", { propuesta: true }),
    /** La parte alta solo con las dos: ya toma hidratos en sus entrenos largos Y repite distancia. */
    nivel_alto_si: p<{ hidratos_entreno_g_h: string[]; experiencia: string[] }>(
      { hidratos_entreno_g_h: ["30_a_60", "mas_de_60"], experiencia: ["repite"] },
      "muy_baja",
      "Miall 2018; Costa 2017; Jones 2026 (ensayo); Fortis 2026",
      { propuesta: true },
    ),
    /** Si true, además `volumen_semanal_h` de 3 a 6 h o más (apagado: decisión del dueño, 3-dic). */
    nivel_exigir_volumen: p(false, "muy_baja", "Tabla diaria de AND/DC/ACSM 2016 (inferencia)", { propuesta: true }),
    /** A qué hora cae cada comida (costumbre española; no es evidencia). */
    horario_comidas: p<Record<ComidaDelDia, string>>(
      { desayuno: "08:00", media_manana: "11:00", comida: "14:00", merienda: "17:30", cena: "21:00" },
      "ausente",
      "Costumbre española (PROPUESTA)",
      { propuesta: true },
    ),
    /** Qué parte del día va en cada comida (suman 100). */
    reparto_pct: p<Record<ComidaDelDia, number>>({ desayuno: 20, media_manana: 10, comida: 30, merienda: 15, cena: 25 }, "ausente", "PROPUESTA", { propuesta: true }),
    tope_comida_g: p(250, "muy_baja", "El tope por comida de pc-reglas-1.3 (g_por_comida, 60–250)", { rango_editable: { min: 150, max: 300 } }),
    tope_tentempie_g: p(100, "muy_baja", "PROPUESTA", { propuesta: true, rango_editable: { min: 50, max: 150 } }),
    /** Con salida antes de esta hora, la cena del D-1 se adelanta `adelantar_cena_min`. */
    adelantar_cena_si_antes_de: p("08:00", "ausente", "PROPUESTA (dormir con la cena hecha)", { propuesta: true }),
    adelantar_cena_min: p(60, "ausente", "PROPUESTA (dormir con la cena hecha)", { propuesta: true, rango_editable: { min: 0, max: 120 } }),
    /** `toda_la_carga` (decisión del dueño, 3-dic): poca fibra para todos, sin cifra de gramos ni FODMAP. */
    poca_fibra: p<"toda_la_carga" | "d1_y_desayuno" | "solo_con_molestias" | "no">("toda_la_carga", "baja", "Thomas 2016 (ACSM); Burke 2019 (IAAF); Jones 2026; Fortis 2026; Rehrer 1992"),
    /** Raciones de ejemplo de R3 y R4: hidratos disponibles de USDA FoodData Central (dominio público). Manda la etiqueta. */
    raciones: p<RacionDeHidratos[]>(RACIONES.alimentos as RacionDeHidratos[], "muy_baja", "USDA FoodData Central (dominio público); raciones nuestras; manda la etiqueta", { propuesta: true }),
    plantillas: p<PlantillasDeRaciones>(PLANTILLAS_DE_LA_CARGA as PlantillasDeRaciones, "ausente", "carga-de-hidratos-decisiones §6.2 (PROPUESTA)", { propuesta: true }),
  },
  /* R4 · EL DESAYUNO DEL DÍA D (pc-reglas-1.4, decisiones §3.2 y §5.3). Retirado en 1.4: `g` (lo sustituye `g_por_margen`). */
  R4: {
    /** Con una duración de esta o menos: sin cifra («lo de siempre, ligero»). */
    umbral_min: p(60, "moderada", "AND/DC/ACSM 2016 tabla 1 (> 60 min)", { rango_editable: { min: 45, max: 90 } }),
    banda_gkg: p<Rango>({ min: 1, max: 4 }, "moderada", "AND/DC/ACSM 2016; DGE 2020"),
    horas: p<Rango>({ min: 1, max: 4 }, "moderada", "AND/DC/ACSM 2016 (1–4 h antes)"),
    margen_ideal_h: p(3, "baja", "DGE 2020 (2–3 h); la posición de la ISSN para mujeres (3–4 h)", { rango_editable: { min: 2, max: 4 } }),
    /** Decisión del dueño (3-dic): nunca antes de las 04:00. */
    hora_minima_desayuno: p("04:00", "ausente", "PROPUESTA de practicidad (decisión del dueño, 3-dic)", { propuesta: true }),
    duracion_desayuno_min: p(30, "ausente", "PROPUESTA (la ventana que se pinta)", { propuesta: true, rango_editable: { min: 15, max: 45 } }),
    /** Sin peso: los gramos según el margen hasta la salida (la mitad baja o alta, según el nivel de R3). */
    g_por_margen: p<Record<TramoDelDesayuno, Rango>>(
      { desde_3h: { min: 100, max: 150 }, de_2_a_3h: { min: 75, max: 120 }, de_1_a_2h: { min: 40, max: 75 }, menos_de_1h: { min: 30, max: 60 } },
      "muy_baja",
      "1–4 g/kg en gramos para 50–75 kg; Sherman 1991; la ISSN (unos 50 g 30–60 min antes)",
      { propuesta: true, rango_editable: { min: 20, max: 250 } },
    ),
    /** Solo en SU dispositivo: el g/kg de cada tramo (el techo, «1 g/kg por hora», es lectura de práctica). */
    gkg_por_margen: p<Record<TramoDelDesayuno, Rango>>(
      { desde_3h: { min: 2, max: 3 }, de_2_a_3h: { min: 1.5, max: 2 }, de_1_a_2h: { min: 1, max: 1 }, menos_de_1h: { min: 0.5, max: 1 } },
      "muy_baja",
      "AND/DC/ACSM 2016 (1–4 g/kg); el techo por tramo es lectura de práctica (PROPUESTA)",
      { propuesta: true, rango_editable: { min: 0.5, max: 4 } },
    ),
    tope_de_1_a_2h_g: p(75, "muy_baja", "PROPUESTA", { propuesta: true, rango_editable: { min: 30, max: 100 } }),
    tope_menos_de_1h_g: p(60, "muy_baja", "La ISSN: unos 50 g 30–60 min antes (PROPUESTA)", { propuesta: true, rango_editable: { min: 30, max: 100 } }),
    liquido_si_margen_menor_h: p(2, "baja", "Sherman 1991; AND/DC/ACSM 2016", { rango_editable: { min: 1, max: 3 } }),
    opcion_liquida: p(true, "baja", "AND/DC/ACSM 2016; Burke 2007"),
    min_sin_comer_antes_de_nadar: p(30, "baja", "Rehrer 1992"),
  },
  R5: {
    recorte_volumen_pct: p(50, "alta", "Bosquet 2007; Wang 2023", { rango_editable: { min: 41, max: 60 } }),
    recorte_volumen_rango_pct: p<Rango>({ min: 41, max: 60 }, "alta", "Bosquet 2007; Wang 2023"),
    recorte_frecuencia_max_pct: p(20, "moderada", "Mujika 2003", { rango_editable: { min: 0, max: 20 } }),
    dias: p<Record<DistanciaDelMotor, Rango>>(
      {
        "5k": { min: 5, max: 10 },
        "10k": { min: 5, max: 10 },
        sprint: { min: 5, max: 10 },
        olympic: { min: 5, max: 10 },
        half_marathon: { min: 7, max: 10 },
        "70.3": { min: 10, max: 14 },
        marathon: { min: 14, max: 21 },
        ironman: { min: 14, max: 21 },
      },
      "ausente",
      "extrapolado de Bosquet 2007, Wang 2023 y Smyth 2021: no hay estudio por distancia",
      { propuesta: true, extrapolado: true, rango_editable: { min: 3, max: 28 } },
    ),
  },
  R6: {
    /** El brief pide el percentil 90 del WBGT a la hora de salida; sin histórico con licencia, la máxima típica del mes. */
    aire_max_tipico_umbral_c: p(25, "muy_baja", "sustituye al percentil 90 de WBGT (brief R6/R10), que aún no se calcula", { propuesta: true }),
    wbgt_umbral_c: p(20, "baja", "arranque de penalización en Mantzios 2022 y Ely 2007", { propuesta: true }),
    dias_min: p(7, "alta", "Racinais 2015"),
    dias_ideal: p(14, "alta", "Racinais 2015"),
    min_sesion: p<Rango>({ min: 60, max: 90 }, "moderada", "Racinais 2015, tabla 1", { rango_editable: { min: 30, max: 120 } }),
    inicio_dias_antes: p(21, "muy_baja", "14 días acabando una semana antes, dentro de la retención de 2–4 semanas", { propuesta: true }),
  },
  R7: {
    k_riegel: p(1.06, "moderada", "Vickers 2016", { rango_editable: { min: 1.04, max: 1.1 } }),
    k_riegel_lento: p(1.08, "moderada", "Vickers 2016", { rango_editable: { min: 1.04, max: 1.12 } }),
    margen_maraton_min: p(10, "moderada", "Vickers 2016: ≥10 min demasiado rápido en la mitad"),
    error_maraton_min: p(15, "moderada", "Vickers 2016 (ECM 228)"),
    /**
     * UN plan cerrado en su objetivo (decisión del dueño, 1-dic): la meta es el objetivo ± esto
     * (s); sin objetivo, el centro del rango de su marca ± esto. Sustituye al ±2 % del brief.
     */
    banda_objetivo_s: p(60, "ausente", "decisión del dueño (1-dic): la llegada es su objetivo ± 1 min", { propuesta: true, rango_editable: { min: 0, max: 600 } }),
    calor_wbgt_optimo_max_c: p(15, "moderada", "Mantzios 2022"),
    calor_pct_por_c: p<Rango>({ min: 0.3, max: 0.4 }, "moderada", "Mantzios 2022 (élite)"),
  },
  R8: {
    frenazo_segunda_mitad_pct: p<Rango>({ min: 11.7, max: 15.6 }, "alta", "Deaner 2015 (observacional)"),
    /** Los pasos de la tabla (`estrategia-de-ritmo.ts`): cada tantos km, más la media y la meta. */
    pasos_cada_km: p(5, "ausente", "propuesta del juicio de calidad del 29-nov (tabla de pasos)", { propuesta: true, rango_editable: { min: 1, max: 10 } }),
    /** Plan B: en qué km se mira si se salió rápido (el paso de la tabla en ese km). */
    plan_b_control_km: p(10, "ausente", "propuesta del juicio de calidad del 29-nov (plan B)", { propuesta: true, rango_editable: { min: 3, max: 25 } }),
    /** Plan B: una caída del ritmo de más de tantos s/km desde `plan_b_muro_desde_km` es «el muro». */
    plan_b_caida_s_km: p(10, "ausente", "propuesta del juicio de calidad del 29-nov (plan B)", { propuesta: true, rango_editable: { min: 5, max: 30 } }),
    plan_b_muro_desde_km: p(30, "ausente", "propuesta del juicio de calidad del 29-nov (plan B, maratón)", { propuesta: true, rango_editable: { min: 15, max: 40 } }),
    /**
     * pc-reglas-1.5: AVISO si su sesión más larga (el tope de su respuesta) no llega a este %
     * del tiempo previsto. En maratón, una tirada más larga de menos de 25 km (~59 % de la
     * distancia) va con +13 min en meta (Fokkema 2020); en media, más de 21 km va con menos
     * frenazo; una tirada larga corta va con «el muro» (Buman 2008). Observacional: solo
     * avisa, no mueve el plan de ritmo. Del km al minuto, extrapolado.
     */
    tirada_larga_min_pct: p(
      60,
      "baja",
      "Fokkema 2020 (PMID 32421886, DOI 10.1111/sms.13725); Buman 2008 (DOI 10.1016/j.psychsport.2007.03.003) y 2009 (DOI 10.1016/j.psychsport.2009.04.004); Doherty 2020 (PMID 31704026, DOI 10.1016/j.jsams.2019.09.013); docs/investigacion/entrenar-el-intestino-y-tirada-larga.md §3",
      { propuesta: true, extrapolado: true, rango_editable: { min: 30, max: 100 } },
    ),
  },
  R9: {
    /** SIN valor por defecto: lo fija el entrenador (brief R9, PROPUESTA de no rellenarlo). */
    pct_ftp: p<Partial<Record<"sprint" | "olympic" | "70.3" | "ironman", Rango>>>({}, "muy_baja", "opiniones de entrenador que no coinciden (BBS, TrainingPeaks, Friel)", {
      rango_editable: { min: 50, max: 100 },
    }),
    iv_max: p(1.05, "muy_baja", "TrainingPeaks", { rango_editable: { min: 1, max: 1.15 } }),
    primer_km_mas_lento_pct: p(5, "baja", "Hausswirth 2010", { rango_editable: { min: 0, max: 10 } }),
  },
  R10: {
    /**
     * También el umbral ÚNICO de cuándo se usa la previsión al generar, informe y guía (D8; `usaPrevision`,
     * motor/preparar.ts). 15 desde el 3-dic-2026 (el dueño: «a 10 días ya debería traer la previsión»; antes 7, Zhang 2019):
     * lo que cubre ENTERO Open-Meteo por horas (16 días contando hoy: una carrera a D-15 cabe con su ventana).
     * Que la previsión AJUSTE el ritmo sigue siendo `dias_ajuste_ritmo` (7): lejos se enseña, no mueve cifras.
     */
    horizonte_prevision_dias: p(15, "moderada", "Open-Meteo, 16 días por horas (decisión del dueño, 3-dic-2026; antes 7, Zhang 2019)"),
    /** El brief propone 3; el dueño decidió una sola regeneración a D-7 y el ajuste con ESA previsión. */
    dias_ajuste_ritmo: p(7, "muy_baja", "decisión del dueño (el brief propone 3)", { propuesta: true }),
    /**
     * LA PREVISIÓN DE D-2 (`prevision/resumen.ts`), SOLO ella: un cambio del tiempo previsto
     * de menos de esto (s) en los DOS extremos del rango no cuenta como consejo que cambia
     * (se envía con un toque); desde aquí, «Aprobar y enviar». La D-7 no lo usa (su regla de
     * material es `cambioMaterial`, motor/ciclo.ts). No mueve ninguna cifra del informe.
     */
    d2_ritmo_minimo_s: p(120, "ausente", "decisión del dueño (1-dic): menos de 2 min en los dos extremos no cambia el consejo", { propuesta: true, rango_editable: { min: 0, max: 600 } }),
    /**
     * LA PREVISIÓN DE D-2, el ritmo de cada TRAMO (`plan-de-ritmo.ts`): el viento nuevo mueve
     * el ritmo de los tramos aunque la meta (su objetivo) no se mueva. Si ningún tramo cambia
     * su ritmo en esto o más (s/km), sigue siendo un toque; si alguno sí, «Aprobar y enviar».
     */
    d2_ritmo_tramo_minimo_s_km: p(5, "ausente", "propuesta (1-dic): menos de ~5 s/km no se distingue en el reloj de un popular", { propuesta: true, rango_editable: { min: 0, max: 30 } }),
  },
  R11: {
    mg_max_toma: p(200, "alta", "EFSA 2015", { rango_editable: { min: 0, max: 200 } }),
    minutos_antes: p(60, "moderada", "IOC 2018; ISSN 2021", { rango_editable: { min: 30, max: 90 } }),
    edad_min: p(18, "alta", "EFSA 2015"),
  },
  R12: {
    texto: p("Esto conviene hablarlo con un profesional sanitario.", "alta", "IOC REDs 2023"),
  },
  /*
   * R13 · DESPUÉS DE META (A7, 3-dic; docs/investigacion/despues-de-meta-evidencia.md; legal:
   * VALIDACION-BIBLIOTECAS §9, CB12). Solo la primera hora tras SU meta: una línea general (la
   * pinta `informe.ts`) y dos ideas de hidratos y bebida, SIN cantidades. Nada por kilo (el peso
   * no llega aquí), nada de proteína ni de cuánto beber. A un menor, nada.
   */
  R13: {
    ventana_min: p(60, "baja", "Ivy 1988 (PMID 3132449); Jentjens 2003 (PMID 12617691): la fase rápida dura 30–60 min y solo importa con poco margen", { rango_editable: { min: 30, max: 120 } }),
    horas_recarga_rapida: p(8, "moderada", "Thomas 2016 (AND/DC/ACSM, PMID 26920240); Burke 2004 (PMID 14971430); Burke 2017 (PMID 27789774): con menos de 8 h hasta la siguiente sesión, empezar cuanto antes; si no, comidas normales", {
      rango_editable: { min: 4, max: 12 },
    }),
    ideas: p(2, "ausente", "VALIDACION-BIBLIOTECAS §9: «dos ideas de la biblioteca» (PROPUESTA)", { propuesta: true, rango_editable: { min: 0, max: 2 } }),
    /** Las ideas: claves de `R3.raciones` (si falta una, la de la biblioteca del sistema). Solo se dice el alimento. */
    plantillas: p<string[][]>(IDEAS_DESPUES_DE_META, "ausente", "despues-de-meta-evidencia §3 (PROPUESTA; alimentos de USDA FoodData Central)", { propuesta: true }),
  },
  H1: {
    duracion_min_min: p(60, "moderada", "Holland 2017 (brief de hidratación §10.a)"),
    wbgt_moderada_c: p(18, "muy_baja", "brief de hidratación §10 (bandas, sin cifra)", { propuesta: true }),
    wbgt_alta_c: p(23, "muy_baja", "brief de hidratación §10 (bandas, sin cifra)", { propuesta: true }),
    aire_max_moderada_c: p(20, "muy_baja", "sin WBGT: la máxima típica del aire", { propuesta: true }),
    aire_max_alta_c: p(27, "muy_baja", "sin WBGT: la máxima típica del aire", { propuesta: true }),
  },
  H2: {
    duracion_cuadrante_min: p(240, "baja", "brief de hidratación §10.e.10 (solo en sesión larga)", { propuesta: true }),
  },
  /** Cruzar los avituallamientos con lo que toca tomar (brief de hidratación §10.e.9: logística, no fisiología). */
  AV: {
    hueco_largo_min: p(45, "muy_baja", "señalar tramos largos sin puesto (brief de hidratación §10.e.9)", { propuesta: true, rango_editable: { min: 20, max: 90 } }),
  },
  /**
   * El reparto de la banda de R1 en TOMAS con los productos de la persona
   * (`tomas.ts`, docs/specs/preparar-carrera/NUTRICION-TOMAS.md §3.2). El
   * intervalo MÁXIMO entre tomas no está aquí: es `AV.hueco_largo_min` (un
   * concepto, un sitio). Sin estudio que fije los intervalos: propuestas
   * hasta el brief (la traza lo dice y el entrenador lo ve en la revisión).
   */
  TM: {
    primera_toma_min: p(20, "ausente", "propuesta del diseño del 29-nov («empezar pronto»), sin estudio: pendiente del brief", {
      propuesta: true,
      rango_editable: { min: 10, max: 45 },
    }),
    /**
     * La primera toma puede ir más tarde, hasta aquí, si así caen más tomas junto al agua sin perder
     * gramos (`tomas.ts`; 6-dic, Media de Sevilla: arrancando a los 20 min las cuatro quedaban lejos del agua).
     */
    primera_toma_max_min: p(45, "ausente", "cuadrar la primera toma con el primer puesto; sin estudio", { propuesta: true, rango_editable: { min: 20, max: 60 } }),
    intervalo_min_min: p(15, "ausente", "propuesta del diseño del 29-nov, sin estudio: pendiente del brief", { propuesta: true, rango_editable: { min: 10, max: 30 } }),
    ultima_toma_antes_de_meta_min: p(15, "ausente", "propuesta del diseño del 29-nov, sin estudio: pendiente del brief", {
      propuesta: true,
      rango_editable: { min: 0, max: 30 },
    }),
    /** 0 = el mínimo de la banda, 1 = el máximo. */
    punto_de_la_banda: p(0.5, "ausente", "decisión del dueño (29-nov, P9: el medio de la banda)", { propuesta: true, rango_editable: { min: 0, max: 1 } }),
    /** La cafeína de las tomas, desde esta fracción del tiempo TOTAL (6-dic: 0,45; antes 0,5, «en la segunda mitad»). */
    cafeina_desde_fraccion: p(0.45, "baja", "Cox 2002; Talanian & Spriet 2016; COI 2018", { propuesta: true, rango_editable: { min: 0.3, max: 0.9 } }),
    /**
     * Y como tarde, tantos minutos antes de la meta: lo que se toma después ya no llega a su pico en
     * sangre (30–60 min) antes de terminar (6-dic).
     */
    cafeina_ultima_antes_de_meta_min: p(45, "baja", "Guest 2021 ISSN (pico plasmático 30–60 min); Talanian & Spriet 2016; inferencia", { propuesta: true, rango_editable: { min: 30, max: 60 } }),
    /**
     * LA TOMA PREVIA (6-dic): un gel SIN cafeína tantos minutos antes de la salida, con agua que lleve
     * (0 = sin toma previa). Solo en las carreras a pie de `toma_previa_desde_duracion_min` o más.
     */
    toma_previa_min: p(10, "baja", "Moseley 2003; Jeukendrup & Killer 2010", { propuesta: true, rango_editable: { min: 0, max: 15 } }),
    toma_previa_desde_duracion_min: p(90, "ausente", "propuesta", { propuesta: true, rango_editable: { min: 60, max: 150 } }),
    /** Unidades de más de cada producto propio que se usa. */
    reserva_unidades: p(1, "ausente", "decisión del dueño (29-nov, P7: una por producto)", { propuesta: true, rango_editable: { min: 0, max: 2 } }),
    /** Lo que se reparte en la carrera a pie y en la bici (P10: gominolas sí, barritas solo en la bici). La bebida, nunca (P1, H-04): ni aunque se ponga aquí. */
    tipos_en_carrera_a_pie: p<TipoDeProducto[]>(["gel", "gominola"], "ausente", "decisión del dueño (29-nov, P10)", { propuesta: true }),
    tipos_en_bici: p<TipoDeProducto[]>(["gel", "gominola", "barrita"], "ausente", "decisión del dueño (29-nov, P10)", { propuesta: true }),
    /**
     * Juicio de calidad 29-nov: cada toma propia de la carrera a pie se lleva al
     * puesto de AGUA más cercano si cae a como mucho tantos minutos (y el hueco
     * mínimo, el techo de la banda y el hueco largo lo permiten): «justo antes del puesto».
     */
    acercar_al_agua_min: p(15, "ausente", "propuesta del juicio de calidad del 29-nov («el gel justo antes del puesto y un sorbo de agua»)", {
      propuesta: true,
      rango_editable: { min: 0, max: 20 },
    }),
    /** Una toma va «con agua» si cae a esto o menos de un puesto de agua (en km o en minutos). */
    junto_al_agua_km: p(1, "ausente", "decisión del dueño (29-nov: ±1 km o ±5 min)", { propuesta: true, rango_editable: { min: 0, max: 2 } }),
    junto_al_agua_min: p(5, "ausente", "decisión del dueño (29-nov: ±1 km o ±5 min)", { propuesta: true, rango_editable: { min: 0, max: 10 } }),
  },
  /**
   * EL PLAN DE RITMO (`plan-de-ritmo.ts`, docs/specs/preparar-carrera/RITMO-POR-DESNIVEL.md
   * §7, «Ritmo unificado»): el recorrido en tramos por desnivel y por viento, y en cada uno
   * el ritmo que sale de la meta de R7 repartida por el COSTE de correr ese tramo: la
   * pendiente (el polinomio de Minetti 2002) más el aire (Léger y Mercier 1984) con el
   * viento previsto a SU paso. La suma de los tramos es la meta de R7.
   */
  RD: {
    /** C(i) = a·i⁵ + b·i⁴ + c·i³ + d·i² + e·i + f, J·kg⁻¹·m⁻¹, i = pendiente en tanto por uno (subida > 0). */
    coeficientes_coste: p<[number, number, number, number, number, number]>(
      [155.4, -30.4, -43.3, 46.3, 19.5, 3.6],
      "baja",
      "Minetti 2002 (10 corredores de montaña en cinta, de −45 % a +45 %): medido en cinta, aplicado a repartir el ritmo de un popular en carretera",
      { extrapolado: true },
    ),
    /** El polinomio solo vale donde se midió: fuera, el valor del borde. */
    pendiente_tope: p(0.45, "moderada", "Minetti 2002: rango medido de −0,45 a +0,45", { rango_editable: { min: 0.1, max: 0.45 } }),
    /** 1 = el modelo tal cual; 0 = las bajadas no se corren más rápido que el llano. */
    factor_en_bajada: p(1, "ausente", "1 = el modelo de Minetti 2002 sin tocar; el propio estudio avisa de que en bajada su velocidad máxima estimada supera la de las carreras", {
      propuesta: true,
      rango_editable: { min: 0, max: 1 },
    }),
    /** Un tramo es de subida o de bajada si su pendiente media pasa de esto (%); si no, llano. */
    umbral_pendiente_pct: p(1, "ausente", "propuesta del diseño del 29-nov (RITMO-POR-DESNIVEL §3), sin estudio", { propuesta: true, rango_editable: { min: 0.5, max: 5 } }),
    /** Ningún tramo más corto que esto (m): uno más corto se junta con el vecino. */
    tramo_minimo_m: p(1000, "ausente", "propuesta del diseño del 29-nov: un tramo se tiene que poder correr y leer", { propuesta: true, rango_editable: { min: 200, max: 5000 } }),
    /** Media móvil de la altitud antes de medir la pendiente (m): quita el ruido del DEM. */
    suavizado_m: p(400, "ausente", "propuesta del diseño del 29-nov, sin estudio", { propuesta: true, rango_editable: { min: 0, max: 2000 } }),
    /** Como mucho tantos tramos: con más, se juntan los más cortos. */
    tramos_max: p(12, "ausente", "propuesta del diseño del 29-nov: lo que cabe en una tabla del A4", { propuesta: true, rango_editable: { min: 3, max: 20 } }),
    /**
     * El coste del AIRE por metro: k·u·|u| (J·kg⁻¹·m⁻¹), u = su velocidad + la componente de
     * cara del viento (m/s). El término v³ de Léger y Mercier 1984 (de Pugh 1970) pasado a
     * metro con 20,1 J por ml de O₂ = 8,2·10⁻³. Yamashita 2024 (túnel, n = 14) mide ~3 veces menos.
     */
    k_aire: p(0.0082, "baja", "Léger y Mercier 1984, Sports Med 1:270 (término v³ de Pugh 1970) a 20,1 J/ml; Yamashita 2024 da ~0,0024", {
      extrapolado: true,
      rango_editable: { min: 0, max: 0.012 },
    }),
    /**
     * Cuando el aire te EMPUJA (viento a favor más rápido que tú), lo que se cree de ese
     * empuje (1 = todo). Davies 1980 (túnel, n = 3): eficiencia aparente +0,35 de cara y −1,2
     * a favor → 0,35/1,2 ≈ 0,29. Yamashita 2024 lo contradice. Con viento a favor más flojo
     * que tú, el ahorro es el de la cuadrática (ya menor que lo que cuesta ese viento de cara).
     */
    factor_a_favor: p(0.29, "muy_baja", "Davies 1980, J Appl Physiol 48:702 (0,35/1,2); contradicho por Yamashita 2024", { propuesta: true, rango_editable: { min: 0, max: 1 } }),
    /**
     * La previsión da el viento a 10 m; a la altura del cuerpo (~1 m) llega menos: perfil
     * logarítmico con rugosidad z0 = 0,1 m (abierto o afueras) → 0,47; con z0 = 0,25, 0,33.
     */
    factor_altura_viento: p(0.5, "baja", "WMO-No. 8 cap. 5 (perfil logarítmico, rugosidades de Davenport–Wieringa): 0,47 con z0 = 0,1 m; sin estudio en corredores", {
      propuesta: true,
      rango_editable: { min: 0.2, max: 1 },
    }),
  },
  /**
   * EL CALENTAMIENTO DE LA CARRERA (`calentamiento.ts`): las filas CA1–CA5, CT1,
   * CT4 y las condiciones CX1, CX3, CX4 y CT3 de docs/metodologias/calentamiento-
   * precarrera.md §7. Casi todo es PROPUESTA de ese brief (no hay estudio en
   * media, maratón, 70.3 ni Ironman); los minutos, del entrenador.
   */
  CA: {
    filas: p<Record<CodigoDeCalentamiento, FilaDeCalentamiento>>(
      {
        CA1: { suave_min: { min: 10, max: 15 }, esfuerzos: { min: 3, max: 5 }, esfuerzo_s: { min: 20, max: 40 }, fin_min: { min: 10, max: 20 } },
        CA2: { suave_min: { min: 10, max: 15 }, esfuerzos: { min: 2, max: 4 }, esfuerzo_s: { min: 20, max: 30 }, fin_min: { min: 10, max: 15 } },
        CA3: { suave_min: { min: 5, max: 10 }, esfuerzos: { min: 2, max: 3 }, esfuerzo_s: { min: 10, max: 20 }, fin_min: { min: 5, max: 15 } },
        CA4: { suave_min: { min: 5, max: 10 }, esfuerzos: { min: 0, max: 2 }, esfuerzo_s: { min: 10, max: 15 }, fin_min: { min: 5, max: 15 } },
        CA5: { suave_min: { min: 5, max: 10 }, esfuerzos: { min: 0, max: 0 }, esfuerzo_s: { min: 0, max: 0 }, fin_min: { min: 5, max: 15 } },
        CT1: { suave_min: { min: 5, max: 10 }, esfuerzos: { min: 3, max: 4 }, esfuerzo_s: { min: 15, max: 30 }, fin_min: { min: 0, max: 10 } },
        CT4: { suave_min: { min: 5, max: 10 }, esfuerzos: { min: 0, max: 0 }, esfuerzo_s: { min: 0, max: 0 }, fin_min: { min: 0, max: 15 } },
      },
      "ausente",
      "calentamiento-precarrera.md §7 (CA1–CA2: Alves 2023 y González-Mohíno 2018, grado bajo; CT1: Binnie 2012, consenso; CA3–CA5 y CT4: propuesta sin estudio)",
      { propuesta: true, rango_editable: { min: 0, max: 60 } },
    ),
    /** CX1: con calor (la banda ALTA de bebida), los minutos suaves se multiplican por esto. */
    calor_factor: p(0.5, "ausente", "CX1: «reducir la duración ~a la mitad» (a calibrar; el consenso del IOC 2023, Racinais 2023, da la dirección, no la cifra)", { propuesta: true, rango_editable: { min: 0, max: 1 } }),
    /** CX3: frío = la mínima del aire a esto o menos. */
    frio_aire_c: p(8, "ausente", "CX3 (umbral a calibrar; el mismo «frío» que los rasgos de la guía)", { propuesta: true, rango_editable: { min: 0, max: 15 } }),
    /** CT3: agua fría = a esto o menos (el corte del neopreno obligatorio). */
    agua_fria_c: p(15.9, "baja", "CT3: neopreno obligatorio a 15,9 °C o menos; Barwood 2018", { rango_editable: { min: 10, max: 20 } }),
    /** CX3/CX4: con espera larga, reactivar tantos minutos en los 5–10 previos. */
    reactivar_min: p<Rango>({ min: 2, max: 5 }, "baja", "CX3/CX4: Spitz 2014; McGowan 2016 y 2017", { rango_editable: { min: 0, max: 10 } }),
    /**
     * El TROTE suave del calentamiento (Z1–Z2, CA1–CA5), tanto por ciento más lento
     * que su ritmo de MARATÓN equivalente (el de su carrera llevado a 42,195 km con
     * Riegel, `R7.k_riegel`): `troteDelCalentamiento`. Lo usa «mi hotel» para el
     * tiempo trotando hasta la salida.
     */
    trote_pct: p<Rango>(
      { min: 12, max: 25 },
      "muy_baja",
      "inferencia: el ritmo «fácil» de Daniels va ~13–21 % más lento que el de maratón (calculadora VDOT: 5K en 20:00 → maratón 4:32/km, fácil 5:06–5:28/km); el trote del calentamiento, en ese extremo o más suave",
      { propuesta: true, rango_editable: { min: 0, max: 60 } },
    ),
    /**
     * «Mañana» (`manana.ts`, 4-dic): estar en el cajón tantos minutos antes de SU salida (o
     * antes, si los cajones cierran antes). Con el camino a pie ya medido del hotel a la
     * salida, da la hora de salir del hotel. Sin estudio: práctica de las carreras grandes.
     */
    margen_cajon_min: p(20, "ausente", "decisión del dueño (5-dic): 20 min en el cajón antes de tu salida (práctica de las carreras con cajones; sin estudio)", {
      propuesta: true,
      rango_editable: { min: 5, max: 45 },
    }),
  },
};

export type Parametros = typeof PARAMETROS_POR_DEFECTO;

/** Lo que el entrenador puede cambiar: el VALOR de cualquier parámetro (el grado y la fuente se quedan). */
export type ParametrosDelEntrenador = {
  [R in keyof Parametros]?: { [K in keyof Parametros[R]]?: Parametros[R][K] extends Parametro<infer T> ? T : never };
};

/** Los parámetros con los valores del entrenador encima de los de por defecto. */
export function parametrosCon(cambios: ParametrosDelEntrenador | null | undefined): Parametros {
  const fuera = structuredClone(PARAMETROS_POR_DEFECTO) as Parametros;
  if (!cambios) return fuera;
  for (const [regla, valores] of Object.entries(cambios)) {
    const bloque = (fuera as Record<string, Record<string, Parametro<unknown>>>)[regla];
    if (!bloque || !valores) continue;
    for (const [clave, valor] of Object.entries(valores)) {
      if (bloque[clave] && valor !== undefined) bloque[clave] = { ...bloque[clave], valor };
    }
  }
  return fuera;
}

/** La huella de una salida: de qué regla y con qué certeza. */
export interface Traza {
  regla: IdDeRegla;
  grado: Grado;
  propuesta?: boolean;
  extrapolado?: boolean;
}

export const traza = (regla: IdDeRegla, ...ps: Array<Parametro<unknown>>): Traza => {
  // El grado de una salida es el del parámetro MÁS FLOJO que la decide.
  const orden: Grado[] = ["alta", "moderada", "baja", "muy_baja", "ausente"];
  const peor = ps.reduce<Grado>((g, x) => (orden.indexOf(x.grado) > orden.indexOf(g) ? x.grado : g), "alta");
  const t: Traza = { regla, grado: ps.length > 0 ? peor : "moderada" };
  if (ps.some((x) => x.propuesta)) t.propuesta = true;
  if (ps.some((x) => x.extrapolado)) t.extrapolado = true;
  return t;
};

/* ── La entrada ──────────────────────────────────────────────────────────── */

/**
 * Lo que da un puesto, resuelto (NUTRICION-TOMAS §1.2): el enlace
 * `productos_ref` y el producto del catálogo al que apunta (`null` si la
 * organización no dice cuál o no está en el catálogo). Lo resuelve el servidor.
 */
export interface ProductoDelPuesto {
  ref: ProductoDeLaCarrera;
  producto: ProductoDelPlan | null;
}

export interface PuntoParaLasReglas {
  tramo: "natacion" | "bici" | "carrera" | null;
  km: string;
  da: string[];
  /** Los productos de la carrera de este puesto (los `productos_ref` cuyo `da` está en el puesto). */
  productos?: ProductoDelPuesto[];
}

export interface EntradaDeLasReglas {
  distancia: string | null;
  deporte: string;
  /** AAAA-MM-DD */
  fecha: string | null;
  /** HH:MM (o null) */
  hora_salida: string | null;
  /** Metros de cada tramo, si la organización los da. */
  metros: { natacion: number | null; bici: number | null; carrera: number | null };
  puntos: PuntoParaLasReglas[];
  respuestas: RespuestasDelFormulario;
  clima: ClimaDelInforme | null;
  /** ¿Mayor de edad? `null` = no se sabe (el informe lo condiciona). */
  adulto: boolean | null;
  /** AAAA-MM-DD de hoy (la fecha la pone quien llama: aquí no hay reloj). */
  hoy: string;
  parametros?: ParametrosDelEntrenador | null;
  /** Lo que eligió la persona (`respuestas.productos`), ya resuelto contra el catálogo y en su orden (NUTRICION-TOMAS §1.3). */
  productos?: ProductoDelPlan[];
  /** Las oleadas oficiales (`logistica.cajones.oleadas`): con ellas, la salida es la de SU oleada (`salidaDelAtleta`, plan.ts). */
  oleadas?: Oleada[];
  /**
   * La carrera a pie del catálogo (`extra.altimetria.carrera`, `lineaAPie` de plan-de-ritmo.ts):
   * el perfil [km, m] y la línea de una vuelta, para el plan de ritmo por desnivel y viento.
   */
  recorrido_a_pie?: { perfil: Array<[number, number]>; trazado: LatLon[] | null; vueltas: number } | null;
}

/* ── Utilidades puras ────────────────────────────────────────────────────── */

export function distanciaDelMotor(v: string | null | undefined): DistanciaDelMotor | null {
  return typeof v === "string" && (DISTANCIAS_DEL_MOTOR as readonly string[]).includes(v) ? (v as DistanciaDelMotor) : null;
}

/** Días de `desde` a `hasta` (AAAA-MM-DD), en días naturales. */
export function diasEntre(desde: string, hasta: string): number {
  const a = Date.parse(`${desde}T00:00:00Z`);
  const b = Date.parse(`${hasta}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export function sumarDias(fecha: string, dias: number): string {
  const t = Date.parse(`${fecha}T00:00:00Z`) + dias * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Riegel: T₂ = T₁ · (D₂/D₁)^k, en segundos. */
export function riegel(t1_s: number, d1_m: number, d2_m: number, k: number): number {
  return t1_s * Math.pow(d2_m / d1_m, k);
}

/** «HH:MM» menos `horas` → «HH:MM» (el mismo día; si cruza la medianoche, null). */
export function horaMenos(hora: string | null, horas: number): string | null {
  if (!hora || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const [h, m] = hora.split(":").map(Number) as [number, number];
  const min = h * 60 + m - Math.round(horas * 60);
  if (min < 0) return null;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** «HH:MM» más `segundos` → «HH:MM» (el mismo día; pasada la medianoche, null). */
export function horaMas(hora: string | null, segundos: number): string | null {
  if (!hora || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const [h, m] = hora.split(":").map(Number) as [number, number];
  const min = h * 60 + m + Math.round(segundos / 60);
  if (min >= 24 * 60) return null;
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/* ── Duración prevista ───────────────────────────────────────────────────── */

export interface Duracion extends Traza {
  min: number | null;
  origen: "objetivo" | "marca" | "tipica" | null;
}

/** El tiempo previsto: el objetivo de la persona; si no, el de su marca (Riegel); si no, el típico. */
export function duracionPrevista(e: EntradaDeLasReglas, P: Parametros, ritmo: RitmoDeCarrera | null): Duracion {
  const d = distanciaDelMotor(e.distancia);
  if (e.respuestas.tiempo_objetivo_min) return { min: e.respuestas.tiempo_objetivo_min, origen: "objetivo", regla: "R1", grado: "moderada" };
  if (ritmo?.tiempo_s && ritmo.origen !== "objetivo") {
    return { min: Math.round((ritmo.tiempo_s.rapido + ritmo.tiempo_s.lento) / 2 / 60), origen: "marca", ...traza("R7", P.R7.k_riegel) };
  }
  if (d) return { min: P.duracion.tipica_min.valor[d], origen: "tipica", ...traza("R1", P.duracion.tipica_min) };
  return { min: null, origen: null, regla: "R1", grado: "muy_baja" };
}

/* ── R1 · Hidratos por hora ──────────────────────────────────────────────── */

export interface HidratosEnCarrera extends Traza {
  /** nada (< corte_nada) · poco (enjuague o pequeñas cantidades, sin gramos) · gramos. */
  tipo: "nada" | "poco" | "gramos" | "sin_datos";
  g_h: RangoGramosHora | null;
  /** Por qué se recortó la banda, si se recortó. */
  recortado_por: "intestino" | "carrera_a_pie" | "tolerancia" | null;
  /** Por encima de la una fuente: glucosa + fructosa. */
  dos_fuentes: boolean;
  ratio_fructosa_glucosa: string | null;
  /** En triatlón: la banda en la bici y en la carrera a pie. */
  por_tramo: { bici: RangoGramosHora | null; carrera: RangoGramosHora | null } | null;
  intestino_entrenado: boolean;
  /**
   * Prueba larga: la banda salió de lo que YA toma en entrenos (`R1.banda_larga_por_entreno`,
   * decisión del dueño 29-nov); null = sin respuesta o prueba no larga. Las versiones de antes no lo traen.
   */
  segun_entreno?: TramoDeEntreno | null;
  /**
   * pc-reglas-1.5: la banda se cortó a lo que YA toma + `R1.escalon_sobre_lo_tolerado_gh`.
   * `tolerado_gh` (su respuesta), `techo_gh` (lo más que toma ese día) y `sin_recortar_gh`
   * (a dónde llegaría la banda si lo entrena: R2 dice en cuántas semanas). null = sin recorte
   * (no contestó, o lo que tolera ya llega); las versiones de antes no lo traen.
   */
  segun_lo_tolerado?: { tolerado_gh: number; techo_gh: number; sin_recortar_gh: number } | null;
}

export type TramoDeEntreno = "nunca" | "hasta_30" | "30_a_60" | "mas_de_60";

/** Recorta una banda a un techo sin dejarla en un solo número (lo que no cabe baja a la banda media). */
function recortar(b: Rango, techo: number, media: Rango): Rango {
  if (techo >= b.max) return b;
  if (techo > b.min) return { min: b.min, max: techo };
  return { min: Math.min(media.min, techo), max: techo };
}

export function hidratosEnCarrera(T: number | null, e: EntradaDeLasReglas, P: Parametros): HidratosEnCarrera {
  const R = P.R1;
  const d = distanciaDelMotor(e.distancia);
  const tri = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const intestino_entrenado = e.respuestas.hidratos_entreno_g_h === "mas_de_60";
  const base = { recortado_por: null, dos_fuentes: false, ratio_fructosa_glucosa: null, por_tramo: null, intestino_entrenado, segun_entreno: null, segun_lo_tolerado: null } as const;
  if (T === null) return { tipo: "sin_datos", g_h: null, ...base, ...traza("R1", R.corte_nada_min) };
  if (T < R.corte_nada_min.valor) return { tipo: "nada", g_h: null, ...base, ...traza("R1", R.corte_nada_min) };
  if (T < R.corte_poco_min.valor) return { tipo: "poco", g_h: null, ...base, ...traza("R1", R.corte_poco_min) };

  const larga = T > R.corte_ultra_min.valor;
  // Decisión del dueño (29-nov): en la larga, la banda va según lo que ya entrena (si lo dijo).
  const entreno = e.respuestas.hidratos_entreno_g_h ?? null;
  const segun_entreno: TramoDeEntreno | null = larga && entreno && R.banda_larga_por_entreno.valor[entreno] ? entreno : null;
  let banda: Rango = segun_entreno ? { ...R.banda_larga_por_entreno.valor[segun_entreno] } : larga ? { ...R.banda_larga_gh.valor } : { ...R.banda_media_gh.valor };
  const usados: Array<Parametro<unknown>> = [segun_entreno ? R.banda_larga_por_entreno : larga ? R.banda_larga_gh : R.banda_media_gh];
  let recortado_por: HidratosEnCarrera["recortado_por"] = null;
  banda = recortar(banda, R.techo_absoluto_gh.valor, R.banda_media_gh.valor);
  if (!intestino_entrenado && banda.max > R.techo_sin_intestino_gh.valor) {
    banda = recortar(banda, R.techo_sin_intestino_gh.valor, R.banda_media_gh.valor);
    recortado_por = "intestino";
    usados.push(R.techo_sin_intestino_gh);
  }
  let por_tramo: HidratosEnCarrera["por_tramo"] = null;
  if (tri) {
    const carrera = recortar(banda, R.carrera_a_pie_tope_inicial_gh.valor, R.banda_media_gh.valor);
    por_tramo = { bici: banda, carrera };
    if (carrera.max < banda.max) usados.push(R.carrera_a_pie_tope_inicial_gh);
  } else if (segun_entreno !== "mas_de_60" && banda.max > R.carrera_a_pie_tope_inicial_gh.valor) {
    // El tope inicial de la carrera a pie es para quien no ha entrenado más de 60 g/h (si es su costumbre, 60–90).
    banda = recortar(banda, R.carrera_a_pie_tope_inicial_gh.valor, R.banda_media_gh.valor);
    recortado_por = recortado_por ?? "carrera_a_pie";
    usados.push(R.carrera_a_pie_tope_inicial_gh);
  }
  // pc-reglas-1.5: como mucho lo que YA toma + un escalón (sin respuesta, como antes). Va la
  // última: lo que queda por encima es a dónde llegaría si lo entrena (R2 dice cuántas semanas).
  let segun_lo_tolerado: HidratosEnCarrera["segun_lo_tolerado"] = null;
  const tolerado = toleraHasta(e.respuestas, P);
  if (tolerado !== null) {
    const escalon = R.escalon_sobre_lo_tolerado_gh.valor;
    const techo = Math.min(R.techo_absoluto_gh.valor, Math.max(tolerado + escalon, R.techo_minimo_sin_practica_gh.valor));
    const sin_recortar = Math.max(banda.max, por_tramo?.bici?.max ?? 0);
    if (techo < sin_recortar) {
      const cortar = (b: Rango): Rango => (b.max <= techo ? b : techo > b.min ? { min: b.min, max: techo } : { min: Math.max(0, techo - escalon), max: techo });
      banda = cortar(banda);
      if (por_tramo) por_tramo = { bici: por_tramo.bici ? cortar(por_tramo.bici) : null, carrera: por_tramo.carrera ? cortar(por_tramo.carrera) : null };
      recortado_por = "tolerancia";
      usados.push(R.escalon_sobre_lo_tolerado_gh, R.techo_minimo_sin_practica_gh, P.R2.tolerado_por_entreno_gh);
      segun_lo_tolerado = { tolerado_gh: tolerado, techo_gh: techo, sin_recortar_gh: sin_recortar };
    }
  }
  const maximo = Math.max(banda.max, por_tramo?.bici?.max ?? 0);
  const dos_fuentes = maximo > R.techo_una_fuente_gh.valor;
  return {
    tipo: "gramos",
    g_h: banda,
    recortado_por,
    dos_fuentes,
    ratio_fructosa_glucosa: dos_fuentes ? R.ratio_fructosa_glucosa.valor : null,
    por_tramo,
    intestino_entrenado,
    segun_entreno,
    segun_lo_tolerado,
    ...traza("R1", ...usados),
  };
}

/* ── R2 · Entrenar el intestino ──────────────────────────────────────────── */

export interface EntrenarElIntestino extends Traza {
  aplica: boolean;
  /** Día respecto a la carrera en que empieza (negativo: D-28). */
  desde_dia: number | null;
  /** Ya pasó ese día cuando se hizo el informe: empezar cuanto antes. */
  tarde: boolean;
  dias_min: number;
  /** Lo que ya toma (su tramo), y si la banda pide más. */
  tolera_hasta_gh: number | null;
  subir_hasta_gh: number | null;
  /**
   * pc-reglas-1.5, con el recorte de R1 por lo que tolera (`h.segun_lo_tolerado`): a dónde
   * llegaría la banda si lo entrena y en cuántas semanas (`R2.subida_por_semana_gh`, nunca menos
   * de `dias_min_intestino`). `da_tiempo`: caben antes de la última semana (`R2.dias_sin_estrenar`);
   * sin fecha, sí. Sin tiempo, `llegar_a_gh` y `semanas_para_llegar` van a null: no se sube.
   * Las versiones de antes no lo traen.
   */
  llegar_a_gh?: number | null;
  semanas_para_llegar?: number | null;
  da_tiempo?: boolean | null;
}

/**
 * Lo que ya tolera según su respuesta (o null si no la dio): `R2.tolerado_por_entreno_gh`
 * (era la constante `TOLERA`, mismos valores). Sin `P`, los de por defecto.
 */
export function toleraHasta(r: RespuestasDelFormulario, P: Parametros = PARAMETROS_POR_DEFECTO): number | null {
  const t = r.hidratos_entreno_g_h ? P.R2.tolerado_por_entreno_gh.valor[r.hidratos_entreno_g_h] : undefined;
  return typeof t === "number" ? t : null;
}

export function entrenarElIntestino(h: HidratosEnCarrera, r: RespuestasDelFormulario, P: Parametros, faltanDias: number | null): EntrenarElIntestino {
  const tr = traza("R2", P.R2.dias_min_intestino, P.R2.antelacion_aviso_dias);
  const tolera = toleraHasta(r, P);
  const sinSubida = { llegar_a_gh: null, semanas_para_llegar: null, da_tiempo: null };
  if (h.tipo !== "gramos" || !h.g_h)
    return { aplica: false, desde_dia: null, tarde: false, dias_min: P.R2.dias_min_intestino.valor, tolera_hasta_gh: tolera, subir_hasta_gh: null, ...sinSubida, ...tr };
  // Lo que practica es lo que tomará ese día (con el recorte de R1, su techo).
  const objetivo = Math.max(h.g_h.max, h.por_tramo?.bici?.max ?? 0);
  const desde = -P.R2.antelacion_aviso_dias.valor;
  const base = {
    aplica: true,
    desde_dia: desde,
    tarde: faltanDias !== null && faltanDias < -desde,
    dias_min: P.R2.dias_min_intestino.valor,
    tolera_hasta_gh: tolera,
    subir_hasta_gh: tolera === null || tolera < objetivo ? objetivo : null,
  };
  const t = h.segun_lo_tolerado;
  if (!t || t.sin_recortar_gh <= t.techo_gh) return { ...base, ...sinSubida, ...tr };
  // Subir más que el techo de ese día: una semana por cada `subida_por_semana_gh`, nunca menos
  // de los días mínimos de práctica, y antes de la última semana (nada nuevo).
  const porSemana = Math.max(1, P.R2.subida_por_semana_gh.valor);
  const semanas = Math.max(Math.ceil((t.sin_recortar_gh - t.techo_gh) / porSemana), Math.ceil(P.R2.dias_min_intestino.valor / 7));
  const da_tiempo = faltanDias === null || faltanDias - P.R2.dias_sin_estrenar.valor >= semanas * 7;
  return {
    ...base,
    llegar_a_gh: da_tiempo ? t.sin_recortar_gh : null,
    semanas_para_llegar: da_tiempo ? semanas : null,
    da_tiempo,
    ...traza("R2", P.R2.dias_min_intestino, P.R2.antelacion_aviso_dias, P.R2.subida_por_semana_gh, P.R2.dias_sin_estrenar),
  };
}

/* ── R3 y R4 · La carga y el desayuno del día D ─────────────────────────────
 * Viven en `carga-de-hidratos.ts` (pc-reglas-1.4): el algoritmo comida a comida,
 * las raciones de ejemplo y la cuenta con SU peso en su dispositivo. Aquí, sus
 * parámetros (`PARAMETROS_POR_DEFECTO.R3` y `.R4`).
 */

/* ── R5 · Afinamiento ────────────────────────────────────────────────────── */

export interface Afinamiento extends Traza {
  aplica: boolean;
  dias: Rango | null;
  recorte_volumen_pct: number;
  recorte_volumen_rango_pct: Rango;
  recorte_frecuencia_max_pct: number;
  /** Faltan menos días que el afinamiento más corto: ya está dentro. */
  ya_dentro: boolean;
}

export function afinamiento(e: EntradaDeLasReglas, P: Parametros): Afinamiento {
  const R = P.R5;
  const d = distanciaDelMotor(e.distancia);
  const dias = d ? R.dias.valor[d] : null;
  const faltan = e.fecha ? diasEntre(e.hoy, e.fecha) : null;
  return {
    aplica: dias !== null,
    dias,
    recorte_volumen_pct: R.recorte_volumen_pct.valor,
    recorte_volumen_rango_pct: R.recorte_volumen_rango_pct.valor,
    recorte_frecuencia_max_pct: R.recorte_frecuencia_max_pct.valor,
    ya_dentro: dias !== null && faltan !== null && faltan < dias.min,
    ...traza("R5", R.recorte_volumen_pct, R.recorte_frecuencia_max_pct, R.dias),
  };
}

/* ── R6 · Aclimatación al calor (desde la climatología, solo si pide antelación) ── */

export interface AclimatacionAlCalor extends Traza {
  aplica: boolean;
  motivo: "calor_tipico" | "calor_previsto_tarde" | "fresco" | "sin_clima" | "sin_margen";
  dias: { min: number; ideal: number };
  desde_dia: number | null;
  hasta_dia: number | null;
  /** Ya pasó el primer día cuando se hizo el informe: empezar cuanto antes. */
  tarde: boolean;
  min_sesion: Rango;
}

export function aclimatacionAlCalor(e: EntradaDeLasReglas, P: Parametros): AclimatacionAlCalor {
  const R = P.R6;
  const faltan = e.fecha ? diasEntre(e.hoy, e.fecha) : null;
  const base = { dias: { min: R.dias_min.valor, ideal: R.dias_ideal.valor }, min_sesion: R.min_sesion.valor, tarde: false };
  const c = e.clima;
  if (!c) return { aplica: false, motivo: "sin_clima", desde_dia: null, hasta_dia: null, ...base, ...traza("R6", R.aire_max_tipico_umbral_c) };
  if (c.origen === "prevision") {
    // Con la previsión ya no hay antelación: solo un aviso si viene calor (la mayor parte se gana la primera semana).
    const caluroso = c.wbgt_c !== null && c.wbgt_c >= R.wbgt_umbral_c.valor;
    return {
      aplica: caluroso,
      motivo: caluroso ? "calor_previsto_tarde" : "fresco",
      desde_dia: null,
      hasta_dia: null,
      ...base,
      ...traza("R6", R.wbgt_umbral_c, R.dias_min),
    };
  }
  const caluroso = c.aire_max_c !== null && c.aire_max_c >= R.aire_max_tipico_umbral_c.valor;
  if (!caluroso) return { aplica: false, motivo: c.aire_max_c === null ? "sin_clima" : "fresco", desde_dia: null, hasta_dia: null, ...base, ...traza("R6", R.aire_max_tipico_umbral_c) };
  if (faltan !== null && faltan < R.dias_min.valor) {
    return { aplica: false, motivo: "sin_margen", desde_dia: null, hasta_dia: null, ...base, ...traza("R6", R.aire_max_tipico_umbral_c, R.dias_min) };
  }
  const desde = -R.inicio_dias_antes.valor;
  return {
    aplica: true,
    motivo: "calor_tipico",
    desde_dia: desde,
    hasta_dia: desde + R.dias_ideal.valor - 1,
    ...base,
    tarde: faltan !== null && faltan < -desde,
    ...traza("R6", R.aire_max_tipico_umbral_c, R.dias_ideal, R.inicio_dias_antes),
  };
}

/* ── R7 + R8 · Ritmo de la carrera a pie (siempre un rango) ──────────────── */

export interface TramoDeRitmo {
  tramo: "primera_mitad" | "segunda_mitad";
  desde_km: number;
  hasta_km: number;
  /** Segundos por km: el extremo rápido y el lento. */
  s_km: { rapido: number; lento: number };
}

export interface RitmoDeCarrera extends Traza {
  aplica: boolean;
  motivo: "sin_marca_ni_objetivo" | "triatlon" | "sin_distancia" | null;
  origen: "marca" | "objetivo" | null;
  /** LA meta del plan (s): su objetivo, o el centro del rango de su marca (con el calor previsto). Desde pc-reglas-1.3. */
  objetivo_s?: number | null;
  /** La meta ± `R7.banda_objetivo_s` (s): el extremo rápido y el lento. */
  tiempo_s: { rapido: number; lento: number } | null;
  tramos: TramoDeRitmo[];
  /** Maratón: el error típico de cualquier predicción (± min). */
  incertidumbre_min: number | null;
  /** El objetivo es más rápido que el extremo rápido de su marca. */
  objetivo_mas_rapido_que_la_marca: boolean;
  /** El objetivo es más lento que el extremo lento de su marca (el plan va al objetivo, doctrina 29-nov). */
  objetivo_mas_lento_que_la_marca: boolean;
  /** El ajuste por calor de la PREVISIÓN (nunca de la climatología): mueve la meta de la marca; con objetivo solo avisa (pc-reglas-1.3). */
  ajuste_calor: { wbgt_c: number; pct: Rango } | null;
  frenazo_tipico_pct: Rango | null;
}

export function ritmoDeCarrera(e: EntradaDeLasReglas, P: Parametros): RitmoDeCarrera {
  const R = P.R7;
  const d = distanciaDelMotor(e.distancia);
  const vacio = {
    origen: null,
    objetivo_s: null,
    tiempo_s: null,
    tramos: [],
    incertidumbre_min: null,
    objetivo_mas_rapido_que_la_marca: false,
    objetivo_mas_lento_que_la_marca: false,
    ajuste_calor: null,
    frenazo_tipico_pct: null,
  };
  if (d && ES_TRIATLON[d]) return { aplica: false, motivo: "triatlon", ...vacio, ...traza("R7", R.k_riegel) };
  const metros = (d ? METROS_DE_CARRERA[d] : null) ?? e.metros.carrera;
  if (!metros) return { aplica: false, motivo: "sin_distancia", ...vacio, ...traza("R7", R.k_riegel) };

  const marcaDist = e.respuestas.marca_distancia;
  const marcaS = e.respuestas.marca_s;
  const objetivoS = e.respuestas.tiempo_objetivo_min ? e.respuestas.tiempo_objetivo_min * 60 : null;
  const esMaraton = d === "marathon";
  const usados: Array<Parametro<unknown>> = [];
  let tiempo: { rapido: number; lento: number } | null = null;
  let origen: RitmoDeCarrera["origen"] = null;

  // El rango que da la marca (Riegel). Con objetivo, la marca SOLO avisa (doctrina 29-nov).
  let deLaMarca: { rapido: number; lento: number } | null = null;
  const usadosPorLaMarca: Array<Parametro<unknown>> = [];
  if (marcaDist && marcaS) {
    const d1 = METROS_DE_LA_MARCA[marcaDist];
    const rapido = riegel(marcaS, d1, metros, R.k_riegel.valor);
    let lento = riegel(marcaS, d1, metros, R.k_riegel_lento.valor);
    usadosPorLaMarca.push(R.k_riegel, R.k_riegel_lento);
    if (esMaraton) {
      lento = Math.max(lento, rapido + R.margen_maraton_min.valor * 60);
      usadosPorLaMarca.push(R.margen_maraton_min);
    }
    deLaMarca = { rapido, lento: Math.max(lento, rapido) };
  }

  // Doctrina del dueño (29-nov): si hay objetivo, el ritmo y el tiempo final van
  // al OBJETIVO, sea más rápido o más lento que la marca; sin objetivo, a la marca.
  // UN plan (decisión del dueño, 1-dic): la meta es UN tiempo, ± `banda_objetivo_s`.
  // Sin objetivo, el centro del rango de su marca.
  if (objetivoS) {
    tiempo = { rapido: objetivoS, lento: objetivoS };
    origen = "objetivo";
  } else if (deLaMarca) {
    const centro = (deLaMarca.rapido + deLaMarca.lento) / 2;
    tiempo = { rapido: centro, lento: centro };
    origen = "marca";
    usados.push(...usadosPorLaMarca);
  }
  if (!tiempo) return { aplica: false, motivo: "sin_marca_ni_objetivo", ...vacio, ...traza("R7", R.k_riegel) };
  usados.push(R.banda_objetivo_s);

  // Calor: solo con la PREVISIÓN y dentro de los días de ajuste (R10). Mueve la meta que
  // sale de la marca (es una predicción); con objetivo NO (la meta es su objetivo): avisa.
  let ajuste_calor: RitmoDeCarrera["ajuste_calor"] = null;
  const c = e.clima;
  const faltan = e.fecha ? diasEntre(e.hoy, e.fecha) : null;
  if (
    c?.origen === "prevision" &&
    c.wbgt_c !== null &&
    c.wbgt_c > R.calor_wbgt_optimo_max_c.valor &&
    faltan !== null &&
    faltan <= P.R10.dias_ajuste_ritmo.valor
  ) {
    const sobre = c.wbgt_c - R.calor_wbgt_optimo_max_c.valor;
    const pct = { min: Math.round(sobre * R.calor_pct_por_c.valor.min * 10) / 10, max: Math.round(sobre * R.calor_pct_por_c.valor.max * 10) / 10 };
    if (origen === "marca") {
      const medio = 1 + (pct.min + pct.max) / 2 / 100;
      tiempo = { rapido: tiempo.rapido * medio, lento: tiempo.lento * medio };
    }
    if (deLaMarca) deLaMarca = { rapido: deLaMarca.rapido * (1 + pct.min / 100), lento: deLaMarca.lento * (1 + pct.max / 100) };
    ajuste_calor = { wbgt_c: c.wbgt_c, pct };
    usados.push(R.calor_pct_por_c, P.R10.dias_ajuste_ritmo);
  }

  const objetivo_s = Math.round(tiempo.rapido);
  const banda = Math.max(0, Math.round(R.banda_objetivo_s.valor));
  tiempo = { rapido: Math.max(1, objetivo_s - banda), lento: objetivo_s + banda };
  const km = metros / 1000;
  const s_km = { rapido: Math.round(tiempo.rapido / km), lento: Math.round(tiempo.lento / km) };
  const mitad = Math.round((km / 2) * 10) / 10;
  // El umbral de los dos avisos es el mismo: los extremos del rango de la marca
  // (Riegel 1,06–1,08, +10 min en maratón, con el calor previsto si lo hay).
  const objetivo_mas_rapido_que_la_marca = deLaMarca !== null && objetivoS !== null && objetivoS < Math.round(deLaMarca.rapido);
  const objetivo_mas_lento_que_la_marca = deLaMarca !== null && objetivoS !== null && objetivoS > Math.round(deLaMarca.lento);
  return {
    aplica: true,
    motivo: null,
    origen,
    objetivo_s,
    tiempo_s: tiempo,
    tramos: [
      { tramo: "primera_mitad", desde_km: 0, hasta_km: mitad, s_km },
      { tramo: "segunda_mitad", desde_km: mitad, hasta_km: Math.round(km * 10) / 10, s_km },
    ],
    incertidumbre_min: esMaraton ? R.error_maraton_min.valor : null,
    objetivo_mas_rapido_que_la_marca,
    objetivo_mas_lento_que_la_marca,
    ajuste_calor,
    frenazo_tipico_pct: esMaraton ? P.R8.frenazo_segunda_mitad_pct.valor : null,
    ...traza("R7", ...usados),
  };
}

/* ── R8 · La sesión larga contra el tiempo previsto (pc-reglas-1.5) ───────── */

/** El tope de cada respuesta de `sesion_larga_min` (min); «más de 180», sin tope: nunca avisa. */
const TOPE_DE_LA_SESION_LARGA: Record<string, number | null> = { menos_de_60: 60, "60_a_120": 120, "120_a_180": 180, mas_de_180: null };

export interface TiradaLarga extends Traza {
  /** Su sesión más larga se queda corta para el tiempo previsto: el aviso `tirada_larga_corta`. */
  corta: boolean;
  /** El tope de su respuesta (min) y el tiempo previsto (min) con que se comparó. */
  sesion_larga_max_min: number | null;
  duracion_min: number | null;
  umbral_pct: number;
}

/**
 * ¿Se queda corta su sesión más larga? Solo en carrera a pie con ritmo (su objetivo o su
 * marca: es la meta que puede ser ambiciosa) y con la respuesta: el TOPE de su tramo (lo más
 * generoso) por debajo de `R8.tirada_larga_min_pct` del tiempo previsto. Solo avisa: la
 * evidencia es observacional (Fokkema 2020, Buman 2008) y no dice que mover la meta lo arregle.
 */
export function tiradaLarga(e: EntradaDeLasReglas, T: number | null, ritmo: RitmoDeCarrera, P: Parametros): TiradaLarga {
  const R = P.R8.tirada_larga_min_pct;
  const tope = e.respuestas.sesion_larga_min ? (TOPE_DE_LA_SESION_LARGA[e.respuestas.sesion_larga_min] ?? null) : null;
  const corta = ritmo.aplica && T !== null && tope !== null && tope < (R.valor / 100) * T;
  return { corta, sesion_larga_max_min: tope, duracion_min: T, umbral_pct: R.valor, ...traza("R8", R) };
}

/* ── R9 · Triatlón: bici y transición ────────────────────────────────────── */

export interface BiciYTransicion extends Traza {
  aplica: boolean;
  /** La banda de % de FTP que fijó el entrenador, o null (= acordarla con él). */
  pct_ftp: Rango | null;
  iv_max: number | null;
  primer_km_mas_lento_pct: number;
}

export function biciYTransicion(e: EntradaDeLasReglas, P: Parametros): BiciYTransicion {
  const R = P.R9;
  const d = distanciaDelMotor(e.distancia);
  if (!d || !ES_TRIATLON[d]) return { aplica: false, pct_ftp: null, iv_max: null, primer_km_mas_lento_pct: R.primer_km_mas_lento_pct.valor, ...traza("R9", R.primer_km_mas_lento_pct) };
  const pct = R.pct_ftp.valor[d as "sprint" | "olympic" | "70.3" | "ironman"] ?? null;
  return {
    aplica: true,
    pct_ftp: pct,
    iv_max: pct ? R.iv_max.valor : null,
    primer_km_mas_lento_pct: R.primer_km_mas_lento_pct.valor,
    ...traza("R9", R.primer_km_mas_lento_pct, ...(pct ? [R.pct_ftp, R.iv_max] : [])),
  };
}

/* ── R10 · Clima típico y previsión ──────────────────────────────────────── */

export interface ClimaDeLasReglas extends Traza {
  origen: "tipico" | "prevision" | null;
  /** ¿Se puede ajustar el ritmo con este tiempo? Solo con la previsión y a ≤ días de ajuste. */
  ajuste_de_ritmo: boolean;
  /** Días que faltan para que llegue la previsión (D-7), si aún no ha llegado. */
  dias_hasta_la_prevision: number | null;
}

export function climaDeLasReglas(e: EntradaDeLasReglas, P: Parametros): ClimaDeLasReglas {
  const R = P.R10;
  const faltan = e.fecha ? diasEntre(e.hoy, e.fecha) : null;
  const origen = e.clima?.origen ?? null;
  return {
    origen,
    ajuste_de_ritmo: origen === "prevision" && faltan !== null && faltan <= R.dias_ajuste_ritmo.valor,
    dias_hasta_la_prevision: origen === "prevision" || faltan === null ? null : Math.max(0, faltan - R.horizonte_prevision_dias.valor),
    ...traza("R10", R.horizonte_prevision_dias, R.dias_ajuste_ritmo),
  };
}

/* ── R11 · Cafeína ───────────────────────────────────────────────────────── */

/**
 * PROVISIONAL (trabajo B, NUTRICION-TOMAS §1.3): las dos respuestas de cafeína,
 * hasta que entren en `VALORES_DE_RESPUESTA` (modelo.ts, trabajo A). Cuando
 * estén, esta intersección no cambia nada y se puede quitar.
 */
export type RespuestasDeCafeina = { cafeina_quiere?: "si" | "no" | null; cafeina_probada?: "si" | "no" | null };

export type MotivoSinCafeina = "no_quiere" | "no_probada" | "menor" | "sin_respuesta";

export interface Cafeina extends Traza {
  /**
   * Decisión del dueño (29-nov): solo si la QUIERE, ya la PROBÓ en entrenos y
   * no es menor. Si falta una, ni en las tomas, ni en el día D, ni en el calendario.
   */
  aplica: boolean;
  motivo: MotivoSinCafeina | null;
  /**
   * El tope de TODA la carrera (P4: «hasta 200 mg», EFSA): lo de antes de la
   * salida MÁS lo de las tomas. Sin peso no hay 3 mg/kg.
   */
  mg_max_toma: number;
  minutos_antes: number;
  /**
   * P3: la toma de antes de la salida se queda; lo que le queda = el tope
   * menos la cafeína de las tomas (`cafeinaConLasTomas`, plan.ts). 0 = no
   * queda nada, o queda menos que su producto con cafeína más pequeño (D5,
   * 6-dic): sin fila del día D ni evento.
   */
  antes_mg_max: number;
  /** El adulto no se sabe: se condiciona a serlo. */
  solo_si_adulto: boolean;
}

/** Por qué no hay cafeína (null si la hay): menor primero; luego lo que falta o dice que no. */
export function motivoSinCafeina(r: RespuestasDelFormulario, adulto: boolean | null): MotivoSinCafeina | null {
  const c = r as RespuestasDelFormulario & RespuestasDeCafeina;
  if (adulto === false) return "menor";
  if (c.cafeina_quiere === "no") return "no_quiere";
  if (c.cafeina_quiere !== "si") return "sin_respuesta";
  if (c.cafeina_probada === "no") return "no_probada";
  if (c.cafeina_probada !== "si") return "sin_respuesta";
  return null;
}

export function cafeina(e: EntradaDeLasReglas, P: Parametros): Cafeina {
  const R = P.R11;
  const motivo = motivoSinCafeina(e.respuestas, e.adulto);
  return {
    aplica: motivo === null,
    motivo,
    mg_max_toma: R.mg_max_toma.valor,
    minutos_antes: R.minutos_antes.valor,
    antes_mg_max: motivo === null ? R.mg_max_toma.valor : 0,
    solo_si_adulto: e.adulto === null,
    ...traza("R11", R.mg_max_toma, R.minutos_antes, R.edad_min),
  };
}

/* ── R12 · Banderas sanitarias ───────────────────────────────────────────── */

export interface BanderaSanitaria extends Traza {
  /** El formulario no pregunta nada de salud: la frase va siempre, como aviso general. */
  texto: string;
}

export const banderaSanitaria = (P: Parametros): BanderaSanitaria => ({ texto: P.R12.texto.valor, ...traza("R12", P.R12.texto) });

/* ── R13 · Después de meta ───────────────────────────────────────────────── */

export interface DespuesDeMeta extends Traza {
  /** Solo si consta adulto (`REPARTO_SOLO_ADULTOS`, X9): a un menor o sin constar, nada. */
  aplica: boolean;
  /** «La primera hora» (min). */
  ventana_min: number;
  /** Con menos de estas horas hasta volver a entrenar o competir, que no se pase. */
  horas_recarga_rapida: number;
  /** Las ideas, solo con el NOMBRE de cada alimento (sin cantidades: ni de bebida ni por kilo). */
  ideas: string[];
}

/** El alimento, sin cantidad: «un plátano mediano», «zumo de naranja», «pan blanco». */
export function nombreDeLaRacion(a: RacionDeHidratos): string {
  if (a.unidad === "pieza" && a.texto_una) return a.texto_una;
  return a.texto
    .replace(/^\{[xn]\}\s*(?:(?:g|ml)\s+de\s+)?/, "")
    .replace(/\s*\([^)]*\)\s*$/, "")
    .trim();
}

const juntarNombres = (l: string[]) => (l.length <= 1 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} y ${l.at(-1)}`);

/**
 * R13: la primera hora tras SU meta. Las ideas salen de `R13.plantillas` con las raciones de la
 * biblioteca (`R3.raciones`); una clave que no esté ahí, de la biblioteca del sistema; una idea
 * con algún alimento que no está en ninguna, fuera. Nunca cifras de alimento ni de bebida.
 */
export function despuesDeMeta(e: Pick<EntradaDeLasReglas, "adulto">, P: Parametros): DespuesDeMeta {
  const R = P.R13;
  const t = traza("R13", R.ventana_min, R.horas_recarga_rapida, R.ideas, R.plantillas);
  const comun = { ventana_min: R.ventana_min.valor, horas_recarga_rapida: R.horas_recarga_rapida.valor, ...t };
  if (REPARTO_SOLO_ADULTOS && e.adulto !== true) return { aplica: false, ideas: [], ...comun };
  const delSistema = RACIONES.alimentos as RacionDeHidratos[];
  const buscar = (c: string) => P.R3.raciones.valor.find((r) => r.clave === c) ?? delSistema.find((r) => r.clave === c);
  const ideas: string[] = [];
  for (const plantilla of R.plantillas.valor) {
    if (ideas.length >= R.ideas.valor) break;
    const alimentos = plantilla.map(buscar);
    if (alimentos.length === 0 || alimentos.some((a) => !a)) continue;
    ideas.push(juntarNombres((alimentos as RacionDeHidratos[]).map(nombreDeLaRacion)));
  }
  return { aplica: true, ideas, ...comun };
}

/* ── H1 · H2 · Bandas de bebida y sodio ──────────────────────────────────── */

export interface BandaConTraza extends BandaDelInforme, Traza {
  /** Con qué se decidió: el WBGT previsto o la máxima típica del aire. */
  indice: "wbgt" | "aire_max" | null;
}

/**
 * EL CALOR EN LA VENTANA DE CARRERA, en UN sitio (las bandas de H1): con el WBGT previsto (su
 * máximo en la ventana, `prevision-de-la-sede.ts`) o, sin él, la máxima típica del aire. Null
 * sin clima. Lo usan la bebida (H1) y `tiempoEnCarrera` (si se habla de calor y de banderas).
 */
function bandaDelCalor(clima: ClimaDelInforme | null, P: Parametros): ({ banda: Banda; indice: "wbgt" | "aire_max" } & Traza) | null {
  const R = P.H1;
  if (clima?.wbgt_c != null) {
    const w = clima.wbgt_c;
    const banda: Banda = w >= R.wbgt_alta_c.valor ? "alta" : w >= R.wbgt_moderada_c.valor ? "moderada" : "baja";
    return { banda, indice: "wbgt", ...traza("H1", R.wbgt_moderada_c, R.wbgt_alta_c) };
  }
  if (clima?.aire_max_c != null) {
    const a = clima.aire_max_c;
    const banda: Banda = a >= R.aire_max_alta_c.valor ? "alta" : a >= R.aire_max_moderada_c.valor ? "moderada" : "baja";
    return { banda, indice: "aire_max", ...traza("H1", R.aire_max_moderada_c, R.aire_max_alta_c) };
  }
  return null;
}

export function bandaDeBebida(T: number | null, clima: ClimaDelInforme | null, P: Parametros): BandaConTraza {
  const R = P.H1;
  if (T !== null && T < R.duracion_min_min.valor) return { banda: null, motivo: "menos_de_60_min", indice: null, ...traza("H1", R.duracion_min_min) };
  if (T === null || !clima) return { banda: null, motivo: "sin_datos", indice: null, ...traza("H1", R.duracion_min_min) };
  const c = bandaDelCalor(clima, P);
  if (c) return { motivo: null, ...c };
  return { banda: null, motivo: "sin_datos", indice: null, ...traza("H1", R.duracion_min_min) };
}

/**
 * EL TIEMPO EN LA VENTANA DE CARRERA para «Tu plan de ritmo» (pc-reglas-1.6, 6-dic: la media de
 * Sevilla, con 6–14 °C, decía «Calor previsto» y hablaba de banderas). `calor`: la banda de H1
 * (la misma de la bebida, sin el corte de la duración: un 10K con calor también lo lleva); el
 * plan solo habla de calor, del plan B del calor y de banderas desde la MODERADA
 * (`hayCalorEnCarrera`). `frio`: la mínima del aire a `CA.frio_aire_c` o menos (el mismo frío
 * del calentamiento, CX3). Sin clima, ni calor ni frío.
 */
export interface TiempoEnCarrera extends Traza {
  calor: Banda | null;
  frio: boolean;
}

export function tiempoEnCarrera(clima: ClimaDelInforme | null, P: Parametros): TiempoEnCarrera {
  const c = bandaDelCalor(clima, P);
  const frio = clima?.aire_min_c != null && clima.aire_min_c <= P.CA.frio_aire_c.valor;
  const usados: Array<Parametro<unknown>> = [...(c?.indice === "aire_max" ? [P.H1.aire_max_moderada_c, P.H1.aire_max_alta_c] : [P.H1.wbgt_moderada_c, P.H1.wbgt_alta_c]), P.CA.frio_aire_c];
  return { calor: c?.banda ?? null, frio, ...traza("H1", ...usados) };
}

/** ¿Se habla de calor en la carrera? Desde la banda moderada de H1. */
export const hayCalorEnCarrera = (t: Pick<TiempoEnCarrera, "calor"> | null | undefined): boolean => t?.calor === "moderada" || t?.calor === "alta";

/** Sodio: «al gusto» (baja) salvo en el cuadrante estrecho, sesión larga con bebida moderada o alta. */
export function bandaDeSodio(T: number | null, bebida: BandaConTraza, P: Parametros): BandaConTraza {
  const R = P.H2;
  if (bebida.banda === null) return { ...bebida, ...traza("H2", R.duracion_cuadrante_min) };
  const larga = T !== null && T >= R.duracion_cuadrante_min.valor;
  const banda: Banda = larga && bebida.banda !== "baja" ? bebida.banda : "baja";
  return { banda, motivo: null, indice: bebida.indice, ...traza("H2", R.duracion_cuadrante_min) };
}
