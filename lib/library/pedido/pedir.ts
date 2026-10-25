/**
 * pedir.ts — EL FLUJO de «Pide un entreno» en el servidor, de punta a punta:
 * leer el pedido (reglas) → buscar en su biblioteca → y, cuando él lo pulsa
 * («Proponer uno nuevo», haya resultados o no), UNA propuesta de la IA (con su
 * reintento, `lib/ai/pedido-de-entreno.ts`) y la tabla de cómo le queda a cada
 * nivel. Propuesta §1-§6.
 *
 * NO DEVUELVE UNO SUYO: `proponer` vuelve a buscar y manda a la IA, como lista
 * de lo que no puede repetir, lo encontrado más lo ya propuesto en esa pantalla
 * (`exclusionesDelPedido`); la verificación lo hace cumplir. Cada pulsación es
 * una propuesta nueva: pulsar otra vez propone otra. Sin tabla nueva (§6).
 *
 * Y una propuesta que la cadena de los diez niveles no baja a todos ellos
 * (`nivelesSinDerivar`, `editar-propuesta.ts`: p. ej. una principal más grande
 * que lo más grande que él tiene en N10) vuelve como «fallo» con su línea roja,
 * nunca con la tabla de niveles vacía en silencio.
 *
 * LA PISCINA: la que dice el pedido manda; si no dice ninguna, la guardada
 * del atleta o del grupo para el que se pide (`piscinaGuardada`, la lee la
 * acción), con `piscinaQueManda` (lib/athletes/piscina-natacion.ts). Va en
 * `pedido.piscina`, así que la pantalla, que re-mide con el pedido devuelto,
 * usa la misma.
 *
 * LA TÉCNICA (18-oct): en natación, la técnica guardada que rige para quien
 * se pide (`e.tecnica`, la lee la acción con `leerTecnicaDelPedido`,
 * `tecnica-queries.ts`) va en el CALENTAMIENTO, no en la principal (decisión
 * del entrenador: «en la parte fuerte el nadador no la va a hacer»):
 * `leerElPedido` la pone en `pedido.tecnica` (sus carencias, la semilla —el
 * día del hueco—, y del bloque del hueco la FASE, que da la banda de metros, y
 * la VENTANA del foco: `tecnicaParaElPedido`, 19-oct; el bloque lo lee la
 * acción con `leerBloqueDelHueco`) y el marco la escribe dentro del
 * calentamiento (`tecnica-en-el-calentamiento.ts`), como la piscina: la
 * búsqueda, la verificación y la pantalla, que re-mide con el pedido
 * devuelto, dicen lo mismo. La IA NO la recibe. La propuesta lleva la línea
 * que lo dice (`lineaDeLaTecnica`, `tecnica.ts`). Fuera del agua no se usa.
 *
 * LA FUERZA (19-oct): «gimnasio», «fuerza», «core»… no pasa por la biblioteca
 * ni por la IA: `proponerFuerza` la saca del código (`fuerza.ts`: fase de
 * fuerza del bloque + peldaño de la semana, o la plantilla por su nombre).
 * `buscar` y `proponer` la rechazan sin tocar nada.
 *
 * Quién lo llama: `app/(app)/library/pedido-actions.ts`. La llamada a la IA se
 * inyecta (`deps.proponer`) para que los tests no toquen ningún proveedor.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { proponerEntreno, type EntradaDelPedido, type ResultadoDelPedido } from "@/lib/ai/pedido-de-entreno";
import type { PatronDeDescarga } from "@/lib/periodization/mapa-temporada/descargas";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { PeldanoComparable } from "@/lib/library/firma-exacta";
import type { Encontrado } from "./buscar";
import { buscarPedido, objetivoDelPedido, NIVEL_DE_REFERENCIA } from "./buscar-queries";
import { peldanosDelBloque, semanasDelBloque } from "./escalera-del-bloque";
import { nivelesDeLaEscalera, nivelesDeLaPropuesta, type NivelDeLaPropuesta } from "./guardar";
import { leerPedido, textoDeLoQueFalta, type Pedido } from "./leer-pedido";
import { piscinaQueManda, type Piscina } from "@/lib/athletes/piscina-natacion";
import { lineasDeLaSesion } from "./marco";
import { propuestaDeFuerza, type BloqueDeFuerza, type PropuestaDeFuerza } from "./fuerza";
import { nivelesSinDerivar, violacionSinDerivar } from "./editar-propuesta";
import { lineaDeLaTecnica, type TecnicaDelPedido } from "./tecnica";
import { tecnicaParaElPedido, type BloqueDeLaTecnica } from "./tecnica-en-el-calentamiento";

type Db = SupabaseClient<Database>;

/** El bloque en el que cae la sesión (lo trae quien lo monta). */
export interface BloqueDelPedido {
  /** Semana del bloque (1 = la primera: se pide también la escalera). */
  semana: number;
  semanas: number;
  patron: PatronDeDescarga | null;
}

