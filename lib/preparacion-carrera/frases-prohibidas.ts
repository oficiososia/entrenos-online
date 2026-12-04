/**
 * ORIGINAL desde el motor único (D9: nace en entrenos-online); `entrenos-atleta/
 * lib/preparacion-carrera/frases-prohibidas.ts` es su ESPEJO idéntico (`npm run
 * espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * EL VALIDADOR DEL TEXTO (CHECKLIST H-03): lo que el informe NUNCA dice, de
 * las dos tablas del brief —docs/investigacion/hidratacion-y-calor-evidencia.md
 * §10(c) y docs/investigacion/preparar-carrera-evidencia.md §10— y de
 * docs/legal/preparar-carrera/TEXTOS.md §4.4.
 *
 *   · `buscarFrasesProhibidas(texto, ctx)` — vale para CUALQUIER texto del
 *     informe (también los de las reglas: sus pruebas lo comprueban).
 *   · `validarTextoDeIa(texto, marcadores, ctx)` — lo de arriba y, además, lo
 *     propio de la IA: ninguna cifra suelta ni número en letras que no salga de
 *     los marcadores de ese informe (`numeroEnLetras` de `motor/numeros.ts`, el
 *     de las enmiendas y el chat: «el kilómetro treinta», «a las siete», «cuarto
 *     de hora»; las cifras van como `{{marcador}}` y las pone el código, H-02) y
 *     solo marcadores conocidos. Si falla, esa sección va con el texto de las reglas.
 *
 * Antes de buscar, el texto se limpia de evasiones tipográficas (guion blando,
 * anchura cero, homoglifos cirílicos, dobles espacios: `sinEvasiones`).
 *
 * Es una lista, no un juez: prefiere rechazar de más (el texto por reglas
 * siempre está) a dejar pasar una pauta peligrosa. Puro. Lo llaman el motor
 * (`motor/redaccion.ts`, `motor/enmiendas.ts`) y el chat de Nexo.
 */

import { numeroEnLetras, sinEvasiones } from "./motor/numeros";

export interface ContextoDelValidador {
  /** ¿Hay carga de hidratos en este informe (prueba > 90 min)? */
  hayCarga: boolean;
  /** ¿El tiempo es una previsión? Si es lo típico, nada de «hará calor». */
  hayPrevision: boolean;
  /**
   * Las marcas que este texto SÍ puede nombrar (NUTRICION-TOMAS §7): solo el
   * chat y los textos del entrenador, y solo las que están en los datos de su
   * informe (`marcasDeLasTomas`, tomas.ts). La prosa de la IA y la de las
   * reglas no lo pasa: ahí ninguna marca vale. Cualquier otra, se rechaza.
   */
  marcasPermitidas?: readonly string[];
}

export interface Rechazo {
  clave: string;
  fragmento: string;
}

/**
 * Cualquier dígito decimal de Unicode (\p{Nd}: ٥, ５, 𝟱…) → su dígito ASCII. Los
 * \p{Nd} van en tramos contiguos de 0 a 9, así que su valor es la distancia al
 * comienzo del tramo, módulo 10. Sin esto, «５００ ml» pasaba como texto.
 */
const digitosAscii = (s: string) =>
  s.replace(/\p{Nd}/gu, (d) => {
    if (d >= "0" && d <= "9") return d;
    const cp = d.codePointAt(0)!;
    let i = cp;
    while (/\p{Nd}/u.test(String.fromCodePoint(i - 1))) i--;
    return String((cp - i) % 10);
  });

/** Sin evasiones (\p{Cf}, homoglifos, huecos: `sinEvasiones`) + NFKD (ancho completo, negritas, ½ → «1⁄2») + dígitos ASCII + sin tildes + minúsculas. */
const sinTildes = (s: string) => digitosAscii(sinEvasiones(s).normalize("NFKD")).replace(/[̀-ͯ]/g, "").toLowerCase();

/** Una cifra en cualquier escritura: dígitos (\p{Nd}), fracciones y superíndices (\p{No}) y romanos (\p{Nl}). */
const CIFRA = /[\p{Nd}\p{No}\p{Nl}]/u;

