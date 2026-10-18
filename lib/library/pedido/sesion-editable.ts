/**
 * sesion-editable.ts — «LO QUE SE COPIA» EDITABLE: el cuadro con la sesión
 * entera, una parte por línea (17-oct: «poder editar TODO en ese mismo
 * cuadro»), partido en tres trozos: lo de ANTES de la principal, la línea de
 * la PRINCIPAL y lo de DESPUÉS. Puro: la pantalla lo llama en cada tecla.
 *
 * ── CÓMO SE SABE CUÁL ES LA PRINCIPAL ───────────────────────────────────────
 * Cada tecla cambia poco: se compara el texto nuevo con el anterior (lo común
 * por delante y por detrás) y la principal es la línea que estaba en su sitio.
 * Si la línea de la principal cae dentro de lo cambiado, la que sigue
 * diciendo lo mismo es la principal; si no, la que ocupa su lugar (la
 * principal CAMBIADA); si lo cambiado se queda sin líneas, la principal está
 * BORRADA (y no se puede poner). Una principal borrada vuelve en cuanto una
 * línea dice otra vez la vigente.
 *
 * Qué hace la pantalla con cada caso (`components/library/pide-un-entreno.tsx`):
 *   · la principal cambiada en una propuesta = corregir la principal (el
 *     mismo `remedirPropuesta`, con su lector y sus avisos);
 *   · en un peldaño ya guardado no se cambia: se avisa en rojo;
 *   · lo de antes y lo de después es el MARCO editado (`marcoSiDifiere`,
 *     `lib/workouts/marco-editado.ts`), lo que entrega «Poner».
 *
 * LA TÉCNICA EN EL CALENTAMIENTO (18-oct): si el marco calculado lleva la
 * técnica dentro del calentamiento (`Marco.tecnica`, marco.ts), «Poner» guarda
 * el marco AUNQUE NO LO TOQUE (`guardarElMarco`): sin marco guardado, al
 * copiar saldría el calentamiento del catálogo y la técnica se perdería. Lo
 * que él editó manda igual que siempre (`sesionEnPantalla`: lo tocado se
 * queda como lo dejó aunque cambie el calculado).
 *
 * Quién lo llama: `components/library/pide-un-entreno.tsx` (`SesionEditable`).
 */

import { marcoSiDifiere, type MarcoEditado } from "@/lib/workouts/marco-editado";
import { pasoEditado } from "./editar-propuesta";

/** La sesión en tres trozos, con las líneas tal cual las tiene escritas (vacías incluidas). */
export interface SesionPartida {
  antes: string[];
  /** La línea de la principal; `null` = la ha borrado. */
  principal: string | null;
  despues: string[];
}

function lineasDe(p: SesionPartida): string[] {
  return [...p.antes, ...(p.principal != null ? [p.principal] : []), ...p.despues];
}

/** El texto del cuadro. */
export function textoDeLaSesion(p: SesionPartida): string {
  return lineasDe(p).join("\n");
}

/** Parte una sesión por la línea que dice la `principal` (la primera); sin ella, todo es «antes» y no hay principal. */
export function partirPorLaPrincipal(lineas: readonly string[], principal: string): SesionPartida {
  const i = lineas.findIndex((l) => !pasoEditado(principal, l));
  if (i < 0) return { antes: [...lineas], principal: null, despues: [] };
  return { antes: lineas.slice(0, i), principal: lineas[i]!, despues: lineas.slice(i + 1) };
}

/**
 * La edición: el texto `nuevo` partido según la partida `previa` (la que
 * tenía el cuadro antes de la tecla). `vigente` es la línea de la principal
 * que manda ahora (para recuperar una principal borrada).
 */
