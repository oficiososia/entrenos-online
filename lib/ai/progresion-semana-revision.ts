/**
 * progresion-semana-revision.ts — «Revisar con IA» de «Duplicar semana» con
 * «Progresar» en el plan del grupo: lo PURO. Las semanas del plan como las ve
 * el prompt (`sesionDelHueco`, `sesionDeLaCopia`), la lectura de lo que
 * contesta el modelo (`leerRespuestaDelModelo`) y LA VALIDACIÓN de cada
 * corrección antes de enseñarla (`correccionesDeLaIA`): lo que pasa se vuelve
 * una edición de la vista previa (`EdicionDeLaCopia` con `ia: true`, el mismo
 * camino que sus retoques, así que vista previa == escritura) y lo que no,
 * se tira y se cuenta.
 *
 * Decisión del entrenador, 2-nov-2026 (engram `arquitectura/progresion-con-ia`):
 * el código propone la N+1 (`planDeDuplicarHuecos`) y un modelo de gama media
 * la corrige, a petición y no en cada refresco. NINGUNA regla nueva: la
 * corrección se mide con las de siempre —el lector (`violacionesDe`: legible,
 * duración, su techo medido, zonas de una suave), la doctrina de la copia
 * contra su ORIGEN (`respetaLaDoctrina`, la red de `planDeDuplicarHuecos`) y
 * el molde de las otras sesiones de la semana (`moldeDelTexto`, el mismo de
 * «otra forma»)—, en su mismo día y su misma disciplina.
 *
 * Lo llaman `lib/grupos/duplicar-huecos-escritura.ts` (`revisarDuplicadoConIA`)
 * y el banco `scripts/eval/progresion-semana-bucle.ts` (las sesiones de las
 * copias y la lectura del JSON). NO lo importes desde el navegador: su grafo
 * (el lector, la doctrina) llega a código de servidor; lo del diálogo vive en
 * `progresion-semana-ediciones.ts`. PURO: sin BD, sin reloj, sin LLM.
 */

import { ETIQUETA_DEL_LIBRE_DE_FUERZA, SEPARADOR_DE_CABECERA, partirLibre } from "@/lib/periodization/disciplina-del-libre";
import {
  emparejarPorDia,
  esResistencia,
  mismoTexto,
  validarRespuesta,
  violacionesDe,
  type DisciplinaDelBanco,
  type RespuestaValidada,
  type SesionDelBanco,
  type Violacion,
} from "@/lib/periodization/evaluar-progresion-semana";
import { respetaLaDoctrina } from "@/lib/periodization/progresar-texto";
import { TITULO_MAXIMO, esHuecoDeTexto, type EdicionDeLaCopia, type HuecoNuevoDeCopia } from "@/lib/grupos/duplicar-huecos";
import { moldeDelTexto } from "@/lib/grupos/forma-nueva";
import type { HuecoDelGrupo } from "@/lib/grupos/hueco";
import type { SesionDelPrompt } from "./progresion-semana-prompt";

/* -------------------------------------------------------------------------- */
/* Las semanas del plan, como las ve el prompt                                 */
/* -------------------------------------------------------------------------- */

/** Lo que la cabecera del Libre trae además del deporte («Ciclismo · RODILLO» → «RODILLO»). */
export function tituloPropio(cabecera: string | null): string | null {
  if (!cabecera) return null;
  const i = cabecera.indexOf(SEPARADOR_DE_CABECERA.trim());
  return i >= 0 ? cabecera.slice(i + 1).trim() || null : null;
}

/** Un Libre (el texto de un hueco) → disciplina del banco, texto y título propio; null = no entra. */
export function sesionDelLibre(libre: string, disciplina: string): { disciplina: DisciplinaDelBanco; texto: string; titulo_tp: string | null } | null {
  if (disciplina === "gimnasio" || disciplina === "fuerza") {
    const sinEtiqueta = libre.replace(new RegExp(`^${ETIQUETA_DEL_LIBRE_DE_FUERZA}(\\s*${SEPARADOR_DE_CABECERA.trim()}\\s*|\\s*\\n)`), "");
    return { disciplina: "fuerza", texto: sinEtiqueta.trim(), titulo_tp: null };
  }
  if (!esResistencia(disciplina)) return null;
  const p = partirLibre(libre);
  const texto = p.cuerpo.trim();
  return texto ? { disciplina, texto, titulo_tp: tituloPropio(p.cabecera) } : null;
}

