/**
 * ORIGINAL desde el motor único (D9: nace en entrenos-online); `entrenos-atleta/
 * lib/preparacion-carrera/reglas.ts` es su ESPEJO idéntico (`npm run
 * espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * LAS REGLAS DEL INFORME «PREPARAR CARRERA» (R1–R12 del brief
 * docs/investigacion/preparar-carrera-evidencia.md §9, y H1–H2, las bandas de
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
 *     la comida previa van en GRAMOS POR COMIDA, con raciones de ejemplo (R3 y
 *     R4; juicio de calidad 29-nov: «busca tu fila» remitía a una tabla que el
 *     A4 no tenía, y un g/kg sin peso no se puede usar). El g/kg de la fuente
 *     se queda en la traza. Con SU peso, la cuenta la hace su navegador
 *     (`cargaConMiPeso`, VALIDACION-PESO): el peso nunca llega aquí;
 *   · la cafeína, «hasta 200 mg» en TODA la carrera, antes de la salida más
 *     las tomas (sin peso no hay 3 mg/kg), y solo si la quiere y ya la probó;
 *   · nunca un ritmo único: siempre un RANGO; nada desde el ritmo umbral; el
 *     ajuste por calor, solo con la PREVISIÓN (nunca con la climatología);
 *   · el % de FTP de la bici NO tiene valor por defecto: si el entrenador no lo
 *     fija, el informe dice que se acuerde con él;
 *   · nunca L/h ni mg de sodio por hora: bandas baja · moderada · alta.
 *
 * Lo llaman `informe.ts` (las cifras y los textos por reglas) y sus pruebas.
 */

import type { Banda, BandaDelInforme, ClimaDelInforme, RangoGramosHora, RespuestasDelFormulario } from "./modelo";
import type { Oleada } from "./logistica";
import type { LatLon } from "./mapa/trazado";
import type { ProductoDeLaCarrera, ProductoDelPlan, TipoDeProducto } from "./productos";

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
 */
export const REGLAS_VERSION = "pc-reglas-1.3";

/* ── Grados y parámetros ─────────────────────────────────────────────────── */

/** Certeza del brief (estilo GRADE). `ausente`: no hay estudio; el valor es extrapolado o propuesta. */
export type Grado = "alta" | "moderada" | "baja" | "muy_baja" | "ausente";

export const IDS_DE_REGLA = ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11", "R12", "H1", "H2", "AV", "TM", "RD", "CA"] as const;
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