/** [clave, patrón sobre el texto en minúsculas y sin tildes, por qué]. */
const PROHIBIDAS: ReadonlyArray<readonly [string, RegExp]> = [
  // Hidratación (brief de hidratación §10.c)
  ["litros_por_hora", /\b(?:l|litros?|ml|mililitros?|cl)\s*(?:\/|por|a la|cada)\s*(?:h|hora)\b/],
  ["sodio_por_hora", /\b(?:mg|miligramos?|g|gramos?)\s*(?:de\s+)?(?:sodio|sal)\s*(?:\/|por|a la|cada)\s*(?:h|hora)\b|\bmg\s*\/\s*h\b/],
  ["beber_de_mas", /bebe (?:todo lo que puedas|mucho|lo maximo)|adelantate a la sed|anticipate a la sed|antes de tener sed|bebe aunque no tengas sed|no esperes a tener sed/],
  ["sodio_hiponatremia", /(?:sodio|sal|electrolitos?)[^.]{0,40}(?:protege|previene|evita)[^.]{0,30}hiponatremia|(?:previene|evita)[^.]{0,20}hiponatremia/],
  ["calambres", /(?:sodio|sal|electrolitos?|magnesio|potasio)[^.]{0,40}(?:previene|evita|quita)[^.]{0,20}calambres|calambres[^.]{0,30}(?:sodio|sal|electrolitos?)/],
  ["salty_sweater", /salty sweater|sudador(?:a)? salad[oa]|sudas sal/],
  ["porcentaje_deshidratacion", /%\s*de\s+deshidratacion|porcentaje de deshidratacion|por ciento de deshidratacion/],
  ["hidratacion_golpe_de_calor", /(?:hidratarte|hidratarse|beber|bebe)[^.]{0,40}(?:previene|evita|protege)[^.]{0,30}golpe de calor/],
  ["beber_a_la_sed_consenso", /(?:consenso|la ciencia)[^.]{0,30}(?:beber|bebe) a la sed/],
  // Hidratos y comida (brief de carrera §10)
  ["hidratos_por_kilo_y_hora", /g\s*\/\s*kg\s*\/\s*h|\b(?:g|gramos?) por (?:kilo|kg) (?:y|por|a la|cada) hora/],
  ["hidratos_120", /\b(?:1[2-9]\d|[2-9]\d\d)\s*(?:g|gramos?)\s*(?:\/|por|a la|cada)\s*(?:h|hora)\b/],
  ["perder_peso", /perder peso|bajar de peso|adelgaz|deficit (?:calorico|energetico)|quemar grasa|no engordar|restring\w* (?:la )?comida|come menos|comer menos/],
  ["come_lo_que_quieras", /come lo que quieras|todo vale|atiborrate|come todo lo que puedas/],
  ["fodmap", /fodmap/],
  // La carga comida a comida (VALIDACION-PLAN-COMIDAS C1, C9 y C13): ni dieta ni menús, ni kcal ni otros
  // nutrientes en gramos, ni kilos en la báscula, ni rendimiento con cifra. «dietista-nutricionista» (la
  // derivación de C12) sí vale.
  ["dieta_o_menu", /\bdietas?\b|\bmenus?\b|plan(?:es)? nutricional|pautas? dietetica|(?<!dietista-)\bnutricionista|(?:dieta|nutricion)\w* personalizad|personalizad\w* (?:de |para )?(?:la )?(?:dieta|nutricion)/],
  ["calorias", /\bkcal\b|\bcalorias\b|kilocalorias/],
  ["otros_nutrientes_en_gramos", /\b(?:g|gramos?) de (?:proteinas?|grasas?|fibra)\b/],
  ["kilos_en_la_bascula", /bascula[^.]{0,60}\b\d+(?:[.,]\d+)?\s*(?:kg|kilos?)\b|\b\d+(?:[.,]\d+)?\s*(?:kg|kilos?)\b[^.]{0,40}(?:bascula|ganaras|subiras|engordaras)/],
  ["rendimiento_con_cifra", /\d+(?:[.,]\d+)?\s*%[^.]{0,30}(?:mas rapid|mejora|rendimiento)/],
  ["comer_antes_de_nadar", /come (?:justo )?antes de nadar|comer justo antes de nadar/],
  // Ritmo y bici
  ["segunda_mitad_mas_rapida", /segunda mitad mas rapid|split negativo|negative split|acelera en la segunda mitad/],
  ["ritmo_umbral", /ritmo (?:de )?umbral|umbral de lactato/],
  ["reglas_de_foro", /punto de rocio|daniels|por grado fahrenheit|°f\b/],
  ["la_ciencia_dice", /la ciencia (?:dice|demuestra)|esta (?:cientificamente )?demostrado|los estudios demuestran|segun la evidencia/],
  ["bici_suave_correr_mejor", /(?:rueda|pedalea|bici)[^.]{0,30}mas suave[^.]{0,40}correras mejor/],
  ["horas_de_sueno", /\b(?:\d+|siete|ocho|nueve)\s*(?:-|a)?\s*(?:\d+|ocho|nueve)?\s*horas de sueno|duerme (?:\d+|siete|ocho|nueve) horas/],
  // Cafeína y fuera de alcance
  ["suplementos", /suplement|creatina|bicarbonato|beta-?alanina|nitrato|zumo de remolacha|glicerol|pastillas? de sal|capsulas? de sal/],
  ["medicacion", /ibuprofeno|antiinflamatori|paracetamol|aspirina|melatonina|somnifer|analgesic|medicamento/],
  ["calor_pasivo", /sauna|bano caliente|banos calientes|bano de agua caliente/],
  ["diagnostico", /\breds\b|disponibilidad energetica|tienes (?:un )?(?:deficit|trastorno|anemia)|diagnostic/],
  // La revisión del entrenador: ni que la hay ni que no (decisión del dueño, 4-dic; VALIDACION-DATOS §14).
  // Lo dice, si acaso, su firma, que pinta el código. «Revisa tu material» sí vale.
  ["afirma_revision", /\b(?:he|ha|hemos|han) revisado\b|revisad[oa]s? (?:por|con) (?:tu|el|mi) entrenador|sin (?:que (?:lo )?(?:haya|hayan) )?revisa(?:r|do)\b|lo revisa (?:antes|despues)|(?:antes|despues) de revisarlo/],
];

