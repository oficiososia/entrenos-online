/**
 * tecnica-por-atleta.ts — LA TÉCNICA DE UN NADO DEL GRUPO, ADAPTADA A CADA
 * ATLETA (encargo del 26-oct-2026: «que proponga cosas de calidad, incluidas
 * adaptar la técnica por persona»). Puro y determinista: sin BD, sin LLM, sin
 * `Math.random`. Ninguna llamada de IA por atleta.
 *
 * ── QUÉ CAMBIA Y QUÉ NO ─────────────────────────────────────────────────────
 * Cambia SOLO el ejercicio de técnica de sus trozos («8x50/10" 25PMD-25Z1» →
 * «8x50/10" 25 PUÑOS-25Z1» para quien tiene el codo caído). Se quedan la
 * estructura, las repeticiones, los metros, la zona, el descanso y el material
 * del grupo: es la misma sesión con SU ejercicio.
 *
 *   · Qué ejercicios se cambian: los suyos de técnica (`EJERCICIOS_QUE_SE_CAMBIAN`).
 *     No se tocan los que son la función de la sesión (VML se nada, SUB OND es
 *     su apnea) ni el material, los estilos o la respiración escrita.
 *   · Uno que YA va a una carencia del atleta se queda (PMD a quien trabaja el
 *     rolido): lo que dice el repertorio (`SWIM_DRILL_REPERTOIRE`) de a qué va.
 *   · El de cambio sale del repertorio de su carencia en su escritura
 *     (`ejerciciosParaLasCarencias`, tecnica-en-el-calentamiento.ts), sin `TEC`
 *     delante (él escribe «25 PUÑOS-25 Z1»), con una semilla fija por atleta y
 *     tramo de semanas (`ventanaDelFoco`): el mismo atleta tiene el mismo foco
 *     varias semanas, como él lo hace.
 *   · Cada cambio se comprueba en código: los mismos metros, ninguna línea que
 *     el lector deje de medir, ninguna palabra fuera de su glosario, ninguna
 *     incoherencia (RESP con tubo…) ni un reparto que deje de cuadrar. Si no
 *     pasa, el siguiente del repertorio; si ninguno, el suyo se queda.
 *
 * ── QUÉ CARENCIAS ───────────────────────────────────────────────────────────
 * Las de su ficha (`athletes.tecnica_natacion`); un atleta sin carencia
 * declarada recibe la del grupo (`carenciasParaElAtleta`). Sin ninguna, el
 * nado del grupo tal cual.
 *
 * Lo usan `reparto-del-hueco.ts` (la tabla «Niveles» del modal) y
 * `aplicar-plan.ts` (lo que se escribe a cada atleta).
 */

