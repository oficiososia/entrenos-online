/**
 * buscar.ts — QUÉ ES «LO ENCONTRÓ»: de los peldaños de su biblioteca con la
 * disciplina y la zona pedidas, los que encajan, en su orden. Puro. Propuesta §3.
 *
 * Encaja un peldaño con la zona de trabajo pedida, la forma pedida, la pieza si
 * la escribió (misma `firmaExacta`), la serie que dijo («tres series de 5’ con
 * dos de descanso»: repeticiones, dosis y descanso real, `serie.ts`) y que
 * CABE con su marco (`marco.ts`). Uno
 * que el lector no lee entero («subiendo puerto» a medias) no tiene total: va
 * al final, «sin total», y no se descarta.
 *
 * Orden: con total antes que sin total → dentro de su banda de dosis (su
 * histórico; `BANDAS_DE_DOSIS`, parámetro) → el contexto que pidió («en
 * llano», «subiendo puerto»; sin decirlo, llano) → suyo antes que de máquina (`esDelEntrenador`)
 * → su nivel antes que bajado de N10 → el primero de su orden (en la semana 1
 * así queda escalera delante) → id.
 *
 * Quién lo llama: `buscar-queries.ts`, que lee los candidatos de la base.
 */

import { firmaExacta } from "@/lib/library/firma-exacta";
import { esDelEntrenador } from "@/lib/library/version-lineage";
import { esContextoDePuerto } from "@/lib/workouts/ley-dura";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { Pedido } from "./leer-pedido";
import { lineasDeLaSesion, marcoDeLaSesion, type Marco } from "./marco";
import { encajaLaSerie, serieDeLaEstructura } from "./serie";
import { medirPrincipal, pedidoEnSuUnidad, type MedidaDeLaPrincipal } from "./verificar";

/* ========================================================================== */
/* Parámetros                                                                   */
/* ========================================================================== */

export interface BandaDeDosis {
  disciplina: DisciplineCode;
  zona: string;
  /** Para pedidos de esta duración (s), ambos incluidos. */
  desdeS: number;
  hastaS: number;
  /** Volumen en zona (s) que él escribe en esas sesiones. */
  min: number;
  max: number;
  fuente: string;
}

/**
 * ⚠️ PARÁMETRO DE DOCTRINA — cuánto volumen en zona escribe él en una sesión
 * de esa duración. Medido: sus 19 bicis de ~2 h con Z4 llevan de 8' a 33' de Z4
 * (corpus, propuesta §1.1). Donde no hay medida, no hay banda (no se inventa).
 */
export const BANDAS_DE_DOSIS: readonly BandaDeDosis[] = [
  {
    disciplina: "ciclismo",
    zona: "Z4",
    desdeS: 6300,
    hastaS: 8100,
    min: 480,
    max: 1980,
    fuente: "corpus_sesiones: 19 bicis de 1h48-2h12 con Z4, de 8' a 33' de Z4 (16-oct-2026)",
  },
];

export function bandaDeDosis(p: Pick<Pedido, "disciplina" | "zona" | "duracionS">): BandaDeDosis | null {
  if (!p.disciplina || !p.zona || p.duracionS == null) return null;
  return (
    BANDAS_DE_DOSIS.find(
      (b) => b.disciplina === p.disciplina && b.zona === p.zona && p.duracionS! >= b.desdeS && p.duracionS! <= b.hastaS,
    ) ?? null
  );
}

/* ========================================================================== */
/* Tipos                                                                        */
/* ========================================================================== */

/** Un peldaño de la base (o una bajada de uno de N10 a su nivel). */
export interface Candidato {
  /** `null` en una bajada: aún no está escrita. */
  workout_id: number | null;
  block_id: number | null;
  nivel: number;
  variation_index: number | null;
  texto: string;
  source: string | null;
  objetivo: string;
  /** Es la bajada a su nivel de un peldaño de N10 (`generarParaDiezNiveles`). */
  bajadoDe?: { workout_id: number; nivel: number } | null;
}

export type OrigenDelEncontrado = "tuyo" | "maquina" | "bajado";

export interface Encontrado extends Candidato {
  origen: OrigenDelEncontrado;
  medida: MedidaDeLaPrincipal;
  marco: Marco | null;
  sinTotal: boolean;
  /** `null` = no hay banda medida para ese pedido. */
  enBanda: boolean | null;
  /** La sesión entera, una parte por línea. */
  lineas: string[];
}

