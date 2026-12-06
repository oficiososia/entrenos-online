/**
 * LAS TOMAS COMO SE LEEN (NUTRICION-TOMAS.md §6 y §9): de `cifras.plan.tomas`
 * (`TomasDelPlan`, regla TM, `tomas.ts`) a las filas, los rótulos y las frases
 * FIJAS que pintan el A4 personal (`components/preparacion-carrera/informe-carrera.tsx`,
 * bloque «Tus tomas» dentro de «Hidratos, bebida y sodio») y el informe en
 * denso del entrenador (`components/competiciones/informe-denso.tsx`). Un
 * sitio para estas frases: ningún pintor escribe la suya.
 *
 * Los nombres de los productos los pone el CÓDIGO desde los datos (el
 * catálogo o lo que escribió la persona): nunca la prosa (H-10,
 * `marca_comercial`). Las frases de §9 se validan contra la ley
 * (`VALIDACION-*.md`) y, si cambian, se cambian aquí y en ningún otro sitio.
 * Nada de esto va al correo ni al push (H-05, C-08).
 *
 * NACE AQUÍ. Nexo (su informe web, que usa el mismo pintor `informe-carrera.tsx`) pinta lo mismo:
 * si lo necesita, se copia como ESPEJO idéntico y entra en `espejo:check`.
 * Puro: sin red, sin base, sin reloj, sin React.
 */

import { HIDRATOS_POR_HORA } from "./palabras-del-corredor";
import { clavesDeLosAvisosDeCafeina, textoDeAvisoDeCafeina } from "./dia-d";
import { diasDeApertura, type EntornoDelInforme, type LugarDelEntorno } from "./entorno-del-informe";
import { abiertoEn } from "./horario-osm";
import type { ProductoDelPlan, TipoDeProducto } from "./productos";
import { colorDeLaVariante, COLOR_NEUTRO, nombreDeLaVariante } from "./productos-variantes";
import { fmtEntre } from "./rango";
import type { MotivoSinCafeina, Rango } from "./reglas";
import type { CafeinaDeLasTomas, ComparacionDeLaCarrera, Toma, TomaPrevia, TomasDelPlan, TramoDeTomas } from "./tomas";

/* ── Las frases fijas (§9) ───────────────────────────────────────────────── */

export const TEXTOS_DE_LAS_TOMAS = {
  titulo: "Tus tomas",
  llevas: "Llevas",
  tambien_llevas: "También llevas",
  de_la_carrera: "Lo que da la carrera",
  para_comprar: "Para comprar lo que te falta",
  sigue_con_el_tuyo: "Si no has probado en tus entrenos el gel de la carrera, sigue con el tuyo.",
  vaso: "El agua y la isotónica en vaso de los puestos no entran en el reparto.",
  bebida: "No entra en este reparto: bebe según la sed.",
  sin_verificar: "Sin verificar: escribe las cifras de tu paquete.",
  no_entra: "No entra en este reparto.",
  cafeina: "Cafeína solo si ya la has probado en entrenos. Menores de 18, sin cafeína.",
  /** La toma de la carrera a pie que no cae junto a un puesto de agua (`Toma.agua === null`). */
  lejos_del_agua: "Lejos de un puesto de agua: lleva agua o tómalo sin prisa.",
  /** La toma de antes de la salida (`TomasDelPlan.previa`, D3 6-dic). */
  previa: "Antes de la salida, con agua que lleves.",
  /** La columna de lo que da la carrera: un hecho del plan, nunca un juicio sobre la marca (LCD arts. 9-10). */
  cuenta: "¿Cuenta en tu plan?",
  /** Al pie, siempre que se nombre una marca (VALIDACION-SALUD-CONSUMO §3.3.3). */
  marcas: "Las marcas citadas son de sus titulares. Este informe no tiene relación con ellas ni con su publicidad.",
  osm: "© OpenStreetMap contributors · openstreetmap.org/copyright",
} as const;