import { drillAliases, normalizeForMatch, SWIM_CARENCIAS, SWIM_DRILL_REPERTOIRE, type SwimCarenciaCode, type SwimDrill } from "@/lib/ai/swim/technique-drills";
import type { TecnicaNatacion } from "@/lib/athletes/tecnica-natacion";
import { ejerciciosParaLasCarencias, ventanaDelFoco } from "@/lib/library/pedido/tecnica-en-el-calentamiento";
import { repartoQueNoCuadra } from "@/lib/workouts/bloques-en-su-notacion";
import { SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";


import { incoherencias } from "./alternativas-del-hueco";
import { medirEnSuNotacion, palabrasFueraDeSuGlosario } from "./nado-en-su-notacion";

/**
 * ⚠️ PARÁMETRO — sus ejercicios de técnica que se pueden cambiar por los de la
 * carencia del atleta (de su glosario, `EJERCICIOS`). Fuera a propósito: VML
 * (virajes muy largos: se nada), SUB, OND y SUB OND (su trabajo subacuático,
 * que cuenta como apnea: la función de ese trozo).
 */
export const EJERCICIOS_QUE_SE_CAMBIAN: readonly string[] = [
  "RECOBRO TOCANDO CABEZA",
  "RECOBRO TOCANDO AGUA",
  "RECOBRO BRAZO ESTIRADO",
  "GAMBRILL",
  "N1BZO",
  "PUÑOS",
  "N1BZ",
  "DESC",
  "PMD",
  "REM",
  "PM",
];

/** ⚠️ PARÁMETRO — cuántos del repertorio de su carencia se prueban por ejercicio antes de dejar el suyo. */
export const CANDIDATOS_POR_EJERCICIO = 6;

/** Un cambio: su ejercicio, el del atleta y la carencia a la que va. */
export interface CambioDeTecnica {
  de: string;
  a: string;
  carencia: SwimCarenciaCode;
}

export interface TecnicaAdaptada {
  texto: string;
  cambios: CambioDeTecnica[];
}

/** Las carencias que rigen para un atleta: las suyas; sin ninguna declarada, las del grupo. PURA. */
export function carenciasParaElAtleta(atleta: TecnicaNatacion | null | undefined, grupo: TecnicaNatacion | null | undefined): SwimCarenciaCode[] {
  const suyas = atleta?.carencias ?? [];
  return [...(suyas.length > 0 ? suyas : (grupo?.carencias ?? []))];
}

/** A qué carencias va un ejercicio suyo, según el repertorio (los drills cuyo nombre o alias lo nombran). */
function carenciasDelEjercicio(sigla: string): Set<SwimCarenciaCode> {
  const n = normalizeForMatch(sigla);
  const out = new Set<SwimCarenciaCode>();
  for (const d of SWIM_DRILL_REPERTOIRE) {
    if (drillAliases(d).some((a) => a === n || a.split(" ").includes(n))) d.carencias.forEach((c) => out.add(c));
  }
  return out;
}

const SIGLA = (s: string) => new RegExp(`(?<![A-Za-zÁÉÍÓÚÑáéíóúñ])${s.replace(/\s+/g, "\\s+")}(?![A-Za-zÁÉÍÓÚÑáéíóúñ])`, "gi");

/** Sus ejercicios que se pueden cambiar, en el orden en que aparecen (sin repetir). PURA. */
export function ejerciciosDelNado(texto: string): string[] {
  const vistos: Array<{ sigla: string; en: number }> = [];
  let resto = texto;
  // Los de varias palabras primero, y se tapan para que «PM» no muerda en «PMD».
  for (const sigla of EJERCICIOS_QUE_SE_CAMBIAN) {
    for (const m of resto.matchAll(SIGLA(sigla))) {
      if (!vistos.some((v) => v.sigla === sigla)) vistos.push({ sigla, en: m.index! });
    }
    resto = resto.replace(SIGLA(sigla), (x) => " ".repeat(x.length));
  }
  return vistos.sort((a, b) => a.en - b.en).map((v) => v.sigla);
}

/** Su escritura dentro de un trozo: sin el `TEC` delante si nombra un ejercicio («TEC PUÑOS» → «PUÑOS»). */
function enSuTrozo(escritura: string): string {
  return /^TEC\s+\S/.test(escritura) ? escritura.replace(/^TEC\s+/, "") : escritura;
}

/** Pone `nuevo` donde va `sigla`, separado del número que lo precede («25PMD» → «25 PUÑOS»). */
function cambiar(texto: string, sigla: string, nuevo: string): string {
  return texto.replace(SIGLA(sigla), (m, ...rest) => {
    const i = rest[rest.length - 2] as number;
    const antes = texto[i - 1];
    return `${antes && /\d/.test(antes) ? " " : ""}${nuevo}`;
  });
}

/** El material que nombra un texto (por su glosario: TUBO, PA, AL, TABLA, BR…). */
function materialDe(texto: string): Set<string> {
  const out = new Set<string>();
  for (const m of texto.matchAll(/[A-Za-zÁÉÍÓÚÑáéíóúñ]+/g)) {
    const e = SWIM_VOCAB[m[0].toUpperCase()]?.equipment;
    if (e) out.add(e);
  }
  return out;
}

/**
 * ⚠️ PARÁMETRO — sus ejercicios que son de PATADA aunque el repertorio no los
 * tenga en modo patada (DESC: «patada y posición del cuerpo», dictado 20-oct;
 * GAMBRILL). Con pull (BR) las piernas van inmovilizadas: no caben ahí (juicio
 * del 26-oct). REM no está: él lo escribe con pull («br pa tubo (25 REM-25Z1)»).
 */
export const EJERCICIOS_DE_PATADA: readonly string[] = ["DESC", "GAMBRILL"];

/** El modo que escribe una línea: pull (BR/PULL) o pies (PN/PIES/PL), si alguno. */
function modoDeLaLinea(linea: string): "brazada" | "patada" | null {
  let modo: "brazada" | "patada" | null = null;
  for (const m of linea.matchAll(/[A-Za-zÁÉÍÓÚÑáéíóúñ]+/g)) {
    const v = SWIM_VOCAB[m[0].toUpperCase()];
    if (v?.mode === "brazada" || v?.mode === "patada") modo = v.mode;
  }
  return modo;
}

/**
 * ¿Cabe este ejercicio en esa línea del nado? Lo que NECESITA (su material
 * obligatorio) tiene que estar en la línea, y lo que NO ADMITE se mira por modo:
 * uno de patada no va con pull, y en una línea de pies solo va uno de patada. PURA.
 */
export function cabeEnLaLinea(d: SwimDrill, escritura: string, linea: string): boolean {
  const deLaLinea = materialDe(linea);
  const necesita = d.equipmentOptional ? [] : d.equipment;
  if (necesita.some((e) => !deLaLinea.has(e))) return false;
  if ([...materialDe(escritura)].some((m) => !deLaLinea.has(m))) return false;
  const dePatada = d.mode === "patada" || EJERCICIOS_DE_PATADA.some((x) => SIGLA(x).test(escritura));
  const modo = modoDeLaLinea(linea);
  if (modo === "brazada" && dePatada) return false;
  if (modo === "patada" && !dePatada) return false;
  return true;
}

/** Lo que el cambio no puede empeorar. */
function defectos(texto: string): { metros: number; sinMedir: number; fuera: number; incoherencias: number; reparto: number } {
  const m = medirEnSuNotacion(texto);
  return {
    metros: m.metros,
    sinMedir: m.sinMedir.length,
    fuera: palabrasFueraDeSuGlosario(texto).length,
    incoherencias: incoherencias(texto).length,
    reparto: repartoQueNoCuadra(texto).length,
  };
}

/**
 * El nado del grupo con la técnica de un atleta: cada ejercicio suyo que no va
 * ya a sus carencias, cambiado por uno del repertorio de una de ellas (las
 * carencias se reparten entre los ejercicios, por orden). `semilla` fija la
 * elección (atleta + tramo de semanas: `semillaDeLaTecnica`). PURA.
 */
export function adaptarTecnicaDelNado(texto: string, carencias: readonly SwimCarenciaCode[], semilla: string): TecnicaAdaptada {
  const ejercicios = ejerciciosDelNado(texto);
  if (carencias.length === 0 || ejercicios.length === 0) return { texto, cambios: [] };
  const base = defectos(texto);
  let actual = texto;
  const cambios: CambioDeTecnica[] = [];
  const usados = new Set<string>();
  let turno = 0;
  for (const sigla of ejercicios) {
    const sirve = carenciasDelEjercicio(sigla);
    if (carencias.some((c) => sirve.has(c))) continue;
    const carencia = carencias[turno % carencias.length]!;
    const delRepertorio = ejerciciosParaLasCarencias([carencia], `${semilla}:${carencia}`, CANDIDATOS_POR_EJERCICIO).map((e) => ({
      escritura: enSuTrozo(e.escritura),
      drill: e.drill,
    }));
    // El suyo está en el repertorio de esa carencia («REM» para el agarre): ya va a ella, se queda.
    if (delRepertorio.some((e) => normalizeForMatch(e.escritura) === normalizeForMatch(sigla))) continue;
    turno++;
    const lineas = actual.split("\n").filter((l) => SIGLA(sigla).test(l));
    // Ni lo que la línea ya dice: «PUÑOS» donde ya van puños sobra.
    const yaDice = (nuevo: string) => nuevo.split(/\s+/).some((w) => /^[A-ZÁÉÍÓÚÑ]{2,}$/.test(w) && lineas.some((l) => new RegExp(`(?<![A-Za-zÁ-ú])${w}(?![A-Za-zÁ-ú])`, "i").test(l)));
    const candidatos = delRepertorio
      // Un ejercicio que se nombra (no un «TEC» a secas, ni un material o un modo solos), sin c7 y sin repetir.
      .filter((e) => e.escritura !== "TEC" && !/^(?:PULL|PALAS|ALETAS|TUBO)(?:\s|$)/.test(e.escritura) && !/C7/.test(e.escritura) && e.escritura !== "VML")
      // La respiración es una pauta, no un ejercicio (juicio del 26-oct): RESP nunca entra de sustituto.
      .filter((e) => !/(?:^|\s)RESP(?:\s|$)/.test(e.escritura) && !usados.has(e.escritura) && !yaDice(e.escritura))
      // Compatible con su línea: lo que necesita, y lo que no admite (patada con pull, brazos en una de pies).
      .filter((e) => lineas.every((l) => cabeEnLaLinea(e.drill, e.escritura, l)))
      .map((e) => e.escritura);
    for (const nuevo of candidatos) {
      const t = cambiar(actual, sigla, nuevo);
      const d = defectos(t);
      if (d.metros !== base.metros || d.sinMedir > base.sinMedir || d.fuera > base.fuera || d.incoherencias > base.incoherencias || d.reparto > base.reparto) continue;
      actual = t;
      usados.add(nuevo);
      cambios.push({ de: sigla, a: nuevo, carencia });
      break;
    }
  }
  return { texto: actual, cambios };
}

/** La semilla de la técnica de un atleta: él y el tramo de semanas del foco (la misma varias semanas). PURA. */
export function semillaDeLaTecnica(athleteId: string, fecha: string | null | undefined): string {
  return `${athleteId}:${ventanaDelFoco(null, fecha) ?? "sin-fecha"}`;
}

/** «PMD → PUÑOS (agarre / codo caído)», para la pantalla. PURA. */
export function textoDeLosCambios(cambios: readonly CambioDeTecnica[]): string {
  return cambios.map((c) => `${c.de} → ${c.a} (${SWIM_CARENCIAS[c.carencia].label.toLowerCase()})`).join(" · ");
}