/** SU notación de llano: «16x1’ PZ4 en llano. R’:1’PZ1». */
const LLANO = /llano/i;

export type Terreno = "llano" | "subida";

/**
 * El terreno del pedido: subida solo si lo dice («puerto», «subida»,
 * «subiendo», «cuesta»); todo lo demás —«en llano», «llano», «rodillo» o nada—
 * es LLANO. 16-oct: «bici Z4» iba a su celda de puerto.
 */
export function terrenoDelPedido(contexto: string | null): Terreno {
  return esContextoDePuerto(contexto) ? "subida" : "llano";
}

/**
 * LA CELDA DE SU TERRENO, derivada de SU notación y no de una tabla: de sus
 * peldaños de N10 de esa disciplina·zona (`esDelEntrenador`), por objetivo,
 * qué parte escribe «en llano» y qué parte «subiendo puerto» / «cuesta».
 * Llano → la que menos sube (y, a igualdad, la que más dice llano); subida →
 * la que más sube. A igualdad, la de más peldaños y luego el código.
 *
 * Medido el 16-oct-2026 (sus peldaños de N10): bici·Z4 `desarrollo_activar`
 * 10/10 «subiendo puerto» y `mantenimiento` 10/10 «en llano»; bici·Z5 solo
 * `desarrollo_habilidad` (10/10 cuesta); bici·Z6 las tres celdas suben (8/10)
 * y `mantenimiento` es la que más llano dice (2/10); carrera: 0 de sus
 * peldaños dicen terreno, así que manda el desempate. `null` sin peldaños suyos.
 */
export function celdaDelTerreno(terreno: Terreno, suyosPorObjetivo: ReadonlyMap<string, readonly string[]>): string | null {
  const celdas = [...suyosPorObjetivo]
    .filter(([, textos]) => textos.length > 0)
    .map(([objetivo, textos]) => ({
      objetivo,
      n: textos.length,
      sube: textos.filter((t) => esContextoDePuerto(t)).length / textos.length,
      llano: textos.filter((t) => LLANO.test(t)).length / textos.length,
    }));
  if (celdas.length === 0) return null;
  const signo = terreno === "subida" ? -1 : 1;
  celdas.sort(
    (a, b) =>
      signo * (a.sube - b.sube) ||
      signo * (b.llano - a.llano) ||
      b.n - a.n ||
      a.objetivo.localeCompare(b.objetivo),
  );
  return celdas[0]!.objetivo;
}

function contextoCoincide(pedido: string | null, texto: string): boolean {
  // Sin terreno dicho, llano: lo que sube va detrás (`terrenoDelPedido`).
  if (!pedido) return !esContextoDePuerto(texto);
  const pidePuerto = esContextoDePuerto(pedido);
  const llevaPuerto = esContextoDePuerto(texto);
  if (pidePuerto) return llevaPuerto;
  if (/llano/i.test(pedido)) return !llevaPuerto;
  return texto.toLowerCase().includes(pedido.toLowerCase());
}

/* ========================================================================== */
/* Buscar                                                                       */
/* ========================================================================== */

/**
 * Los candidatos que encajan con el pedido, ordenados. `nivel` es el del
 * atleta (o 10 para él). Necesita disciplina y zona en el pedido.
 */