/** Una ración de ejemplo de R3/R4 y en qué momento sirve (comida principal, desayuno del día D o entre horas). */
export interface RacionDeHidratos {
  clave: string;
  /** La ración entera, como se dice: «un plátano mediano». */
  racion: string;
  /** Hidratos aproximados de la ración, en gramos. */
  g: number;
  en: Array<"comida" | "desayuno" | "tentempie">;
}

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
  },
  R2: {
    dias_min_intestino: p(14, "moderada", "Miall 2018; Costa 2017"),
    antelacion_aviso_dias: p(28, "baja", "14 de práctica + margen", { propuesta: true }),
  },
  R3: {
    umbral_min: p(90, "moderada", "Hawley 1997; DGE 2020"),
    banda_gkg_dia: p<Rango>({ min: 8, max: 10 }, "moderada", "DGE 2020; Jones 2026"),
    horas: p<Rango>({ min: 36, max: 48 }, "moderada", "DGE 2020; Bussau 2002"),
    /**
     * Sin peso (no se pide): la banda en GRAMOS POR COMIDA. 3 comidas × 120–180 g
     * + 2–3 tentempiés × 25–50 g ≈ 410–690 g/día, lo que da 8–10 g/kg a un adulto
     * de unos 50–75 kg. Propuesta: el entrenador la ajusta a su atleta.
     */
    g_por_comida: p<Rango>({ min: 120, max: 180 }, "muy_baja", "8–10 g/kg/día (DGE 2020; Burke 2019, PMID 30747558, DOI 10.1123/ijsnem.2019-0004) en raciones, sin pedir el peso", {
      propuesta: true,
      rango_editable: { min: 60, max: 250 },
    }),
    tentempies: p<Rango>({ min: 2, max: 3 }, "muy_baja", "ídem: lo que falta entre comidas", { propuesta: true, rango_editable: { min: 0, max: 5 } }),
    g_por_tentempie: p<Rango>({ min: 25, max: 50 }, "muy_baja", "ídem", { propuesta: true, rango_editable: { min: 15, max: 80 } }),
    /** Raciones de ejemplo (hidratos aproximados de la ración). Las usan R3 y R4. */
    raciones: p<RacionDeHidratos[]>(
      [
        { clave: "pasta", racion: "un plato grande de pasta o arroz de unos 300 g ya cocidos", g: 80, en: ["comida"] },
        { clave: "patata", racion: "dos patatas medianas cocidas de unos 200 g cada una", g: 70, en: ["comida"] },
        { clave: "pan", racion: "dos rebanadas de pan blanco de unos 30 g cada una", g: 30, en: ["comida", "desayuno"] },
        { clave: "mermelada", racion: "una cucharada de mermelada o miel", g: 15, en: ["desayuno"] },
        { clave: "platano", racion: "un plátano mediano", g: 25, en: ["desayuno", "tentempie"] },
        { clave: "zumo", racion: "un vaso de zumo de fruta de 250 ml", g: 25, en: ["desayuno", "tentempie"] },
        { clave: "bebida_hidratos", racion: "medio litro de bebida con hidratos", g: 30, en: ["tentempie"] },
      ],
      "muy_baja",
      "hidratos aproximados de cada ración (tablas de composición de alimentos); manda la etiqueta de lo que compre",
      { propuesta: true },
    ),
  },
  R4: {
    banda_gkg: p<Rango>({ min: 1, max: 4 }, "moderada", "DGE 2020"),
    /** Sin peso: la comida previa en gramos (lo bajo de 1–4 g/kg para 50–75 kg, que se suele tolerar 2–3 h antes). */
    g: p<Rango>({ min: 75, max: 150 }, "muy_baja", "1–4 g/kg 2–3 h antes (DGE 2020) en gramos, sin pedir el peso", { propuesta: true, rango_editable: { min: 30, max: 250 } }),
    horas: p<Rango>({ min: 2, max: 3 }, "moderada", "DGE 2020"),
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
    /** También el umbral ÚNICO de cuándo se usa la previsión al generar, informe y guía (D8; `usaPrevision`, motor/preparar.ts). */
    horizonte_prevision_dias: p(7, "moderada", "Zhang 2019"),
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
    intervalo_min_min: p(15, "ausente", "propuesta del diseño del 29-nov, sin estudio: pendiente del brief", { propuesta: true, rango_editable: { min: 10, max: 30 } }),
    ultima_toma_antes_de_meta_min: p(15, "ausente", "propuesta del diseño del 29-nov, sin estudio: pendiente del brief", {
      propuesta: true,
      rango_editable: { min: 0, max: 30 },
    }),
    /** 0 = el mínimo de la banda, 1 = el máximo. */
    punto_de_la_banda: p(0.5, "ausente", "decisión del dueño (29-nov, P9: el medio de la banda)", { propuesta: true, rango_editable: { min: 0, max: 1 } }),
    /** La cafeína de las tomas, desde esta fracción del tiempo TOTAL (nunca antes de la mitad). */
    cafeina_desde_fraccion: p(0.5, "ausente", "decisión del dueño (29-nov: la cafeína de carrera, en la segunda mitad)", { rango_editable: { min: 0.5, max: 0.9 } }),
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

const redondear = (x: number, paso = 1) => Math.round(x / paso) * paso;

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
  recortado_por: "intestino" | "carrera_a_pie" | null;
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
  const base = { recortado_por: null, dos_fuentes: false, ratio_fructosa_glucosa: null, por_tramo: null, intestino_entrenado, segun_entreno: null } as const;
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
}

const TOLERA: Record<string, number> = { nunca: 0, hasta_30: 30, "30_a_60": 60, mas_de_60: 90 };