/**
 * Los avisos de la cafeína (VALIDACION-SALUD-CONSUMO §2.3), solo si hay
 * cafeína en el plan: el tope cuenta TODAS las fuentes (el café del
 * desayuno), con calor la EFSA no la evaluó (lo confirma el entrenador) y una
 * salida de tarde o de noche puede quitar el sueño. Las claves y las frases
 * son de `dia-d.ts` (las mismas claves van guardadas en la fila `cafeina` del
 * día D y las lee la revisión): aquí solo se piden, una vez por pintor, junto
 * a la cafeína de «Hidratos, bebida y sodio».
 */
export function avisosDeLaCafeina(o: { aplica: boolean; tope_mg: number; calor: boolean; hora_salida: string | null; tomas_mg?: number | null }): string[] {
  return clavesDeLosAvisosDeCafeina(o).map((a) => textoDeAvisoDeCafeina(a, o.tope_mg));
}

/** «Con el agua del km 5,5» (la toma va junto a ese puesto). */
export const textoJuntoAlAgua = (kmPublicado: string): string => `Junto al agua del km ${kmPublicado}: tómalo con un sorbo del puesto.`;

/** «Las cifras de cada producto son las de su envase o su fabricante a {fecha}…» (H-10). */
export function textoDeLasCifras(fecha: string | null): string {
  return fecha
    ? `Las cifras de cada producto son las de su envase o su fabricante a ${fecha}. Comprueba la etiqueta del tuyo y sus ingredientes.`
    : "Las cifras de cada producto son las de su envase. Comprueba la etiqueta del tuyo y sus ingredientes.";
}

/** El aviso `no_llega`, con las dos cifras. */
export function textoDeNoLlega(conseguido: number, banda: Rango): string {
  return `Con lo que llevas no llegas a tu banda: ≈${conseguido} g/h de ${fmtEntre(String(banda.min), String(banda.max))}. Háblalo con tu entrenador.`;
}

/** «≈ 3 mg, calculado de la sal» (el sodio derivado). */
export const textoDelSodioDerivado = (mg: number) => `≈ ${mg} mg, calculado de la sal`;

export const TIPO_DEL_PRODUCTO: Record<TipoDeProducto, string> = { gel: "gel", bebida: "bebida", barrita: "barrita", gominola: "gominolas" };
export const TRAMO_DE_LA_TOMA: Record<TramoDeTomas, string> = { bici: "bici", carrera: "a pie" };

/* ── Formatos ────────────────────────────────────────────────────────────── */

/** Minutos → «1:05» (h:mm). */
export const fmtMinutos = (m: number): string => `${Math.floor(m / 60)}:${String(Math.round(m) % 60).padStart(2, "0")}`;

/** 16.2 → «16,2»; 34 → «34». */
export const fmtKm = (km: number): string => km.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 1 });

/**
 * El nombre que se pinta: «Enervit · Liquid Gel · naranja» (marca · producto ·
 * sabor, `nombreDeLaVariante`; lo congelado antes de las variantes, «Enervit ·
 * Liquid Gel Orange»); lo escrito por la persona, su nombre o «tu gel (escrito por ti)».
 */
export function nombreDelProducto(p: ProductoDelPlan): string {
  if (p.origen === "libre") return p.nombre?.trim() ? p.nombre.trim() : `tu ${TIPO_DEL_PRODUCTO[p.tipo]} (escrito por ti)`;
  return nombreDeLaVariante(p) || TIPO_DEL_PRODUCTO[p.tipo];
}

/** Lo que hace falta para el dibujo del producto (`DibujoDelProducto`): su tipo y el color de su sabor (el neutro en la entrada libre). */
export interface DibujoDeLaToma {
  tipo: TipoDeProducto;
  color: string;
}

export const dibujoDelProducto = (p: ProductoDelPlan): DibujoDeLaToma => ({ tipo: p.tipo, color: p.origen === "libre" ? COLOR_NEUTRO : colorDeLaVariante(p) });

/** «60 ml», «45 g» o nada. */
export function unidadDelProducto(p: Pick<ProductoDelPlan, "unidad_ml" | "unidad_g">): string | null {
  if (p.unidad_ml !== null) return `${fmtKm(p.unidad_ml)} ml`;
  if (p.unidad_g !== null) return `${fmtKm(p.unidad_g)} g`;
  return null;
}

