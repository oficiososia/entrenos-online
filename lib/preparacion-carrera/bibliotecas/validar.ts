/**
 * EL VALIDADOR DE UNA BIBLIOTECA DE IDEAS DE HIDRATOS (PLAN-INTEGRACION-PABLO §3.2 y §4 A3): el
 * borde por el que pasa todo lo que escribe el entrenador antes de guardarse, aprobarse o
 * copiarse a un informe. Prefiere rechazar de más: la biblioteca del sistema siempre está.
 *
 * `validarBiblioteca(entrada, opciones)` recibe lo que sea (un formulario, el `jsonb` de la base)
 * y devuelve la biblioteca LIMPIA (solo los campos del modelo) o TODOS los motivos, cada uno con
 * dónde (`alimentos[3].texto`, `plantillas.comida[1]`), una clave estable y el detalle. Reglas:
 *   · Forma (X1): solo `alimentos` y `plantillas`; en cada ración, solo los campos de
 *     `RacionDeHidratos`. Un campo más (`kcal`, `proteina_100`…) se rechaza: el modelo no tiene
 *     otros nutrientes.
 *   · Fuente: USDA (`usda.fdc_id` entero positivo, `conjunto`, `nombre_en`) o
 *     `segun_etiqueta: true`; una de las dos, nunca un producto del catálogo.
 *   · Fuente de hidratos: `hidratos_100` en (0, 100]; sólidos y piezas, al menos
 *     `MIN_HIDRATOS_100_SOLIDO`. Bebidas (ml), cualquiera > 0. Vale también para R13: después de
 *     meta, solo hidratos y bebida.
 *   · Raciones: `fija`, `paso`, `tope` > 0 (enteros en piezas), `fija` y `paso` ≤ `tope`, como
 *     mucho `TOPES.pasos` pasos; `g_por_pieza` solo y siempre en piezas; `texto_una` solo en
 *     piezas y `texto_fija` solo en g o ml.
 *   · Textos (`texto`, `texto_una`, `texto_fija` y la `clave`): un solo `{x}` (g, ml) o `{n}`
 *     (piezas) en `texto` y ninguna cifra (las pone el código); en `texto_fija`, solo la cifra de
 *     `fija`; `buscarFrasesProhibidas` (con los patrones de VALIDACION-PLAN-COMIDAS §11.3: dieta,
 *     menú, kcal, gramos de proteína…); ningún otro nutriente ni con palabras (X1); nada de plato
 *     completo (carne, pescado, huevo, aceite, guarnición: X2); ninguna marca (la lista de
 *     `frases-prohibidas.ts`, ®/™ y, si se pasan en `opciones.catalogo`, las marcas y los nombres
 *     del catálogo). El `usda.nombre_en` no se mira: es el nombre de USDA y no se enseña.
 *   · Plantillas (X3): sus claves, solo del enum `MOMENTOS`; los siete de la carga y del día D,
 *     obligatorios; `despues_de_meta`, opcional. Cada momento, de 1 a `TOPES.ideas_por_momento`
 *     ideas sin repetir; cada idea, de 1 a `TOPES.alimentos_por_idea` claves que existen y sin
 *     repetir.
 *   · Tamaño: `TOPES.bytes` (el CHECK de la migración 54) y `TOPES.alimentos`.
 *
 * Puro. Lo llaman las actions de `/competiciones/hidratos` (A5) y el motor al copiar la
 * biblioteca a un informe (A6); su salida es la que recibe `aParametros`.
 */

import { buscarFrasesProhibidas } from "@/lib/preparacion-carrera/frases-prohibidas";
import {
  MIN_HIDRATOS_100_SOLIDO,
  MOMENTOS,
  MOMENTOS_DE_LA_CARGA,
  TOPES,
  type AlimentoDeLaBiblioteca,
  type Biblioteca,
  type PlantillasDeLaBiblioteca,
} from "@/lib/preparacion-carrera/bibliotecas/biblioteca";

export interface MotivoDeRechazo {
  /** Dónde: `alimentos[3].texto`, `plantillas.comida[1]`, `biblioteca`… */
  donde: string;
  /** Una clave estable (las de `buscarFrasesProhibidas` o las de aquí). */
  clave: string;
  detalle: string;
}