/** Lo que ya tolera según su respuesta (o null si no la dio). */
export function toleraHasta(r: RespuestasDelFormulario): number | null {
  return r.hidratos_entreno_g_h ? (TOLERA[r.hidratos_entreno_g_h] ?? null) : null;
}

export function entrenarElIntestino(h: HidratosEnCarrera, r: RespuestasDelFormulario, P: Parametros, faltanDias: number | null): EntrenarElIntestino {
  const tr = traza("R2", P.R2.dias_min_intestino, P.R2.antelacion_aviso_dias);
  const tolera = toleraHasta(r);
  if (h.tipo !== "gramos" || !h.g_h) return { aplica: false, desde_dia: null, tarde: false, dias_min: P.R2.dias_min_intestino.valor, tolera_hasta_gh: tolera, subir_hasta_gh: null, ...tr };
  const objetivo = Math.max(h.g_h.max, h.por_tramo?.bici?.max ?? 0);
  const desde = -P.R2.antelacion_aviso_dias.valor;
  return {
    aplica: true,
    desde_dia: desde,
    tarde: faltanDias !== null && faltanDias < -desde,
    dias_min: P.R2.dias_min_intestino.valor,
    tolera_hasta_gh: tolera,
    subir_hasta_gh: tolera === null || tolera < objetivo ? objetivo : null,
    ...tr,
  };
}

/* ── R3 · Carga de hidratos ──────────────────────────────────────────────── */

export interface FilaPorPeso {
  peso_kg: number;
  g_min: number;
  g_max: number;
}

export interface CargaDeHidratos extends Traza {
  aplica: boolean;
  /** La banda de la fuente (traza para el entrenador): al atleta van los gramos por comida. */
  gkg_dia: Rango;
  horas: Rango;
  /**
   * @deprecated Vacía desde pc-reglas-1.2 (juicio de calidad 29-nov): sin peso no
   * hay fila que buscar. Se queda para leer las versiones de antes.
   */
  tabla: FilaPorPeso[];
  /** Gramos de hidratos en CADA comida principal (sin peso). Las versiones de antes no lo traen. */
  g_por_comida?: Rango;
  /** Cuántos tentempiés entre horas y de cuántos gramos. */
  tentempies?: Rango;
  g_por_tentempie?: Rango;
  /** Lo que suma el día (3 comidas + los tentempiés), a 10 g. */
  g_dia?: Rango;
  /** Raciones de ejemplo para una comida y para entre horas. */
  raciones?: RacionDeHidratos[];
}

/** Comidas principales al día (las de la carga). */
export const COMIDAS_AL_DIA = 3;

export function cargaDeHidratos(T: number | null, P: Parametros): CargaDeHidratos {
  const R = P.R3;
  const aplica = T !== null && T > R.umbral_min.valor;
  const c = R.g_por_comida.valor;
  const n = R.tentempies.valor;
  const t = R.g_por_tentempie.valor;
  return {
    aplica,
    gkg_dia: R.banda_gkg_dia.valor,
    horas: R.horas.valor,
    tabla: [],
    g_por_comida: c,
    tentempies: n,
    g_por_tentempie: t,
    g_dia: { min: redondear(COMIDAS_AL_DIA * c.min + n.min * t.min, 10), max: redondear(COMIDAS_AL_DIA * c.max + n.max * t.max, 10) },
    raciones: aplica ? R.raciones.valor.filter((x) => x.en.includes("comida") || x.en.includes("tentempie")) : [],
    ...traza("R3", R.umbral_min, R.banda_gkg_dia, R.horas, ...(aplica ? [R.g_por_comida, R.tentempies, R.g_por_tentempie] : [])),
  };
}

/* ── R4 · Comida previa ──────────────────────────────────────────────────── */

export interface ComidaPrevia extends Traza {
  /** La banda de la fuente (traza): al atleta van los gramos (`g`). */
  gkg: Rango;
  horas: Rango;
  /** Ventana con la hora de SU salida (HH:MM), si se conoce. */
  desde: string | null;
  hasta: string | null;
  /** @deprecated Vacía desde pc-reglas-1.2 (sin peso no hay fila que buscar). */
  tabla: FilaPorPeso[];
  /** Gramos de hidratos de la comida previa (sin peso). Las versiones de antes no lo traen. */
  g?: Rango;
  /** Raciones de ejemplo para el desayuno. */
  raciones?: RacionDeHidratos[];
  /** Triatlón: minutos sin comer antes de nadar. */
  sin_comer_antes_de_nadar_min: number | null;
}

