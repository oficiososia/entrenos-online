/**
 * ORIGINAL en entrenos-online; `entrenos-atleta/lib/preparacion-carrera/carga-de-hidratos.ts`
 * es su ESPEJO idéntico (`npm run espejo:check` del atleta). Un cambio en un lado se lleva al
 * otro en el mismo paso.
 *
 * LA CARGA DE HIDRATOS Y EL DESAYUNO DEL DÍA D (R3 y R4, pc-reglas-1.4), COMIDA A COMIDA desde
 * SU salida. Doctrina: docs/investigacion/carga-de-hidratos-decisiones.md §5 (con las decisiones
 * del dueño del 3-dic: el desayuno nunca antes de las 04:00). Límites legales:
 * docs/legal/preparar-carrera/VALIDACION-PLAN-COMIDAS.md (C1–C14).
 *
 *   · `nivelDeCarga`: `base` o `alto` con DOS respuestas de práctica de entreno
 *     (`hidratos_entreno_g_h` y `experiencia`): nunca un dato del cuerpo (C7).
 *   · `comidaPrevia` (R4): el desayuno 3 h antes de su salida (la de su oleada), nunca antes
 *     de `R4.hora_minima_desayuno`; los gramos según el margen que quede; líquido si es poco.
 *   · `cargaDeHidratos` (R3): sin carga hasta `R3.umbral_min`; si no, 36 o 48 h CONTADAS EN
 *     HORAS hacia atrás desde la salida; entran las comidas de `R3.horario_comidas` (también
 *     las del día D en salidas de tarde) hasta 2 h antes del desayuno del día D, cada una con su
 *     parte (`R3.reparto_pct`) de los gramos del día y dos ejemplos. El reparto, SOLO a adultos
 *     (`REPARTO_SOLO_ADULTOS`, C10): a un menor, el total del día y ejemplos, sin horas.
 *   · `ejemplosDeHidratos`: «equivale, por ejemplo, a…» (mejora 5, 4-dic): de 2 a
 *     `IDEAS_POR_COMIDA` ideas intercambiables por fila, de la parte de HIDRATOS (C1, C3), con
 *     las ideas de SU biblioteca (la copia de `entradas.parametros`: R3.raciones y R3.plantillas;
 *     sin ella, `raciones-de-hidratos.json`, USDA FoodData Central, C14). Cada ración con su
 *     peso (crudo donde se cocina; las piezas, con sus gramos) y la idea con los hidratos que
 *     suma; primero las que caen dentro de los gramos de la comida. Deterministas.
 *   · `cargaConMiPeso`: la tabla entera escalada con SU peso, con los ejemplos de SU biblioteca
 *     (`BandasDeLaCalculadora.ideas`). La llama SOLO su navegador (la calculadora de Nexo) y la
 *     tabla general del A4 con pesos de ejemplo: el peso y la tabla escalada no salen del
 *     dispositivo (VALIDACION-PESO; C8).
 *
 * Puro: sin red, sin base, sin reloj, sin IA (C6). Lo llaman `plan.ts` (el plan del informe) e
 * `informe.ts` (la sección «Tu carga de hidratos» y la calculadora).
 */

import type { RespuestasDelFormulario } from "./modelo";
import {
  COMIDAS_DEL_DIA,
  distanciaDelMotor,
  ES_TRIATLON,
  PARAMETROS_POR_DEFECTO,
  REPARTO_SOLO_ADULTOS,
  traza,
  type ComidaDelDia,
  type EntradaDeLasReglas,
  type Parametros,
  type PlantillasDeRaciones,
  type RacionDeHidratos,
  type Rango,
  type Traza,
  type TramoDelDesayuno,
} from "./reglas";
import RACIONES from "./raciones-de-hidratos.json";

/** La atribución de USDA, donde se vean raciones (condiciones de FoodData Central; C14). */
export const ATRIBUCION_USDA: string = RACIONES.atribucion;

/* ── Tipos ───────────────────────────────────────────────────────────────── */

