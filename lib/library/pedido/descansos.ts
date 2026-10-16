/**
 * descansos.ts — LOS DESCANSOS DE LA PRINCIPAL PROPUESTA, puestos con SU
 * doctrina y no con la de la IA. Puro. Su petición del 16-oct: las sesiones de
 * la IA salían «durísimas, mal enfocadas» porque nadie aplicaba su doctrina
 * del descanso (medida el 29-ago sobre 1.730 peldaños suyos).
 *
 * Después de que la IA conteste, y antes de verificar, `corregirLaPrincipal`:
 *   1. escribe sin paréntesis cada `Nx(una sola repetición)`
 *      (`sinParentesisDeUnaSola`, `ley-dura.ts`): `3x(5'PZ4 r=2'PZ2)R=10'` →
 *      `3x5'PZ4 r=2'PZ2` — la `R=10'` era el descanso que se hacía de verdad
 *      y no el que él quería;
 *   1b. une en uno los dos descansos seguidos del PRIMER nivel
 *      (`unirDescansosSeguidos`; los caza `descansosSeguidosArriba`,
 *      `ley-dura.ts`): `4x8' PZ4 r=2' PZ2 R=2' PZ1` → `4x8' PZ4 r=2' PZ2`
 *      (la `R=` colgando no separa ningún esfuerzo), y dos sueltos pegados
 *      pasan a uno que suma los dos;
 *   2. pone cada descanso con su doctrina (`repertorio-de-descanso.ts`, la
 *      única; aquí no hay otra regla):
 *        · si él DIJO el descanso («con dos de descanso», `r=2'`), el `r=`
 *          de dentro de la serie es ése, sin discusión;
 *        · bici y carrera: el que escribe la IA se ACOTA a los extremos que él
 *          escribe en esa disciplina·zona (`horquillaDeDescanso`; entre
 *          bloques, `HORQUILLA_ENTRE_BLOQUES_S`) y cae en su rejilla
 *          (`descansoEnSuRejilla`). Dentro de sus extremos no se toca: ahí el
 *          descanso es su variable de densidad;
 *        · nado: el `r=` en metros se ELIGE de su lista {50, 100, 200}; la
 *          densidad la lleva la salida `C/…`, que no se toca;
 *        · donde no hay población suya (ciclismo·Z5, carrera·Z3 entre
 *          bloques), no se toca: un hueco no se rellena inventando.
 * Devuelve el texto y cada cambio, literal.
 *
 * Quién lo llama: `lib/ai/pedido-de-entreno.ts` (`proponerEntreno`).
 */

import { acotadoDeDescanso } from "@/lib/workouts/repertorio-de-descanso";
import { descansosSeguidosArriba, sinParentesisDeUnaSola } from "@/lib/workouts/ley-dura";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import type { Step } from "@/lib/workouts/structure";
import { medirPrincipal } from "./verificar";
import { serieDeLaEstructura } from "./serie";

/**
 * Una marca de descanso en su texto: `r=2’`, `R’:1’PZ1`, `r=1’30"Z1`,
 * `r’=1’15`, `r=90"`, `r=100Z1` (metros, en el agua).
 */
const MARCA = /(^|[^A-Za-z])([rR])(\s*[’']?\s*[=:]\s*)(\d+)(?:(\s*['’])(?:(\d{1,2})(["”])?)?|(\s*["”]))?/g;

function enSuNotacion(segundos: number, apostrofo: string): string {
  const m = Math.floor(segundos / 60);
  const s = Math.round(segundos % 60);
  if (m === 0) return `${s}"`;
  return s === 0 ? `${m}${apostrofo}` : `${m}${apostrofo}${String(s).padStart(2, "0")}"`;
}

/** La zona escrita detrás de un descanso (`PZ1`, `Z1-Z2`) y su separador. */
const COLA_DE_ZONA = /^\s*(?:P?Z\d(?:\s*-\s*P?Z?\d)?)?\s*[.,;]?\s*$/;
const ENTRE_DOS_MARCAS = /^\s*(?:P?Z\d(?:\s*-\s*P?Z?\d)?)?\s*[,;+]?\s*$/;
const ZONA_DELANTE = /^\s*P?Z\d(?:\s*-\s*P?Z?\d)?/;