export function comidaPrevia(e: EntradaDeLasReglas, P: Parametros): ComidaPrevia {
  const R = P.R4;
  const d = distanciaDelMotor(e.distancia);
  const tri = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  return {
    gkg: R.banda_gkg.valor,
    horas: R.horas.valor,
    desde: horaMenos(e.hora_salida, R.horas.valor.max),
    hasta: horaMenos(e.hora_salida, R.horas.valor.min),
    tabla: [],
    g: R.g.valor,
    raciones: P.R3.raciones.valor.filter((x) => x.en.includes("desayuno")),
    sin_comer_antes_de_nadar_min: tri ? R.min_sin_comer_antes_de_nadar.valor : null,
    ...traza("R4", R.banda_gkg, R.g, R.horas, ...(tri ? [R.min_sin_comer_antes_de_nadar] : [])),
  };
}

/* ── R3 y R4 con SU peso, en su dispositivo (VALIDACION-PESO, 30-nov) ──────── */

/**
 * El peso que admite la calculadora (VALIDACION-PESO §4.3): fuera de 35–150 kg,
 * sin cifra. No es un parámetro del entrenador: es un límite de la validación legal.
 */
export const PESO_DE_LA_CALCULADORA: Rango = { min: 35, max: 150 };

export interface CargaConMiPeso {
  /** R3: hidratos al día durante la carga, a 10 g. */
  r3: Rango;
  /** R3: en cada una de las 3 comidas, con los tentempiés que aprobó el entrenador aparte. */
  r3_por_comida: Rango;
  /** R4: la comida 2–3 h antes, a 10 g. */
  r4: Rango;
  /** Si los topes de seguridad (`rango_editable`) han recortado la multiplicación. */
  recortado: { r3: boolean; r4: boolean };
}

/**
 * LA CUENTA CON EL PESO QUE ESCRIBE LA PERSONA, y solo ella: la banda por kilo
 * que aprobó el entrenador (`R3.banda_gkg_dia`, `R4.banda_gkg`) por su peso,
 * recortada a los topes que ya existen (`R3.g_por_comida.rango_editable` por
 * comida, 60–250 g; `R4.g.rango_editable`, 30–250 g) y redondeada a 10 g.
 * `null` si el peso no es un número entre 35 y 150 kg.
 *
 * La llaman la calculadora de Nexo (en el NAVEGADOR: el peso no sale del
 * dispositivo, ni se guarda, ni lo ve nadie) y la tabla general por kilos del A4
 * (`tablaGeneralPorKilos`, informe.ts, con pesos de ejemplo). El servidor nunca
 * la llama con un peso de verdad: por eso no sube `REGLAS_VERSION` (ninguna cifra
 * del informe cambia). Solo R3 y R4: en carrera los hidratos van en g/h, sin peso;
 * y nunca el sodio, la bebida ni la cafeína por kilo (VALIDACION-PESO §4).
 *
 * La comida sale de quitar al día los tentempiés aprobados y repartir en
 * `COMIDAS_AL_DIA` (la misma cuenta de `cargaDeHidratos`, al revés).
 */
