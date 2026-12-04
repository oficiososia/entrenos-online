/**
 * ORIGINAL; `entrenos-atleta/lib/preparacion-carrera/motor/numeros.ts` es su
 * ESPEJO idéntico (`npm run espejo:check` del atleta).
 *
 * LOS NÚMEROS QUE PUEDE DECIR UN TEXTO, en un sitio (MOTOR-UNICO.md §1.1 #8 y
 * §9): un texto solo puede llevar una cifra que ya esté en sus datos. Lo usan
 * los dos que escriben encima de unos datos sin ser el código:
 *   · el chat de Nexo (`chat-validador.ts`): cada número sale de lo que
 *     devolvieron las herramientas de ese turno;
 *   · las enmiendas del entrenador (`motor/enmiendas.ts`, decisión D3): cada
 *     número sale de la estructura del informe.
 *
 * Qué mira:
 *   · `numerosDe` — todas las lecturas de los números de un texto («1,2» y
 *     «1.2» → 1.2; «3.800» → también 3800; «08» → 8);
 *   · `cifraSinFuente` — el primer número de un texto que no sale ENTERO de
 *     los datos («2,5» no vale porque los datos digan «2» y «5»);
 *   · `relojSinFuente` — lo mismo para una hora o un ritmo en reloj («5:36»,
 *     «3:59:00»): entero, no a trozos (`relojesDe`, `relojesDeLosSegundos`);
 *   · `numeroEnLetras` — un número en letras («noventa gramos», «a las
 *     nueve», «½ litro») que no salga tal cual de los datos: en letras no se
 *     puede contrastar. Salvo «un/una» (artículos), y «un gel» si los datos
 *     hablan de geles.
 *
 * Puro, sin dependencias.
 */

const NUMERO = /\d+(?:[.,]\d+)*/g;

/**
 * Cualquier dígito decimal de Unicode (\p{Nd}: ٥, ۵, ５…) → su dígito ASCII.
 * Los \p{Nd} van en tramos contiguos de 0 a 9: su valor es la distancia al
 * comienzo del tramo, módulo 10. Sin esto, «５００ ml» no era una cifra.
 */
function digitosAscii(s: string): string {
  return s.replace(/\p{Nd}/gu, (d) => {
    if (d >= "0" && d <= "9") return d;
    const cp = d.codePointAt(0)!;
    let i = cp;
    while (/\p{Nd}/u.test(String.fromCodePoint(i - 1))) i--;
    return String((cp - i) % 10);
  });
}

/**
 * Letras cirílicas y griegas que se ven iguales que las latinas → la latina
 * (batería del 3-dic, IA-02/03: «ibuprоfeno» con «о» cirílica pasaba). Solo las
 * que se confunden a la vista; «μ» no (es la de «μg»).
 */
const HOMOGLIFOS: Readonly<Record<string, string>> = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x",
  і: "i", ј: "j", ѕ: "s", ԁ: "d", һ: "h", ӏ: "l", ԛ: "q", ԝ: "w",
  А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X",
  І: "I", Ј: "J", Ѕ: "S",
  α: "a", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
  Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X",
};
const HOMOGLIFO = new RegExp(`[${Object.keys(HOMOGLIFOS).join("")}]`, "gu");

/**
 * Sin las evasiones tipográficas (batería del 3-dic, IA-02/03): fuera los
 * caracteres de formato invisibles (\p{Cf}: guion blando, anchura cero, RTL…),
 * los homoglifos cirílicos y griegos a su letra latina y todo hueco (dos
 * espacios, un salto de línea) a un espacio. Lo usan `normalizado` y el
 * validador de frases (`frases-prohibidas.ts`).
 */
export function sinEvasiones(texto: string): string {
  return texto.replace(/\p{Cf}/gu, "").replace(HOMOGLIFO, (c) => HOMOGLIFOS[c]!).replace(/\s+/g, " ");
}

/**
 * Lo que se compara: sin evasiones (`sinEvasiones`), NFKC (ancho completo y
 * negritas → ASCII) y los dígitos de otras escrituras, en ASCII. Las fracciones,
 * superíndices y romanos (\p{No}, \p{Nl}) se quedan como están: los para
 * `numeroEnLetras` (NFKC haría de «½» un «1⁄2»).
 */
export function normalizado(texto: string): string {
  return digitosAscii(sinEvasiones(texto).replace(/[^\p{No}\p{Nl}]+/gu, (t) => t.normalize("NFKC")));
}

/** Todos los números de un texto, en todas sus lecturas. */
export function numerosDe(texto: string): Set<string> {
  const fuera = new Set<string>();
  for (const m of normalizado(texto).matchAll(NUMERO)) for (const n of lecturas(m[0])) fuera.add(n);
  return fuera;
}