/* ── La tabla de tomas ───────────────────────────────────────────────────── */

export interface FilaDeLaToma {
  tramo: TramoDeTomas;
  /** El km («16,2», el publicado en un puesto; «5» a 0,5 km), o «—» en la bici. */
  km: string;
  /** «0:20–0:25» desde el inicio de su tramo. */
  hora: string;
  que: string;
  hidratos: string;
  /** «25 mg» o null (sin cafeína). */
  cafeina: string | null;
  donde: "tuyo" | "puesto";
  /** El dibujo del producto de la toma (`null` si no se sabe cuál). */
  dibujo: DibujoDeLaToma | null;
  /**
   * Con el agua: «Junto al agua del km 5,5…» o «Lejos de un puesto de agua: lleva
   * agua o tómalo sin prisa». null en la bici, sin puestos de agua publicados o en
   * una versión de antes.
   */
  agua: string | null;
}

const fmtHora = (r: Rango) => fmtEntre(fmtMinutos(r.min), fmtMinutos(r.max));

function filaDe(t: Toma, productos: readonly ProductoDelPlan[]): FilaDeLaToma {
  const p = productos[t.producto];
  const nombre = p ? nombreDelProducto(p) : "—";
  const tipo = p ? TIPO_DEL_PRODUCTO[p.tipo] : "producto";
  return {
    tramo: t.tramo,
    km: t.km_publicado ?? (t.km !== null ? fmtKm(t.km) : "—"),
    hora: fmtHora(t.min),
    que: t.de === "carrera" ? `${tipo[0]!.toUpperCase()}${tipo.slice(1)} del puesto · es el tuyo (${nombre})` : `Tu ${tipo} · ${nombre}`,
    hidratos: `${fmtKm(t.g)} g`,
    cafeina: t.cafeina_mg > 0 ? `${t.cafeina_mg} mg` : null,
    donde: t.de === "carrera" ? "puesto" : "tuyo",
    dibujo: p ? dibujoDelProducto(p) : null,
    agua: t.agua === undefined ? null : t.agua ? textoJuntoAlAgua(t.agua.km_publicado) : TEXTOS_DE_LAS_TOMAS.lejos_del_agua,
  };
}

/** La toma de antes de la salida: km «0», hora «−0:10», con agua que lleve. */
function filaDeLaPrevia(t: TomaPrevia, productos: readonly ProductoDelPlan[]): FilaDeLaToma {
  const p = productos[t.producto];
  return {
    tramo: "carrera",
    km: "0",
    hora: `−${fmtMinutos(t.min_antes)}`,
    que: `Tu ${p ? TIPO_DEL_PRODUCTO[p.tipo] : "producto"} · ${p ? nombreDelProducto(p) : "—"}`,
    hidratos: `${fmtKm(t.g)} g`,
    cafeina: t.cafeina_mg > 0 ? `${t.cafeina_mg} mg` : null,
    donde: "tuyo",
    dibujo: p ? dibujoDelProducto(p) : null,
    agua: TEXTOS_DE_LAS_TOMAS.previa,
  };
}

/** Todas las tomas, tramo a tramo y en orden (la de antes de la salida, la primera). */
export function filasDeLasTomas(t: Pick<TomasDelPlan, "tramos" | "productos" | "previa">): FilaDeLaToma[] {
  return [...(t.previa ? [filaDeLaPrevia(t.previa, t.productos)] : []), ...t.tramos.flatMap((x) => x.tomas.map((m) => filaDe(m, t.productos)))];
}

/** «tu banda, 60–90 gramos de hidratos por hora · con lo que llevas ≈ 72 g/h» (uno por tramo en el triatlón; entero la primera vez: juez 4-dic, I3). */
export function cabeceraDeLasTomas(t: Pick<TomasDelPlan, "tramos">): string[] {
  const tri = t.tramos.length > 1;
  return t.tramos.map((x) => `${tri ? `En ${x.tramo === "bici" ? "la bici" : "la carrera a pie"}: ` : ""}tu banda, ${fmtEntre(String(x.banda_g_h.min), String(x.banda_g_h.max), HIDRATOS_POR_HORA)} · con lo que llevas ≈ ${x.conseguido_g_h} g/h`);
}