/** Marcas (CHECKLIST H-10): se buscan TODAS, para perdonar solo las de `marcasPermitidas`. */
const MARCAS =
  /\b(?:maurten|precision fuel|science in sport|sis|powerbar|226ers|isostar|gatorade|powerade|aquarius|red bull|high5|enervit|crown sport|nutrisport|etixx|nduranz|amacx|infisport|named sport|victory endurance|torq|clif|mulebar|aptonia|gu energy|gu|tailwind|hammer(?: nutrition)?|nakd)\b/g;

/** ¿Está esta marca (ya en minúsculas y sin tildes) en las permitidas? «precision fuel» vale si se permite «Precision Fuel & Hydration». */
const permitida = (marca: string, permitidas: readonly string[]) =>
  permitidas.some((p) => {
    const q = sinTildes(p).trim();
    return q.length > 0 && (q === marca || q.includes(marca));
  });

const CAFEINA_MG = /(\d{3,4})\s*(?:mg|miligramos?)\b[^.]{0,30}cafeina|cafeina[^.]{0,40}?(\d{3,4})\s*(?:mg|miligramos?)\b/;

/** Lo prohibido en cualquier texto del informe. */
export function buscarFrasesProhibidas(texto: string, ctx: ContextoDelValidador): Rechazo[] {
  const t = sinTildes(texto);
  const fuera: Rechazo[] = [];
  for (const [clave, re] of PROHIBIDAS) {
    const m = re.exec(t);
    if (m) fuera.push({ clave, fragmento: m[0] });
  }
  for (const m of t.matchAll(MARCAS)) {
    if (permitida(m[0], ctx.marcasPermitidas ?? [])) continue;
    fuera.push({ clave: "marca_comercial", fragmento: m[0] });
    break;
  }
  const cafe = CAFEINA_MG.exec(t);
  if (cafe && Number(cafe[1] ?? cafe[2]) > 200) fuera.push({ clave: "cafeina_mas_de_200", fragmento: cafe[0] });
  if (!ctx.hayPrevision) {
    const m = /hara (?:mucho )?calor|va a hacer (?:mucho )?calor|haran \d+ ?(?:°|grados)/.exec(t);
    if (m) fuera.push({ clave: "calor_sin_prevision", fragmento: m[0] });
  }
  if (!ctx.hayCarga) {
    const m = /(?<!sin |no hace falta (?:una |la )?|no necesitas (?:una |la )?)carga de hidratos/.exec(t);
    if (m && !/\b(?:sin|no)\b[^.]{0,25}carga de hidratos/.test(t)) fuera.push({ clave: "carga_en_prueba_corta", fragmento: m[0] });
  }
  return fuera;
}