/** @deprecated Fila por peso de las versiones de antes de pc-reglas-1.2 (sin peso no hay fila). */
export interface FilaPorPeso {
  peso_kg: number;
  g_min: number;
  g_max: number;
}

/** @deprecated Ración de las versiones pc-reglas-1.2 y 1.3 (se queda para leerlas). */
export interface RacionDeUnaVersionAnterior {
  clave: string;
  racion: string;
  g: number;
  en: string[];
}

export type NivelDeCarga = "base" | "alto";
export type MotivoDelNivel = "repite_y_toma_hidratos" | "primera_vez" | "sin_hidratos_en_entrenos" | "sin_respuestas" | "poco_volumen" | "fijado";

/** Una comida de la carga: su día (−2, −1 o 0), su hora y sus gramos de hidratos, con dos ejemplos. */
export interface FilaDeLaCarga {
  dia: number;
  comida: ComidaDelDia;
  /** «HH:MM»; null si la carrera no tiene hora de salida. */
  hora: string | null;
  /** La parte del día que lleva (para la calculadora). */
  pct: number;
  g: Rango;
  /** El tope de esta comida (para la calculadora). */
  tope_g: number;
  ejemplos: string[];
}

export interface CargaDeHidratos extends Traza {
  aplica: boolean;
  /** La banda de la fuente (traza para el entrenador): al atleta van los gramos. */
  gkg_dia: Rango;
  /** La banda de la fuente, 36–48 h (traza); las de SU carga, `horas_de_carga`. */
  horas: Rango;
  /** @deprecated Vacía desde pc-reglas-1.2. */
  tabla: FilaPorPeso[];
  /** @deprecated pc-reglas-1.2 y 1.3. */
  g_por_comida?: Rango;
  /** @deprecated pc-reglas-1.2 y 1.3. */
  tentempies?: Rango;
  /** @deprecated pc-reglas-1.2 y 1.3. */
  g_por_tentempie?: Rango;
  /** @deprecated pc-reglas-1.2 y 1.3. */
  raciones?: RacionDeUnaVersionAnterior[];
  /** Los gramos de hidratos de un día de carga (sin peso), a 10 g. */
  g_dia?: Rango;
  /* Desde pc-reglas-1.4 (las versiones de antes no lo traen). */
  /** 36 o 48 (null sin carga). */
  horas_de_carga?: number | null;
  nivel?: NivelDeCarga;
  motivo_nivel?: MotivoDelNivel;
  /** La mitad de la banda por kilo de su nivel (solo para la calculadora del dispositivo). */
  gkg_nivel?: Rango;
  /** Con reparto: la primera comida de la carga. */
  inicio?: { dia: number; comida: ComidaDelDia; hora: string | null } | null;
  /** ¿Va comida a comida? Solo si consta adulto (C10). */
  reparto?: boolean;
  comidas?: FilaDeLaCarga[];
  /** Sin reparto (menores): ejemplos de una comida y de entre horas, sin horas. */
  ejemplos_generales?: { comida: string[]; entre_horas: string[] } | null;
  /** La cena del D-1 adelantada (salida temprana), su hora. */
  cena_adelantada?: string | null;
  /** Sin hora de salida, las comidas se eligen con una salida supuesta y van sin hora. */
  sin_hora?: boolean;
  /** `R3.poca_fibra` de esta versión (qué línea de fibra se pinta). */
  poca_fibra?: string;
}