export interface EntradaDePedir {
  texto: string;
  /** Nivel del atleta; sin atleta, 10 (él siempre elige en N10). */
  nivel?: number | null;
  disciplina?: DisciplineCode | null;
  /** La zona si quien lo monta ya la sabe (el pop-up con la zona elegida). */
  zona?: string | null;
  /** El objetivo de la celda si quien lo monta lo sabe. */
  objetivo?: string | null;
  bloque?: BloqueDelPedido | null;
  /** Lo ya propuesto en esa pantalla (sus principales): la IA no lo repite. */
  excluir?: readonly string[] | null;
  /** La piscina guardada del atleta o del grupo (la del pedido manda). */
  piscinaGuardada?: Piscina | null;
  /** La técnica de natación guardada que rige (foco del grupo + adaptaciones del atleta): va en el calentamiento. */
  tecnica?: TecnicaDelPedido | null;
  /** El día del hueco (YYYY-MM-DD): la semilla de los ejercicios de técnica del calentamiento. */
  fecha?: string | null;
  /** El bloque del plan del hueco (fase, mesociclo, semana): la banda y el foco de la técnica; sin él, la banda media. */
  bloqueDelHueco?: BloqueDeLaTecnica | null;
  /** El bloque de fuerza del hueco (fase y semana), si se pide fuerza; sin él, lo más conservador. */
  fuerza?: BloqueDeFuerza | null;
}

/**
 * El pedido leído con la piscina que manda (la dicha, o la guardada) y, en el
 * agua, la técnica que rige para su calentamiento (semilla: el día del hueco;
 * sin él, el texto del pedido; la fase y el foco, del bloque del hueco).
 */
export function leerElPedido(e: EntradaDePedir): Pedido {
  const pedido = leerPedido(e.texto, { disciplina: e.disciplina ?? null, zona: e.zona ?? null });
  const conPiscina: Pedido = { ...pedido, piscina: piscinaQueManda(pedido.piscina, e.piscinaGuardada) };
  const tecnica =
    pedido.disciplina === "natacion" ? tecnicaParaElPedido(e.tecnica, e.fecha ?? e.texto, e.bloqueDelHueco ?? null, e.fecha ?? null) : null;
  return tecnica ? { ...conPiscina, tecnica } : conPiscina;
}

/** Tope de textos en la lista de lo que no se repite (tokens del prompt). */
export const EXCLUSIONES_MAXIMAS = 30;

/**
 * El listón de «contra lo suyo» (`dureza.ts`): SUS peldaños de N10 de la celda
 * donde se guarda (disciplina·zona·objetivo); si en esa celda no escribe
 * ninguno, los suyos de esa disciplina·zona en cualquier objetivo.
 */
export function suyosDeLaCelda(celda: readonly Pick<PeldanoComparable, "texto">[], suyosN10: readonly string[]): string[] {
  const suyos = new Set(suyosN10);
  const deLaCelda = celda.map((p) => p.texto).filter((t) => suyos.has(t));
  return deLaCelda.length > 0 ? deLaCelda : [...suyosN10];
}

/**
 * Lo que la IA no puede devolver: lo ya propuesto en la pantalla (primero: lo
 * último que vio él) y lo encontrado en su biblioteca, sin repetidos y con tope.
 */
export function exclusionesDelPedido(encontrados: readonly Pick<Encontrado, "texto">[], previas: readonly string[] = []): string[] {
  const out: string[] = [];
  for (const t of [...previas, ...encontrados.map((x) => x.texto)]) {
    const x = t.trim();
    if (x && !out.includes(x)) out.push(x);
  }
  return out.slice(0, EXCLUSIONES_MAXIMAS);
}

export interface ResultadoDeBuscar {
  pedido: Pedido;
  nivel: number;
  encontrados: Encontrado[];
}

export type Resultado<T> = { ok: true; data: T } | { ok: false; error: string };

function nivelDe(e: EntradaDePedir): number {
  const n = e.nivel ?? NIVEL_DE_REFERENCIA;
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : NIVEL_DE_REFERENCIA;
}