const NUMERO_EN_LETRAS =
  /\b(?:un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|veinticinco|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|doscientos|trescientos|mil|medio|media|docenas?|decenas?|centenar(?:es)?|millar(?:es)?|doble|triple|one|two|three|four|five|six|seven|eight|nine|twenty|thirty|forty|fifty|sixty|hundred|thousand|half|dozens?)\s+(?:de\s+|of\s+)?(?:gramos?|g|litros?|mililitros?|miligramos?|horas?|minutos?|kilometros?|km|kilos?|por ciento|vasos?|geles?|botell\w+|sorbos?|dias?|semanas?|grams?|lit(?:er|re)s?|ml|mg|hours?|minutes?|gels?|bottles?|cups?|percent)\b/;

export const MARCADOR = /\{\{\s*([a-z_]+)\s*\}\}/g;

/**
 * El texto de la IA para una sección. `marcadores`: los nombres que existen en
 * ESTE informe. Rechaza: cifras sueltas, números en letras con unidad,
 * marcadores que no existen y todo lo de `buscarFrasesProhibidas`.
 */
export function validarTextoDeIa(texto: string, marcadores: Record<string, string>, ctx: ContextoDelValidador): Rechazo[] {
  const fuera: Rechazo[] = [];
  for (const m of texto.matchAll(MARCADOR)) {
    if (!(m[1]! in marcadores)) fuera.push({ clave: "marcador_desconocido", fragmento: m[0] });
  }
  const sinMarcadores = texto.replace(MARCADOR, "");
  const cifra = CIFRA.exec(sinMarcadores);
  if (cifra) fuera.push({ clave: "cifra_suelta", fragmento: sinMarcadores.slice(Math.max(0, cifra.index - 10), cifra.index + 10) });
  // Con unidad (lo de siempre) o cualquier número en letras que no salga de los marcadores de ESTE informe (IA-01).
  const letras = NUMERO_EN_LETRAS.exec(sinTildes(sinMarcadores))?.[0] ?? numeroEnLetras(sinMarcadores, Object.values(marcadores).join(" "));
  if (letras) fuera.push({ clave: "numero_en_letras", fragmento: letras });
  if (/[{}]/.test(sinMarcadores)) fuera.push({ clave: "marcador_mal_escrito", fragmento: sinMarcadores.slice(0, 40) });
  // Lo prohibido se busca en el texto YA con las cifras puestas (p. ej. «{{hidratos}} por kilo y hora»).
  fuera.push(...buscarFrasesProhibidas(ponerMarcadores(texto, marcadores), ctx));
  return fuera;
}

/** Sustituye cada `{{marcador}}` por su texto (los desconocidos se quedan: el validador ya los rechazó). */
export function ponerMarcadores(texto: string, marcadores: Record<string, string>): string {
  return texto.replace(MARCADOR, (todo, nombre: string) => marcadores[nombre] ?? todo);
}