/** Los tramos que no llegan a su banda, con su frase. */
export function avisosDeNoLlega(t: Pick<TomasDelPlan, "tramos">): string[] {
  return t.tramos.filter((x) => x.conseguido_g_h < x.banda_g_h.min).map((x) => textoDeNoLlega(x.conseguido_g_h, x.banda_g_h));
}

/* ── Llevas y también llevas ─────────────────────────────────────────────── */

export interface LoQueLleva {
  nombre: string;
  unidades: number;
  /** Las de reserva (`TM.reserva_unidades`): lo que se lleva menos lo que se toma. */
  reserva: number;
}

export function loQueLleva(t: Pick<TomasDelPlan, "llevar" | "tramos" | "productos" | "previa">): LoQueLleva[] {
  const usadas = new Map<number, number>();
  for (const x of t.tramos) for (const m of x.tomas) if (m.de === "propio") usadas.set(m.producto, (usadas.get(m.producto) ?? 0) + 1);
  if (t.previa) usadas.set(t.previa.producto, (usadas.get(t.previa.producto) ?? 0) + 1);
  return t.llevar.flatMap((l) => {
    const p = t.productos[l.producto];
    if (!p) return [];
    return [{ nombre: nombreDelProducto(p), unidades: l.unidades, reserva: Math.max(0, l.unidades - (usadas.get(l.producto) ?? 0)) }];
  });
}

/** «5 × Enervit · Liquid Gel · naranja (1 de reserva)». */
export const textoDeLoQueLleva = (l: LoQueLleva): string => `${l.unidades} × ${l.nombre}${l.reserva > 0 ? ` (${l.reserva} de reserva)` : ""}`;

/** Por qué uno suyo no entra en el reparto, con la frase fija. */
export function porQueNoEntra(p: ProductoDelPlan): string {
  if (p.tipo === "bebida") {
    const g = p.hidratos_g !== null ? ` (${fmtKm(p.hidratos_g)} g por ${p.unidad_ml !== null && p.unidad_ml >= 250 ? "botella" : "unidad"})` : "";
    return `${nombreDelProducto(p)}${g}. ${TEXTOS_DE_LAS_TOMAS.bebida}`;
  }
  if (!p.verificado) return `${nombreDelProducto(p)}. ${TEXTOS_DE_LAS_TOMAS.sin_verificar}`;
  return `${nombreDelProducto(p)}. ${TEXTOS_DE_LAS_TOMAS.no_entra}`;
}

export function tambienLleva(t: Pick<TomasDelPlan, "tambien_llevas" | "productos">): string[] {
  return t.tambien_llevas.flatMap((i) => (t.productos[i] ? [porQueNoEntra(t.productos[i]!)] : []));
}

/* ── Lo que da la carrera (claves fijas, §9) ─────────────────────────────── */

export interface FilaDeLaCarrera {
  km: string;
  /**
   * Lo que da, para la PERSONA: el texto literal de la organización y la marca
   * solo si la organización la confirma. Para el ENTRENADOR, también la
   * deducida («probablemente es…»): la marca probable no la ve el atleta (§3.3.2).
   */
  dice: string;
  /** ¿Entra en su plan? (P2: solo SU producto, confirmado y verificado; `tomas.ts`). */
  cuenta: boolean;
  /**
   * El porqué, como un hecho del plan centrado en la persona, nunca un juicio
   * de la marca (LCD arts. 9-10): «Es el que usas: cuenta como toma» · «No
   * cuenta en tu plan: no lo has probado en tus entrenos → sigue con el tuyo».
   */
  porque: string;
  /** Solo información, nunca el motivo: los gramos frente a los suyos (a la persona, solo con la marca confirmada). */
  info: string | null;
}

/** Por qué la cafeína tampoco: lo que dijo (o no puede: menor). */
const CAFEINA_TAMPOCO: Record<MotivoSinCafeina, string> = {
  no_probada: " y lleva cafeína, que no has probado",
  no_quiere: " y lleva cafeína, que no quieres tomar",
  menor: " y lleva cafeína: menores de 18, sin cafeína",
  sin_respuesta: " y lleva cafeína",
};