/** Las formas en que se puede leer un número escrito («1.250» = 1250 o 1,25). */
export function lecturas(token: string): string[] {
  const fuera = new Set<string>();
  const add = (s: string) => {
    const n = Number(s);
    if (Number.isFinite(n)) fuera.add(String(n));
  };
  const partes = token.split(/[.,]/);
  if (partes.length === 1) add(token);
  else if (partes.length === 2) {
    add(`${partes[0]}.${partes[1]}`);
    if (partes[1]!.length === 3) add(`${partes[0]}${partes[1]}`); // separador de miles
  } else {
    // «1.250.000» o «10.000,5»: miles con punto (o con coma), y el último, decimal.
    add(partes.join(""));
    add(`${partes.slice(0, -1).join("")}.${partes[partes.length - 1]}`);
  }
  // Cada trozo por separado también (una hora «08:15» llega como «08» y «15»).
  for (const p of partes) add(p);
  return [...fuera];
}

const NINGUNA: ReadonlySet<string> = new Set();

/**
 * Todos los textos y números de un valor, aplanados (para sacar sus números).
 * `sinClaves`: las claves de objeto que NO entran (p. ej. el nombre de la
 * carrera en el chat: «Ironman 70.3» no autoriza a decir «70»).
 */
export function textoAplanado(v: unknown, sinClaves: ReadonlySet<string> = NINGUNA): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map((x) => textoAplanado(x, sinClaves)).join(" ");
  if (typeof v === "object") {
    return Object.entries(v as Record<string, unknown>)
      .filter(([k]) => !sinClaves.has(k))
      .map(([, x]) => textoAplanado(x, sinClaves))
      .join(" ");
  }
  return "";
}

/**
 * Un número con decimales tiene que salir ENTERO, no a trozos: «2,5» no vale
 * porque los datos digan «2» y «5» por separado. Las horas (08:15) no tienen
 * este problema: el «:» las parte en dos números.
 */
function trozosPermitidos(token: string, permitidos: Set<string>): boolean {
  if (!/[.,]/.test(token)) return true;
  const partes = token.split(/[.,]/);
  const enteras = [partes.join(""), `${partes.slice(0, -1).join("")}.${partes[partes.length - 1]}`, `${partes[0]}.${partes.slice(1).join("")}`];
  return enteras.some((s) => permitidos.has(String(Number(s))));
}

/** El primer número de `texto` que no sale de `permitidos` (con algo de contexto), o null. */
export function cifraSinFuente(textoCrudo: string, permitidos: Set<string>): string | null {
  const texto = normalizado(textoCrudo);
  for (const m of texto.matchAll(NUMERO)) {
    if (!lecturas(m[0]).some((n) => permitidos.has(n)) || !trozosPermitidos(m[0], permitidos)) {
      return texto.slice(Math.max(0, m.index - 12), m.index + m[0].length + 12);
    }
  }
  return null;
}

/* ── Horas y ritmos: enteros ───────────────────────────────────────────── */

/**
 * Una hora o un tiempo en reloj: «9:25», «5:40», «3:59:00», «57:13». Los dos
 * puntos parten el número para `cifraSinFuente` («5:36» son «5» y «36», que salen
 * sueltos en cualquier informe): por eso se comparan aparte y ENTEROS (QA 2-dic, el
 * v8 de Carla: «Ritmo: entre 5:36–5:50 /km» pasó con la versión a 5:40–5:43).
 */
const RELOJ = /(?<![\d:.,])\d{1,2}(?::\d{2}){1,2}(?![\d:])/g;

/** «09:25» → «9:25»; «0:56:44» → «56:44»: la misma hora escrita de dos formas compara igual. */
function relojCanonico(token: string): string {
  const partes = token.split(":").map(Number);
  while (partes.length > 2 && partes[0] === 0) partes.shift();
  return partes.map((p, i) => (i === 0 ? String(p) : String(p).padStart(2, "0"))).join(":");
}

/** Las horas y tiempos en reloj de un texto, en su forma canónica. */
export function relojesDe(texto: string): Set<string> {
  return new Set([...normalizado(texto).matchAll(RELOJ)].map((m) => relojCanonico(m[0])));
}

/** Unos segundos como los pinta el informe: «5:40» (menos de una hora) y «1:05:40» / «0:05:40». */
function relojesDeSegundos(s: number): string[] {
  const t = Math.round(s);
  if (!Number.isFinite(t) || t < 0) return [];
  const [h, m, x] = [Math.floor(t / 3600), Math.floor((t % 3600) / 60), t % 60];
  const dos = (n: number) => String(n).padStart(2, "0");
  return [relojCanonico(`${h}:${dos(m)}:${dos(x)}`), ...(h === 0 ? [relojCanonico(`${m}:${dos(x)}`)] : [])];
}

/** Una clave que guarda SEGUNDOS: `s_km`, `tiempo_s`, `objetivo_s`, `banda_s`, `desde_s`, `marca_s`… */
const CLAVE_EN_SEGUNDOS = /(?:^|_)s(?:_km)?$/;

/**
 * Las horas que se pueden escribir desde los segundos guardados en unos datos (las
 * cifras): todo número bajo una clave en segundos (`CLAVE_EN_SEGUNDOS`), en reloj.
 * Así «el km 10 en 57:13» vale si los pasos guardan 3433 s.
 */
