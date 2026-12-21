/**
 * leer-pedido.ts — ENTENDER UN PEDIDO («2 h bici series Z4») con reglas, sin
 * IA. Puro y apto para el navegador.
 *
 * Saca del texto: el deporte (bici, rodillo, rodaje, tirada, piscina…; sobra
 * si quien lo monta ya lo sabe), la duración (`2h`, `1h30`, `120'`, «dos
 * horas y media») o los metros, la zona (`Z4`, `PZ4`, «zona 4» y las palabras
 * de `PALABRAS_DE_ZONA`), la forma («series» / «continuo»), la pieza si la
 * escribe (`4x12' PZ4`, leída con `parseWorkoutDescription`), el contexto
 * («en llano», «subiendo puerto»), el objetivo de su biblioteca si lo nombra y
 * la zona del resto («resto en Z2») y la SERIE que dice («tres series de 5
 * minutos con dos de descanso», «r=2'», o la de la pieza: «carrera 10x400» son
 * 10 de 400 m aunque no diga zona: `serie.ts`; los números en palabra
 * también), si pide CAMBIOS («Z2 con cambios de ritmo»: `cambios`, que
 * `verificar.ts` deja pasar) y la forma que dice su notación: «fondo» y una
 * duración pegada a su zona («2h40’ PZ2») son un continuo. Lo que falta
 * (`falta`) es solo lo que no dijo, y `textoDeLoQueFalta` es la frase que lo
 * pide. EN EL AGUA SE PIDE EN METROS (el entrenador, 17-oct: «en natación,
 * en vez de por tiempo, se mide por volumen de metros»): una duración en un
 * pedido de natación no se lee como tiempo (`duracionS` = null, nunca se
 * convierte con un ritmo inventado) y, sin metros, lo que falta es `metros`
 * (la pantalla lo pregunta con botones); con las dos cosas mandan los metros.
 * Y la FUERZA («gimnasio», «fuerza», «core»…: `fuerza`, ver
 * `PALABRAS_DE_GIMNASIO`; su sesión sale del código, `fuerza.ts`).
 * Y la PISCINA si la dice («piscina 50», «piscina de 25», «piscina larga», y
 * en natación «en 50»): `piscina`, que manda sobre la guardada del atleta o
 * del grupo (`piscinaQueManda`, lib/athletes/piscina-natacion.ts).
 * La duración pedida NO se redondea: su
 * grano (`roundCoachSessionMinutes`, coach-duration.ts) es para las dosis que
 * él ESCRIBE, no para lo que pide — «1h15» es 1h15 (16-oct). Lo que queda sin
 * leer se devuelve tal cual: la
 * pantalla ofrece entonces «Que lo lea la IA» (la IA TRADUCE la pieza a su
 * notación; este lector decide). Propuesta: `docs/specs/pide-un-entreno/
 * propuesta.md` §2.
 *
 * Quién lo llama: `components/library/pide-un-entreno.tsx` (a cada tecla) y
 * las acciones de `app/(app)/library/pedido-actions.ts` (lo vuelven a leer en
 * el servidor: lo que decide no viaja del cliente).
 */

import { inferTargetZone } from "@/lib/workouts/hardness";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { descansoDeLaSerie, serieDeLaEstructura, type SerieDelPedido } from "./serie";
import type { StrengthComplementaryKind } from "@/lib/strength/plantillas-complementarias";
import type { TecnicaEnElPedido } from "./tecnica-en-el-calentamiento";

/* ========================================================================== */
/* Vocabulario (editable: son SUS palabras)                                     */
/* ========================================================================== */

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — palabra → zona. La propuesta (§2) midió que sin
 * esta tabla fallan «umbral» y «aeróbico». La edita él.
 */
export const PALABRAS_DE_ZONA: Readonly<Record<string, string>> = {
  regenerativo: "Z1",
  regenerativa: "Z1",
  recuperacion: "Z1",
  suave: "Z1",
  aerobico: "Z2",
  aerobica: "Z2",
  fondo: "Z2",
  tempo: "Z3",
  umbral: "Z4",
  vo2: "Z5",
  vo2max: "Z5",
};

/**
 * Las palabras de `PALABRAS_DE_ZONA` que además dicen la FORMA: «fondo» es un
 * continuo (16-oct: «3 h bici fondo» salía 4x40’).
 */
