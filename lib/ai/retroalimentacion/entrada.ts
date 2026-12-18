/**
 * entrada.ts — LA ENTRADA de una propuesta, lo que hace falta para VOLVER A
 * PREGUNTAR (el banco), y la puerta de la salud (§6 del diseño). PURO.
 *
 * Se guarda la entrada ESTRUCTURADA de la llamada (pedido, disciplina, zona,
 * nivel, semana…), nunca el prompt renderizado (que lleva el nombre del
 * atleta). La salud solo entra bajo `entrada.salud`, solo lo que ya dejó
 * pasar `saludParaLaIA` (lib/consentimientos/ia-salud.ts) y solo con permiso:
 * entonces `con_salud = true`. La base lo impide sin la marca (CHECK
 * `decisiones_salud_coherente`) y el cron RGPD la quita si el atleta retira
 * `ia_salud`. El banco NUNCA la exporta (`entradaSinSalud`).
 *
 * Al final, lo que se guarda de cada punto (`propuestaDelPedido`…): lo
 * llaman las actions de cada punto antes de `registrarPropuesta`
 * (`registro-queries.ts`); `armarEntrada`/`entradaSinSalud`, también
 * `caso-del-banco.ts`.
 */

import { CAMPOS_DE_SALUD, saludParaLaIA, type CampoDeSalud, type PermisoSaludIA } from "@/lib/consentimientos/ia-salud";

import type { NuevaPropuesta } from "./registro-queries";
import type { EntrenosEscritos, HuecoEscrito, SemanaEscrita } from "./tipos";

export type Entrada = Record<string, unknown>;

const SALUD = new Set<string>(CAMPOS_DE_SALUD);

/**
 * La entrada lista para guardar. `base` NO puede llevar salud en su primer
 * nivel (se quita: va por `salud`). `salud`, si viene, pasa por la puerta: sin
 * permiso no entra nada y `con_salud` queda en `false`.
 */
export function armarEntrada(
  base: Entrada,
  salud?: { permiso: PermisoSaludIA; datos: Partial<Record<CampoDeSalud, unknown>> } | null,
): { entrada: Entrada; con_salud: boolean } {
  const limpia: Entrada = {};
  for (const [k, v] of Object.entries(base)) {
    if (k === "salud" || SALUD.has(k) || v === undefined) continue;
    limpia[k] = v;
  }
  if (!salud || !salud.permiso.permitido) return { entrada: limpia, con_salud: false };
  const pasa = saludParaLaIA(salud.permiso, salud.datos as never) as Record<string, unknown>;
  const conValor = Object.fromEntries(Object.entries(pasa).filter(([, v]) => v != null));
  if (Object.keys(conValor).length === 0) return { entrada: limpia, con_salud: false };
  return { entrada: { ...limpia, salud: conValor }, con_salud: true };
}

/** La entrada sin salud, para el banco (haya consentimiento o no). */
export function entradaSinSalud(entrada: Entrada | null | undefined): Entrada | null {
  if (!entrada) return null;
  const { salud: _salud, ...resto } = entrada;
  return resto;
}

/* -------------------------------------------------------------------------- */
/* Por punto: lo que se guarda de cada propuesta (sin nombres ni salud)        */
/* -------------------------------------------------------------------------- */

/** Para quién se pidió, como lo dice la pantalla. */
export type ParaQuien = { tipo: "atleta" | "grupo" | "plan"; id: string } | null | undefined;

/** `athlete_id` / `grupo_id` de la fila, y el plan (si fue por plan) a la entrada. */
export function destinatario(para: ParaQuien): { athlete_id: string | null; grupo_id: string | null; plan_id: string | null } {
  return {
    athlete_id: para?.tipo === "atleta" ? para.id : null,
    grupo_id: para?.tipo === "grupo" ? para.id : null,
    plan_id: para?.tipo === "plan" ? para.id : null,
  };
}

/**
 * «Pide un entreno»: lo pedido (el texto del entrenador y sus filtros) y la
 * escalera propuesta como entrenos. Sin la lesión: la propuesta ya se validó
 * contra ella en pantalla, pero no viaja aquí.
 */