interface MarcaLeida {
  inicio: number;
  fin: number;
  r: string;
  sep: string;
  segundos: number | null;
  apostrofo: string;
}

/** Las marcas de descanso FUERA de todo paréntesis, en orden. */
function marcasDeArriba(texto: string): MarcaLeida[] {
  const out: MarcaLeida[] = [];
  MARCA.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MARCA.exec(texto))) {
    const [todo, antes, r, sep, num, apo, seg, , soloSeg] = m;
    const inicio = m.index + antes!.length;
    let prof = 0;
    for (let i = 0; i < inicio; i++) {
      if (texto[i] === "(") prof++;
      else if (texto[i] === ")") prof = Math.max(0, prof - 1);
    }
    if (prof > 0) continue;
    const segundos = apo ? Number(num) * 60 + (seg ? Number(seg) : 0) : soloSeg ? Number(num) : null;
    out.push({ inicio, fin: m.index + todo.length, r: r!, sep: sep!, segundos, apostrofo: apo ? apo.trim() || "’" : "’" });
  }
  return out;
}

function segundosDe(steps: readonly Step[]): number {
  return steps.reduce((t, s) => t + (s.type === "repeat" ? Math.max(1, s.reps ?? 1) * segundosDe(s.children ?? []) : (s.duration_s ?? 0)), 0);
}

/**
 * Une en UNO los dos descansos seguidos del primer nivel
 * (`descansosSeguidosArriba`): la `R=` colgando detrás de la serie se quita;
 * dos sueltos pegados pasan a uno con la suma. Si el lector no lee lo
 * reescrito como se espera, no se toca.
 */
export function unirDescansosSeguidos(texto: string, disciplina: DisciplineCode): { texto: string; correccion: string | null } {
  const p = parseWorkoutDescription(texto, disciplina);
  const tipo = p.structure ? descansosSeguidosArriba(p.structure) : null;
  if (!tipo || !p.structure) return { texto, correccion: null };
  const marcas = marcasDeArriba(texto);
  let nuevo: string | null = null;
  let correccion = "";
  if (tipo === "colgando") {
    const ultima = marcas[marcas.length - 1];
    if (ultima && COLA_DE_ZONA.test(texto.slice(ultima.fin))) {
      nuevo = texto.slice(0, ultima.inicio).replace(/[\s,;+]*$/, "");
      correccion = `«${texto.slice(ultima.inicio).trim()}» fuera: detrás de la serie no separa ningún esfuerzo (un solo descanso)`;
    }
  } else {
    for (let i = 1; i < marcas.length && nuevo == null; i++) {
      const a = marcas[i - 1]!;
      const b = marcas[i]!;
      if (a.segundos == null || b.segundos == null || !ENTRE_DOS_MARCAS.test(texto.slice(a.fin, b.inicio))) continue;
      const zonaDeB = ZONA_DELANTE.exec(texto.slice(b.fin))?.[0].length ?? 0;
      const zonaDeA = ZONA_DELANTE.exec(texto.slice(a.fin))?.[0] ?? "";
      const suma = enSuNotacion(a.segundos + b.segundos, a.apostrofo);
      nuevo = `${texto.slice(0, a.inicio)}${a.r}${a.sep}${suma}${zonaDeA}${texto.slice(b.fin + zonaDeB)}`;
      correccion = `«${texto.slice(a.inicio, b.fin + zonaDeB).trim()}» → «${a.r}${a.sep}${suma}${zonaDeA}»: un solo descanso entre esfuerzos`;
    }
  }
  if (nuevo == null) return { texto, correccion: null };
  const q = parseWorkoutDescription(nuevo, disciplina);
  if (!q.structure || q.status !== p.status || descansosSeguidosArriba(q.structure)) return { texto, correccion: null };
  // Colgando: lo de antes, sin el último descanso; pegados: el mismo tiempo.
  const esperado = tipo === "colgando" ? segundosDe(p.structure.steps.slice(0, -1)) : segundosDe(p.structure.steps);
  if (Math.abs(segundosDe(q.structure.steps) - esperado) > 1e-6) return { texto, correccion: null };
  return { texto: nuevo, correccion };
}