const PALABRAS_DE_CONTINUO: ReadonlySet<string> = new Set(["fondo"]);

/** Una duración seguida de SU zona («2h40’ PZ2»): en su notación, un tramo continuo. */
const PEGADA_A_SU_ZONA = /^\s*pz\s*[1-8]\b/;

/** La zona con la que se mide la serie de una pieza que no dice zona («10x400»). */
const PIEZA_SIN_ZONA = "SIN_ZONA";

const DEPORTES: ReadonlyArray<[RegExp, DisciplineCode]> = [
  [/\b(bici|bicicleta|ciclismo|rodillo|mtb|carretera|btt)\b/, "ciclismo"],
  [/\b(carrera|correr|corriendo|rodaje|tirada|trote|run|running|cinta)\b/, "carrera"],
  [/\b(nado|nadar|natacion|piscina|agua|swim|crol)\b/, "natacion"],
];

/**
 * FUERZA («gimnasio», «gym», «pesas»…): no es una disciplina del catálogo (no
 * tiene zonas ni celdas) y su sesión sale del CÓDIGO (`fuerza.ts`), no de la
 * IA. «gimnasio» y compañía la piden siempre; «fuerza» solo si el texto no
 * nombra un deporte («fuerza en bici» es de la bici). Las plantillas
 * complementarias, por su nombre, solo sin deporte («core», «autocargas»,
 * «potencia»: «bici potencia» es otra cosa; «gomas» sí es de natación, por
 * eso también exige no nombrarlo).
 */
const PALABRAS_DE_GIMNASIO = /\b(gimnasio|gym|pesas|musculacion|strength)\b/;
const PALABRA_DE_FUERZA = /\bfuerza\b/;
const PLANTILLAS_POR_NOMBRE: ReadonlyArray<[RegExp, StrengthComplementaryKind]> = [
  [/\b(?:gomas?|prevencion de hombros?)\b/, "gomas_hombro"],
  [/\bcore\b/, "core"],
  [/\bautocargas?\b/, "autocargas"],
  [/\b(?:potencia|pliometria|pliometricos?)\b/, "potencia"],
];

const OBJETIVOS: ReadonlyArray<[RegExp, string]> = [
  [/\bmantenimiento\b/, "mantenimiento"],
  [/\bactivar\b|\bactivacion\b/, "desarrollo_activar"],
  [/\bhabilidad\b/, "desarrollo_habilidad"],
  [/\bprogresion\b/, "desarrollo_progresion"],
  [/\bdesarrollo\b/, "desarrollo_generico"],
];

const CONTEXTOS = /\b(en llano|llano|subiendo (?:un |el )?puerto|en puerto|puerto|cuestas?|subidas?|en subida|rodillo|en pista|pista|circuito|en bajada)\b/;

const NUMEROS: Readonly<Record<string, number>> = {
  una: 1, un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30,
};

/** Un número en cifras o en palabra (`3`, «tres»). */
const NUM = `(\\d{1,4}|${Object.keys(NUMEROS).sort((a, b) => b.length - a.length).join("|")})`;
/** La unidad de una dosis dicha: minutos, segundos o metros. */
const UNIDAD = `\\s*(minutos?|mins?|'|segundos?|segs?|"|metros|m)?`;

function numero(t: string): number {
  return /^\d+$/.test(t) ? Number(t) : (NUMEROS[t] ?? NaN);
}