/** El texto de un entreno de la biblioteca (`workouts.description`), si se leyó. */
export type TextoDelEntreno = (workoutId: number) => string | undefined;

/**
 * Un hueco del plan (de la N o de su historia) como sesión del prompt: su
 * texto (o el de su entreno de la biblioteca) y lo que pidió. null = no se
 * puede enseñar (sin texto). PURA.
 */
export function sesionDelHueco(
  h: Pick<HuecoDelGrupo, "dia" | "disciplina" | "titulo" | "workoutId" | "duracionPedidaS" | "distanciaPedidaM">,
  textoDe?: TextoDelEntreno,
): SesionDelPrompt | null {
  const libre = h.titulo ?? (h.workoutId != null ? (textoDe?.(h.workoutId) ?? "") : "");
  const x = h.titulo ? sesionDelLibre(libre, h.disciplina) : esResistencia(h.disciplina) ? { disciplina: h.disciplina, texto: libre.trim(), titulo_tp: null } : null;
  if (!x || !x.texto) return null;
  return { dia: h.dia, disciplina: x.disciplina, texto: x.texto, duracion_s: h.duracionPedidaS ?? null, distancia_m: h.distanciaPedidaM ?? null, titulo_tp: x.titulo_tp };
}

/**
 * Una copia de la propuesta del código como sesión del prompt, con su
 * `cambio` (qué regla la decidió). null = no se puede enseñar. PURA.
 */
export function sesionDeLaCopia(n: HuecoNuevoDeCopia, textoDe?: TextoDelEntreno): SesionDelBanco | null {
  const s = sesionDelHueco(n, textoDe);
  if (!s) return null;
  const porque = n.nueva ? (n.porQue === "punto medio" ? "punto medio (sesión del bloque)" : "volumen (sesión nueva)") : (n.porQue ?? n.motivoDelTexto ?? n.motivo ?? "igual");
  return { dia: s.dia, disciplina: s.disciplina, texto: s.texto, duracion_s: s.duracion_s, distancia_m: s.distancia_m, cambio: String(porque) };
}

/* -------------------------------------------------------------------------- */
/* Lo que contesta el modelo                                                   */
/* -------------------------------------------------------------------------- */

/** El JSON de una respuesta (sin los ``` que a veces pone delante y detrás). PURA. */
export function jsonDelModelo(texto: string): { ok: true; valor: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, valor: JSON.parse(texto.trim().replace(/^```(?:json)?\s*|\s*```\s*$/g, "")) };
  } catch (e) {
    return { ok: false, error: `JSON inválido: ${(e as Error).message}` };
  }
}

/** La respuesta del modelo, leída y validada contra el esquema del prompt. PURA. */
export function leerRespuestaDelModelo(texto: string): RespuestaValidada {
  const j = jsonDelModelo(texto);
  return j.ok ? validarRespuesta(j.valor) : { ok: false, errores: [j.error] };
}

/* -------------------------------------------------------------------------- */
/* Validar cada corrección                                                     */
/* -------------------------------------------------------------------------- */

/** Por qué no se enseña una corrección del modelo. */
export type MotivoDeDescarte =
  /** Una sesión en otro día o de otra disciplina (o una que quita): la IA no mueve, ni añade, ni quita. */
  | "sin_pareja"
  /** De la biblioteca, de fuerza o sin texto de origen: la IA solo corrige los textos de nado, bici y carrera. */
  | "no_editable"
  /** Ya la editaste tú en la vista previa: lo tuyo manda. */
  | "editada_por_ti"
  /** Lo que mide el lector (`violacionesDe`). */
  | Violacion
  /** No respeta la doctrina contra su sesión de origen (`respetaLaDoctrina`: techo o zonas de calidad). */
  | "doctrina"
  /** Copia la forma de OTRA sesión de la semana. */
  | "clon"
  /** No cabe en el hueco (200 caracteres). */
  | "demasiado_larga";

export interface CorreccionDescartada {
  /** El hueco origen de la copia (null = no casa con ninguna). */
  origen: string | null;
  dia: number;
  disciplina: string;
  texto: string;
  motivo: MotivoDeDescarte;
}

export interface CorreccionAceptada {
  origen: string;
  dia: number;
  disciplina: string;
  antes: string;
  despues: string;
  cambio: string | null;
}