export function partirLaEdicion(previa: SesionPartida, nuevo: string, vigente: string): SesionPartida {
  const nuevas = nuevo.split("\n");
  if (previa.principal == null) return partirPorLaPrincipal(nuevas, vigente);

  const viejas = lineasDe(previa);
  const k = previa.antes.length;
  const tope = Math.min(viejas.length, nuevas.length);
  let p = 0;
  while (p < tope && viejas[p] === nuevas[p]) p++;
  let s = 0;
  while (s < tope - p && viejas[viejas.length - 1 - s] === nuevas[nuevas.length - 1 - s]) s++;

  const corta = (i: number): SesionPartida => ({ antes: nuevas.slice(0, i), principal: nuevas[i]!, despues: nuevas.slice(i + 1) });
  // La principal está en lo común: por delante o por detrás.
  if (k < p) return corta(k);
  if (k >= viejas.length - s) return corta(k + nuevas.length - viejas.length);

  // La principal está en lo cambiado.
  const desde = p;
  const hasta = nuevas.length - s;
  if (hasta <= desde) return { antes: nuevas.slice(0, desde), principal: null, despues: nuevas.slice(desde) };
  for (let i = desde; i < hasta; i++) if (!pasoEditado(previa.principal, nuevas[i]!)) return corta(i);
  return corta(Math.min(desde + (k - p), hasta - 1));
}

/**
 * Lo que él lleva tocado del cuadro: lo último que escribió y qué trozos del
 * marco ha cambiado. Lo que no ha tocado sigue al marco calculado (si cambia
 * la principal, cambia el resto); lo tocado se queda como él lo dejó.
 */
export interface EdicionDeLaSesion {
  partida: SesionPartida;
  antesTocado: boolean;
  despuesTocado: boolean;
}

/**
 * Lo que enseña el cuadro: lo calculado con lo que él lleva tocado encima.
 * `principalAlDia = false` cuando la principal se cambió por otro sitio (la
 * escalera): manda la calculada.
 */
export function sesionEnPantalla(
  calculada: SesionPartida,
  edicion: EdicionDeLaSesion | null,
  principalAlDia = true,
): SesionPartida {
  if (!edicion) return calculada;
  const p = edicion.partida;
  return {
    antes: edicion.antesTocado ? p.antes : calculada.antes,
    principal: p.principal == null ? null : principalAlDia ? p.principal : calculada.principal,
    despues: edicion.despuesTocado ? p.despues : calculada.despues,
  };
}

function iguales(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** Una tecla en el cuadro: la edición nueva. */
export function editarLaSesion(
  calculada: SesionPartida,
  edicion: EdicionDeLaSesion | null,
  texto: string,
  principalAlDia = true,
): EdicionDeLaSesion {
  const previa = sesionEnPantalla(calculada, edicion, principalAlDia);
  const partida = partirLaEdicion(previa, texto, calculada.principal ?? "");
  return {
    partida,
    antesTocado: (edicion?.antesTocado ?? false) || !iguales(partida.antes, previa.antes),
    despuesTocado: (edicion?.despuesTocado ?? false) || !iguales(partida.despues, previa.despues),
  };
}

/** La principal sin el contexto que la pantalla le añade al final («… (subiendo puerto)»). */
export function sinElContexto(linea: string, contexto: string | null | undefined): string {
  const t = linea.trim();
  if (!contexto) return t;
  const cola = `(${contexto})`;
  return t.toLowerCase().endsWith(cola.toLowerCase()) ? t.slice(0, t.length - cola.length).trim() : t;
}

/** Lo que dice el cuadro, para la pantalla y para «Poner». */
export interface LecturaDeLaSesion {
  /** La ha borrado: no se puede poner. */
  sinPrincipal: boolean;
  /** La línea de la principal ya no dice la vigente. */
  principalCambiada: boolean;
  /** El marco que se guarda (solo si difiere del calculado). */
  marco: MarcoEditado | null;
}

/**
 * `guardarElMarco`: el calculado lleva algo que sin marco guardado se perdería
 * al copiar (la técnica en el calentamiento): el marco se guarda tal cual
 * esté en la pantalla, lo haya tocado o no.
 */
export function leerLaSesion(
  enPantalla: SesionPartida,
  calculada: SesionPartida,
  opciones: { guardarElMarco?: boolean } = {},
): LecturaDeLaSesion {
  return {
    sinPrincipal: enPantalla.principal == null || !enPantalla.principal.trim(),
    principalCambiada:
      enPantalla.principal != null && calculada.principal != null && pasoEditado(calculada.principal, enPantalla.principal),
    // Contra un marco vacío, todo lo que haya «difiere»: se guarda tal cual.
    marco: marcoSiDifiere(enPantalla, opciones.guardarElMarco ? { antes: [], despues: [] } : calculada),
  };
}
