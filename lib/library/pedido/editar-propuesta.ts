/**
 * editar-propuesta.ts — LO QUE ÉL CORRIGE de una propuesta de la IA antes de
 * guardarla: la principal y cada paso de la escalera, en su notación. Puro: la
 * pantalla lo llama en cada tecla (16-oct: «que se pueda editar, no solo ver»).
 *
 * ── EL MISMO LECTOR QUE CUANDO ÉL ESCRIBE UN PELDAÑO ────────────────────────
 * Lo que teclea lo lee `leerEntreno` (`lib/library/lectura-de-entreno.ts`), el
 * lector del panel «Escribir un entreno» y de `escribirSemillaDelPlan`: lo que
 * se mide y lo que se guarda es SU principal leída (`leido`), en la notación
 * en que la biblioteca la escribe (comillas rectas: `8x3'Z4`), y lo que no
 * entiende sale en ámbar con el trozo literal, como en el panel.
 *
 * ── LA MISMA MEDIDA QUE LO DE LA IA ─────────────────────────────────────────
 * No hay un segundo lector ni una segunda verificación: cada paso pasa
 * `verificarPrincipal` (`verificar.ts`: el lector, la zona, la ley dura, que
 * quepa, la forma) y la escalera, `verificarEscalera` (`escalera-del-bloque.ts`),
 * igual que `verificarPropuesta` (`lib/ai/pedido-de-entreno.ts`) hace con lo
 * que devuelve la IA —la descarga sin exigir la forma—. El marco y «lo que se
 * copia» salen de la principal corregida con `partesDeLaSesion` (`marco.ts`).
 * Lo que falla se ENSEÑA junto a su paso y NO impide guardar: manda su palabra.
 *
 * ── DE QUIÉN ES LO GUARDADO ─────────────────────────────────────────────────
 * Paso a paso (`origenDelPaso`): lo que guarda tal cual lo propuso la IA es
 * `coach_approved` (lo aprobó); lo que corrigió, `coach_authored` (lo escribió
 * él). Las dos cuentan como suyas (`esDelEntrenador`, `version-lineage.ts`);
 * la diferencia «lo escribí» / «lo aprobé» se conserva en el valor guardado.
 *
 * Quién lo llama: la pantalla (`components/library/pide-un-entreno.tsx`,
 * `FilaPropuesta`) y, para decidir el origen al guardar, la acción
 * `guardarPropuestaEnLaBiblioteca` (`app/(app)/library/pedido-actions.ts`).
 */

import { leerEntreno } from "@/lib/library/lectura-de-entreno";
import type { WorkoutSource } from "@/lib/library/version-lineage";
import type { DisciplineCode } from "@/lib/workouts/parser";
import type { PeldanosDelBloque } from "./escalera-del-bloque";
import { verificarEscalera } from "./escalera-del-bloque";
import type { Pedido } from "./leer-pedido";
import { partesDeLaSesion, type Marco } from "./marco";
import { verificarPrincipal, type MedidaDeLaPrincipal } from "./verificar";

/** Lo que propuso la IA y él guarda sin tocar: lo aprobó (suyo). */
export const ORIGEN_DE_LO_APROBADO: WorkoutSource = "coach_approved";
/** Lo que él corrigió antes de guardar: lo escribió él. */
export const ORIGEN_DE_LO_EDITADO: WorkoutSource = "coach_authored";

export type PapelDelPaso = "descarga" | "base" | "carga";