export interface ComidaPrevia extends Traza {
  /** La banda de la fuente (traza): al atleta van los gramos (`g`). */
  gkg: Rango;
  horas: Rango;
  /** Ventana con la hora de SU salida (HH:MM), si se conoce. */
  desde: string | null;
  hasta: string | null;
  /** @deprecated Vacía desde pc-reglas-1.2. */
  tabla: FilaPorPeso[];
  /** Gramos de hidratos; null = sin cifra (prueba de `R4.umbral_min` o menos). Las de antes de 1.2 no lo traen. */
  g?: Rango | null;
  /** @deprecated pc-reglas-1.2 y 1.3. */
  raciones?: RacionDeUnaVersionAnterior[];
  /** Triatlón: minutos sin comer antes de nadar. */
  sin_comer_antes_de_nadar_min: number | null;
  /* Desde pc-reglas-1.4. */
  /** Cómo se llama: «desayuno» o, con salida de tarde, la comida que toque. */
  nombre?: ComidaDelDia;
  /** Minutos del comienzo de la comida a la salida. */
  margen_min?: number | null;
  tramo?: TramoDelDesayuno | null;
  nivel?: NivelDeCarga;
  /** Poco margen: mejor líquido o casi. */
  liquido?: boolean;
  /** La hora mínima, si se aplicó (el desayuno es más pequeño por eso). */
  hora_minima?: string | null;
  /** Solo para la calculadora del dispositivo: el g/kg de su tramo (ya su mitad) y el tope en gramos. */
  gkg_tramo?: Rango | null;
  tope_g?: number | null;
  ejemplos?: string[];
  /** Triatlón: nada sólido desde esta hora (media hora antes de su salida al agua). */
  nada_solido_desde?: string | null;
}

/* ── Horas ───────────────────────────────────────────────────────────────── */

const ES_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
/** Minutos desde la medianoche del día D (pueden ser negativos: días de antes) → «HH:MM». */
const reloj = (m: number) => {
  const x = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
};
const redondear = (x: number, paso: number) => Math.round(x / paso) * paso;
/** La mitad baja o alta de un rango, con el punto medio redondeado a `paso` (0 = sin redondear). */
function mitad(r: Rango, nivel: NivelDeCarga, paso: number): Rango {
  const medio = paso > 0 ? redondear((r.min + r.max) / 2, paso) : (r.min + r.max) / 2;
  return nivel === "alto" ? { min: medio, max: r.max } : { min: r.min, max: medio };
}

/** Sin hora de salida, la que se supone para elegir qué comidas entran (las filas van sin hora). */
export const SALIDA_SUPUESTA = "09:00";

/* ── El nivel ────────────────────────────────────────────────────────────── */

/**
 * `alto` solo si ya toma hidratos en sus entrenos largos (`R3.nivel_alto_si`) Y repite la
 * distancia; si no, o si falta alguna respuesta, `base`. No es una valoración de la persona
 * ni usa ningún dato de salud (decisiones §2; VALIDACION-PLAN-COMIDAS C7).
 */
export function nivelDeCarga(r: RespuestasDelFormulario | null | undefined, P: Parametros): { nivel: NivelDeCarga; motivo: MotivoDelNivel } {
  const R = P.R3;
  const modo = R.nivel_modo.valor;
  if (modo !== "por_respuestas") return { nivel: modo, motivo: "fijado" };
  const h = r?.hidratos_entreno_g_h ?? null;
  const x = r?.experiencia ?? null;
  if (x === "primera_vez") return { nivel: "base", motivo: "primera_vez" };
  if (!h || !x) return { nivel: "base", motivo: "sin_respuestas" };
  if (!R.nivel_alto_si.valor.hidratos_entreno_g_h.includes(h)) return { nivel: "base", motivo: "sin_hidratos_en_entrenos" };
  if (!R.nivel_alto_si.valor.experiencia.includes(x)) return { nivel: "base", motivo: "sin_respuestas" };
  if (R.nivel_exigir_volumen.valor && !["3_a_6", "6_a_10", "mas_de_10"].includes(r?.volumen_semanal_h ?? "")) return { nivel: "base", motivo: "poco_volumen" };
  return { nivel: "alto", motivo: "repite_y_toma_hidratos" };
}

/* ── Los ejemplos ────────────────────────────────────────────────────────── */