export type ResultadoDeLaBiblioteca = { ok: true; biblioteca: Biblioteca } | { ok: false; motivos: MotivoDeRechazo[] };

export interface OpcionesDelValidador {
  /** El catálogo de productos (`productos_nutricion`): ni sus marcas ni sus nombres caben en una biblioteca. */
  catalogo?: ReadonlyArray<{ marca: string; nombre: string }>;
}

const CAMPOS_DE_LA_BIBLIOTECA = new Set(["alimentos", "plantillas"]);
const CAMPOS_DEL_ALIMENTO = new Set(["clave", "hidratos_100", "unidad", "g_por_pieza", "fija", "paso", "tope", "texto", "texto_una", "texto_fija", "usda", "segun_etiqueta"]);
const CAMPOS_DE_USDA = new Set(["fdc_id", "conjunto", "nombre_en"]);
const UNIDADES = new Set(["g", "ml", "pieza"]);
const MOMENTOS_VALIDOS = new Set<string>(MOMENTOS);

/** NFKD, sin marcas diacríticas y en minúsculas (como compara `frases-prohibidas.ts`). */
const normalizar = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** X1: ningún otro nutriente, ni siquiera nombrado. */
const OTRO_NUTRIENTE =
  /\b(?:proteinas?|proteic\w*|grasas?|lipidos?|fibras?|kcal|calorias?|caloric\w*|kilocalorias?|sodio|electrolitos?|vitaminas?|minerales?|hierro|magnesio|potasio|calcio|omega|colesterol|macros?|macronutrientes?)\b/;
/** X2: nada de plato completo (proteína, grasa de cocinar, guarnición). */
const PLATO_COMPLETO =
  /\b(?:pollo|pavo|ternera|cerdo|carnes?|pescados?|atun|salmon|merluza|huevos?|jamon|embutidos?|quesos?|aceite|mantequilla|nata|guarnicion|primer plato|segundo plato|plato (?:completo|combinado))\b/;