/** Un espacio de más, o una comilla curva por una recta, no es una corrección. */
function normal(t: string): string {
  return t
    .trim()
    .replace(/[’‘´`]/g, "'")
    .replace(/[″“”]/g, '"')
    .replace(/\s+/g, " ");
}

/** ¿Lo ha cambiado? (espacios y comillas aparte). */
export function pasoEditado(original: string, actual: string): boolean {
  return normal(original) !== normal(actual);
}

/** El origen con el que se guarda un paso: suyo escrito si lo corrigió, suyo aprobado si no. */
export function origenDelPaso(original: string | null | undefined, actual: string): WorkoutSource {
  return original != null && !pasoEditado(original, actual) ? ORIGEN_DE_LO_APROBADO : ORIGEN_DE_LO_EDITADO;
}

/** Lo que el lector de la biblioteca (`leerEntreno`) entiende de un texto. */
export interface LecturaDelPaso {
  /** Lo que se mide y se GUARDA: la principal leída, o el texto tal cual si no hay una. */
  leido: string;
  /** El lector no lo entiende entero (el ámbar del panel). */
  ambar: boolean;
  /** El trozo literal que no entiende, si lo señala. */
  atascoEn: string | null;
  /** Lo guardado no es lo escrito (el lector se ha quedado con una parte). */
  recortado: boolean;
}

/** Lee un paso con el lector de la biblioteca, el mismo con el que se guarda. */
export function leerPaso(texto: string, disciplina: DisciplineCode | null): LecturaDelPaso {
  const l = leerEntreno(texto, disciplina);
  if (l.estado !== "uno") return { leido: texto.trim(), ambar: l.estado === "varios", atascoEn: null, recortado: false };
  const principal = l.partes.find((p) => p.esPrincipal) ?? null;
  return {
    leido: l.principal,
    ambar: l.ambar,
    atascoEn: principal?.atascoEn ?? l.partes.find((p) => p.atascoEn)?.atascoEn ?? null,
    recortado: normal(l.principal) !== normal(texto),
  };
}

export interface PasoRemedido {
  papel: PapelDelPaso;
  /** Lo que él tiene escrito en el campo. */
  texto: string;
  lectura: LecturaDelPaso;
  /** «+1 rep», «meseta»… respecto del paso anterior (la de la escalera). */
  etiqueta: string | null;
  /** Volumen en zona, en su unidad. */
  volumen: number | null;
  unidad: "s" | "m" | null;
  /** Lo que falla en ESTE paso (su principal). */
  violaciones: string[];
  editado: boolean;
}

export interface PropuestaRemedida {
  /** La principal (el paso base) como la lee —y la guarda— la biblioteca. */
  principal: string;
  /** Índice de la base en `pasos`. */
  base: number;
  medida: MedidaDeLaPrincipal;
  marco: Marco | null;
  /** «Lo que se copia»: la sesión entera, una parte por línea. */
  lineas: string[];
  /** Lo mismo en tres trozos: antes de la principal, su línea y después (el marco calculado). */
  partes: { antes: string[]; principal: string; despues: string[] };
  /** Lo que suma de verdad la sesión entera (calentamiento + principal + resto + vuelta), en la unidad del marco; `null` sin marco. */
  total: number | null;
  pasos: PasoRemedido[];
  /** Lo que falla en la escalera como tal (sube demasiado, la descarga…). */
  violacionesDeLaEscalera: string[];
  /** Todo lo que falla, con el formato de `verificarPropuesta` («paso 2: …»). */
  violaciones: string[];
  ok: boolean;
  /** Algún paso corregido. */
  editada: boolean;
  /** Algún paso vacío: eso no se puede guardar. */
  conVacio: boolean;
}

/**
 * Vuelve a medir y verificar la propuesta con los `textos` de la pantalla
 * (uno por paso, en el orden de `originales`: descarga, base, +1…).
 */
export function remedirPropuesta(args: {
  pedido: Pedido;
  nivel: number;
  contexto: string | null;
  zonaDelResto: string | null;
  originales: ReadonlyArray<{ papel: PapelDelPaso; texto: string }>;
  textos: readonly string[];
}): PropuestaRemedida {
  const pedido: Pedido = { ...args.pedido, zonaDelResto: args.zonaDelResto ?? args.pedido.zonaDelResto };
  const contexto = args.contexto ?? pedido.contexto ?? null;
  const escritos = args.originales.map((o, i) => args.textos[i] ?? o.texto);
  const lecturas = escritos.map((t) => leerPaso(t, pedido.disciplina));
  // Se mide (y se guarda) lo que lee el lector de la biblioteca.
  const textos = lecturas.map((l) => l.leido);
  const base = Math.max(0, args.originales.findIndex((o) => o.papel === "base"));

  const verificados = args.originales.map((o, i) =>
    verificarPrincipal({
      // La descarga: misma principal, misma ley, sin exigir la forma.
      pedido: o.papel === "descarga" ? { ...pedido, forma: null } : pedido,
      principal: textos[i]!,
      contexto,
      nivel: args.nivel,
    }),
  );

  let violacionesDeLaEscalera: string[] = [];
  let etiquetas: Array<string | null> = textos.map(() => null);
  if (args.originales.length > 1 && pedido.disciplina && pedido.zona) {
    const cargas = args.originales.flatMap((o, i) => (o.papel === "descarga" ? [] : [textos[i]!]));
    const descarga = args.originales.findIndex((o) => o.papel === "descarga");
    // Lo que pide el bloque es lo que trajo la propuesta: él corrige los pasos, no cuántos son.
    const pide: PeldanosDelBloque = {
      cargas: cargas.length,
      descarga: descarga >= 0,
      total: args.originales.length,
      siguientes: Math.max(0, cargas.length - 1),
    };
    const e = verificarEscalera(
      { base: cargas[0] ?? "", siguientes: cargas.slice(1), descarga: descarga >= 0 ? textos[descarga]! : null },
      pide,
      pedido.disciplina,
      pedido.zona,
    );
    violacionesDeLaEscalera = e.violaciones;
    if (e.orden.length === textos.length) etiquetas = e.orden.map((p) => p.etiqueta);
  }

  const pasos: PasoRemedido[] = args.originales.map((o, i) => ({
    papel: o.papel,
    texto: escritos[i]!,
    lectura: lecturas[i]!,
    etiqueta: etiquetas[i] ?? null,
    volumen: verificados[i]!.medida.volumen,
    unidad: verificados[i]!.medida.unidad,
    violaciones: verificados[i]!.violaciones,
    editado: pasoEditado(o.texto, escritos[i]!),
  }));

  // El mismo orden y formato que `verificarPropuesta`: la base, la escalera, cada paso.
  const violaciones = [
    ...pasos[base]!.violaciones,
    ...violacionesDeLaEscalera,
    ...pasos.flatMap((p, i) => (i === base ? [] : p.violaciones.map((v) => `${p.papel === "descarga" ? "descarga" : `paso ${i}`}: ${v}`))),
  ];

  const principal = textos[base]!.trim();
  const marco = verificados[base]!.marco;
  const partes = marco ? partesDeLaSesion(marco, principal, contexto) : { antes: [], principal, despues: [] };
  return {
    principal,
    base,
    medida: verificados[base]!.medida,
    marco,
    lineas: [...partes.antes, partes.principal, ...partes.despues],
    partes,
    total: marco ? marco.calentamiento + marco.principal + marco.resto + marco.vuelta : null,
    pasos,
    violacionesDeLaEscalera,
    violaciones,
    ok: violaciones.length === 0,
    editada: pasos.some((p) => p.editado),
    conVacio: textos.some((t) => !t.trim()),
  };
}

/* ========================================================================== */
/* Los niveles que no se pueden derivar                                         */
/* ========================================================================== */

/**
 * Los niveles en los que la cadena de los diez niveles (`nivelesDeLaPropuesta`,
 * `planearDiezNiveles`) no encuentra un paso: vienen SIN texto. Pasa, por
 * ejemplo, con una principal más grande que lo más grande que él tiene en su
 * nivel: la cadena no baja de su techo (`techoDelNivel`, `derivar-nivel.ts`).
 */
export function nivelesSinDerivar(niveles: ReadonlyArray<{ nivel: number; texto: string | null }>, semilla: number): number[] {
  return niveles
    .filter((n) => n.nivel !== semilla && !n.texto?.trim())
    .map((n) => n.nivel)
    .sort((a, b) => a - b);
}

/** «N1–N9» o «N2, N5»: los niveles en su forma corta. */
function rangoDeNiveles(niveles: readonly number[]): string {
  const contiguos = niveles.every((n, i) => i === 0 || n === niveles[i - 1]! + 1);
  return contiguos && niveles.length > 2 ? `N${niveles[0]}–N${niveles.at(-1)}` : niveles.map((n) => `N${n}`).join(", ");
}

/** Lo que falla si hay niveles sin derivar (en sus palabras), o `null`. */
export function violacionSinDerivar(niveles: readonly number[]): string | null {
  if (niveles.length === 0) return null;
  return `sin derivar en ${rangoDeNiveles(niveles)}: la cadena de los niveles no baja desde esta principal (más grande que lo que tienes en el nivel)`;
}
