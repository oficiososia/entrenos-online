/**
 * ley-dura.ts — LA LEY DURA de su doctrina de escalera sobre UNA estructura
 * escrita entera: lo que un entreno no puede llevar nunca, sea suyo, derivado
 * o propuesto por la IA. Puro: sin BD, sin modelo, apto para el navegador.
 *
 * Qué comprueba (doctrina §2):
 *   · menos de 30 repeticiones en total (§2.2);
 *   · ningún tramo continuo por encima del tope de su zona
 *     (`continuousCapFor`, `tope-continuo.ts`, con el contexto de puerto); el
 *     tramo de la zona de la celda se mide con `measureHardness`, que junta
 *     las piezas seguidas sin descanso (`6x8' PZ4` sin recuperación son 48');
 *   · en el agua, metros múltiplos de 25;
 *   · nada de `1x(…)` con recuperación detrás (n = 1);
 *   · en el agua, ninguna recuperación bajo el piso de su zona
 *     (`pisoDescansoDeCelda`);
 *   · sobre el TEXTO (`violacionesDeLaNotacion`): nada de paréntesis que
 *     envuelvan UNA sola repetición (`3x(5'PZ4 r=2'PZ2)R=10'`: la `r=` de
 *     dentro no se hace nunca, va pegada a la `R=`, y el descanso real entre
 *     esfuerzos son 12'; él, 16-oct: «no tiene sentido»). El lector lo
 *     despliega igual que `3x5' r=2' + 10'`, así que solo el texto lo delata;
 *   · dos descansos seguidos en el mismo grupo (`r=` pegada a una `R=`), y
 *     en el primer nivel (`descansosSeguidosArriba`: `4x8' r=2' R=2'`, la
 *     `R=` colgando detrás de la serie);
 *   · la `R=` de una SERIE (un grupo con varias piezas o con otra serie
 *     dentro) que pasa de `RECUPERACION_ENTRE_SERIES_MAXIMA` veces su trabajo.
 *
 * Quién lo llama: la verificación de «Pide un entreno»
 * (`lib/library/pedido/verificar.ts`), `descansos.ts` (la corrección que une
 * los dos descansos seguidos de arriba en uno), `checkHardLaw`
 * (`lib/ai/rung-generator.ts`, que la llama entera y solo añade la dimensión
 * del ancla) y el rechazo de la rejilla derivada (`derivar-nivel.ts`, que
 * llama a `tramosSobreElTope`). Es la ÚNICA ley dura: el P1 de la propuesta
 * (unir los tres recorridos) se cerró el 16-oct.
 *
 * ── LA TOLERANCIA DE SU TRAMO (`OpcionesDeLey.tramoMasLargo`) ───────────────
 * El tope de una zona es el mayor entre el de la tabla (`tope-continuo.ts`) y
 * el tramo más largo que ÉL escribe en la celda (`ZONA|unidad`), igual que
 * hacía el rechazo de la rejilla: lo suyo no rompe su ley (carrera·Z5 tiene
 * tope 300 s y él escribe piezas de Z5 de hasta 32’). Sin el mapa, la tabla a
 * secas. El puerto: la estructura O el contexto escrito aparte, con
 * `esContextoDePuerto` como único test.
 */

import { measureHardness } from "@/lib/workouts/hardness";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { pisoDescansoDeCelda } from "@/lib/workouts/piso-descanso";
import { summarizeWorkload } from "@/lib/workouts/progression";
import type { Step, WorkoutStructure } from "@/lib/workouts/structure";
import { continuousCapFor, hasClimbContext, type TopeContinuo } from "@/lib/workouts/tope-continuo";

export { esContextoDePuerto } from "@/lib/workouts/tope-continuo";

/** Doctrina §2.2: «<30 repeticiones SIEMPRE». */
export const REPETICIONES_MAXIMAS = 29;

/** La longitud de piscina con la que se mide el «múltiplo de». */
export const PISCINA_M = 25;

/**
 * ⚠️ PARÁMETRO — la `R=` entre series no pasa de 2 veces el trabajo de UNA
 * serie (validación del 16-oct: `3x(5' PZ4 r=2'PZ2)R=20'` pasaba).
 */
export const RECUPERACION_ENTRE_SERIES_MAXIMA = 2;

export interface OpcionesDeLey {
  /** El contexto escrito aparte («subiendo puerto»): sube el tope de bici·Z4. */
  contextoDePuerto?: boolean;
  /**
   * Sus tramos más largos en la celda: la pieza más larga por `ZONA|unidad`
   * (`Z5|s`) y el tramo seguido más largo de la zona de la celda por
   * `ZONA|unidad|seguido` (`tramoSeguido`: piezas sin descanso entre ellas,
   * `40"Z7 - 10" de pie + 30" sentado`). Cada tope pasa a ser el mayor entre
   * el de la tabla y el suyo. Sale de `contextoDeCelda(celda).tramoMasLargo`
   * (`derivar-nivel.ts`).
   */
  tramoMasLargo?: ReadonlyMap<string, number>;
}