const PALABRAS: Record<number, string> = { 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco", 6: "seis", 7: "siete", 8: "ocho", 9: "nueve", 10: "diez", 11: "once", 12: "doce" };

/** Los hidratos de `cantidad` (g, ml o piezas) de un alimento. */
export const hidratosDe = (a: RacionDeHidratos, cantidad: number) => ((a.unidad === "pieza" ? cantidad * (a.g_por_pieza ?? 0) : cantidad) * a.hidratos_100) / 100;

/** Cómo se dice `cantidad` de un alimento: «60 g de pan blanco», «un plátano mediano», «un vaso de 250 ml de zumo de naranja». */
export function decirRacion(a: RacionDeHidratos, cantidad: number): string {
  if (a.unidad === "pieza") return cantidad === 1 && a.texto_una ? a.texto_una : a.texto.replace("{n}", PALABRAS[cantidad] ?? String(cantidad));
  if (cantidad === a.fija && a.texto_fija) return a.texto_fija;
  return a.texto.replace("{x}", String(cantidad));
}

const juntar = (l: string[]) => (l.length <= 1 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} y ${l.at(-1)}`);

/** Como mucho, tantas ideas por comida: «equivale, por ejemplo, a…» dos o tres, no un recetario (mejora 5, 4-dic). */
export const IDEAS_POR_COMIDA = 3;

/**
 * Una ración con su PESO, para que se vea en la cocina: lo que se cuenta por piezas lleva sus
 * gramos a 5 g («un plátano mediano (115 g)», «cinco galletas tipo María (30 g)»); lo que ya
 * va en g o ml, tal cual (el arroz y la pasta ya dicen «peso en crudo» en su texto).
 */
export function racionConSuPeso(a: RacionDeHidratos, cantidad: number): string {
  const texto = decirRacion(a, cantidad);
  if (a.unidad !== "pieza" || !a.g_por_pieza) return texto;
  return `${texto} (${Math.max(5, redondear(cantidad * a.g_por_pieza, 5))} g)`;
}

/**
 * «EQUIVALE, POR EJEMPLO, A…» (decisiones §6.2; mejora 5, 4-dic): una idea por plantilla de la
 * biblioteca; en cada una, los demás alimentos en su ración fija y el PRIMERO sube en su paso
 * hasta que la suma cae dentro de `g`, lo más cerca de su punto medio y sin pasar de su tope (si
 * ninguna cae dentro, la más cercana). Primero las ideas que caen dentro, en el orden de la
 * biblioteca; como mucho `IDEAS_POR_COMIDA`. «60 g de pan blanco, una cucharada de miel (20 g),
 * un plátano mediano (115 g) y un vaso de 250 ml de zumo de naranja: ≈ 100 g de hidratos».
 * La misma entrada da siempre las mismas ideas. Solo hidratos: ni kcal ni otro nutriente (C1).
 */
export function ejemplosDeHidratos(g: Rango, plantillas: readonly string[][], raciones: readonly RacionDeHidratos[]): string[] {
  const medio = (g.min + g.max) / 2;
  const ideas: Array<{ texto: string; dentro: boolean }> = [];
  for (const plantilla of plantillas) {
    const alimentos = plantilla.map((c) => raciones.find((r) => r.clave === c)).filter((x): x is RacionDeHidratos => !!x);
    const [principal, ...resto] = alimentos;
    if (!principal) continue;
    const fijos = resto.reduce((s, a) => s + hidratosDe(a, a.fija), 0);
    const opciones: Array<{ cantidad: number; total: number }> = [];
    for (let c = principal.paso; c <= principal.tope + 1e-9; c += principal.paso) opciones.push({ cantidad: c, total: fijos + hidratosDe(principal, c) });
    const dentro = opciones.filter((o) => o.total >= g.min && o.total <= g.max);
    const elegida = (dentro.length > 0 ? dentro : opciones).reduce((a, b) => (Math.abs(b.total - medio) < Math.abs(a.total - medio) ? b : a));
    const texto = juntar([racionConSuPeso(principal, elegida.cantidad), ...resto.map((a) => racionConSuPeso(a, a.fija))]);
    ideas.push({ texto: `${texto}: ≈ ${redondear(elegida.total, 5)} g de hidratos`, dentro: dentro.length > 0 });
  }
  return [...ideas.filter((x) => x.dentro), ...ideas.filter((x) => !x.dentro)].slice(0, IDEAS_POR_COMIDA).map((x) => x.texto);
}

const plantillasDe = (P: Parametros): PlantillasDeRaciones => P.R3.plantillas.valor;

/* ── R4 · El desayuno del día D ──────────────────────────────────────────── */

function tramoDelMargen(margen: number): TramoDelDesayuno {
  if (margen >= 180) return "desde_3h";
  if (margen >= 120) return "de_2_a_3h";
  if (margen >= 60) return "de_1_a_2h";
  return "menos_de_1h";
}

/** Con salida de tarde, la comida previa se llama por la comida que toque (la más cercana del horario). */
function nombreDeLaPrevia(hora: number, P: Parametros): ComidaDelDia {
  if (hora <= aMin(P.R3.horario_comidas.valor.media_manana)) return "desayuno";
  const h = P.R3.horario_comidas.valor;
  const candidatas: ComidaDelDia[] = ["comida", "merienda", "cena"];
  return candidatas.reduce((a, b) => (Math.abs(aMin(h[b]) - hora) < Math.abs(aMin(h[a]) - hora) ? b : a));
}

/**
 * R4: el desayuno (o la comida previa) del día D desde SU salida (`e.hora_salida`, la de su
 * oleada). Con una duración de `R4.umbral_min` o menos, sin cifra (la ventana de siempre,
 * 2–3 h antes, para el día D). Si no: a `R4.margen_ideal_h` de la salida, nunca antes de
 * `R4.hora_minima_desayuno`; los gramos del tramo de su margen, mitad baja o alta por nivel;
 * líquido con menos de `R4.liquido_si_margen_menor_h`. En triatlón, acabado
 * `R4.min_sin_comer_antes_de_nadar` antes de su salida al agua.
 */
export function comidaPrevia(T: number | null, e: EntradaDeLasReglas, P: Parametros, nivel: NivelDeCarga = "base"): ComidaPrevia {
  const R = P.R4;
  const d = distanciaDelMotor(e.distancia);
  const tri = d ? ES_TRIATLON[d] : e.deporte === "triathlon";
  const sinComer = tri ? R.min_sin_comer_antes_de_nadar.valor : null;
  const S = e.hora_salida && ES_HORA.test(e.hora_salida) ? aMin(e.hora_salida) : null;
  const comun = { gkg: R.banda_gkg.valor, horas: R.horas.valor, tabla: [] as FilaPorPeso[], sin_comer_antes_de_nadar_min: sinComer, nivel };
  const nadaSolido = S !== null && sinComer !== null ? reloj(S - sinComer) : null;

  if (T === null || T <= R.umbral_min.valor) {
    return {
      ...comun,
      desde: S !== null && S - 180 >= 0 ? reloj(S - 180) : null,
      hasta: S !== null && S - 120 >= 0 ? reloj(S - 120) : null,
      g: null,
      nombre: "desayuno",
      margen_min: null,
      tramo: null,
      liquido: false,
      hora_minima: null,
      gkg_tramo: null,
      tope_g: null,
      ejemplos: [],
      nada_solido_desde: nadaSolido,
      ...traza("R4", R.umbral_min, R.banda_gkg, ...(tri ? [R.min_sin_comer_antes_de_nadar] : [])),
    };
  }

  const ideal = R.margen_ideal_h.valor * 60;
  const duracion = R.duracion_desayuno_min.valor;
  const minima = aMin(R.hora_minima_desayuno.valor);
  let hora: number | null = null;
  let margen = ideal;
  let horaMinima = false;
  let noCabe = false;
  if (S !== null) {
    hora = S - ideal;
    if (hora < minima) {
      if (minima < S) {
        hora = minima;
        horaMinima = true;
      } else if (hora < 0) hora = null;
    }
    if (hora !== null && sinComer !== null && hora + duracion > S - sinComer) {
      const limite = S - sinComer - duracion;
      if (limite >= minima) hora = limite;
      else noCabe = true;
    }
    if (hora !== null) margen = S - hora;
  }
  const tramo = noCabe ? "menos_de_1h" : tramoDelMargen(margen);
  const liquido = noCabe || margen < R.liquido_si_margen_menor_h.valor * 60;
  const g = mitad(R.g_por_margen.valor[tramo], nivel, 5);
  const nombre = hora !== null ? nombreDeLaPrevia(hora, P) : "desayuno";
  const plantillas = plantillasDe(P);
  const plantilla = liquido ? plantillas.desayuno_d0_liquido : nombre === "desayuno" ? plantillas.desayuno_d0 : plantillas[nombre];
  const tope = tramo === "de_1_a_2h" ? R.tope_de_1_a_2h_g.valor : tramo === "menos_de_1h" ? R.tope_menos_de_1h_g.valor : null;
  return {
    ...comun,
    desde: hora !== null ? reloj(hora) : null,
    hasta: hora !== null ? reloj(hora + duracion) : null,
    g,
    nombre,
    margen_min: hora !== null ? margen : null,
    tramo,
    liquido,
    hora_minima: horaMinima ? R.hora_minima_desayuno.valor : null,
    gkg_tramo: mitad(R.gkg_por_margen.valor[tramo], nivel, 0),
    tope_g: tope,
    ejemplos: ejemplosDeHidratos(g, plantilla, P.R3.raciones.valor),
    nada_solido_desde: nadaSolido,
    ...traza(
      "R4",
      R.banda_gkg,
      R.horas,
      R.margen_ideal_h,
      R.g_por_margen,
      ...(horaMinima ? [R.hora_minima_desayuno] : []),
      ...(liquido ? [R.liquido_si_margen_menor_h] : []),
      ...(tri ? [R.min_sin_comer_antes_de_nadar] : []),
    ),
  };
}

/* ── R3 · La carga, comida a comida ──────────────────────────────────────── */

const R4_IDEAL = (P: Parametros) => P.R4.margen_ideal_h.valor * 60;

const ES_PRINCIPAL: Record<ComidaDelDia, boolean> = { desayuno: true, media_manana: false, comida: true, merienda: false, cena: true };

/**
 * R3: la carga desde SU salida. Sin carga con `T` ≤ `R3.umbral_min`. Si no, `R3.horas_hasta_corte`
 * o `R3.horas_desde_corte` horas antes de la salida (según `R3.corte_min`), y entran las comidas
 * de `R3.horario_comidas` del D-2, el D-1 y el D0 desde ese momento hasta 2 h antes de la
 * comida previa (`previa`, R4). Si el primer día queda partido, solo cuentan sus comidas: no se
 * compensa. Gramos de cada una: `R3.g_dia_por_nivel[nivel] × R3.reparto_pct / 100`, a 10 g,
 * con su tope. Solo a adultos (`e.adulto === true`): a un menor, el total y ejemplos.
 */
export function cargaDeHidratos(T: number | null, e: EntradaDeLasReglas, P: Parametros, previa: ComidaPrevia | null = null): CargaDeHidratos {
  const R = P.R3;
  const { nivel, motivo } = nivelDeCarga(e.respuestas, P);
  const aplica = T !== null && T > R.umbral_min.valor;
  const comun = { aplica, gkg_dia: R.banda_gkg_dia.valor, horas: R.horas.valor, tabla: [] as FilaPorPeso[], nivel, motivo_nivel: motivo };
  if (!aplica) return { ...comun, horas_de_carga: null, reparto: false, comidas: [], inicio: null, ejemplos_generales: null, ...traza("R3", R.umbral_min) };

  const H = T > R.corte_min.valor ? R.horas_desde_corte.valor : R.horas_hasta_corte.valor;
  const gDia = R.g_dia_por_nivel.valor[nivel];
  const reparto = !REPARTO_SOLO_ADULTOS || e.adulto === true;
  const conHora = !!e.hora_salida && ES_HORA.test(e.hora_salida);
  const S = aMin(conHora ? e.hora_salida! : SALIDA_SUPUESTA);
  const inicio = S - H * 60;
  const previaEn = previa?.desde && conHora ? aMin(previa.desde) : S - R4_IDEAL(P);
  const fin = previaEn - 120;
  const adelantar = S < aMin(R.adelantar_cena_si_antes_de.valor) ? R.adelantar_cena_min.valor : 0;
  const plantillas = plantillasDe(P);
  const raciones = R.raciones.valor;
  const gDe = (c: ComidaDelDia): Rango => {
    const tope = ES_PRINCIPAL[c] ? R.tope_comida_g.valor : R.tope_tentempie_g.valor;
    const pct = R.reparto_pct.valor[c];
    return { min: Math.min(tope, redondear((gDia.min * pct) / 100, 10)), max: Math.min(tope, redondear((gDia.max * pct) / 100, 10)) };
  };

  const comidas: FilaDeLaCarga[] = [];
  for (const dia of [-2, -1, 0]) {
    for (const c of COMIDAS_DEL_DIA) {
      const t = aMin(R.horario_comidas.valor[c]) - (dia === -1 && c === "cena" ? adelantar : 0);
      const en = dia * 1440 + t;
      if (en < inicio || en > fin) continue;
      const g = gDe(c);
      comidas.push({
        dia,
        comida: c,
        hora: conHora ? reloj(t) : null,
        pct: R.reparto_pct.valor[c],
        g,
        tope_g: ES_PRINCIPAL[c] ? R.tope_comida_g.valor : R.tope_tentempie_g.valor,
        ejemplos: ejemplosDeHidratos(g, plantillas[c], raciones),
      });
    }
  }
  const primera = comidas[0] ?? null;
  const cenaAdelantada = adelantar > 0 && comidas.some((f) => f.dia === -1 && f.comida === "cena") ? reloj(aMin(R.horario_comidas.valor.cena) - adelantar) : null;
  return {
    ...comun,
    g_dia: gDia,
    horas_de_carga: H,
    gkg_nivel: R.nivel_gkg.valor[nivel],
    reparto,
    // Un menor: ni horas ni comida a comida (C10); el total y ejemplos de una comida y de entre horas.
    comidas: reparto ? comidas : [],
    inicio: reparto && primera ? { dia: primera.dia, comida: primera.comida, hora: primera.hora } : null,
    ejemplos_generales: reparto ? null : { comida: ejemplosDeHidratos(gDe("comida"), plantillas.comida, raciones), entre_horas: ejemplosDeHidratos(gDe("merienda"), plantillas.merienda, raciones) },
    cena_adelantada: reparto ? (conHora ? cenaAdelantada : null) : null,
    sin_hora: !conHora,
    poca_fibra: R.poca_fibra.valor,
    ...traza(
      "R3",
      R.umbral_min,
      R.banda_gkg_dia,
      R.horas,
      R.corte_min,
      R.g_dia_por_nivel,
      ...(reparto ? [R.horario_comidas, R.reparto_pct] : []),
      ...(R.nivel_modo.valor === "por_respuestas" ? [R.nivel_alto_si] : [R.nivel_modo]),
    ),
  };
}


/* ── Con SU peso, en su dispositivo (VALIDACION-PESO; VALIDACION-PLAN-COMIDAS C8) ── */

/**
 * El peso que admite la calculadora (VALIDACION-PESO §4.3): fuera de 35–150 kg, sin cifra.
 * No es un parámetro del entrenador: es un límite de la validación legal.
 */
export const PESO_DE_LA_CALCULADORA: Rango = { min: 35, max: 150 };

/** Lo ÚNICO que recibe la calculadora: lo que la versión aprobada ya dice, sin peso. */
export interface BandasDeLaCalculadora {
  /** Con reparto: la banda por kilo de su nivel y sus comidas (sin gramos). */
  carga: { gkg: Rango; filas: Array<Pick<FilaDeLaCarga, "dia" | "comida" | "hora" | "pct" | "tope_g">> } | null;
  /** El desayuno del día D: el g/kg de su tramo, su tope y su plantilla. */
  desayuno: { gkg: Rango; tope_g: number | null; liquido: boolean; nombre: ComidaDelDia; desde: string | null } | null;
  /**
   * Las ideas de SU biblioteca (la copia de la versión: `entradas.parametros.R3`), para que los
   * ejemplos de la calculadora sean los mismos que los de su tabla. Sin ellas, las del sistema.
   * No es un dato de la persona: es material genérico del entrenador (VALIDACION-BIBLIOTECAS §7).
   */
  ideas?: { raciones: RacionDeHidratos[]; plantillas: PlantillasDeRaciones } | null;
}

export interface CargaConMiPeso {
  /** Lo de un día de carga, a 10 g. */
  dia: Rango | null;
  filas: Array<{ dia: number; comida: ComidaDelDia; hora: string | null; g: Rango; ejemplos: string[] }>;
  desayuno: { g: Rango; ejemplos: string[] } | null;
  /** Si algún tope ha recortado la multiplicación. */
  recortado: boolean;
}

/**
 * LA TABLA ENTERA CON EL PESO QUE ESCRIBE LA PERSONA, y solo ella (decisiones §5.4): cada
 * comida, `peso × gkg × pct / 100` a 10 g y con su tope; el desayuno, `peso × gkg` de su tramo
 * a 5 g y con su tope; los ejemplos, con la misma regla. `null` si el peso no es un número
 * entre 35 y 150 kg. La llaman la calculadora de Nexo (en el NAVEGADOR: el peso y la tabla no
 * salen del dispositivo, ni se guardan, ni los ve nadie) y la tabla general del A4 con pesos de
 * ejemplo. El servidor nunca la llama con un peso de verdad.
 */
export function cargaConMiPeso(pesoKg: number, b: BandasDeLaCalculadora, P: Parametros = PARAMETROS_POR_DEFECTO): CargaConMiPeso | null {
  if (typeof pesoKg !== "number" || !Number.isFinite(pesoKg)) return null;
  if (pesoKg < PESO_DE_LA_CALCULADORA.min || pesoKg > PESO_DE_LA_CALCULADORA.max) return null;
  const plantillas = b.ideas?.plantillas ?? plantillasDe(P);
  const raciones = b.ideas?.raciones ?? P.R3.raciones.valor;
  let recortado = false;
  const conTope = (x: number, tope: number | null) => {
    if (tope !== null && x > tope) {
      recortado = true;
      return tope;
    }
    return x;
  };
  const filas = (b.carga?.filas ?? []).map((f) => {
    const g = {
      min: conTope(redondear((pesoKg * b.carga!.gkg.min * f.pct) / 100, 10), f.tope_g),
      max: conTope(redondear((pesoKg * b.carga!.gkg.max * f.pct) / 100, 10), f.tope_g),
    };
    return { dia: f.dia, comida: f.comida, hora: f.hora, g, ejemplos: ejemplosDeHidratos(g, plantillas[f.comida], raciones) };
  });
  let desayuno: CargaConMiPeso["desayuno"] = null;
  if (b.desayuno) {
    const x = b.desayuno;
    const g = { min: conTope(redondear(pesoKg * x.gkg.min, 5), x.tope_g), max: conTope(redondear(pesoKg * x.gkg.max, 5), x.tope_g) };
    const plantilla = x.liquido ? plantillas.desayuno_d0_liquido : x.nombre === "desayuno" ? plantillas.desayuno_d0 : plantillas[x.nombre];
    desayuno = { g, ejemplos: ejemplosDeHidratos(g, plantilla, raciones) };
  }
  return {
    dia: b.carga ? { min: redondear(pesoKg * b.carga.gkg.min, 10), max: redondear(pesoKg * b.carga.gkg.max, 10) } : null,
    filas,
    desayuno,
    recortado,
  };
}