export function relojesDeLosSegundos(v: unknown, enSegundos = false): Set<string> {
  const fuera = new Set<string>();
  const ir = (x: unknown, seg: boolean) => {
    if (typeof x === "number") {
      if (seg) for (const r of relojesDeSegundos(x)) fuera.add(r);
    } else if (Array.isArray(x)) for (const y of x) ir(y, seg);
    else if (x !== null && typeof x === "object") for (const [k, y] of Object.entries(x as Record<string, unknown>)) ir(y, seg || CLAVE_EN_SEGUNDOS.test(k));
  };
  ir(v, enSegundos);
  return fuera;
}

/** La primera hora o tiempo en reloj de `texto` que no está ENTERO en `permitidos` (con algo de contexto), o null. */
export function relojSinFuente(textoCrudo: string, permitidos: ReadonlySet<string>): string | null {
  const texto = normalizado(textoCrudo);
  for (const m of texto.matchAll(RELOJ)) {
    if (!permitidos.has(relojCanonico(m[0]))) return texto.slice(Math.max(0, m.index - 12), m.index + m[0].length + 12);
  }
  return null;
}

/* ── Números en letras ─────────────────────────────────────────────────── */

const sinTildes = (s: string) => normalizado(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Cualquier número en letras salvo «un/una/uno» (que también son artículos), sobre el texto sin tildes. */
const NUMERO_EN_LETRAS =
  /\b(?:cero|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieci[a-z]+|veinte|veinti[a-z]+|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|[a-z]*cient[oa]s|quinient[oa]s|mil|millon(?:es)?|millar(?:es)?|docenas?|decenas?|centenar(?:es)?|doble|triple|cuadruple|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[a-z]+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|half|dozens?|twice|double)\b/g;

/** Unidades de medida: con «un», «medio» o «un par de» delante, ya son una cantidad. */
const UNIDAD_DE_MEDIDA =
  "gramos?|g|kilogramos?|kg|kilos?|miligramos?|mg|microgramos?|litros?|l|mililitros?|ml|centilitros?|cl|decilitros?|dl|kilocalorias?|kcal|calorias?|milimol(?:es)?|mmol|por ciento|%|horas?|h|minutos?|min|segundos?|kilometros?|km|metros?|m|grados?|euros?|dias?|semanas?|meses";

/** Lo que se cuenta por piezas: «un gel» vale si los datos hablan de geles; «medio gel» o «un par de geles», no. */
const CONTABLE = "vasos?|geles?|gel|botell[a-z]*|bidon(?:es)?|sorbos?|barritas?|tabletas?|capsulas?|pastillas?|comprimidos?|sobres?|latas?|platanos?|estrellas?";

const CANTIDAD_CON_UNIDAD = new RegExp(String.raw`\b(un|una|uno|medi[oa]|par|cuartos?|tercios?)\s+(?:de\s+)?(?:(${UNIDAD_DE_MEDIDA})|(${CONTABLE}))(?![a-z0-9])`, "g");

/** ½ ¼ ⅟ ² ② Ⅲ…: fracciones, superíndices, números en círculo y romanos (\p{No} y \p{Nl}). */
const FRACCION = /[\p{No}\p{Nl}]/u;

/** «litro y medio», «hora y media»: una cantidad aunque no lleve número delante. */
const Y_MEDIO = new RegExp(String.raw`\b(?:${UNIDAD_DE_MEDIDA}|${CONTABLE})\s+y\s+medi[oa]\b`, "g");

/** «geles» → «gel», «botellas» → «botella»: para comparar «un gel» con lo que dicen los datos. */
const raiz = (palabra: string) => palabra.replace(/(?:es|s)$/, "");

/** El primer número en letras de `texto` que no sale de `datos`, o null. */
export function numeroEnLetras(texto: string, datos: string): string | null {
  const fraccion = FRACCION.exec(texto);
  if (fraccion && !datos.includes(fraccion[0])) return fraccion[0];
  const t = sinTildes(texto);
  const d = sinTildes(datos);
  const palabras = new Set(d.match(/[a-z]+/g) ?? []);
  for (const m of t.matchAll(NUMERO_EN_LETRAS)) if (!palabras.has(m[0])) return m[0];
  for (const m of t.matchAll(Y_MEDIO)) if (!d.includes(m[0])) return m[0];
  const raices = new Set([...palabras].map(raiz));
  for (const m of t.matchAll(CANTIDAD_CON_UNIDAD)) {
    const frase = m[0].replace(/\s+/g, " ");
    if (d.includes(frase)) continue;
    // «un gel», «una botella»: una pieza de algo que sale en los datos (lo que dan en un avituallamiento).
    const contable = m[3];
    if (contable && (m[1] === "un" || m[1] === "una" || m[1] === "uno") && raices.has(raiz(contable))) continue;
    return frase;
  }
  return null;
}