const gramos = (p: ProductoDelPlan | null) => (p?.hidratos_g !== null && p?.hidratos_g !== undefined ? `${fmtKm(p.hidratos_g)} g` : null);

/** Las cifras frente a las suyas, como INFORMACIÓN («Da 30 g; el tuyo, 25 g»). */
export function cifrasFrenteALasTuyas(de: ProductoDelPlan | null, suyo: ProductoDelPlan | null): string {
  if (!de || !de.verificado || !gramos(de)) return "Sin cifras confirmadas";
  return suyo && gramos(suyo) && suyo !== de ? `Da ${gramos(de)}; el tuyo, ${gramos(suyo)}` : `Da ${gramos(de)}`;
}

const SIGUE = " → sigue con el tuyo";

/**
 * Una fila de lo que da la carrera. `para`: «persona» (el A4, el PDF: sin la
 * marca deducida ni sus cifras) o «entrenador» (la revisión: con todo).
 */
export function filaDeLaCarrera(
  c: ComparacionDeLaCarrera,
  productos: readonly ProductoDelPlan[],
  cafeina: Pick<CafeinaDeLasTomas, "aplica" | "motivo">,
  para: "persona" | "entrenador" = "persona",
): FilaDeLaCarrera {
  const de = c.producto !== null ? (productos[c.producto] ?? null) : null;
  const suyo = c.frente_a !== null ? (productos[c.frente_a] ?? null) : null;
  const confirmada = c.certeza === "confirmado";
  const veLaMarca = !!de && (confirmada || para === "entrenador");
  const mg = de?.cafeina_mg ? ` (${de.cafeina_mg} mg de cafeína)` : "";
  const dice = !veLaMarca
    ? `«${c.texto_oficial}»`
    : confirmada
      ? `«${c.texto_oficial}» · ${nombreDelProducto(de!)}${mg}`
      : `«${c.texto_oficial}»; probablemente es ${nombreDelProducto(de!)}${mg}`;
  const km = c.km.map(fmtKm).join(" · ");
  const info = veLaMarca ? cifrasFrenteALasTuyas(de, suyo) : null;
  if (c.estado === "es_el_tuyo") {
    // Es (o parece) el suyo: cuenta si la organización lo confirma y la ficha está verificada (tomas.ts).
    return c.cuenta
      ? { km, dice, cuenta: true, porque: "Es el que usas: cuenta como toma", info: null }
      : { km, dice, cuenta: false, porque: `No cuenta en tu plan: la organización no confirma qué producto es${SIGUE}`, info };
  }
  const llevaCafeina = (de?.cafeina_mg ?? 0) > 0 || c.estado === "con_cafeina_no" || c.estado === "con_cafeina_segunda_mitad";
  const tampoco = llevaCafeina && !cafeina.aplica ? CAFEINA_TAMPOCO[cafeina.motivo ?? "sin_respuesta"] : "";
  return { km, dice, cuenta: false, porque: `No cuenta en tu plan: no lo has probado en tus entrenos${tampoco}${SIGUE}`, info };
}

/** ¿Nombra alguna marca lo que ve la persona? (Entonces, el pie de las marcas.) */
export function nombraMarcas(t: Pick<TomasDelPlan, "productos" | "carrera" | "tramos" | "llevar" | "tambien_llevas" | "previa">): boolean {
  const usados = new Set<number>([...t.llevar.map((l) => l.producto), ...t.tambien_llevas, ...t.tramos.flatMap((x) => x.tomas.map((m) => m.producto)), ...(t.previa ? [t.previa.producto] : [])]);
  for (const c of t.carrera) if (c.producto !== null && c.certeza === "confirmado") usados.add(c.producto);
  return [...usados].some((i) => !!t.productos[i]?.marca);
}

export const filasDeLaCarrera = (t: Pick<TomasDelPlan, "carrera" | "productos" | "cafeina">, para: "persona" | "entrenador" = "persona"): FilaDeLaCarrera[] =>
  t.carrera.map((c) => filaDeLaCarrera(c, t.productos, t.cafeina, para));

