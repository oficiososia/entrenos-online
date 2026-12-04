/**
 * catalogo-desde-json.ts — Convierte los dos ficheros de datos del calendario
 * (docs/specs/preparar-carrera/datos/: `medias-maratones-espana-2027.json` y
 * `triatlones-2027.json`, sus reglas en LEEME.md) en FILAS de
 * `carreras_catalogo` (migración 20261127100000), con su clave estable y sus
 * fuentes. Puro: no lee ficheros ni escribe; lo usa
 * `scripts/importar-catalogo-carreras.ts` (en seco por defecto) y lo prueba
 * `catalogo-desde-json.test.ts` contra los ficheros reales.
 *
 * Reglas (las de los ficheros: «solo hechos con URL, desconocido = null, nada
 * estimado»):
 *   · Nada se inventa: lo que no viene queda null o fuera. Ni siquiera la
 *     distancia de una maratón (sale de `distancia`).
 *   · CLAVE ESTABLE: la de triatlón trae `id` («im-austria») y se usa tal
 *     cual; la de carrera a pie no trae id y se deriva de la distancia y la
 *     ciudad («maraton-sevilla», «media-valencia») y NO del nombre, que cambia
 *     con el patrocinador. Una clave repetida es un error (no se pisa nada).
 *   · `fuentes` se CONSERVA: cada clave del fichero se traduce a la ruta del
 *     dato en la fila (`natacion.agua` → `recorrido.natacion.agua`); las que
 *     no tienen traducción se quedan con su nombre.
 *   · Lo que no tiene columna va a `extra` o a `notas`.
 *   · `logistica` (salida, meta, dorsal…) se valida con `logistica.ts`: lo mal
 *     formado se descarta y sale en `avisos` (no para la importación); las
 *     coordenadas de salida y meta nunca vienen del fichero.
 *   · `avituallamientos.productos_ref` tampoco viene del fichero: lo pone el
 *     importador de productos y se conserva al reimportar (`conservarProductosRef`).
 */

import { esDeporteEvento, esDistanciaEvento } from "@/lib/periodization/vocabulario-modalidad";

import {
  ESTADOS_DE_FECHA,
  type Avituallamientos,
  type ClimaTipico,
  type Cortes,
  type EstadoDeFecha,
  type PuntoDeAvituallamiento,
  type Recorrido,
  type Tramo,
  type TramoDelRecorrido,
} from "./modelo";
import { enlaceSeguro, fuentesDeLogistica, logisticaDesdeJson, type Logistica } from "./logistica";
import { productosDeLaCarreraDesdeJson } from "./productos";

/** Una fila lista para `upsert` en `carreras_catalogo` (onConflict: clave,edicion). */
export interface FilaDelCatalogo {
  clave: string;
  edicion: number;
  nombre: string;
  organizador: string | null;
  deporte: string;
  distancia: string | null;
  distancia_oficial: string | null;
  fecha: string | null;
  fecha_anterior: string | null;
  fecha_estado: EstadoDeFecha;
  ciudad: string | null;
  provincia: string | null;
  comunidad: string | null;
  pais: string;
  region: string | null;
  hora_salida: string | null;
  web_oficial: string | null;
  guia_atleta_url: string | null;
  recorrido: Recorrido;
  avituallamientos: Avituallamientos | null;
  cortes: Cortes | null;
  normativa_url: string | null;
  normativa_general_url: string | null;
  clima_tipico: ClimaTipico | null;
  /** Salida, meta, dorsal, feria, consigna, cajones y transporte (logistica.ts); sin coordenadas: las pone --coordenadas. */
  logistica: Logistica | null;
  participantes_aprox: number | null;
  inscripcion_estado: string | null;
  sello: string | null;
  notas: string[];
  extra: Record<string, unknown>;
  fuentes: Record<string, string>;
  origen: "importacion";
  origen_detalle: string;
}

export interface CatalogoLeido {
  filas: FilaDelCatalogo[];
  /** «fila 12 (Media de X): …». Si hay alguno, no se importa nada. */
  errores: string[];
  /** Lo mal formado que se ha DESCARTADO sin parar la importación (de `logistica`). */
  avisos: string[];
}