const SIMBOLO_DE_MARCA = /[®™©]/;
const CTX_DEL_VALIDADOR = { hayCarga: true, hayPrevision: true, marcasPermitidas: [] as string[] };

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const esNumero = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const esTexto = (x: unknown, max: number): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= max;
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lo que del catálogo no puede aparecer: cada marca y el nombre de cada producto (sin su variante entre paréntesis). */
function terminosDelCatalogo(catalogo: OpcionesDelValidador["catalogo"]): RegExp[] {
  const terminos = new Set<string>();
  for (const p of catalogo ?? []) {
    const marca = normalizar(p.marca ?? "").trim();
    const nombre = normalizar((p.nombre ?? "").replace(/\s*\(.*$/, "")).trim();
    if (marca.length >= 2) terminos.add(marca);
    if (nombre.length >= 4) terminos.add(nombre);
  }
  return [...terminos].map((t) => new RegExp(`(?<![\\p{L}\\p{N}])${escapar(t)}(?![\\p{L}\\p{N}])`, "u"));
}

export function validarBiblioteca(entrada: unknown, opciones: OpcionesDelValidador = {}): ResultadoDeLaBiblioteca {
  const motivos: MotivoDeRechazo[] = [];
  const mal = (donde: string, clave: string, detalle: string) => motivos.push({ donde, clave, detalle });

  if (!esObjeto(entrada)) return { ok: false, motivos: [{ donde: "biblioteca", clave: "no_es_biblioteca", detalle: "Tiene que ser un objeto con «alimentos» y «plantillas»." }] };

  let bytes = Infinity;
  try {
    bytes = new TextEncoder().encode(JSON.stringify(entrada)).length;
  } catch {
    mal("biblioteca", "no_es_json", "No se puede guardar como JSON.");
  }
  if (Number.isFinite(bytes) && bytes > TOPES.bytes) mal("biblioteca", "demasiado_grande", `Ocupa ${bytes} bytes; el tope es ${TOPES.bytes}.`);

  for (const k of Object.keys(entrada)) if (!CAMPOS_DE_LA_BIBLIOTECA.has(k)) mal(`biblioteca.${k}`, "campo_desconocido", `«${k}» no es parte de una biblioteca (solo «alimentos» y «plantillas»).`);

  const catalogo = terminosDelCatalogo(opciones.catalogo);

  /** Las reglas de cualquier texto de la biblioteca. */
  const revisarTexto = (texto: string, donde: string) => {
    for (const r of buscarFrasesProhibidas(texto, CTX_DEL_VALIDADOR)) mal(donde, r.clave, `«${r.fragmento}» no cabe en una biblioteca.`);
    const t = normalizar(texto);
    const nutriente = OTRO_NUTRIENTE.exec(t);
    if (nutriente) mal(donde, "otro_nutriente", `«${nutriente[0]}»: una biblioteca habla solo de hidratos.`);
    const plato = PLATO_COMPLETO.exec(t);
    if (plato) mal(donde, "plato_completo", `«${plato[0]}»: cada ración es una fuente de hidratos, no un plato.`);
    if (SIMBOLO_DE_MARCA.test(texto)) mal(donde, "marca_comercial", "Las ideas son genéricas: sin ®, ™ ni ©.");
    for (const re of catalogo) {
      const m = re.exec(t);
      if (m) {
        mal(donde, "producto_del_catalogo", `«${m[0]}» es del catálogo: las marcas solo salen de lo que elige la persona.`);
        break;
      }
    }
  };

  /* ── Alimentos ── */
  const alimentos: AlimentoDeLaBiblioteca[] = [];
  const claves = new Set<string>();
  const crudos = entrada.alimentos;
  if (!Array.isArray(crudos) || crudos.length === 0) mal("alimentos", "sin_alimentos", "Hace falta al menos un alimento.");
  else if (crudos.length > TOPES.alimentos) mal("alimentos", "demasiados_alimentos", `${crudos.length} alimentos; el tope es ${TOPES.alimentos}.`);
  else
    crudos.forEach((a, i) => {
      const donde = `alimentos[${i}]`;
      const antes = motivos.length;
      if (!esObjeto(a)) return mal(donde, "no_es_alimento", "Cada alimento es un objeto.");
      for (const k of Object.keys(a)) if (!CAMPOS_DEL_ALIMENTO.has(k)) mal(`${donde}.${k}`, "campo_desconocido", `«${k}» no es un campo de una ración (solo hidratos).`);

      const clave = a.clave;
      if (typeof clave !== "string" || !/^[a-z0-9_]+$/.test(clave) || clave.length > TOPES.clave) mal(`${donde}.clave`, "clave_no_valida", `Minúsculas, cifras y «_», hasta ${TOPES.clave}.`);
      else if (claves.has(clave)) mal(`${donde}.clave`, "clave_repetida", `«${clave}» ya está.`);
      else {
        claves.add(clave);
        revisarTexto(clave.replace(/_/g, " "), `${donde}.clave`);
      }

      const unidad = a.unidad;
      if (typeof unidad !== "string" || !UNIDADES.has(unidad)) return mal(`${donde}.unidad`, "unidad_no_valida", "«g», «ml» o «pieza».");
      const pieza = unidad === "pieza";

      const h = a.hidratos_100;
      if (!esNumero(h) || h <= 0 || h > 100) mal(`${donde}.hidratos_100`, "hidratos_no_validos", "Gramos de hidratos por 100: más de 0 y como mucho 100.");
      else if (unidad !== "ml" && h < MIN_HIDRATOS_100_SOLIDO) mal(`${donde}.hidratos_100`, "no_es_fuente_de_hidratos", `Menos de ${MIN_HIDRATOS_100_SOLIDO} g por 100 g: no es una fuente de hidratos.`);

      if (pieza) {
        if (!esNumero(a.g_por_pieza) || a.g_por_pieza <= 0 || a.g_por_pieza > TOPES.g_por_pieza) mal(`${donde}.g_por_pieza`, "g_por_pieza_no_valido", `Lo que pesa una pieza: más de 0 y hasta ${TOPES.g_por_pieza} g.`);
      } else if (a.g_por_pieza !== undefined) mal(`${donde}.g_por_pieza`, "campo_que_no_va", "Solo las piezas tienen «g_por_pieza».");

      const { fija, paso, tope } = a;
      const max = pieza ? TOPES.piezas : TOPES.g_o_ml;
      const cantidad = (x: unknown) => esNumero(x) && x > 0 && x <= max && (!pieza || Number.isInteger(x));
      if (!cantidad(fija) || !cantidad(paso) || !cantidad(tope))
        mal(`${donde}.fija`, "racion_no_valida", pieza ? `«fija», «paso» y «tope»: piezas enteras, de 1 a ${max}.` : `«fija», «paso» y «tope»: más de 0 y hasta ${max}.`);
      else if ((fija as number) > (tope as number) || (paso as number) > (tope as number)) mal(`${donde}.tope`, "racion_no_valida", "«fija» y «paso» no pueden pasar del «tope».");
      else if ((tope as number) / (paso as number) > TOPES.pasos) mal(`${donde}.paso`, "demasiados_pasos", `Del «paso» al «tope» caben más de ${TOPES.pasos} pasos.`);

      // Los textos: la cifra la pone el código.
      const marcador = pieza ? "{n}" : "{x}";
      const texto = a.texto;
      if (!esTexto(texto, TOPES.texto)) mal(`${donde}.texto`, "texto_no_valido", `Hace falta un texto de hasta ${TOPES.texto} caracteres.`);
      else {
        const resto = texto.split(marcador);
        if (resto.length !== 2) mal(`${donde}.texto`, "marcador_no_valido", `Lleva una vez «${marcador}», donde va la cantidad.`);
        const sin = resto.join("");
        if (/[{}]/.test(sin)) mal(`${donde}.texto`, "marcador_no_valido", `Solo «${marcador}» va entre llaves.`);
        if (/\p{Nd}/u.test(sin)) mal(`${donde}.texto`, "cifra_en_el_texto", "Sin cifras: la cantidad la pone el código.");
        revisarTexto(sin, `${donde}.texto`);
      }
      if (a.texto_una !== undefined) {
        if (!pieza) mal(`${donde}.texto_una`, "campo_que_no_va", "«texto_una» es solo de las piezas.");
        else if (!esTexto(a.texto_una, TOPES.texto)) mal(`${donde}.texto_una`, "texto_no_valido", `Hasta ${TOPES.texto} caracteres.`);
        else {
          if (/[{}]|\p{Nd}/u.test(a.texto_una)) mal(`${donde}.texto_una`, "cifra_en_el_texto", "Sin cifras ni llaves («un plátano mediano»).");
          revisarTexto(a.texto_una, `${donde}.texto_una`);
        }
      }
      if (a.texto_fija !== undefined) {
        if (pieza) mal(`${donde}.texto_fija`, "campo_que_no_va", "«texto_fija» es solo de g y ml.");
        else if (!esTexto(a.texto_fija, TOPES.texto)) mal(`${donde}.texto_fija`, "texto_no_valido", `Hasta ${TOPES.texto} caracteres.`);
        else {
          if (/[{}]/.test(a.texto_fija)) mal(`${donde}.texto_fija`, "marcador_no_valido", "Sin llaves: es la ración fija ya dicha.");
          const cifras = a.texto_fija.match(/\p{Nd}+(?:[.,]\p{Nd}+)?/gu) ?? [];
          if (cifras.some((c) => !/^[0-9]+(?:[.,][0-9]+)?$/.test(c) || Number(c.replace(",", ".")) !== fija))
            mal(`${donde}.texto_fija`, "cifra_en_el_texto", "La única cifra que puede llevar es la de «fija».");
          revisarTexto(a.texto_fija, `${donde}.texto_fija`);
        }
      }

      // La fuente: USDA o «según etiqueta», una de las dos.
      const usda = a.usda;
      const etiqueta = a.segun_etiqueta;
      if (etiqueta !== undefined && etiqueta !== true) mal(`${donde}.segun_etiqueta`, "fuente_no_valida", "«segun_etiqueta» es true o no está.");
      if ((usda === undefined) === (etiqueta === undefined)) mal(donde, "fuente_no_valida", "La fuente es USDA o «según etiqueta»: una de las dos.");
      else if (usda !== undefined) {
        if (!esObjeto(usda)) mal(`${donde}.usda`, "fuente_no_valida", "«usda» lleva «fdc_id», «conjunto» y «nombre_en».");
        else {
          for (const k of Object.keys(usda)) if (!CAMPOS_DE_USDA.has(k)) mal(`${donde}.usda.${k}`, "campo_desconocido", `«${k}» no es un campo de la fuente USDA.`);
          if (!esNumero(usda.fdc_id) || !Number.isInteger(usda.fdc_id) || usda.fdc_id <= 0) mal(`${donde}.usda.fdc_id`, "fuente_no_valida", "El «fdc_id» de FoodData Central: un entero positivo.");
          if (!esTexto(usda.conjunto, 40)) mal(`${donde}.usda.conjunto`, "fuente_no_valida", "El conjunto de USDA («SR Legacy 2018-04»…).");
          if (!esTexto(usda.nombre_en, TOPES.nombre_en)) mal(`${donde}.usda.nombre_en`, "fuente_no_valida", `El nombre de USDA, hasta ${TOPES.nombre_en} caracteres.`);
        }
      }

      if (motivos.length > antes) return;
      const u = usda as Record<string, unknown> | undefined;
      const fuente = u ? { usda: { fdc_id: u.fdc_id as number, conjunto: u.conjunto as string, nombre_en: u.nombre_en as string } } : { segun_etiqueta: true as const };
      alimentos.push({
        clave: clave as string,
        hidratos_100: h as number,
        unidad: unidad as AlimentoDeLaBiblioteca["unidad"],
        ...(pieza ? { g_por_pieza: a.g_por_pieza as number } : {}),
        fija: fija as number,
        paso: paso as number,
        tope: tope as number,
        texto: texto as string,
        ...(a.texto_una !== undefined ? { texto_una: a.texto_una as string } : {}),
        ...(a.texto_fija !== undefined ? { texto_fija: a.texto_fija as string } : {}),
        ...fuente,
      });
    });

  /* ── Plantillas ── */
  const plantillas: Partial<Record<string, string[][]>> = {};
  const crudas = entrada.plantillas;
  if (!esObjeto(crudas)) mal("plantillas", "sin_plantillas", "Hacen falta las ideas de cada momento.");
  else {
    for (const momento of Object.keys(crudas)) if (!MOMENTOS_VALIDOS.has(momento)) mal(`plantillas.${momento}`, "momento_desconocido", `«${momento}» no es un momento de la carga, del día D ni de después de meta.`);
    for (const momento of MOMENTOS_DE_LA_CARGA) if (!(momento in crudas)) mal(`plantillas.${momento}`, "falta_momento", `Faltan las ideas de «${momento}».`);
    for (const momento of MOMENTOS) {
      const ideas = crudas[momento];
      if (ideas === undefined) continue;
      const donde = `plantillas.${momento}`;
      if (!Array.isArray(ideas) || ideas.length === 0 || ideas.length > TOPES.ideas_por_momento) {
        mal(donde, "ideas_no_validas", `De 1 a ${TOPES.ideas_por_momento} ideas.`);
        continue;
      }
      const vistas = new Set<string>();
      const limpias: string[][] = [];
      ideas.forEach((idea, j) => {
        const d = `${donde}[${j}]`;
        if (!Array.isArray(idea) || idea.length === 0 || idea.length > TOPES.alimentos_por_idea || !idea.every((c) => typeof c === "string"))
          return mal(d, "idea_no_valida", `Cada idea, de 1 a ${TOPES.alimentos_por_idea} claves de alimentos.`);
        const lista = idea as string[];
        const faltan = lista.filter((c) => !claves.has(c));
        if (faltan.length > 0) mal(d, "alimento_desconocido", `No están en «alimentos»: ${faltan.join(", ")}.`);
        if (new Set(lista).size !== lista.length) mal(d, "alimento_repetido", "Un alimento, una vez por idea.");
        const huella = lista.join("|");
        if (vistas.has(huella)) mal(d, "idea_repetida", "Esa idea ya está en este momento.");
        vistas.add(huella);
        limpias.push([...lista]);
      });
      plantillas[momento] = limpias;
    }
  }

  if (motivos.length > 0) return { ok: false, motivos };
  return { ok: true, biblioteca: { alimentos, plantillas: plantillas as PlantillasDeLaBiblioteca } };
}