export function propuestaDelPedido(a: {
  pedido: { texto: string; nivel?: number | null; objetivo?: string | null; bloque?: unknown };
  para: ParaQuien;
  disciplina: string | null;
  zona: string | null;
  objetivo: string | null;
  pasos: readonly string[];
  modelo: string | null;
}): NuevaPropuesta {
  const d = destinatario(a.para);
  return {
    punto: "pedido_entreno",
    tarea: "workout_request",
    modelo: a.modelo,
    athlete_id: d.athlete_id,
    grupo_id: d.grupo_id,
    disciplina: a.disciplina,
    entrada: armarEntrada({
      pedido: a.pedido.texto,
      disciplina: a.disciplina,
      zona: a.zona,
      objetivo: a.objetivo ?? a.pedido.objetivo ?? null,
      nivel: a.pedido.nivel ?? null,
      bloque: a.pedido.bloque ?? null,
      plan_id: d.plan_id,
    }).entrada,
    propuesto: { entrenos: a.pasos.map((texto) => ({ texto, disciplina: a.disciplina, zona: a.zona })) },
  };
}

/**
 * Lo guardado de «Pide un entreno», en la misma forma que lo propuesto, con
 * `base`: cuál de los pasos es la sesión enlazada (la que se pone esta semana).
 */
export function guardadoDelPedido(
  pasos: readonly string[],
  disciplina: string | null,
  zona: string | null,
  base = 0,
): EntrenosEscritos & { base: number } {
  return { entrenos: pasos.map((texto) => ({ texto, disciplina, zona })), base };
}

/** Una edición de la vista previa del duplicado, lo justo para la semana (`EdicionDeLaCopia`). */
interface EdicionDeLaSemana {
  semana: string;
  origen: string;
  accion: string;
  titulo?: string | null;
  ia?: boolean;
}

const claveDeEdicion = (e: { semana: string; origen: string }) => `${e.semana}:${e.origen}`;

/**
 * «Revisar con IA» (`revision_semana`): lo que la IA corrigió, un hueco por
 * corrección (clave = semana destino × hueco origen), con el texto que entra
 * en la copia y su disciplina.
 */
export function semanaDeLaRevision(
  ediciones: readonly EdicionDeLaSemana[],
  aceptadas: readonly { origen: string; disciplina: string }[],
): SemanaEscrita {
  const disciplinaDe = new Map(aceptadas.map((a) => [a.origen, a.disciplina] as const));
  return {
    huecos: ediciones
      .filter((e) => e.ia && e.accion === "texto")
      .map((e) => ({ clave: claveDeEdicion(e), texto: e.titulo ?? "", disciplina: disciplinaDe.get(e.origen) ?? null, zona: null })),
  };
}

/**
 * Lo que de verdad se duplicó frente a lo que la IA corrigió: por cada hueco
 * corregido, el texto con el que se escribe (el de la IA, el que él puso
 * encima, o nada si lo quitó). `otras_ediciones` = lo que él tocó fuera de
 * las correcciones.
 */
export function guardadoDeLaSemana(propuesto: SemanaEscrita, ediciones: readonly EdicionDeLaSemana[]): SemanaEscrita & { otras_ediciones: number } {
  const porClave = new Map(ediciones.map((e) => [claveDeEdicion(e), e] as const));
  const claves = new Set(propuesto.huecos.map((h) => h.clave));
  const huecos: HuecoEscrito[] = [];
  for (const h of propuesto.huecos) {
    const e = porClave.get(h.clave);
    if (!e || e.accion === "quitar") continue;
    huecos.push({ ...h, texto: e.accion === "texto" && e.titulo != null ? e.titulo : h.texto });
  }
  return { huecos, otras_ediciones: ediciones.filter((e) => !claves.has(claveDeEdicion(e))).length };
}

/**
 * El borrador de respuesta al atleta (`borrador_mensaje`): SOLO su tamaño. El
 * hilo ya se conserva en la mensajería con sus plazos; copiar aquí el texto
 * sería otra copia de una conversación privada (§6 del diseño).
 */
export function metricasDelBorrador(texto: string): { palabras: number; longitud: number } {
  const t = texto.trim();
  return { palabras: t ? t.split(/\s+/).length : 0, longitud: t.length };
}