export interface PrincipalCorregida {
  texto: string;
  /** Cada cambio, literal («r=4’ → r=2’: su techo en ciclismo·Z4»). */
  correcciones: string[];
}

export function corregirLaPrincipal(
  principal: string,
  disciplina: DisciplineCode,
  zona: string,
  descansoPedidoS: number | null,
): PrincipalCorregida {
  const correcciones: string[] = [];
  let texto = principal.trim();
  const sinParentesis = sinParentesisDeUnaSola(texto);
  if (sinParentesis !== texto) {
    correcciones.push(`«${texto}» → «${sinParentesis}»: una sola repetición no va entre paréntesis`);
    texto = sinParentesis;
  }
  const unidos = unirDescansosSeguidos(texto, disciplina);
  if (unidos.correccion) {
    correcciones.push(unidos.correccion);
    texto = unidos.texto;
  }

  const medida = medirPrincipal(texto, disciplina, zona);
  const serie = medida.structure ? serieDeLaEstructura(medida.structure, zona) : null;
  const unidadDelTrabajo = serie?.trabajos[0]?.unidad ?? (disciplina === "natacion" ? "m" : "s");
  const piezaS = serie?.trabajos[0]?.unidad === "s" ? serie.trabajos[0].valor : null;
  const acotado = acotadoDeDescanso(disciplina, zona, unidadDelTrabajo);
  const celda = `${disciplina}·${zona}`;

  // A mano y no con `replace`: hace falta saber qué hay justo antes de cada
  // marca (un `)` = descanso entre bloques).
  let salida = "";
  let ultimo = 0;
  MARCA.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MARCA.exec(texto))) {
    const [todo, antes, r, sep, num, apo, seg, , soloSeg] = m;
    const inicio = m.index + antes!.length;
    const entreBloques = texto.slice(0, inicio).trimEnd().endsWith(")");
    let valor: number;
    let unidad: "s" | "m";
    if (apo) {
      valor = Number(num) * 60 + (seg ? Number(seg) : 0);
      unidad = "s";
    } else if (soloSeg) {
      valor = Number(num);
      unidad = "s";
    } else if (disciplina === "natacion") {
      valor = Number(num);
      unidad = "m";
    } else {
      continue; // un número sin unidad fuera del agua: no se sabe qué es
    }
    let nuevo = valor;
    let porque = "";
    if (unidad === "s" && !entreBloques && descansoPedidoS != null) {
      nuevo = descansoPedidoS;
      porque = "el que él pidió";
    } else if (unidad === "s" && disciplina !== "natacion") {
      nuevo = entreBloques ? acotado.entreBloques(valor) : acotado.enSegundos(valor, piezaS);
      porque = nuevo > valor ? `su suelo en ${celda}` : `su techo en ${celda}`;
    } else if (unidad === "m") {
      nuevo = entreBloques ? acotado.entreBloques(valor) : acotado.enMetros(valor);
      porque = entreBloques ? `sus extremos entre bloques en ${celda}` : "de su lista {50, 100, 200}";
    }
    if (nuevo === valor) continue;
    const escrito = unidad === "m" ? String(nuevo) : enSuNotacion(nuevo, apo ? apo.trim() || "’" : "’");
    const reemplazo = `${r}${sep}${escrito}`;
    const original = texto.slice(inicio, m.index + todo.length);
    correcciones.push(`${original.trim()} → ${reemplazo.trim()}: ${porque}`);
    salida += texto.slice(ultimo, inicio) + reemplazo;
    ultimo = m.index + todo.length;
  }
  salida += texto.slice(ultimo);
  return { texto: salida, correcciones };
}