/* ── Las cifras de los envases: a qué fecha ──────────────────────────────── */

/**
 * La fecha más ANTIGUA de las fichas del catálogo que se usan (las tomas y lo
 * que se lleva): «a {fecha}» no puede prometer más de lo que dice la más vieja.
 * `null` si solo hay productos escritos por la persona.
 */
export function fechaDeLasCifras(t: Pick<TomasDelPlan, "productos">): string | null {
  const fechas = t.productos.filter((p) => p.origen === "catalogo" && p.verificado_at).map((p) => p.verificado_at!);
  return fechas.length > 0 ? fechas.sort()[0]! : null;
}

/* ── Para comprar lo que te falta (supermercados, OSM) ───────────────────── */

export interface SupermercadoParaComprar {
  nombre: string;
  distancia_m: number;
  /** Lo que dice OSM de la víspera y del día D («09:00–21:30», «cerrado», «sin horario en OSM»). */
  vispera: string;
  dia_d: string;
  osm: string | null;
  /** Dónde está (público, de OSM): para su enlace al mapa (`enlace-al-mapa.ts`). */
  lat: number;
  lon: number;
}

function apertura(horario: string | undefined, fecha: string): { estado: "abierto" | "cerrado" | "desconocido"; texto: string } {
  const a = abiertoEn(horario ?? null, fecha);
  if (a.estado === "desconocido") return { estado: a.estado, texto: "sin horario en OSM" };
  const texto = a.estado === "cerrado" ? "cerrado" : a.franjas.join(", ") || "abierto";
  return { estado: a.estado, texto: a.salvoFestivo ? `${texto} (salvo festivo)` : texto };
}

/** Lo que dice el horario de OSM ese día, sin suponer nada: las tablas de «Alrededores» del informe personal (`piezas-del-informe.tsx`). */
export const textoDeApertura = (horario: string | undefined, fecha: string): string => apertura(horario, fecha).texto;

/**
 * Hasta `max` supermercados del entorno de la versión (`entradas.entorno`,
 * `carreras_entorno`), los más cercanos que NO están cerrados la víspera:
 * primero los que abren seguro y luego los de horario desconocido (nunca se
 * supone que abre). Sin fecha de carrera, por distancia.
 */
export function supermercadosParaComprar(entorno: EntornoDelInforme | null | undefined, fecha: string | null, max = 3): SupermercadoParaComprar[] {
  if (!entorno) return [];
  const dias = diasDeApertura(fecha ?? entorno.fecha);
  const supers = entorno.lugares.filter((l): l is LugarDelEntorno => l.tipo === "supermercado").sort((a, b) => a.distancia_m - b.distancia_m);
  const con = supers.map((l) => {
    const v = dias ? apertura(l.datos.horario, dias.dia_antes) : { estado: "desconocido" as const, texto: "sin horario en OSM" };
    const d = dias ? apertura(l.datos.horario, dias.dia_d) : { estado: "desconocido" as const, texto: "sin horario en OSM" };
    return { l, v, d };
  });
  const orden = (e: string) => (e === "abierto" ? 0 : 1);
  return con
    .filter((x) => x.v.estado !== "cerrado")
    .sort((a, b) => orden(a.v.estado) - orden(b.v.estado) || a.l.distancia_m - b.l.distancia_m)
    .slice(0, max)
    .map(({ l, v, d }) => ({ nombre: l.nombre, distancia_m: l.distancia_m, vispera: v.texto, dia_d: d.texto, osm: l.osm, lat: l.lat, lon: l.lon }));
}

/** «450 m», «1,2 km». */
export const fmtDistancia = (m: number): string => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(Math.round(m / 100) / 10).toLocaleString("es-ES")} km`);

/* ── Lo que se pinta y lo que no ─────────────────────────────────────────── */

/** ¿Hay algo de las tomas que pintar? Con el reparto, o al menos lo que da la carrera o lo que lleva fuera del reparto. */
export function hayTomasQuePintar(t: TomasDelPlan | null | undefined): t is TomasDelPlan {
  return !!t && (t.estado === "plan" || t.carrera.length > 0 || t.tambien_llevas.length > 0);
}