/** Las columnas de contenido que compara la pasada en seco (lo demás lo pone la base). */
export const COLUMNAS_COMPARADAS: readonly (keyof FilaDelCatalogo)[] = [
  "nombre", "organizador", "deporte", "distancia", "distancia_oficial", "fecha", "fecha_anterior", "fecha_estado",
  "ciudad", "provincia", "comunidad", "pais", "region", "hora_salida", "web_oficial", "guia_atleta_url", "recorrido",
  "avituallamientos", "cortes", "normativa_url", "normativa_general_url", "clima_tipico", "logistica", "participantes_aprox",
  "inscripcion_estado", "sello", "notas", "extra", "fuentes",
];

/* ── utilidades ─────────────────────────────────────────────────────────── */

type Crudo = Record<string, unknown>;

const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Crudo | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Crudo) : null);
const textos = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : typeof v === "string" && v.trim() ? [v.trim()] : [];
/** Solo https (el CHECK del catálogo, `enlaceSeguro`): lo demás no se guarda. */
const url = (v: unknown): string | null => enlaceSeguro(v);

/** «Vitoria-Gasteiz» → «vitoria-gasteiz»; «A Coruña» → «a-coruna». */
export function aClave(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** Quita las claves cuyo valor es null, undefined, "" o lista vacía. */
function sinVacios<T extends Crudo>(o: T): Partial<T> {
  const fuera: Crudo = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    fuera[k] = v;
  }
  return fuera as Partial<T>;
}

function estadoDeFecha(v: unknown): EstadoDeFecha | null {
  return typeof v === "string" && (ESTADOS_DE_FECHA as readonly string[]).includes(v) ? (v as EstadoDeFecha) : null;
}