/** La clave de `tramoMasLargo` para el tramo SEGUIDO de una zona. */
export function claveDeTramoSeguido(zona: string, unidad: "s" | "m"): string {
  return `${zona.toUpperCase()}|${unidad}|seguido`;
}

/**
 * El tramo seguido más largo de la zona de la celda (las piezas sin descanso
 * entre ellas, juntas), con su unidad; `null` si no se mide. La MISMA medida
 * con la que la ley lo juzga: quien anota su tramo (`contextoDeCelda`) la usa.
 */
export function tramoSeguido(structure: WorkoutStructure, zonaDeCelda: string): { unidad: "s" | "m"; valor: number } | null {
  const zona = zonaDeCelda.toUpperCase();
  const m = measureHardness(structure, { cellZone: zona, targetZone: zona });
  return m.unit ? { unidad: m.unit, valor: m.longestBoutSeconds } : null;
}

/** El tope de la tabla, o el suyo si es mayor; `null` si la zona no tiene tope. */
function topeConElSuyo(
  disciplina: DisciplineCode,
  zona: string,
  unidad: "s" | "m",
  puerto: boolean,
  suyo: number | undefined,
): TopeContinuo | null {
  const tope = continuousCapFor(disciplina, zona, unidad, puerto);
  if (!tope) return null;
  return suyo !== undefined && suyo > tope.cap ? { cap: suyo, fuente: "su tramo más largo en esta celda" } : tope;
}

/** Un `Nx(…)` cuyo paréntesis envuelve UNA sola repetición. */
export interface GrupoDeUnaSola {
  /** Dónde empieza y acaba en el texto (con su `R=` detrás, si la lleva). */
  inicio: number;
  fin: number;
  /** El trozo literal. */
  grupo: string;
  /** Cómo se escribe sin paréntesis. */
  reescrito: string;
  /** Lleva su `r=` dentro (la que no se hace nunca). */
  conR: boolean;
}

/**
 * Los `Nx(…)` cuyo paréntesis envuelve UNA sola repetición (sin `+` ni otro
 * `Mx` dentro), con N > 1 (`1x(…)` ya lo caza la ley de la estructura), y cómo
 * se escriben sin paréntesis: con `r=` dentro, `Nx<dentro>` y la `R=` de fuera
 * se cae (era el descanso que no se hace); sin ella, la `R=` pasa a ser su `r=`.
 */