export function buscarEnLaBiblioteca(pedido: Pedido, candidatos: readonly Candidato[], nivel: number): Encontrado[] {
  const disciplina = pedido.disciplina;
  const zona = pedido.zona;
  if (!disciplina || !zona) return [];
  const pedidoN = pedidoEnSuUnidad(pedido);
  const banda = bandaDeDosis(pedido);
  const firmaPieza = pedido.pieza ? firmaExacta(pedido.pieza, disciplina, zona) : null;

  const out: Array<Encontrado & { ctx: boolean }> = [];
  for (const c of candidatos) {
    const texto = c.texto.trim();
    if (!texto) continue;
    const medida = medirPrincipal(texto, disciplina, zona);
    if (!medida.structure) continue;
    if (medida.zona && medida.zona.toUpperCase() !== zona) continue;
    if (pedido.forma && medida.forma && medida.forma !== pedido.forma) continue;
    if (firmaPieza && firmaExacta(texto, disciplina, zona) !== firmaPieza) continue;
    // La serie que él dijo («tres series de 5' con dos de descanso»): solo lo que la cumple.
    if (pedido.serie && !encajaLaSerie(pedido.serie, serieDeLaEstructura(medida.structure, zona), zona)) continue;

    const sinTotal = medida.total == null;
    let marco: Marco | null = null;
    if (!sinTotal && pedidoN != null) {
      marco = marcoDeLaSesion({
        disciplina,
        zona,
        nivel,
        principal: medida.total!,
        pedido: pedidoN,
        zonaDelResto: pedido.zonaDelResto,
        piscina: pedido.piscina ?? null,
        // En el agua, la técnica que rige va dentro del calentamiento.
        tecnica: pedido.tecnica ?? null,
      });
      if (!marco.cabe) continue;
    }
    const enBanda =
      banda == null || medida.volumen == null || medida.unidad !== "s" ? null : medida.volumen >= banda.min && medida.volumen <= banda.max;
    const origen: OrigenDelEncontrado = c.bajadoDe ? "bajado" : esDelEntrenador(c.source) ? "tuyo" : "maquina";
    out.push({
      ...c,
      origen,
      medida,
      marco,
      sinTotal,
      enBanda,
      lineas: marco ? lineasDeLaSesion(marco, texto, null) : [texto],
      ctx: contextoCoincide(pedido.contexto, texto),
    });
  }

  const n = (b: boolean) => (b ? 0 : 1);
  out.sort(
    (a, b) =>
      n(!a.sinTotal) - n(!b.sinTotal) ||
      n(a.enBanda !== false) - n(b.enBanda !== false) ||
      n(a.ctx) - n(b.ctx) ||
      n(a.origen !== "maquina") - n(b.origen !== "maquina") ||
      n(a.origen !== "bajado") - n(b.origen !== "bajado") ||
      n(a.nivel === nivel) - n(b.nivel === nivel) ||
      (a.variation_index ?? 99) - (b.variation_index ?? 99) ||
      (a.workout_id ?? 0) - (b.workout_id ?? 0),
  );
  return out.map(({ ctx: _ctx, ...e }) => e);
}

/* ========================================================================== */
/* Lo que viaja a la pantalla                                                   */
/* ========================================================================== */

/** Una fila de la lista de «Pide un entreno», sin la estructura (lo justo para pintar). */
export interface FilaDelPedido {
  clave: string;
  origen: OrigenDelEncontrado | "propuesto";
  /** El peldaño (para «Poner» y para desplegarlo con `EntrenoEntero`); `null` si aún no está escrito. */
  workout_id: number | null;
  /** En una bajada, el peldaño de N10 del que sale. */
  semilla_id: number | null;
  nivel: number;
  objetivo: string;
  variation_index: number | null;
  texto: string;
  lineas: string[];
  /** Duración (s) o metros de la principal; `null` = sin total. */
  principal: number | null;
  resto: number | null;
  /** La sesión entera con su marco, la SUMA REAL (`Marco.total`); `null` sin duración pedida o sin total. */
  total?: number | null;
  unidad: "s" | "m";
  /** Volumen de trabajo en la zona, en su unidad. */
  volumen: number | null;
  sin_total: boolean;
  en_banda: boolean | null;
  /**
   * En el agua: su calentamiento lleva la técnica que rige (`Marco.tecnica`).
   * Entonces «Poner» guarda el marco aunque no lo toque (si no, al copiar
   * saldría el calentamiento del catálogo, sin la técnica).
   */
  tecnica_en_el_calentamiento?: boolean;
}

export function filaDelEncontrado(e: Encontrado): FilaDelPedido {
  return {
    clave: e.workout_id != null ? `w${e.workout_id}` : `b${e.bajadoDe?.workout_id ?? 0}-${e.nivel}`,
    origen: e.origen,
    workout_id: e.workout_id,
    semilla_id: e.bajadoDe?.workout_id ?? null,
    nivel: e.nivel,
    objetivo: e.objetivo,
    variation_index: e.variation_index,
    texto: e.texto,
    lineas: e.lineas,
    principal: e.medida.total,
    resto: e.marco?.resto ?? null,
    total: e.marco?.total ?? null,
    unidad: e.marco?.unidad ?? (e.medida.unidad === "m" ? "m" : "s"),
    volumen: e.medida.volumen,
    sin_total: e.sinTotal,
    en_banda: e.enBanda,
    ...(e.marco?.tecnica ? { tecnica_en_el_calentamiento: true } : {}),
  };
}