export interface CorreccionesDeLaIA {
  /** Las aceptadas, como ediciones de la vista previa (`ia: true`). */
  ediciones: EdicionDeLaCopia[];
  aceptadas: CorreccionAceptada[];
  descartadas: CorreccionDescartada[];
  /** Copias que el modelo deja como estaban. */
  iguales: number;
}

/** Cuántas descartadas por motivo (para decirlo en la pantalla). PURA. */
export function descartesPorMotivo(d: readonly CorreccionDescartada[]): Partial<Record<MotivoDeDescarte, number>> {
  const out: Partial<Record<MotivoDeDescarte, number>> = {};
  for (const x of d) out[x.motivo] = (out[x.motivo] ?? 0) + 1;
  return out;
}

type SesionConOrigen = SesionDelBanco & { origenId?: string };

const molde = (s: Pick<SesionDelBanco, "disciplina" | "texto">) => `${s.disciplina}|${moldeDelTexto(s.texto)}`;

/**
 * Las correcciones del modelo que se pueden enseñar. Empareja su semana con
 * las copias del destino por día + disciplina (`emparejarPorDia`, la del
 * banco) y, de cada pareja que cambia, exige: que la copia sea un texto de
 * nado, bici o carrera que no editaste tú; que el lector la lea, que lleve
 * duración (bici y carrera), que no pase su techo ni cambie las zonas de una
 * suave (`violacionesDe`) y que respete la doctrina contra su sesión de
 * ORIGEN en `pasos` semanas de carga (`respetaLaDoctrina`); que no copie la
 * forma de otra sesión de la semana de su disciplina (salvo que la suya ya
 * la tuviera); y que quepa en el hueco. PURA.
 */