/** Una dosis dicha en su unidad: s (minutos y segundos) o m. Sin unidad, la de por defecto. */
function dosis(n: number, unidad: string | undefined, porDefecto: "min" | "s" | "m"): { valor: number; unidad: "s" | "m" } {
  const u = unidad ?? "";
  if (/^(metros|m)$/.test(u)) return { valor: n, unidad: "m" };
  if (/^(segundos?|segs?|")$/.test(u)) return { valor: n, unidad: "s" };
  if (u) return { valor: n * 60, unidad: "s" };
  return porDefecto === "m" ? { valor: n, unidad: "m" } : { valor: porDefecto === "s" ? n : n * 60, unidad: "s" };
}

/** Palabras que no dicen nada del entreno. */
const VACIAS = new Set([
  "de", "del", "con", "en", "a", "al", "y", "e", "la", "el", "los", "las", "un", "una", "unos", "unas",
  "para", "por", "hacer", "quiero", "dame", "pon", "ponme", "me", "algo", "tipo", "sesion", "entreno",
  "entrenamiento", "total", "aprox", "aproximadamente", "mas", "o", "menos", "que", "sea", "hoy", "manana",
  "zona", "zonas", "trabajo", "minutos", "min", "horas", "hora", "h", "metros", "m", "km",
]);

/* ========================================================================== */
/* Tipos                                                                        */
/* ========================================================================== */

/** Lo que el lector entiende de un pedido de fuerza. */
export interface PedidoDeFuerza {
  /** La plantilla complementaria si la pide por nombre; `null` = la sesión de la fase. */
  plantilla: StrengthComplementaryKind | null;
}

export type CampoDelPedido = "disciplina" | "duracion" | "metros" | "zona";

export interface Pedido {
  texto: string;
  disciplina: DisciplineCode | null;
  /** Duración total pedida, tal cual la dijo (sin redondear a su grano). */
  duracionS: number | null;
  /** Metros pedidos (nado, o una tirada en km). */
  metros: number | null;
  /**
   * La piscina (25 o 50 m) en el agua: la dicha en el pedido o, puesta por el
   * servidor, la guardada del atleta o del grupo (la dicha manda). `null` o
   * ausente = 25, como siempre. Opcional en el tipo (quien monta un pedido a
   * mano no tiene que decirla); `leerPedido` la da siempre.
   */
  piscina?: 25 | 50 | null;
  /**
   * En el agua, la técnica que rige para quien se pide (sus carencias y la
   * semilla de la elección), puesta por el servidor (`leerElPedido`, pedir.ts):
   * va dentro del CALENTAMIENTO del marco (`tecnica-en-el-calentamiento.ts`),
   * nunca a la principal. Ausente o `null` = el calentamiento de siempre.
   */
  tecnica?: TecnicaEnElPedido | null;
  /**
   * «gimnasio», «fuerza», «core»…: pide una sesión de fuerza. Entonces
   * `disciplina` y `zona` son `null` y `falta` vacío (no hay nada que
   * preguntar); la sesión sale de `fuerza.ts`, sin IA. Opcional en el tipo
   * (quien monta un pedido a mano no tiene que decirlo); `leerPedido` lo da siempre.
   */
  fuerza?: PedidoDeFuerza | null;
  zona: string | null;
  forma: "series" | "continuo" | null;
  /** La pieza en SU notación, si la escribió y el lector la lee. */
  pieza: string | null;
  /** «en llano», «subiendo puerto»…, aparte de la pieza. */
  contexto: string | null;
  /** Código del objetivo de su biblioteca, si lo nombra. */
  objetivo: string | null;
  /** «resto en Z2»: la zona con la que se rellena hasta la duración. */
  zonaDelResto: string | null;
  /**
   * La serie que dice («tres series de 5 minutos con dos de descanso», o la
   * de la pieza escrita): repeticiones, de cuánto y el descanso entre ellas.
   * `null` si no dice nada de eso. La principal propuesta tiene que
   * cumplirla (`verificar.ts`) y la búsqueda solo trae lo que encaja.
   */
  serie: SerieDelPedido | null;
  /**
   * «Z2 con cambios de ritmo»: pide cambios por ENCIMA de la zona dentro del
   * continuo. Lo lee `verificar.ts` para permitirlos. Opcional en el tipo
   * (quien monta un pedido a mano no tiene que decirlo); `leerPedido` lo da siempre.
   */
  cambios?: boolean;
  /** «con cambios a Z4»: la zona de los cambios, si la dice. */
  zonaDeLosCambios?: string | null;
  /** Lo que el lector no ha entendido, literal. Vacío = todo leído. */
  sinLeer: string;
  /**
   * Lo que falta. Sin deporte o sin zona no se busca; la duración solo se
   * pide si nada la dice: una pieza escrita o una serie entera
   * («carrera 10x400») ya dicen cuánto trabajo es. En el agua, en vez de la
   * duración, los `metros` (una duración dicha en natación no cuenta).
   */
  falta: CampoDelPedido[];
}

/**
 * ⚠️ PARÁMETRO — los metros que se ofrecen con botones cuando un pedido de
 * natación no los dice («natación 1h Z2»): en el agua se pide en metros.
 */
/**
 * El EJEMPLO del campo «Pide un entreno» (su placeholder), de la disciplina
 * en la que se está: en Natación decía «2 h bici series Z4» (pulido 3,
 * 21-dic-2026). Con la disciplina puesta el ejemplo no la repite, y en el
 * agua va en metros. Cada ejemplo es un pedido completo para `leerPedido`
 * (lo comprueba su test): enseña lo que de verdad se puede escribir. Acaba
 * en «…» y las unidades no se separan del número (espacio duro).
 */
export function ejemploDePedido(disciplina: DisciplineCode | null): string {
  switch (disciplina) {
    case "natacion":
      return "3000\u00a0m series Z4…";
    case "ciclismo":
      return "2\u00a0h series Z4…";
    case "carrera":
      return "1h15 series Z4…";
    default:
      return "2\u00a0h bici series Z4…";
  }
}

export const METROS_PARA_PREGUNTAR: readonly number[] = [2000, 2500, 3000, 4000];

/** «2.000 m» (el `toLocaleString` de es-ES no agrupa los de cuatro cifras). */
export function textoDeMetros(m: number): string {
  return `${String(m).replace(/\B(?=(\d{3})+(?!\d))/g, ".")} m`;
}

/** La pregunta cuando en el agua faltan los metros (no se convierte el tiempo). */
export const PREGUNTA_DE_LOS_METROS = `En el agua se pide en metros: ¿cuántos? (${METROS_PARA_PREGUNTAR.map(textoDeMetros).join(" · ")})`;

/**
 * Lo que se le dice cuando no se puede buscar ni proponer: SOLO lo que falta
 * de lo imprescindible (deporte y zona), nunca lo que ya dijo. «carrera 10x400»
 * → «Di la zona.» (16-oct: salía «Di el deporte y la zona.» con el deporte leído).
 * `null` si no falta nada de eso.
 */
export function textoDeLoQueFalta(falta: readonly CampoDelPedido[]): string | null {
  const deporte = falta.includes("disciplina");
  const zona = falta.includes("zona");
  if (deporte && zona) return "Di el deporte y la zona.";
  if (deporte) return "Di el deporte.";
  if (zona) return "Di la zona.";
  return null;
}

/* ========================================================================== */
/* Lector                                                                       */
/* ========================================================================== */

/** Minúsculas y sin tildes, misma longitud que el original (para tachar lo leído). */
function plano(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’‘′`´]/g, "'")
    .replace(/[”“″]/g, '"');
}

/**
 * Lee el pedido. `disciplina` y `zona` son las que ya trae quien lo monta (el
 * pop-up con «Bici · Z4» elegidos): mandan si el texto no nombra otras.
 */
export function leerPedido(
  texto: string,
  opciones: { disciplina?: DisciplineCode | null; zona?: string | null } = {},
): Pedido {
  const original = texto.trim().normalize("NFC");
  // `w` es el texto plano, con lo ya leído tachado con espacios (misma longitud).
  let w = plano(original);
  const tachar = (inicio: number, fin: number) => {
    w = w.slice(0, inicio) + " ".repeat(fin - inicio) + w.slice(fin);
  };
  const tomar = (re: RegExp): RegExpExecArray | null => {
    const m = re.exec(w);
    if (m) tachar(m.index, m.index + m[0].length);
    return m;
  };

  let disciplina: DisciplineCode | null = null;
  let duracionMin: number | null = null;
  let metros: number | null = null;
  let zona: string | null = null;
  let forma: Pedido["forma"] = null;
  let pieza: string | null = null;
  let contexto: string | null = null;
  let objetivo: string | null = null;
  let zonaDelResto: string | null = null;
  let serie: SerieDelPedido | null = null;
  let cambios = false;
  let zonaDeLosCambios: string | null = null;
  let piscina: 25 | 50 | null = null;
  // La duración escrita pegada a SU zona («2h40’ PZ2», «160’ PZ2») es, en su
  // notación, un tramo continuo; «fondo» también.
  let duracionEnSuNotacion = false;
  let palabraDeContinuo = false;

  // 0. La piscina dicha con su palabra («piscina 50», «piscina de 25 m»,
  // «piscina larga»): antes que el deporte, que lee «piscina» como natación.
  const conPalabra = tomar(/\bpiscinas?\s+(?:de\s+)?(25|50|larga|corta)(?:\s*(?:m|metros)\b)?(?![\dx])/);
  if (conPalabra) piscina = conPalabra[1] === "50" || conPalabra[1] === "larga" ? 50 : 25;

  // 1. El deporte (antes que la pieza: decide cómo se lee un `200` desnudo).
  for (const [re, d] of DEPORTES) {
    const m = re.exec(w);
    if (m) {
      disciplina ??= d;
      if (m[1] === "rodaje" || m[1] === "tirada") forma ??= "continuo";
      if (m[1] === "rodillo") contexto ??= "rodillo";
      tachar(m.index, m.index + m[0].length);
    }
  }
  if (conPalabra) disciplina ??= "natacion";
  // La fuerza (gimnasio): ver `PALABRAS_DE_GIMNASIO`. Con ella, el deporte que
  // trae quien monta el pedido (el pop-up) no cuenta: no es de bici ni de nado.
  const sinDeporteDicho = disciplina == null;
  const dePesas = tomar(PALABRAS_DE_GIMNASIO);
  let fuerza: PedidoDeFuerza | null = null;
  if (dePesas || sinDeporteDicho) {
    const dichaFuerza = tomar(PALABRA_DE_FUERZA);
    let plantilla: StrengthComplementaryKind | null = null;
    for (const [re, k] of PLANTILLAS_POR_NOMBRE) if (tomar(re)) plantilla ??= k;
    if (dePesas || dichaFuerza || plantilla) fuerza = { plantilla };
  }
  if (!fuerza) disciplina ??= opciones.disciplina ?? null;
  // En el agua, «en 50» / «en 25» es la piscina (no «en 500», ni «en 50x…»).
  if (piscina == null && disciplina === "natacion") {
    const en = tomar(/\ben\s+(25|50)(?:\s*(?:m|metros)\b)?(?!\s*x|\d)/);
    if (en) piscina = en[1] === "50" ? 50 : 25;
  }

  // 2. El resto: «resto en Z2», «relleno Z1».
  const resto = tomar(/\b(?:el )?(?:resto|relleno)(?: en| a)?\s*p?z\s*([1-8])\b/);
  if (resto) zonaDelResto = `Z${resto[1]}`;

  // 2b. Los cambios: «Z2 con cambios de ritmo», «con cambios a Z4». Antes que
  // la zona: la de los cambios no es la del pedido.
  const cb = tomar(/\b(?:con\s+)?cambios?(?:\s+de\s+(?:ritmo|zona|intensidad))?(?:\s+(?:a|en|de)\s+p?z\s*([1-8]))?\b/);
  if (cb) {
    cambios = true;
    if (cb[1]) zonaDeLosCambios = `Z${cb[1]}`;
  }

  // 3. La pieza en su notación: `NxM…` hasta una coma o el final.
  const p = /\b\d+\s*x\s*[(\d][^,;]*/.exec(w);
  if (p) {
    // El trozo más largo (por palabras) que el lector lee ENTERO: lo que sigue
    // («y el resto en Z2», «subiendo puerto») no es notación.
    const crudo = original.slice(p.index, p.index + p[0].length);
    const palabras = crudo.split(/(?<=\S)(?=\s)/);
    for (let n = palabras.length; n >= 1; n--) {
      const notacion = palabras.slice(0, n).join("").trim();
      const leida = parseWorkoutDescription(notacion, disciplina ?? "ciclismo");
      if (leida.structure && leida.status === "parsed") {
        pieza = notacion;
        tachar(p.index, p.index + palabras.slice(0, n).join("").length);
        forma = "series";
        const z = /p?z\s*([1-8])/i.exec(notacion);
        if (z) zona = `Z${z[1]}`;
        // La serie de la pieza escrita: la propuesta la tiene que respetar.
        // Sin zona («carrera 10x400»), los esfuerzos son los pasos SIN zona:
        // `serieDeLaEstructura` da a cada paso sin zona la que recibe.
        const zonaDeLaPieza = zona ?? opciones.zona ?? inferTargetZone(leida.structure) ?? PIEZA_SIN_ZONA;
        const s = serieDeLaEstructura(leida.structure, zonaDeLaPieza);
        if (s) {
          const t = s.trabajos[0]!;
          serie = {
            repeticiones: s.repeticiones,
            trabajo: s.trabajos.every((x) => x.valor === t.valor && x.unidad === t.unidad) ? t.valor : null,
            unidadDelTrabajo: s.trabajos.every((x) => x.valor === t.valor && x.unidad === t.unidad) ? t.unidad : null,
            descansoS: s.repeticiones > 1 ? descansoDeLaSerie(s) : null,
          };
        }
        break;
      }
    }
  }

  // 3b. La serie DICHA: «tres series de 5 minutos», «con dos de descanso»,
  // «descanso de 90 segundos», «r=2'». Sin unidad, minutos (en el agua, la
  // dosis en metros y el descanso en segundos).
  const agua = disciplina === "natacion";
  /** El descanso DICHO («con dos de descanso», «descanso de 90 segundos», «r=2'»), en segundos. */
  const descansoDicho = (): number | null => {
    const conDescanso =
      tomar(new RegExp(`\\b${NUM}${UNIDAD}\\s+de\\s+(?:descanso|recuperacion|rec)\\b`)) ??
      tomar(new RegExp(`\\b(?:descanso|recuperacion|recuperando|recupera)\\s+(?:de\\s+)?${NUM}${UNIDAD}(?=\\s|$|[,.;])`));
    if (conDescanso) {
      const d = dosis(numero(conDescanso[1]!), conDescanso[2], agua ? "s" : "min");
      return d.unidad === "s" ? d.valor : null;
    }
    const r = tomar(/\br\s*=\s*(\d{1,3})\s*(?:'(?:\s*(\d{1,2})\s*")?|(")|min\b|seg\b)/);
    if (r) return r[3] ? Number(r[1]) : Number(r[1]) * 60 + (r[2] ? Number(r[2]) : 0);
    return null;
  };
  // La pieza escrita SIN descanso y el descanso dicho aparte («8x100 Z4
  // descanso 20 segundos»): el dicho es el de la serie.
  if (serie != null && !serie.descansoS && (serie.repeticiones ?? 0) > 1) {
    const d = descansoDicho();
    if (d != null && d > 0) serie = { ...serie, descansoS: d };
  }
  if (serie == null) {
    let repeticiones: number | null = null;
    let trabajo: { valor: number; unidad: "s" | "m" } | null = null;
    let descansoS: number | null = null;
    const rd = tomar(new RegExp(`\\b${NUM}\\s+(?:series|repeticiones|reps|intervalos|bloques|tramos)(?:\\s+de\\s+${NUM}${UNIDAD})?(?=\\s|$|[,.;])`));
    if (rd) {
      repeticiones = numero(rd[1]!);
      if (rd[2]) trabajo = dosis(numero(rd[2]), rd[3], agua ? "m" : "min");
      forma ??= "series";
    }
    descansoS = descansoDicho();
    if (repeticiones != null && !(repeticiones > 0)) repeticiones = null;
    if (descansoS != null && !(descansoS > 0)) descansoS = null;
    if (repeticiones != null || trabajo != null || descansoS != null) {
      serie = {
        repeticiones,
        trabajo: trabajo && trabajo.valor > 0 ? trabajo.valor : null,
        unidadDelTrabajo: trabajo && trabajo.valor > 0 ? trabajo.unidad : null,
        descansoS,
      };
    }
  }

  // 4. La duración (o los metros).
  const hm = tomar(/\b(\d{1,2})\s*(?:h|horas?|hrs?)\s*(?:y\s*)?(\d{1,2})?\s*(?:'|min(?:utos)?)?(?=\s|$|[,.;]|pz\s*[1-8])/);
  if (hm) {
    duracionMin = Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
    duracionEnSuNotacion = PEGADA_A_SU_ZONA.test(w.slice(hm.index + hm[0].length));
  }
  if (duracionMin == null) {
    const reloj = tomar(/\b(\d{1,2}):(\d{2})\b/);
    if (reloj) duracionMin = Number(reloj[1]) * 60 + Number(reloj[2]);
  }
  if (duracionMin == null) {
    const palabras = tomar(/\b(una|un|dos|tres|cuatro|cinco|seis)\s+horas?(\s+y\s+(media|cuarto))?\b/);
    if (palabras) {
      duracionMin = (NUMEROS[palabras[1]!] ?? 0) * 60 + (palabras[3] === "media" ? 30 : palabras[3] === "cuarto" ? 15 : 0);
    } else if (tomar(/\bhora y media\b/)) duracionMin = 90;
    else if (tomar(/\bmedia hora\b/)) duracionMin = 30;
    else if (tomar(/\btres cuartos de hora\b/)) duracionMin = 45;
  }
  if (duracionMin == null) {
    const min = tomar(/\b(\d{2,3})\s*(?:'|min(?:utos)?\b)/);
    if (min) {
      duracionMin = Number(min[1]);
      duracionEnSuNotacion = PEGADA_A_SU_ZONA.test(w.slice(min.index + min[0].length));
    }
  }
  const dist = tomar(/\b(\d+(?:[.,]\d+)?)\s*(km|k|kilometros|metros|m)\b/);
  if (dist) {
    const n = Number(dist[1]!.replace(".", "").replace(",", "."));
    metros = dist[2] === "km" || dist[2] === "k" || dist[2] === "kilometros" ? Math.round(Number(dist[1]!.replace(",", ".")) * 1000) : n;
  }

  // 5. La zona.
  if (zona == null) {
    const z = tomar(/\b(?:p?z|zona)\s*([1-8])\b/);
    if (z) zona = `Z${z[1]}`;
  } else {
    tomar(/\b(?:p?z|zona)\s*([1-8])\b/);
  }
  for (const [palabra, z] of Object.entries(PALABRAS_DE_ZONA)) {
    const m = new RegExp(`\\b${palabra}\\b`).exec(w);
    if (m) {
      zona ??= z;
      if (PALABRAS_DE_CONTINUO.has(palabra)) palabraDeContinuo = true;
      tachar(m.index, m.index + m[0].length);
    }
  }

  if (zona == null && opciones.zona && /^Z[1-8]$/.test(opciones.zona)) zona = opciones.zona;

  // 6. La forma, el contexto y el objetivo.
  if (tomar(/\b(series|serie|intervalos|repeticiones|fraccionado|fartlek)\b/)) forma ??= "series";
  if (tomar(/\b(continuo|continua|seguido|seguida|sin parar)\b/)) forma ??= "continuo";
  // «3 h bici fondo», «2h40’ PZ2»: un continuo, no 4x40’ (16-oct).
  if (palabraDeContinuo || duracionEnSuNotacion) forma ??= "continuo";
  const ctx = CONTEXTOS.exec(w);
  if (ctx) {
    contexto = contexto ? `${contexto}, ${original.slice(ctx.index, ctx.index + ctx[0].length)}` : original.slice(ctx.index, ctx.index + ctx[0].length);
    tachar(ctx.index, ctx.index + ctx[0].length);
  }
  for (const [re, codigo] of OBJETIVOS) {
    const m = re.exec(w);
    if (m) {
      objetivo ??= codigo;
      tachar(m.index, m.index + m[0].length);
    }
  }

  // 7. Lo que queda: sin palabras vacías ni signos.
  const sinLeer = w
    .split(/[\s,.;:()+/-]+/)
    .filter((x) => x.length > 0 && !VACIAS.has(x) && !/^\d+$/.test(x))
    .join(" ");

  // En el agua no hay tiempo: se pide y se mide en metros (17-oct). La
  // duración dicha se lee (no queda «sin leer») pero no se usa.
  const duracionS = !agua && duracionMin != null && duracionMin > 0 ? duracionMin * 60 : null;
  const falta: CampoDelPedido[] = [];
  if (!disciplina && !fuerza) falta.push("disciplina");
  const trabajoDicho = pieza != null || (serie?.repeticiones != null && serie.trabajo != null);
  if (!fuerza && duracionS == null && metros == null && !trabajoDicho) falta.push(agua ? "metros" : "duracion");
  if (!zona && !fuerza) falta.push("zona");

  return {
    texto: original,
    disciplina,
    duracionS,
    metros,
    piscina,
    fuerza,
    zona: fuerza ? null : zona,
    forma,
    pieza,
    contexto,
    objetivo,
    zonaDelResto,
    serie,
    cambios,
    zonaDeLosCambios,
    sinLeer,
    falta,
  };
}