export function gruposDeUnaSola(texto: string): GrupoDeUnaSola[] {
  const out: GrupoDeUnaSola[] = [];
  const re = /(\d+)\s*[xX×]\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto))) {
    const n = Number(m[1]);
    const abre = m.index + m[0].length - 1;
    let prof = 0;
    let cierra = -1;
    for (let i = abre; i < texto.length; i++) {
      if (texto[i] === "(") prof++;
      else if (texto[i] === ")" && --prof === 0) {
        cierra = i;
        break;
      }
    }
    if (cierra < 0 || n <= 1) continue;
    const dentro = texto.slice(abre + 1, cierra).trim();
    if (/\+/.test(dentro) || /\d+\s*[xX×]/.test(dentro)) continue;
    // La `R=` de fuera con su zona, si la lleva (`R=10' Z1`).
    const fuerte = /^\s*[rR]\s*[’']?\s*[=:]\s*(\S+?)(\s*P?Z\d(?:\s*-\s*P?Z?\d)?)?(?=\s|$|[,;+)])/.exec(texto.slice(cierra + 1));
    const fin = cierra + 1 + (fuerte ? fuerte[0].length : 0);
    const conR = /(^|[^a-z])r\s*[’']?\s*[=:]/i.test(dentro);
    out.push({
      inicio: m.index,
      fin,
      grupo: texto.slice(m.index, fin).trim(),
      reescrito: conR || !fuerte ? `${n}x${dentro}` : `${n}x${dentro} r=${fuerte[1]}${fuerte[2] ?? ""}`,
      conR,
    });
  }
  return out;
}

/** El texto con cada `Nx(una sola)` escrito sin paréntesis (`gruposDeUnaSola`). */
export function sinParentesisDeUnaSola(texto: string): string {
  let t = texto;
  for (const g of [...gruposDeUnaSola(texto)].reverse()) t = t.slice(0, g.inicio) + g.reescrito + t.slice(g.fin);
  return t;
}

/** La violación literal de cada `Nx(una sola)`, con cómo escribirlo, para el reintento. */
export function violacionesDeLaNotacion(texto: string): string[] {
  return gruposDeUnaSola(texto).map((g) =>
    g.conR
      ? `«${g.grupo}» mete UNA sola repetición entre paréntesis con su r=: esa r= no se hace nunca (va pegada a la R= de fuera) y el descanso real entre esfuerzos es otro; escribe «${g.reescrito}», sin paréntesis`
      : `«${g.grupo}»: paréntesis que envuelven una sola repetición; escribe «${g.reescrito}», sin paréntesis`,
  );
}

const DOS_DESCANSOS_SEGUIDOS = "dos descansos seguidos (una r= pegada a una R=): un solo descanso entre esfuerzos";

function acabaEnDescanso(s: Step): boolean {
  if (s.type === "rest") return true;
  const hijos = s.type === "repeat" ? (s.children ?? []) : [];
  return hijos.length > 0 && acabaEnDescanso(hijos[hijos.length - 1]!);
}

/**
 * Dos descansos seguidos en el PRIMER nivel (fuera de todo grupo), o `null`:
 *   · `colgando` — una serie que acaba en su `r=` y detrás una `R=` con la que
 *     no viene nada más (`4x8' PZ4 r=2' PZ2 R=2' PZ1`, 16-oct): esa `R=` no
 *     separa ningún esfuerzo;
 *   · `pegados` — dos descansos sueltos uno detrás de otro
 *     (`10' PZ4 r=2' R=3' 10' PZ4`).
 * Una serie con su `r=` y una `R=` con MÁS trabajo detrás
 * (`4x3' r=1' R=4' 4x3' r=1'`) es su descanso entre series, y no cuenta.
 */
export function descansosSeguidosArriba(structure: WorkoutStructure): "colgando" | "pegados" | null {
  const pasos = structure.steps ?? [];
  for (let i = 1; i < pasos.length; i++) {
    const antes = pasos[i - 1]!;
    if (pasos[i]!.type !== "rest") continue;
    if (antes.type === "rest") return "pegados";
    if (acabaEnDescanso(antes) && pasos.slice(i + 1).every((x) => x.type === "rest")) return "colgando";
  }
  return null;
}

/** Segundos de trabajo (no descanso) de unos pasos, con sus repeticiones. */
function segundosDeTrabajo(steps: readonly Step[]): number {
  let t = 0;
  for (const s of steps) {
    if (s.type === "repeat") t += Math.max(1, s.reps ?? 1) * segundosDeTrabajo(s.children ?? []);
    else if (s.type === "interval" || s.type === "ramp") t += s.duration_s ?? 0;
  }
  return t;
}

function recorrer(steps: readonly Step[], f: (s: Step, padre: Step | null) => void, padre: Step | null = null) {
  for (const s of steps) {
    f(s, padre);
    if (s.children) recorrer(s.children, f, s);
  }
}

function minutos(valor: number, unidad: "s" | "m"): string {
  if (unidad === "m") return `${valor} m`;
  const m = Math.floor(valor / 60);
  const s = Math.round(valor % 60);
  return s === 0 ? `${m}'` : `${m}'${String(s).padStart(2, "0")}"`;
}

/**
 * Los tramos por encima de su tope (la parte de la ley que mira el tramo
 * continuo). Cada pieza que no es Z1, contra el tope de su zona o su pieza
 * más larga de esa zona; y la zona de la celda, según `medida`:
 *   · `"seguido"` (la ley): su tramo SEGUIDO (`tramoSeguido`, las piezas sin
 *     descanso juntas) contra el tope o su tramo seguido más largo, y sus
 *     piezas no se miran sueltas;
 *   · `"pieza"` (la rejilla, `derivar-nivel.ts`): pieza a pieza como las
 *     demás. La rejilla nunca ha juntado piezas, y hacerlo le quita 67
 *     derivadas en 30 niveles (censo del 16-oct: `7x9’ PZ4, subiendo puerto`
 *     son 63’ seguidos; el `+vol` de `2x(30"+20"+10" al 100%)`; los continuos
 *     de Z1 de nado). Pasarla a `"seguido"` es decisión suya.
 */
export function tramosSobreElTope(
  structure: WorkoutStructure,
  disciplina: DisciplineCode,
  zonaDeCelda: string,
  opciones: OpcionesDeLey = {},
  medida: "seguido" | "pieza" = "seguido",
): string[] {
  const fuera: string[] = [];
  const zona = zonaDeCelda.toUpperCase();
  const puerto = opciones.contextoDePuerto === true || hasClimbContext(structure);
  const suyos = opciones.tramoMasLargo;

  const seguido = medida === "seguido" ? tramoSeguido(structure, zona) : null;
  if (seguido) {
    const t = topeConElSuyo(disciplina, zona, seguido.unidad, puerto, suyos?.get(claveDeTramoSeguido(zona, seguido.unidad)));
    if (t && seguido.valor > t.cap) {
      fuera.push(`tramo continuo de ${minutos(seguido.valor, seguido.unidad)} en ${zona}: el tope es ${minutos(t.cap, seguido.unidad)} (${t.fuente})`);
    }
  }
  recorrer(structure.steps ?? [], (s) => {
    if (s.type !== "interval" && s.type !== "ramp") return;
    const z = ((s.type === "ramp" ? s.ramp_to?.zone : s.target?.zone) ?? zona).toUpperCase();
    const unidad = s.distance_m !== undefined ? "m" : "s";
    if (z === "Z1" || (z === zona && medida === "seguido")) return;
    const valor = s.distance_m ?? s.duration_s ?? 0;
    const t = topeConElSuyo(disciplina, z, unidad, puerto, suyos?.get(`${z}|${unidad}`));
    const v = t && valor > t.cap ? `tramo de ${minutos(valor, unidad)} en ${z}: el tope es ${minutos(t.cap, unidad)} (${t.fuente})` : null;
    if (v && !fuera.includes(v)) fuera.push(v);
  });
  return fuera;
}

/**
 * Las violaciones de la ley dura, en palabras suyas. `[]` = la cumple.
 * `zonaDeCelda` es la zona pedida (la del trabajo).
 */
export function violacionesDeLeyDura(
  structure: WorkoutStructure,
  disciplina: DisciplineCode,
  zonaDeCelda: string,
  opciones: OpcionesDeLey = {},
): string[] {
  const fuera: string[] = [];
  const zona = zonaDeCelda.toUpperCase();

  const reps = summarizeWorkload(structure).total_reps;
  if (reps > REPETICIONES_MAXIMAS) fuera.push(`${reps} repeticiones: menos de 30 siempre`);

  fuera.push(...tramosSobreElTope(structure, disciplina, zonaDeCelda, opciones));

  const piso = pisoDescansoDeCelda(disciplina, zona);
  const vistos = new Set<string>();
  const una = (t: string) => {
    if (!vistos.has(t)) {
      vistos.add(t);
      fuera.push(t);
    }
  };
  // Dos descansos seguidos ARRIBA (fuera de todo grupo): `4x8' r=2' R=2'`.
  if (descansosSeguidosArriba(structure)) una(DOS_DESCANSOS_SEGUIDOS);
  recorrer(structure.steps ?? [], (s, padre) => {
    if ((s.type === "interval" || s.type === "ramp") && disciplina === "natacion" && s.distance_m !== undefined) {
      if (s.distance_m % PISCINA_M !== 0) una(`${s.distance_m} m no es múltiplo de ${PISCINA_M}`);
    }
    if (s.type === "repeat" && s.reps === 1 && s.children?.some((x) => x.type === "rest")) {
      una("1x con recuperación detrás");
    }
    if (s.type === "repeat" && s.children) {
      const hijos = s.children;
      // Dos descansos seguidos en el mismo grupo: `Nx(… r=…)R=…`.
      for (let i = 1; i < hijos.length; i++) {
        if (hijos[i - 1]!.type === "rest" && hijos[i]!.type === "rest") {
          una(DOS_DESCANSOS_SEGUIDOS);
          break;
        }
      }
      // La R= de una SERIE: lo que va detrás de su último trabajo.
      const trabajos = hijos.filter((x) => x.type === "interval" || x.type === "ramp" || x.type === "repeat");
      const esSerie = hijos.some((x) => x.type === "repeat") || trabajos.length >= 2;
      if (esSerie && (s.reps ?? 1) > 1) {
        let ultimo = -1;
        hijos.forEach((x, i) => {
          if (x.type !== "rest") ultimo = i;
        });
        const R = hijos.slice(ultimo + 1).reduce((t, x) => t + (x.duration_s ?? 0), 0);
        const trabajo = segundosDeTrabajo(hijos.slice(0, ultimo + 1));
        if (trabajo > 0 && R > trabajo * RECUPERACION_ENTRE_SERIES_MAXIMA) {
          una(
            `R=${minutos(R, "s")} entre series con ${minutos(trabajo, "s")} de trabajo por serie: como mucho ${RECUPERACION_ENTRE_SERIES_MAXIMA} veces el trabajo`,
          );
        }
      }
    }
    if (s.type === "rest" && piso != null && padre && s.duration_s !== undefined && s.duration_s < piso) {
      una(`recuperación de ${s.duration_s}" bajo el piso de ${zona} (${piso}")`);
    }
  });
  return fuera;
}