function fecha(v: unknown): string | null {
  const s = txt(v);
  return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

/** «08:15 (primera oleada; ultima 09:35)» → «08:15» (+ el texto entero va a notas). */
function horaDeSalida(v: unknown): { hora: string | null; nota: string | null } {
  const s = txt(v);
  if (!s) return { hora: null, nota: null };
  const m = /^([01]\d|2[0-3]):([0-5]\d)/.exec(s);
  if (!m) return { hora: null, nota: `Salida: ${s}` };
  const hora = `${m[1]}:${m[2]}`;
  return { hora, nota: s === hora ? null : `Salida: ${s}` };
}

/** Traduce las claves de `fuentes` del fichero a la ruta del dato en la fila. */
function fuentesTraducidas(v: unknown, traduccion: Record<string, string>): Record<string, string> {
  const o = obj(v) ?? {};
  const fuera: Record<string, string> = {};
  for (const [k, valor] of Object.entries(o)) {
    // Una LISTA de URL para un mismo dato (p. ej. «logistica»: tres páginas):
    // la primera con su nombre y las demás como `k[1]`, `k[2]`… (`fuentes` es texto → URL).
    if (Array.isArray(valor)) {
      const urls = valor.map((x) => enlaceSeguro(x)).filter((x): x is string => x !== null);
      urls.forEach((x, i) => (fuera[i === 0 ? k : `${k}[${i}]`] = x));
      continue;
    }
    // Una fuente que no es https no se guarda (la base la rechazaría entera).
    const u = enlaceSeguro(valor);
    if (!u) continue;
    const [cabeza, ...resto] = k.split(".");
    const directa = traduccion[k];
    const porTramo =
      !directa && (cabeza === "natacion" || cabeza === "bici" || cabeza === "carrera") && resto.length > 0
        ? `recorrido.${cabeza}.${traduccion[`${cabeza}.*.${resto.join(".")}`] ?? resto.join(".")}`
        : null;
    fuera[directa ?? porTramo ?? k] = u;
  }
  return fuera;
}

function tramoDeClave(k: string): Tramo | null {
  if (k.startsWith("natacion")) return "natacion";
  if (k.startsWith("bici")) return "bici";
  if (k.startsWith("carrera")) return "carrera";
  return null;
}

function validarFila(f: FilaDelCatalogo): string | null {
  if (!f.clave) return "sin clave";
  if (!f.nombre) return "sin nombre";
  if (!esDeporteEvento(f.deporte)) return `deporte «${f.deporte}» fuera del vocabulario`;
  if (f.distancia !== null && !esDistanciaEvento(f.distancia)) return `distancia «${f.distancia}» fuera del vocabulario`;
  return null;
}

/* ── carrera a pie: medias-maratones-espana-2027.json ───────────────────── */

const DISTANCIA_PIE: Record<string, { distancia: string; oficial: string; prefijo: string }> = {
  maraton: { distancia: "marathon", oficial: "Maratón", prefijo: "maraton" },
  media: { distancia: "half_marathon", oficial: "Media maratón", prefijo: "media" },
};

const FUENTES_PIE: Record<string, string> = {
  fecha: "fecha",
  fecha_2026: "fecha_anterior",
  salida_hora: "hora_salida",
  tiempo_corte: "cortes",
  avituallamientos: "avituallamientos",
  url_reglamento: "normativa_url",
  circuito: "recorrido.carrera.circuito",
  tipo_circuito: "recorrido.carrera.tipo_circuito",
  recorrido_planos: "extra.recorrido_planos",
};

function filaDePie(e: Crudo, edicion: number, origen: string): { fila: FilaDelCatalogo | null; error: string | null } {
  const d = DISTANCIA_PIE[String(e.distancia)];
  const ciudad = txt(e.ciudad);
  if (!d) return { fila: null, error: `distancia «${String(e.distancia)}» desconocida` };
  if (!ciudad) return { fila: null, error: "sin ciudad (la clave sale de ella)" };
  const salida = horaDeSalida(e.salida_hora);
  const carrera: TramoDelRecorrido = sinVacios({
    circuito: txt(e.circuito),
    tipo_circuito: txt(e.tipo_circuito),
    desnivel_positivo_m: num(e.desnivel_positivo_m),
  });
  const puntos: PuntoDeAvituallamiento[] = Array.isArray(e.avituallamientos)
    ? e.avituallamientos
        .map(obj)
        .filter((p): p is Crudo => p !== null && txt(p.km) !== null)
        .map((p) => ({ tramo: "carrera" as const, km: txt(p.km)!, da: textos(p.da) }))
    : [];
  const corte = txt(e.tiempo_corte);
  const fila: FilaDelCatalogo = {
    clave: `${d.prefijo}-${aClave(ciudad)}`,
    edicion,
    nombre: txt(e.nombre_oficial) ?? "",
    organizador: null,
    deporte: "run",
    distancia: d.distancia,
    distancia_oficial: d.oficial,
    fecha: fecha(e.fecha),
    fecha_anterior: fecha(e.fecha_2026),
    fecha_estado: estadoDeFecha(e.fecha_estado) ?? "pendiente_anuncio",
    ciudad,
    provincia: txt(e.provincia),
    comunidad: txt(e.comunidad),
    pais: "España",
    region: "espana",
    hora_salida: salida.hora,
    web_oficial: url(e.web_oficial),
    guia_atleta_url: null,
    recorrido: Object.keys(carrera).length > 0 ? { carrera } : {},
    avituallamientos: puntos.length > 0 ? { puntos, productos: null, textos_oficiales: [], nota: null } : null,
    cortes: corte ? { resumen: corte, textos_oficiales: [], url: null, nota: null } : null,
    normativa_url: url(e.url_reglamento),
    normativa_general_url: null,
    clima_tipico: null,
    logistica: null,
    participantes_aprox: num(e.participantes_aprox),
    inscripcion_estado: null,
    sello: txt(e.sello),
    notas: [...textos(e.notas), ...(salida.nota ? [salida.nota] : [])],
    extra: sinVacios({ criterio_inclusion: txt(e.criterio_inclusion) }),
    fuentes: fuentesTraducidas(e.fuentes, FUENTES_PIE),
    origen: "importacion",
    origen_detalle: origen,
  };
  return { fila, error: null };
}

/* ── triatlón: triatlones-2027.json ─────────────────────────────────────── */

const DISTANCIA_TRI: Record<string, { distancia: string; oficial: string }> = {
  larga: { distancia: "ironman", oficial: "Larga distancia" },
  media: { distancia: "70.3", oficial: "Media distancia" },
  olimpico: { distancia: "olympic", oficial: "Olímpico" },
  sprint: { distancia: "sprint", oficial: "Sprint" },
};

const FUENTES_TRI: Record<string, string> = {
  fecha_2027: "fecha",
  fecha_2026: "fecha_anterior",
  reglamento_url: "normativa_url",
  reglamento_general_url: "normativa_general_url",
  inscripcion_estado_oficial: "inscripcion_estado",
  cortes_horarios: "cortes",
  natacion_m: "recorrido.natacion.distancia_m",
  bici_km: "recorrido.bici.distancia_m",
  carrera_km: "recorrido.carrera.distancia_m",
  "natacion.*.temperatura_agua_tipica_c": "temperatura_agua_c",
  "natacion.*.texto_oficial_en": "texto_oficial",
  "bici.*.perfil_oficial": "perfil",
  "bici.*.texto_oficial_en": "texto_oficial",
  "carrera.*.perfil_oficial": "perfil",
  "carrera.*.desnivel_m": "desnivel_positivo_m",
  "carrera.*.texto_oficial_en": "texto_oficial",
};

const metros = (km: unknown): number | null => {
  const n = num(km);
  return n === null ? null : Math.round(n * 1000);
};

function tramoTri(c: Crudo | null, distancia_m: number | null, extra: (c: Crudo) => Partial<TramoDelRecorrido>): TramoDelRecorrido | null {
  const o = c ?? {};
  const texto = txt(o.texto_oficial_en);
  const t = sinVacios({
    distancia_m,
    ...extra(o),
    texto_oficial: texto,
    idioma_texto: texto ? "en" : null,
    notas: [txt(o.nota_neopreno), txt(o.nota_desnivel), txt(o.nota_drafting)].filter((x): x is string => x !== null),
  }) as TramoDelRecorrido;
  return Object.keys(t).length > 0 ? t : null;
}

function filaDeTri(e: Crudo, edicion: number, origen: string): { fila: FilaDelCatalogo | null; error: string | null } {
  const d = DISTANCIA_TRI[String(e.distancia)];
  const clave = txt(e.id);
  if (!d) return { fila: null, error: `distancia «${String(e.distancia)}» desconocida` };
  if (!clave || aClave(clave) !== clave) return { fila: null, error: `id «${String(e.id)}» no sirve de clave` };
  const salida = horaDeSalida(e.hora_salida);

  const recorrido: Recorrido = {};
  const natacion = tramoTri(obj(e.natacion), num(e.natacion_m), (o) => ({
    agua: txt(o.agua),
    neopreno_habitual: typeof o.neopreno_habitual === "boolean" ? o.neopreno_habitual : txt(o.neopreno_habitual),
    temperatura_agua_c: num(o.temperatura_agua_tipica_c),
    vueltas: num(o.vueltas) ?? txt(o.vueltas),
  }));
  const bici = tramoTri(obj(e.bici), metros(e.bici_km), (o) => ({
    perfil: txt(o.perfil_oficial),
    desnivel_positivo_m: num(o.desnivel_positivo_m),
    circuito: txt(o.circuito),
    drafting_permitido: typeof o.drafting_permitido === "boolean" ? o.drafting_permitido : null,
  }));
  const carrera = tramoTri(obj(e.carrera), metros(e.carrera_km), (o) => ({
    perfil: txt(o.perfil_oficial),
    desnivel_positivo_m: num(o.desnivel_m),
    vueltas: num(o.vueltas) ?? txt(o.vueltas),
  }));
  if (natacion) recorrido.natacion = natacion;
  if (bici) recorrido.bici = bici;
  if (carrera) recorrido.carrera = carrera;

  const av = obj(e.avituallamientos);
  let avituallamientos: Avituallamientos | null = null;
  if (av) {
    const km = obj(av.km) ?? {};
    const productos = obj(av.productos);
    avituallamientos = {
      puntos: Object.entries(km)
        .filter(([, v]) => txt(v) !== null)
        .map(([k, v]) => ({ tramo: tramoDeClave(k), km: txt(v)!, da: [], nota: k })),
      productos: productos
        ? Object.fromEntries(Object.entries(productos).map(([k, v]) => [k, txt(v)]))
        : null,
      textos_oficiales: textos(av.km_y_numero_texto_oficial_en),
      nota: txt(av.nota),
    };
  }

  const co = obj(e.cortes_horarios);
  const cortes: Cortes | null = co
    ? { resumen: txt(co.texto), textos_oficiales: textos(co.texto_oficial_en), url: url(co.url), nota: null }
    : null;

  const cl = obj(e.clima_tipico);
  const clima_tipico: ClimaTipico | null = cl
    ? {
        mes: txt(cl.mes),
        aire_max_c: num(cl.aire_max_c),
        aire_min_c: num(cl.aire_min_c),
        aire_medio_c: num(cl.aire_medio_c),
        agua_c: num(cl.agua_c),
        viento_kmh: num(cl.viento_kmh),
        humedad_pct: num(cl.humedad_pct),
        nota: txt(cl.nota),
      }
    : null;

  const fila: FilaDelCatalogo = {
    clave,
    edicion,
    nombre: txt(e.nombre_oficial) ?? "",
    organizador: txt(e.organizador),
    deporte: "triathlon",
    distancia: d.distancia,
    distancia_oficial: d.oficial,
    fecha: fecha(e.fecha_2027),
    fecha_anterior: fecha(e.fecha_2026),
    fecha_estado: estadoDeFecha(e.fecha_estado) ?? "pendiente_anuncio",
    ciudad: txt(e.ciudad),
    provincia: null,
    comunidad: null,
    pais: txt(e.pais) ?? "España",
    region: txt(e.region),
    hora_salida: salida.hora,
    web_oficial: url(e.web_oficial),
    guia_atleta_url: url(e.guia_atleta_url),
    recorrido,
    avituallamientos,
    cortes,
    normativa_url: url(e.reglamento_url),
    normativa_general_url: url(e.reglamento_general_url),
    clima_tipico,
    logistica: null,
    participantes_aprox: null,
    inscripcion_estado: txt(e.inscripcion_estado_oficial),
    sello: null,
    notas: [...textos(e.notas), ...(salida.nota ? [salida.nota] : [])],
    extra: sinVacios({
      medidas_nota: txt(e.medidas_nota),
      web_local: url(e.web_local),
      fecha_aproximada_oficial: txt(e.fecha_aproximada_oficial),
      organizador_detalle: txt(e.organizador_detalle),
    }),
    fuentes: fuentesTraducidas(e.fuentes, FUENTES_TRI),
    origen: "importacion",
    origen_detalle: origen,
  };
  return { fila, error: null };
}

/* ── la entrada ─────────────────────────────────────────────────────────── */

export type FormatoDeCalendario = "pie" | "triatlon";

/** El formato de un fichero de datos por su forma (los de triatlón traen `id` y `natacion`). */
export function formatoDe(entradas: unknown[]): FormatoDeCalendario | null {
  const primera = obj(entradas[0]);
  if (!primera) return null;
  if ("natacion" in primera && "id" in primera) return "triatlon";
  if ("provincia" in primera && "distancia" in primera) return "pie";
  return null;
}

/**
 * Las filas del catálogo de un fichero de datos. `origen` es el nombre del
 * fichero (va a `origen_detalle`). Con un solo error no se devuelve ninguna
 * fila: el fichero se arregla y se vuelve a pasar.
 */
export function catalogoDesdeJson(datos: unknown, edicion: number, origen: string): CatalogoLeido {
  if (!Array.isArray(datos)) return { filas: [], errores: ["el fichero no es una lista"], avisos: [] };
  const formato = formatoDe(datos);
  if (!formato) return { filas: [], errores: ["no se reconoce el formato del fichero"], avisos: [] };
  const filas: FilaDelCatalogo[] = [];
  const errores: string[] = [];
  const avisos: string[] = [];
  const vistas = new Map<string, number>();
  datos.forEach((crudo, i) => {
    const e = obj(crudo);
    const etiqueta = `fila ${i + 1} (${e ? (txt(e.nombre_oficial) ?? "sin nombre") : "?"})`;
    if (!e) {
      errores.push(`${etiqueta}: no es un objeto`);
      return;
    }
    const { fila, error } = formato === "triatlon" ? filaDeTri(e, edicion, origen) : filaDePie(e, edicion, origen);
    const invalida = error ?? (fila ? validarFila(fila) : "vacía");
    if (invalida || !fila) {
      errores.push(`${etiqueta}: ${invalida}`);
      return;
    }
    const previa = vistas.get(fila.clave);
    if (previa !== undefined) {
      errores.push(`${etiqueta}: clave «${fila.clave}» repetida (ya la tiene la fila ${previa})`);
      return;
    }
    vistas.set(fila.clave, i + 1);
    // La logística, igual en los dos formatos. Lo mal formado se descarta y se avisa;
    // sus URL van a `fuentes` («logistica.dorsal»), sin pisar las que ya trae el fichero.
    const lg = logisticaDesdeJson(e.logistica, { conCoordenadas: false });
    fila.logistica = lg.logistica;
    fila.fuentes = { ...fuentesDeLogistica(lg.logistica), ...fila.fuentes };
    avisos.push(...lg.descartes.map((d) => `${etiqueta}: ${d}`));
    filas.push(fila);
  });
  return errores.length > 0 ? { filas: [], errores, avisos } : { filas, errores, avisos };
}

/** JSON estable (claves ordenadas) para comparar contenido. */
function estable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(estable).join(",")}]`;
  if (v !== null && typeof v === "object") {
    return `{${Object.keys(v as Crudo)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${estable((v as Crudo)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/**
 * El `productos_ref` de los avituallamientos (NUTRICION-TOMAS.md §1.2) NO viene
 * del fichero del calendario: lo escribe `scripts/catalogo/productos-nutricion.ts`.
 * Al reimportar el calendario se CONSERVA el que ya tenía la ficha en la base
 * (sin él, reimportar lo borraría). Sin avituallamientos en el fichero, no hay
 * dónde ponerlo: queda como diga el fichero.
 */
export function conservarProductosRef(nuevos: Avituallamientos | null, existentes: unknown): Avituallamientos | null {
  if (!nuevos) return nuevos;
  const ref = productosDeLaCarreraDesdeJson(obj(existentes)?.productos_ref);
  return ref.length > 0 ? { ...nuevos, productos_ref: ref } : nuevos;
}

/**
 * El clima típico que calculó `scripts/catalogo/clima-tipico.ts` (del archivo de
 * Open-Meteo) vive en la base, no en el fichero: si el fichero no trae uno, se
 * conserva el de la base con su fuente. El del fichero (la web oficial) manda.
 */
export function conservarClimaTipico<F extends { clima_tipico: ClimaTipico | null; fuentes: Record<string, string> }>(
  f: F,
  existente: { clima_tipico?: unknown; fuentes?: unknown } | undefined,
): F {
  const c = obj(existente?.clima_tipico);
  if (f.clima_tipico || !c) return f;
  const fuente = txt(obj(existente?.fuentes)?.clima_tipico);
  return { ...f, clima_tipico: c as unknown as ClimaTipico, fuentes: fuente ? { ...f.fuentes, clima_tipico: fuente } : f.fuentes };
}

/** Qué columnas de contenido cambian entre la fila del fichero y la de la base. */
export function columnasQueCambian(nueva: FilaDelCatalogo, existente: Record<string, unknown>): string[] {
  return COLUMNAS_COMPARADAS.filter((c) => {
    const a = nueva[c];
    let b = existente[c];
    if (typeof a === "number" && typeof b === "string") b = Number(b);
    return estable(a) !== estable(b);
  }) as string[];
}