/** Leer y buscar. Sin IA. */
export async function buscar(supabase: Db, e: EntradaDePedir): Promise<Resultado<ResultadoDeBuscar>> {
  const pedido = leerElPedido(e);
  const nivel = nivelDe(e);
  // La fuerza no se busca en la biblioteca (no tiene celdas): `proponerFuerza`.
  if (pedido.fuerza) return { ok: true, data: { pedido, nivel, encontrados: [] } };
  if (pedido.falta.includes("disciplina") || pedido.falta.includes("zona")) {
    return { ok: true, data: { pedido, nivel, encontrados: [] } };
  }
  const r = await buscarPedido(supabase, pedido, nivel);
  if (!r.ok) return r;
  return { ok: true, data: { pedido, nivel, encontrados: r.data.encontrados } };
}

export interface PropuestaParaEnsenar {
  objetivo: string;
  /** Siempre en N10: «él elige siempre en el nivel 10». */
  nivel: number;
  principal: string;
  contexto: string | null;
  /** La zona del resto con la que se hizo el marco (la de la IA o la del pedido); al corregir, la misma. */
  zonaDelResto: string | null;
  /** La sesión entera, una parte por línea. */
  lineas: string[];
  /** La sesión entera con su marco, la SUMA REAL (`Marco.total`); `null` sin duración pedida. */
  total?: number | null;
  /** En su orden de guardado (descarga, base, +1…); solo la base si no hay escalera. */
  pasos: Array<{
    papel: "descarga" | "base" | "carga";
    texto: string;
    etiqueta: string | null;
    /** Cómo le queda a cada nivel ESTE paso, planeado como se guarda; vacío si no se pudo leer. */
    niveles?: NivelDeLaPropuesta[];
  }>;
  /** Cómo le queda a cada nivel (la base). */
  niveles: NivelDeLaPropuesta[];
  ok: boolean;
  violaciones: string[];
  costeUsd: number | null;
  /** «Técnica en el calentamiento: grupo Máster, este mesociclo (Patada) · … — patada con tabla, …»: solo si la hubo. */
  tecnica?: string | null;
}

export type ResultadoDeProponer =
  | { tipo: "propuesto"; busqueda: ResultadoDeBuscar; propuesta: PropuestaParaEnsenar }
  | { tipo: "fallo"; busqueda: ResultadoDeBuscar; error: string; propuesta: PropuestaParaEnsenar | null };

export interface DependenciasDePedir {
  proponer?: (entrada: EntradaDelPedido) => Promise<ResultadoDelPedido>;
}

/**
 * Proponer con la IA: UNA propuesta por llamada (con su reintento si no pasa
 * la verificación). Vuelve a buscar para saber qué no repetir y dónde guardar.
 */