export function correccionesDeLaIA(args: {
  /** `microcycles.id` de la semana destino. */
  semana: string;
  /** Las copias de la propuesta del código en esa semana (`DestinoDelDuplicado.nuevos`). */
  copias: readonly HuecoNuevoDeCopia[];
  /** Los huecos VIVOS de la semana de origen (la N). */
  huecosDelOrigen: readonly HuecoDelGrupo[];
  /** La semana que propone el modelo (ya validada). */
  propuestas: readonly SesionDelBanco[];
  /** Semanas de carga desde su BASE (`DestinoDelDuplicado.pasosDesdeLaBase`: 1 = la N+1 del mismo bloque, 0 = un bloque nuevo). */
  pasos?: number;
  textoDe?: TextoDelEntreno;
}): CorreccionesDeLaIA {
  const pasos = args.pasos ?? 1;
  const origenDe = (origenId: string) => {
    const id = origenId.startsWith("nueva:") ? origenId.slice("nueva:".length) : origenId;
    return args.huecosDelOrigen.find((h) => h.id === id);
  };
  const reales: SesionConOrigen[] = args.copias.flatMap((n) => {
    const s = sesionDeLaCopia(n, args.textoDe);
    return s ? [{ ...s, origenId: n.origenId }] : [];
  });
  const copiaDe = new Map(args.copias.map((n) => [n.origenId, n] as const));
  // Las formas de la semana: las del origen y las de las copias (por disciplina).
  const formas = new Map<string, number>();
  const sumar = (k: string, d: number) => formas.set(k, (formas.get(k) ?? 0) + d);
  for (const h of args.huecosDelOrigen) {
    const s = sesionDelHueco(h, args.textoDe);
    if (s && esResistencia(s.disciplina)) sumar(`o:${molde(s)}`, 1);
  }
  for (const s of reales) if (esResistencia(s.disciplina)) sumar(`c:${molde(s)}`, 1);

  const out: CorreccionesDeLaIA = { ediciones: [], aceptadas: [], descartadas: [], iguales: 0 };
  const tirar = (s: SesionDelBanco, origen: string | null, motivo: MotivoDeDescarte) =>
    out.descartadas.push({ origen, dia: s.dia, disciplina: s.disciplina, texto: s.texto, motivo });

  for (const { real, propuesta: p } of emparejarPorDia<SesionConOrigen>(reales, args.propuestas)) {
    if (!real || !p) {
      // La IA solo corrige lo que hay, en su día: ni añade, ni mueve, ni quita.
      if (p) tirar(p, null, "sin_pareja");
      else if (real) tirar(real, real.origenId ?? null, "sin_pareja");
      continue;
    }
    const n = copiaDe.get(real.origenId!)!;
    const igualDuracion = p.duracion_s == null || p.duracion_s === real.duracion_s;
    const igualDistancia = p.distancia_m == null || p.distancia_m === real.distancia_m;
    if (mismoTexto(p.texto, real.texto) && igualDuracion && igualDistancia) {
      out.iguales += 1;
      continue;
    }
    if (n.editado) {
      tirar(p, n.origenId, "editada_por_ti");
      continue;
    }
    const h = origenDe(n.origenId);
    const deN = h && esHuecoDeTexto(h) ? sesionDelHueco(h) : null;
    if (!h || !deN || !esResistencia(p.disciplina) || deN.disciplina !== p.disciplina) {
      tirar(p, n.origenId, "no_editable");
      continue;
    }
    const violacion = violacionesDe(p, deN)[0];
    if (violacion) {
      tirar(p, n.origenId, violacion);
      continue;
    }
    // La MISMA red que la del código (`planDeDuplicarHuecos`): con la duración del hueco de origen (el techo
    // de su tamaño aunque el lector no la mida entera) y los pasos desde su base.
    if (!respetaLaDoctrina(deN.texto, p.texto, p.disciplina, pasos, undefined, h.duracionPedidaS ?? null)) {
      tirar(p, n.origenId, "doctrina");
      continue;
    }
    // Un clon: la forma de OTRA sesión de la semana (sin contar la suya ni su origen).
    const suya = molde(deN);
    const nueva = molde(p);
    const deOtras = (formas.get(`o:${nueva}`) ?? 0) - (nueva === suya ? 1 : 0) + (formas.get(`c:${nueva}`) ?? 0) - (nueva === molde(real) ? 1 : 0);
    if (nueva !== suya && deOtras > 0) {
      tirar(p, n.origenId, "clon");
      continue;
    }
    const titulo = partirLibre(n.titulo ?? h.titulo!).volver(p.texto);
    if (titulo.length > TITULO_MAXIMO) {
      tirar(p, n.origenId, "demasiado_larga");
      continue;
    }
    // Aceptada: su forma pasa a ser de la semana (otra corrección no la clona).
    sumar(`c:${molde(real)}`, -1);
    sumar(`c:${nueva}`, 1);
    out.ediciones.push({
      semana: args.semana,
      origen: n.origenId,
      accion: "texto",
      titulo,
      ...(p.duracion_s != null ? { duracionS: p.duracion_s } : {}),
      ...(p.distancia_m != null ? { distanciaM: p.distancia_m } : {}),
      ia: true,
    });
    out.aceptadas.push({ origen: n.origenId, dia: p.dia, disciplina: p.disciplina, antes: real.texto, despues: p.texto, cambio: p.cambio ?? null });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Para la vista previa                                                        */
/* -------------------------------------------------------------------------- */

const PALABRA_DEL_MOTIVO: Record<MotivoDeDescarte, string> = {
  sin_pareja: "cambiaba el día o la sesión",
  no_editable: "no era un texto de nado, bici o carrera",
  editada_por_ti: "ya la habías editado tú",
  ilegible: "no se podía leer",
  sin_duracion: "no decía la duración",
  salto_sobre_techo: "pasaba su techo",
  zonas_en_suave: "cambiaba las zonas de una suave",
  doctrina: "no respetaba la sesión de origen",
  clon: "copiaba otra sesión de la semana",
  demasiado_larga: "no cabía en el hueco",
};

/** Lo que se le dice al entrenador tras revisar, en una frase llana. PURA. */
export function mensajeDeLaRevision(r: Pick<CorreccionesDeLaIA, "aceptadas" | "descartadas">): string {
  const n = r.aceptadas.length;
  const tiradas = r.descartadas.filter((d) => d.motivo !== "sin_pareja" || d.origen == null);
  const porque = Object.entries(descartesPorMotivo(tiradas))
    .map(([m, k]) => `${k} porque ${PALABRA_DEL_MOTIVO[m as MotivoDeDescarte]}`)
    .join(", ");
  const resto = tiradas.length > 0 ? ` Quité ${tiradas.length === 1 ? "1 propuesta" : `${tiradas.length} propuestas`} de la IA: ${porque}.` : "";
  if (n === 0) return tiradas.length > 0 ? `La IA no cambia nada que pase tus reglas.${resto}` : "La IA da por buena la propuesta: no cambia nada.";
  return `La IA corrige ${n === 1 ? "1 sesión" : `${n} sesiones`} (marcadas con «IA»).${resto}`;
}