export function cargaConMiPeso(pesoKg: number, P: Parametros): CargaConMiPeso | null {
  if (typeof pesoKg !== "number" || !Number.isFinite(pesoKg)) return null;
  if (pesoKg < PESO_DE_LA_CALCULADORA.min || pesoKg > PESO_DE_LA_CALCULADORA.max) return null;
  const entre = (x: number, r: Rango | undefined) => (r ? Math.min(r.max, Math.max(r.min, x)) : x);
  const ordenado = (a: number, b: number): Rango => ({ min: Math.min(a, b), max: Math.max(a, b) });

  // R3: el día, recortado a lo que caben 3 comidas dentro del tope más los tentempiés.
  const R3 = P.R3;
  const gkg = R3.banda_gkg_dia.valor;
  const tentMin = R3.tentempies.valor.min * R3.g_por_tentempie.valor.min;
  const tentMax = R3.tentempies.valor.max * R3.g_por_tentempie.valor.max;
  const tope = R3.g_por_comida.rango_editable;
  const diaTope = tope ? { min: COMIDAS_AL_DIA * tope.min + tentMin, max: COMIDAS_AL_DIA * tope.max + tentMax } : undefined;
  const diaCrudo = { min: pesoKg * gkg.min, max: pesoKg * gkg.max };
  const dia = { min: entre(diaCrudo.min, diaTope), max: entre(diaCrudo.max, diaTope) };
  const comida = { min: entre((dia.min - tentMin) / COMIDAS_AL_DIA, tope), max: entre((dia.max - tentMax) / COMIDAS_AL_DIA, tope) };

  // R4: la comida previa.
  const R4 = P.R4;
  const previaCruda = { min: pesoKg * R4.banda_gkg.valor.min, max: pesoKg * R4.banda_gkg.valor.max };
  const previa = { min: entre(previaCruda.min, R4.g.rango_editable), max: entre(previaCruda.max, R4.g.rango_editable) };

  return {
    r3: ordenado(redondear(dia.min, 10), redondear(dia.max, 10)),
    r3_por_comida: ordenado(redondear(comida.min, 10), redondear(comida.max, 10)),
    r4: ordenado(redondear(previa.min, 10), redondear(previa.max, 10)),
    recortado: {
      r3: dia.min !== diaCrudo.min || dia.max !== diaCrudo.max,
      r4: previa.min !== previaCruda.min || previa.max !== previaCruda.max,
    },
  };
}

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
   * queda nada: sin fila del día D ni evento.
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

/* ── H1 · H2 · Bandas de bebida y sodio ──────────────────────────────────── */

export interface BandaConTraza extends BandaDelInforme, Traza {
  /** Con qué se decidió: el WBGT previsto o la máxima típica del aire. */
  indice: "wbgt" | "aire_max" | null;
}

export function bandaDeBebida(T: number | null, clima: ClimaDelInforme | null, P: Parametros): BandaConTraza {
  const R = P.H1;
  if (T !== null && T < R.duracion_min_min.valor) return { banda: null, motivo: "menos_de_60_min", indice: null, ...traza("H1", R.duracion_min_min) };
  if (T === null || !clima) return { banda: null, motivo: "sin_datos", indice: null, ...traza("H1", R.duracion_min_min) };
  if (clima.wbgt_c !== null) {
    const w = clima.wbgt_c;
    const banda: Banda = w >= R.wbgt_alta_c.valor ? "alta" : w >= R.wbgt_moderada_c.valor ? "moderada" : "baja";
    return { banda, motivo: null, indice: "wbgt", ...traza("H1", R.wbgt_moderada_c, R.wbgt_alta_c) };
  }
  if (clima.aire_max_c !== null) {
    const a = clima.aire_max_c;
    const banda: Banda = a >= R.aire_max_alta_c.valor ? "alta" : a >= R.aire_max_moderada_c.valor ? "moderada" : "baja";
    return { banda, motivo: null, indice: "aire_max", ...traza("H1", R.aire_max_moderada_c, R.aire_max_alta_c) };
  }
  return { banda: null, motivo: "sin_datos", indice: null, ...traza("H1", R.duracion_min_min) };
}

/** Sodio: «al gusto» (baja) salvo en el cuadrante estrecho, sesión larga con bebida moderada o alta. */
export function bandaDeSodio(T: number | null, bebida: BandaConTraza, P: Parametros): BandaConTraza {
  const R = P.H2;
  if (bebida.banda === null) return { ...bebida, ...traza("H2", R.duracion_cuadrante_min) };
  const larga = T !== null && T >= R.duracion_cuadrante_min.valor;
  const banda: Banda = larga && bebida.banda !== "baja" ? bebida.banda : "baja";
  return { banda, motivo: null, indice: bebida.indice, ...traza("H2", R.duracion_cuadrante_min) };
}