export async function proponer(
  supabase: Db,
  e: EntradaDePedir,
  deps: DependenciasDePedir & { userId?: string | null } = {},
): Promise<Resultado<ResultadoDeProponer>> {
  const pedido = leerElPedido(e);
  const nivelDelAtleta = nivelDe(e);
  if (pedido.fuerza) return { ok: false, error: "La fuerza no la propone la IA: sale de la sesión de gimnasio del plan." };
  if (!pedido.disciplina || !pedido.zona) return { ok: false, error: textoDeLoQueFalta(pedido.falta) ?? "Di el deporte y la zona." };
  const b = await buscarPedido(supabase, pedido, nivelDelAtleta);
  if (!b.ok) return b;
  const busqueda: ResultadoDeBuscar = { pedido, nivel: nivelDelAtleta, encontrados: b.data.encontrados };

  // La celda de lo propuesto, siempre en N10.
  const objetivo = objetivoDelPedido(pedido, b.data.porObjetivo, e.objetivo);
  const nivel = NIVEL_DE_REFERENCIA;
  const semanaUno = e.bloque != null && e.bloque.semana === 1;
  const entrada: EntradaDelPedido = {
    pedido,
    nivel,
    peldanosDeLaCelda: b.data.porObjetivo.get(objetivo) ?? [],
    bloque: semanaUno
      ? { semanas: e.bloque!.semanas, patron: e.bloque!.patron, pide: peldanosDelBloque(semanasDelBloque(e.bloque!.semanas, e.bloque!.patron)) }
      : null,
    excluir: exclusionesDelPedido(b.data.encontrados, e.excluir ?? []),
    suyos: suyosDeLaCelda(b.data.porObjetivo.get(objetivo) ?? [], b.data.suyosN10 ?? []),
    // En el agua, el ritmo de la zona en N10: el piso de descanso de las salidas.
    ritmoSegPor100: b.data.ritmoN10 ?? null,
  };
  // En el agua, la técnica guardada que rige: va en el calentamiento (`pedido.tecnica`), NO a la IA.
  const tecnica = pedido.disciplina === "natacion" ? (e.tecnica ?? null) : null;
  // Los diez niveles de cada principal, una vez: la comprobación de «baja a
  // todos los niveles» va DENTRO del reintento de la IA, y aquí se reusa.
  const coord = { discipline_code: pedido.disciplina, zone_code: pedido.zona, objective_code: objetivo };
  const nivelesDe = new Map<string, ReturnType<typeof nivelesDeLaPropuesta>>();
  const niveles10 = (principal: string) => {
    if (!nivelesDe.has(principal)) nivelesDe.set(principal, nivelesDeLaPropuesta(supabase, coord, nivel, principal));
    return nivelesDe.get(principal)!;
  };
  const sinDerivarDe = async (principal: string) => {
    const n = await niveles10(principal);
    return n.ok ? violacionSinDerivar(nivelesSinDerivar(n.data, nivel)) : null;
  };
  const r = await (deps.proponer ?? ((x) => proponerEntreno(x, { supabase, userId: deps.userId ?? null, sinDerivar: sinDerivarDe })))(entrada);
  if (!r.propuesta) return { ok: true, data: { tipo: "fallo", busqueda, error: r.ok ? "" : r.error, propuesta: null } };

  const p = r.propuesta;
  // La tabla de CADA paso (no solo la base), planeada como se guarda: con la
  // escalera, cada paso en su sitio y tras lo que bajan los anteriores
  // (`nivelesDeLaEscalera`). Sin escalera, la de la base de siempre.
  const pasos = p.escalera
    ? p.escalera.orden.map((x) => ({ papel: x.papel, texto: x.texto, etiqueta: x.etiqueta }))
    : [{ papel: "base" as const, texto: p.principal, etiqueta: null }];
  const tablas = p.escalera
    ? await nivelesDeLaEscalera(supabase, coord, nivel, pasos.map((x) => x.texto))
    : await niveles10(p.principal).then((n) => (n.ok ? { ok: true as const, data: [n.data] } : n));
  const conNiveles = pasos.map((x, i) => ({ ...x, niveles: tablas.ok ? (tablas.data[i] ?? []) : [] }));
  const iBase = Math.max(0, pasos.findIndex((x) => x.papel === "base"));
  // Una propuesta que la cadena no baja a todos los niveles no se da por buena
  // (en ningún paso): se enseña con lo que falla y «Guardar» apagado (él puede
  // corregirla). Antes la tabla de niveles salía vacía sin decir nada.
  const sinDerivar = tablas.ok
    ? conNiveles.flatMap((x, i) => {
        const v = violacionSinDerivar(nivelesSinDerivar(x.niveles, nivel));
        if (!v) return [];
        return [i === iBase ? v : `${x.papel === "descarga" ? "descarga" : `paso ${i}`}: ${v}`];
      })
    : [];
  const violaciones = [...p.violaciones, ...sinDerivar];
  const ok = r.ok && sinDerivar.length === 0;
  const ensenar: PropuestaParaEnsenar = {
    objetivo,
    nivel,
    principal: p.principal,
    contexto: p.contexto,
    zonaDelResto: p.zonaDelResto,
    lineas: p.verificacion.marco ? lineasDeLaSesion(p.verificacion.marco, p.principal, p.contexto) : [p.principal],
    total: p.verificacion.marco?.total ?? null,
    pasos: conNiveles,
    niveles: conNiveles[iBase]?.niveles ?? [],
    ok,
    violaciones,
    costeUsd: r.costeUsd,
    ...(tecnica ? { tecnica: lineaDeLaTecnica(tecnica, p.verificacion.marco?.tecnica ?? null) } : {}),
  };
  if (!r.ok) return { ok: true, data: { tipo: "fallo", busqueda, error: r.error, propuesta: ensenar } };
  if (!ok) return { ok: true, data: { tipo: "fallo", busqueda, error: "La propuesta no baja a todos los niveles.", propuesta: ensenar } };
  return { ok: true, data: { tipo: "propuesto", busqueda, propuesta: ensenar } };
}

/**
 * La sesión de FUERZA que pide el texto (`pedido.fuerza`), del código: sin
 * biblioteca ni IA. `e.fuerza` es el bloque del hueco (lo lee la acción); sin
 * él, la fase más conservadora y el primer peldaño (`sinBloque`).
 */
export function proponerFuerza(e: EntradaDePedir): Resultado<PropuestaDeFuerza> {
  const pedido = leerElPedido(e);
  if (!pedido.fuerza) return { ok: false, error: "Eso no es una sesión de fuerza. Pide «gimnasio», «fuerza» o una plantilla (core, autocargas, potencia)." };
  return { ok: true, data: propuestaDeFuerza(pedido.fuerza, e.fuerza ?? null) };
}
