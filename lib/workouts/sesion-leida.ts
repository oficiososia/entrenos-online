/**
 * LA SESIÓN LEÍDA — un entreno suyo con cada número localizado en su texto.
 *
 * Qué hace: lee un texto con EL lector (`parseWorkoutDescription`) y averigua,
 * para cada número escrito, qué campo de qué paso mide: las repeticiones de una
 * pieza, las vueltas de un `Nx(…)`, la dosis, la salida `C/`, la recuperación
 * `r=` o la `R=` entre series. Con eso los operadores
 * (`lib/workouts/operadores.ts`) cambian NÚMEROS en su texto, como él los
 * escribe, y nada más. Diseño: `docs/specs/rejilla-derivada/propuesta.md` §2.1.
 *
 * Quién lo llama: `operadores.ts`, `escalado-nivel.ts` (su mecánica (b)), el
 * oráculo (`lib/library/derivar/oraculo.ts`) y la derivación de un nivel
 * (`lib/library/derivar-nivel.ts`).
 *
 * ── NO HAY GRAMÁTICA AQUÍ, Y ESO ES EL PUNTO ────────────────────────────────
 * Ya hubo un intento con gramática propia y se borró: no sabía leer su
 * notación y al reimprimir se comía el material, el estilo y el vocabulario
 * (ver la cabecera de `rescale-notation.ts`). Aquí el texto NO se trocea ni se
 * reimprime. Se hacen dos cosas:
 *
 *   1. Un escáner LÉXICO busca números (`6x`, `3’30`, `45"`, `200`, el `10` de
 *      `10+9+…+1’`). No decide qué son: solo dónde están.
 *   2. Para cada uno se le pregunta AL LECTOR: se cambia ese número en el
 *      texto, se vuelve a parsear y se mira qué campo del árbol se ha movido.
 *      Si se movió exactamente un campo numérico —en uno o en varios pasos, con
 *      el mismo salto—, ese número mide ese campo. Si se movió la FORMA (otro
 *      número de pasos, una nota, una zona) o no se movió nada, el número es
 *      INERTE: ningún operador lo tocará nunca.
 *
 * Así el único que decide qué es cada número es el parser, como en
 * `rescale-notation.ts` («EL PARSER DEL PROYECTO ES EL VERIFICADOR»), pero sin
 * exigir que un escáner y el parser coincidan por casualidad: el escáner puede
 * ver de más, y lo que ve de más sale inerte.
 *
 * ── LO QUE NUNCA SE TOCA (§8.2, su respuesta del 15-oct) ────────────────────
 * La `R=` entre series y la `r=` en metros son FIJAS: salen marcadas
 * `fijo: true` y `reescribir` se niega a moverlas. Al bajar de nivel él no las
 * mueve nunca (medido: 311 de sus pasos, ni una).
 */

import { parseWorkoutDescription, type DisciplineCode } from "./parser";
import { summarizeWorkload } from "./progression";
import type { Step, WorkoutStructure } from "./structure";
import { ZONA_DE_RECUPERACION } from "./grano";

/* ========================================================================== */
/* Tipos                                                                       */
/* ========================================================================== */

/** El campo del árbol que mide un número. */
export type CampoNumerico = "reps" | "distance_m" | "duration_s" | "send_off_s";

/**
 * Qué es un número en SU entreno.
 * - `veces`         — las repeticiones de UNA pieza (`8x50`).
 * - `vueltas`       — las de un `Nx(…)` que envuelve una serie entera.
 * - `dosis`         — cuánto mide una pieza (`50`, `4’`, `3’30`).
 * - `salida`        — su `C/1’15`.
 * - `recuperacion`  — `r=2’`, `/10"`: el descanso DENTRO de la serie.
 * - `entre_series`  — `R=200Z1`, el `…)200Z1` o la `r=` tras un grupo.
 */
export type RolDeNumero = "veces" | "vueltas" | "dosis" | "salida" | "recuperacion" | "entre_series";

/** Cómo está ESCRITO el número (para volver a escribirlo igual). */
export type Escritura = "veces" | "tiempo" | "desnudo";

export interface NumeroLeido {
  inicio: number;
  fin: number;
  /** El trozo de texto tal cual (`3’30`, `6`, `C/` NO incluido). */
  texto: string;
  /** Valor en la unidad del CAMPO: repeticiones, metros o segundos. */
  valor: number;
  escritura: Escritura;
  /**
   * Del número escrito al campo. 1 casi siempre; 60 en un número desnudo que
   * el lector lee como minutos (el `10` de `10+9+8+…+1’`, o la bici sin `’`).
   */
  escala: number;
  campo: CampoNumerico;
  /** Rutas (`"0.2.0"`) de los pasos cuyo campo mueve este número. */
  rutas: string[];
  rol: RolDeNumero;
  /** `R=` o `r=` en metros: ningún operador lo mueve (§8.2). */
  fijo: boolean;
}

export type PapelDePieza = "larga" | "en_salida" | "con_recuperacion" | "progresiva" | "repetida";

export interface PiezaLeida {
  /** Orden de aparición entre las piezas (0…). */
  indice: number;
  ruta: string;
  tipo: "interval" | "ramp";
  /** Zona de la pieza (`target.zone`, o la de llegada de una rampa). */
  zona: string | null;
  unidad: "m" | "s";
  /** Lo que mide UNA repetición, del árbol. */
  valor: number;
  dosis: NumeroLeido | null;
  /** Sus `Nx` propias (null = pieza suelta, o repetida dentro de una vuelta). */
  reps: NumeroLeido | null;
  repsValor: number;
  salida: NumeroLeido | null;
  salidaValor: number | null;
  /** El descanso que va detrás de ella dentro de su serie. */
  recuperacion: NumeroLeido | null;
  /** Producto de TODAS las repeticiones que la envuelven (las suyas incluidas). */
  multiplicador: number;
  papel: PapelDePieza;
  /**
   * false = recuperación activa: un `4’Z1` dentro de una celda que no es Z1
   * (`8x(6’Z3+4’Z1)`). No suma volumen de zona ni lo tocan los operadores de
   * dosis.
   */
  trabajo: boolean;
  /** Ruta del `repeat` que es suyo (el de `reps`), si lo tiene. */
  rutaDeSusReps: string | null;
}

export interface SesionLeida {
  texto: string;
  disciplina: DisciplineCode;
  zonaDeCelda: string | null;
  status: "parsed" | "partial";
  structure: WorkoutStructure;
  /** Los números que miden algo, en orden de aparición. */
  numeros: NumeroLeido[];
  /** Los que el lector no mide (o que, al moverlos, mueven la forma). */
  inertes: Array<{ inicio: number; fin: number; texto: string }>;
  piezas: PiezaLeida[];
  /** El `N` de un `Nx(…)` que envuelve una serie entera; el más externo. */
  vueltas: NumeroLeido | null;
  /** Pasos de primer nivel que son una serie (`1x100 + 16x50` son DOS). */
  series: number;
  unidad: "m" | "s";
  /** Volumen de trabajo (piezas `trabajo`), en `unidad`, repeticiones incluidas. */
  volumen: number;
  /** `summarizeWorkload(...).total_reps`: lo que mide la ley `<30`. */
  repsTotales: number;
  /**
   * Hay una CANTIDAD escrita que el lector no mide (un `75Z1-25DESC.` que se va
   * a notas, el `1’all out` antes de P3). Sobre un texto así ningún operador
   * trabaja: el volumen que se ve no es el que él escribió.
   */
  dosisSinMedir: boolean;
}

/* ========================================================================== */
/* El escáner léxico                                                           */
/* ========================================================================== */

const APOS = "'’‘′";
const COMI = "\"”“″";

interface Candidato {
  inicio: number;
  fin: number;
  texto: string;
  /** Valor ESCRITO: veces, segundos (tiempo) o el número tal cual (desnudo). */
  valor: number;
  escritura: Escritura;
  /** Cómo va escrito un tiempo: `3’30`, `4’`, `45"` o `2:45`. */
  forma?: "mmss" | "min" | "seg" | "dospuntos";
}

/**
 * Números del texto. Léxico y deliberadamente generoso: lo que vea de más sale
 * INERTE en el sondeo. Solo descarta lo que es seguro que no es una medida:
 * dígitos pegados a una letra (zona `Z4`, `PZ5`, respiración `C3`, marcas
 * `RT200`), porcentajes (`5-7%`) y el reparto de un `prog 1-4`.
 */
export function escanearNumeros(texto: string): Candidato[] {
  const out: Candidato[] = [];
  const vetados: Array<[number, number]> = [];
  for (const m of texto.matchAll(/\bprog\w*\s*\d+\s*-\s*\d+/gi)) vetados.push([m.index!, m.index! + m[0].length]);
  for (const m of texto.matchAll(/\d+\s*(?:-\s*\d+\s*)?%/g)) vetados.push([m.index!, m.index! + m[0].length]);
  const vetado = (i: number) => vetados.some(([a, b]) => i >= a && i < b);

  const re = new RegExp(
    `(\\d+)([${APOS}])(\\d{1,2})(?![\\d])([${COMI}])?` + // 3’30, 2’45"
      `|(\\d+)([${APOS}])` + // 4’
      `|(\\d+)([${COMI}])` + // 45"
      `|(\\d+):(\\d{2})(?!\\d)` + // 2:45
      `|(\\d+)(?=\\s*[xX×])` + // 6x
      `|(\\d+)`,
    "g",
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const inicio = m.index;
    const fin = inicio + m[0].length;
    if (vetado(inicio)) continue;
    const anterior = inicio > 0 ? texto[inicio - 1]! : "";
    // Pegado a una letra (salvo la `x` de `8x50`): zona, respiración, marca.
    if (/[A-Za-wyzÁÉÍÓÚáéíóúñÑ]/.test(anterior)) continue;
    if (/\d/.test(anterior)) continue;
    if (m[1] !== undefined) {
      out.push({ inicio, fin, texto: m[0], valor: Number(m[1]) * 60 + Number(m[3]), escritura: "tiempo", forma: "mmss" });
    } else if (m[5] !== undefined) {
      out.push({ inicio, fin, texto: m[0], valor: Number(m[5]) * 60, escritura: "tiempo", forma: "min" });
    } else if (m[7] !== undefined) {
      out.push({ inicio, fin, texto: m[0], valor: Number(m[7]), escritura: "tiempo", forma: "seg" });
    } else if (m[9] !== undefined) {
      out.push({ inicio, fin, texto: m[0], valor: Number(m[9]) * 60 + Number(m[10]), escritura: "tiempo", forma: "dospuntos" });
    } else if (m[11] !== undefined) {
      out.push({ inicio, fin, texto: m[0], valor: Number(m[11]), escritura: "veces" });
    } else if (m[12] !== undefined) {
      out.push({ inicio, fin, texto: m[0], valor: Number(m[12]), escritura: "desnudo" });
    }
  }
  return out;
}

/* ========================================================================== */
/* Escribir un número como él                                                  */
/* ========================================================================== */

function primerCaracter(texto: string, clase: string, defecto: string): string {
  for (const c of texto) if (clase.includes(c)) return c;
  return defecto;
}

/**
 * Un TIEMPO en su notación. Por debajo del minuto en segundos (`45"`); desde el
 * minuto, `4’` o `3’30` — sin comillas detrás de los segundos salvo que el
 * número que se sustituye ya las llevara (`2’45"`). El apóstrofo es el que él
 * usó en ese número, o el primero del texto.
 */
export function escribirTiempo(segundos: number, original: string, textoEntero: string): string {
  const apos = primerCaracter(original, APOS, primerCaracter(textoEntero, APOS, "’"));
  const comi = primerCaracter(original, COMI, primerCaracter(textoEntero, COMI, '"'));
  const v = Math.round(segundos);
  if (v < 60) return `${v}${comi}`;
  const min = Math.floor(v / 60);
  const seg = v % 60;
  if (seg === 0) return `${min}${apos}`;
  const conComillas = new RegExp(`\\d[${APOS}]\\d{1,2}[${COMI}]`).test(original);
  return `${min}${apos}${String(seg).padStart(2, "0")}${conComillas ? comi : ""}`;
}

/** El texto con que se escribe `valor` (en la unidad del CAMPO) en el sitio de `n`. */
export function escribirNumero(n: Pick<NumeroLeido, "escritura" | "escala" | "texto">, valor: number, textoEntero: string): string | null {
  if (!(valor > 0) || !Number.isFinite(valor)) return null;
  if (n.escritura === "tiempo") return escribirTiempo(valor, n.texto, textoEntero);
  const escrito = valor / n.escala;
  if (!Number.isInteger(escrito)) return null; // un `3’30` no cabe en un `10+9+…`
  return String(escrito);
}

/* ========================================================================== */
/* Comparar dos árboles                                                         */
/* ========================================================================== */

export interface CambioDeCampo {
  ruta: string;
  campo: CampoNumerico;
  antes: number;
  despues: number;
}

const CAMPOS: readonly CampoNumerico[] = ["reps", "distance_m", "duration_s", "send_off_s"];

/**
 * Qué campos numéricos cambian de `a` a `b`. `"forma"` si no tienen la misma
 * forma (pasos, tipos, campos presentes); `"otro"` si cambia algo que no es un
 * número (zona, nota, material, estilo, modificador).
 */
export function diferencias(a: readonly Step[], b: readonly Step[], prefijo = ""): CambioDeCampo[] | "forma" | "otro" {
  if (a.length !== b.length) return "forma";
  const out: CambioDeCampo[] = [];
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    const ruta = prefijo ? `${prefijo}.${i}` : String(i);
    if (x.type !== y.type) return "forma";
    if (!!x.children !== !!y.children) return "forma";
    for (const c of CAMPOS) {
      const vx = x[c];
      const vy = y[c];
      if ((vx === undefined) !== (vy === undefined)) return "forma";
      if (vx !== undefined && vy !== undefined && vx !== vy) out.push({ ruta, campo: c, antes: vx, despues: vy });
    }
    for (const k of ["target", "ramp_from", "ramp_to", "stroke", "mode", "equipment", "note", "progression"] as const) {
      if (JSON.stringify(x[k] ?? null) !== JSON.stringify(y[k] ?? null)) return "otro";
    }
    if (x.children && y.children) {
      const d = diferencias(x.children, y.children, ruta);
      if (typeof d === "string") return d;
      out.push(...d);
    }
  }
  return out;
}

/** El paso de una ruta (`"0.2.1"`). */
export function pasoEn(steps: readonly Step[], ruta: string): Step | null {
  let actual: readonly Step[] | undefined = steps;
  let paso: Step | null = null;
  for (const parte of ruta.split(".")) {
    if (!actual) return null;
    paso = actual[Number(parte)] ?? null;
    if (!paso) return null;
    actual = paso.children;
  }
  return paso;
}

function padreDe(ruta: string): string | null {
  const i = ruta.lastIndexOf(".");
  return i === -1 ? null : ruta.slice(0, i);
}

/* ========================================================================== */
/* Leer                                                                         */
/* ========================================================================== */

export interface OpcionesDeLectura {
  /**
   * La zona de la celda. Con ella, una pieza en Z1 dentro de una celda que no
   * es Z1 es recuperación activa (`8x(6’Z3+4’Z1)`): no suma volumen y no la
   * tocan los operadores de dosis. Sin ella, toda pieza es trabajo (los
   * calentamientos, que no tienen celda).
   */
  zonaDeCelda?: string | null;
}

function esRecuperacionActiva(step: Step, zonaDeCelda: string | null): boolean {
  if (!zonaDeCelda || zonaDeCelda.toUpperCase() === ZONA_DE_RECUPERACION) return false;
  return step.type === "interval" && step.target?.zone === ZONA_DE_RECUPERACION;
}

/** ¿Este `repeat` es de UNA pieza (`8x50 C/1’`, `6x4’Z4 r=2’Z1`)? */
function esRepeatDeUnaPieza(step: Step, zonaDeCelda: string | null): boolean {
  if (step.type !== "repeat" || !step.children) return false;
  if (step.children.some((c) => c.type === "repeat")) return false;
  const piezas = step.children.filter((c) => (c.type === "interval" || c.type === "ramp") && !esRecuperacionActiva(c, zonaDeCelda));
  return piezas.length === 1;
}

/** Volumen de trabajo de una estructura (sin la recuperación activa). */
export function volumenDeTrabajo(
  structure: WorkoutStructure,
  zonaDeCelda: string | null = null,
): { volumen: number; unidad: "m" | "s" } {
  let m = 0;
  let s = 0;
  let nm = 0;
  let ns = 0;
  const visit = (steps: readonly Step[], mult: number) => {
    for (const st of steps) {
      if (st.type === "repeat" && st.children) {
        visit(st.children, mult * (st.reps ?? 1));
      } else if ((st.type === "interval" || st.type === "ramp") && !esRecuperacionActiva(st, zonaDeCelda)) {
        if (st.distance_m !== undefined) {
          m += mult * st.distance_m;
          nm++;
        } else if (st.duration_s !== undefined) {
          s += mult * st.duration_s;
          ns++;
        }
      }
    }
  };
  visit(structure.steps, 1);
  return nm >= ns && nm > 0 ? { volumen: m, unidad: "m" } : { volumen: s, unidad: "s" };
}

/** El texto con un número cambiado (para sondear). */
function sonda(c: Candidato, texto: string): { texto: string; delta: number } {
  let nuevo: string;
  let delta: number;
  if (c.escritura === "tiempo") {
    // Se sondea en la MISMA forma escrita, para no cambiar más que el número.
    if (c.forma === "seg") {
      delta = 5;
      nuevo = `${c.valor + delta}${primerCaracter(c.texto, COMI, '"')}`;
    } else if (c.forma === "min") {
      delta = 60;
      nuevo = `${c.valor / 60 + 1}${primerCaracter(c.texto, APOS, "’")}`;
    } else {
      delta = 5;
      const v = c.valor + delta;
      const sep = c.forma === "dospuntos" ? ":" : primerCaracter(c.texto, APOS, "’");
      nuevo = `${Math.floor(v / 60)}${sep}${String(v % 60).padStart(2, "0")}`;
    }
  } else {
    delta = c.escritura === "desnudo" && c.valor >= 25 && c.valor % 25 === 0 ? 25 : 1;
    nuevo = String(c.valor + delta);
  }
  return { texto: texto.slice(0, c.inicio) + nuevo + texto.slice(c.fin), delta };
}

/** Marca de descanso justo antes del número: `r=`, `R’=`, `R':`, `/`. */
function marcaAntes(texto: string, inicio: number): "r" | "R" | "barra" | "salida" | null {
  const antes = texto.slice(Math.max(0, inicio - 6), inicio);
  if (/[cC]\s*\/\s*$/.test(antes)) return "salida";
  const m = antes.match(new RegExp(`([rR])[${APOS}]?\\s*[=:;]\\s*$`));
  if (m) return m[1] === "R" ? "R" : "r";
  if (/\/\s*$/.test(antes)) return "barra";
  return null;
}

/**
 * Lee un texto suyo. `null` si el lector no saca estructura (`unparsed`).
 *
 * Coste: un parseo por número escrito (el sondeo) más uno. Sus textos llevan
 * entre 3 y 15 números.
 */
export function leerSesion(
  texto: string,
  disciplina: DisciplineCode,
  opciones: OpcionesDeLectura = {},
): SesionLeida | null {
  const zonaDeCelda = opciones.zonaDeCelda ?? null;
  const base = parseWorkoutDescription(texto, disciplina);
  if (!base.structure || base.status === "unparsed") return null;
  const structure = base.structure;

  const numeros: NumeroLeido[] = [];
  const inertes: SesionLeida["inertes"] = [];
  for (const c of escanearNumeros(texto)) {
    const s = sonda(c, texto);
    const p = parseWorkoutDescription(s.texto, disciplina);
    const d = p.structure ? diferencias(structure.steps, p.structure.steps) : "forma";
    const inerte = () => inertes.push({ inicio: c.inicio, fin: c.fin, texto: c.texto });
    if (typeof d === "string" || d.length === 0) {
      inerte();
      continue;
    }
    const campo = d[0]!.campo;
    const salto = d[0]!.despues - d[0]!.antes;
    const escala = salto / s.delta;
    const valorCampo = c.valor * escala;
    const coherente =
      escala > 0 &&
      d.every((x) => x.campo === campo && x.despues - x.antes === salto && Math.abs(x.antes - valorCampo) < 1e-6);
    if (!coherente) {
      inerte();
      continue;
    }
    numeros.push({
      inicio: c.inicio,
      fin: c.fin,
      texto: c.texto,
      valor: valorCampo,
      escritura: c.escritura,
      escala,
      campo,
      rutas: d.map((x) => x.ruta),
      rol: "dosis", // se decide abajo, con el árbol entero a la vista
      fijo: false,
    });
  }

  // ── Los roles, del árbol ───────────────────────────────────────────────────
  for (const n of numeros) {
    const paso = pasoEn(structure.steps, n.rutas[0]!)!;
    if (n.campo === "reps") {
      n.rol = esRepeatDeUnaPieza(paso, zonaDeCelda) ? "veces" : "vueltas";
    } else if (n.campo === "send_off_s") {
      n.rol = "salida";
    } else if (paso.type === "rest") {
      // ENTRE SERIES: escrito con `R` mayúscula, o el descanso que cierra un
      // `Nx(…)` de varias piezas (`…)200Z1`, `)r’=5’PZ1`, `)/10'`) — ocurre una
      // vez por vuelta, no entre repeticiones. Todo lo demás es la
      // recuperación de dentro de la serie.
      const marca = marcaAntes(texto, n.inicio);
      const cierraUnaVuelta = n.rutas.every((r) => {
        const padre = padreDe(r);
        if (padre === null) return false;
        const p = pasoEn(structure.steps, padre)!;
        const ultimo = Number(r.split(".").pop()) === (p.children?.length ?? 0) - 1;
        return ultimo && !esRepeatDeUnaPieza(p, zonaDeCelda);
      });
      n.rol = marca === "R" || cierraUnaVuelta ? "entre_series" : "recuperacion";
    } else if (esRecuperacionActiva(paso, zonaDeCelda)) {
      n.rol = "recuperacion";
    } else {
      n.rol = "dosis";
    }
    n.fijo = n.rol === "entre_series" || (n.rol === "recuperacion" && n.campo === "distance_m");
  }

  // ── Las piezas ─────────────────────────────────────────────────────────────
  const piezas: PiezaLeida[] = [];
  const numeroQueMueve = (ruta: string, campo: CampoNumerico) =>
    numeros.find((n) => n.campo === campo && n.rutas.includes(ruta)) ?? null;
  const visit = (steps: readonly Step[], prefijo: string, mult: number, repsPropias: string | null) => {
    steps.forEach((st, i) => {
      const ruta = prefijo ? `${prefijo}.${i}` : String(i);
      if (st.type === "repeat" && st.children) {
        const deUna = esRepeatDeUnaPieza(st, zonaDeCelda);
        visit(st.children, ruta, mult * (st.reps ?? 1), deUna ? ruta : null);
        return;
      }
      if (st.type !== "interval" && st.type !== "ramp") return;
      const unidad: "m" | "s" = st.distance_m !== undefined ? "m" : "s";
      const valor = st.distance_m ?? st.duration_s ?? 0;
      const reps = repsPropias ? numeroQueMueve(repsPropias, "reps") : null;
      const repsValor = repsPropias ? (pasoEn(structure.steps, repsPropias)?.reps ?? 1) : 1;
      // La recuperación: el `rest` que va JUSTO detrás, en la misma lista.
      const sig = steps[i + 1];
      const rutaSig = prefijo ? `${prefijo}.${i + 1}` : String(i + 1);
      const rec = sig && sig.type === "rest" ? numeroQueMueve(rutaSig, sig.distance_m !== undefined ? "distance_m" : "duration_s") : null;
      const salida = numeroQueMueve(ruta, "send_off_s");
      const zona = st.type === "ramp" ? (st.ramp_to?.zone ?? null) : (st.target?.zone ?? null);
      const papel: PapelDePieza =
        st.type === "ramp"
          ? "progresiva"
          : st.send_off_s !== undefined
            ? "en_salida"
            : rec && rec.rol === "recuperacion"
              ? "con_recuperacion"
              : repsPropias || mult > 1
                ? "repetida"
                : "larga";
      piezas.push({
        indice: piezas.length,
        ruta,
        tipo: st.type,
        zona,
        unidad,
        valor,
        dosis: numeroQueMueve(ruta, unidad === "m" ? "distance_m" : "duration_s"),
        reps,
        repsValor,
        salida,
        salidaValor: st.send_off_s ?? null,
        recuperacion: rec && rec.rol === "recuperacion" ? rec : null,
        multiplicador: mult,
        papel,
        trabajo: !esRecuperacionActiva(st, zonaDeCelda),
        rutaDeSusReps: repsPropias,
      });
    });
  };
  visit(structure.steps, "", 1, null);

  // ── Las vueltas: el `Nx(…)` más externo que envuelve una serie entera ──────
  const vueltas = numeros.find((n) => n.rol === "vueltas") ?? null;

  // ── ¿Hay una cantidad escrita que el lector no mide? ───────────────────────
  const dosisSinMedir = inertes.some((x) => {
    const c = escanearNumeros(texto).find((k) => k.inicio === x.inicio);
    if (!c || c.escritura === "veces") return false;
    const marca = marcaAntes(texto, x.inicio);
    if (marca !== null) return false; // un descanso o una salida, no una dosis
    if (c.escritura === "tiempo") return true;
    // Desnudo: en el agua solo cuenta lo que se puede nadar (múltiplo de 25).
    return disciplina === "natacion" ? c.valor >= 25 && c.valor % 25 === 0 : c.valor >= 1;
  });

  const { volumen, unidad } = volumenDeTrabajo(structure, zonaDeCelda);
  return {
    texto,
    disciplina,
    zonaDeCelda,
    status: base.status,
    structure,
    numeros,
    inertes,
    piezas,
    vueltas,
    series: structure.steps.filter((s) => s.type !== "rest").length,
    unidad,
    volumen,
    repsTotales: summarizeWorkload(structure).total_reps,
    dosisSinMedir,
  };
}

/* ========================================================================== */
/* Reescribir                                                                   */
/* ========================================================================== */

export interface CambioPedido {
  numero: NumeroLeido;
  /** Valor nuevo en la unidad del CAMPO (repeticiones, metros, segundos). */
  valor: number;
}

export interface Reescrito {
  texto: string;
  structure: WorkoutStructure;
  status: "parsed" | "partial";
  volumen: number;
  unidad: "m" | "s";
  repsTotales: number;
}

/**
 * Cambia NÚMEROS en su texto y comprueba con el lector que solo ha cambiado lo
 * pedido. `null` si:
 *  · se pide mover un número `fijo` (`R=`, `r=` en metros — §8.2);
 *  · un valor no se puede escribir como él lo escribe;
 *  · el texto nuevo no se lee, o se lee PEOR (`parsed` → `partial`);
 *  · cambia la forma, una zona, una nota, un material… o un número no pedido.
 */
export function reescribir(sesion: SesionLeida, cambios: readonly CambioPedido[]): Reescrito | null {
  if (cambios.length === 0) return null;
  const vistos = new Set<number>();
  const sustituciones: Array<{ inicio: number; fin: number; nuevo: string }> = [];
  for (const c of cambios) {
    if (c.numero.fijo) return null;
    if (vistos.has(c.numero.inicio)) return null;
    vistos.add(c.numero.inicio);
    const nuevo = escribirNumero(c.numero, c.valor, sesion.texto);
    if (nuevo === null) return null;
    sustituciones.push({ inicio: c.numero.inicio, fin: c.numero.fin, nuevo });
  }
  sustituciones.sort((a, b) => b.inicio - a.inicio);
  let texto = sesion.texto;
  for (const s of sustituciones) texto = texto.slice(0, s.inicio) + s.nuevo + texto.slice(s.fin);
  if (texto === sesion.texto) return null;

  const p = parseWorkoutDescription(texto, sesion.disciplina);
  if (!p.structure || p.status === "unparsed") return null;
  if (sesion.status === "parsed" && p.status !== "parsed") return null;
  const d = diferencias(sesion.structure.steps, p.structure.steps);
  if (typeof d === "string") return null;

  // Lo esperado: cada ruta de cada número pedido, con su valor nuevo.
  const esperado = new Map<string, number>();
  for (const c of cambios) for (const r of c.numero.rutas) esperado.set(`${r}|${c.numero.campo}`, c.valor);
  for (const x of d) {
    const k = `${x.ruta}|${x.campo}`;
    if (!esperado.has(k) || Math.abs(esperado.get(k)! - x.despues) > 1e-6) return null;
  }
  for (const [k, v] of esperado) {
    const [ruta, campo] = k.split("|") as [string, CampoNumerico];
    const paso = pasoEn(p.structure.steps, ruta);
    if (!paso || Math.abs((paso[campo] ?? NaN) - v) > 1e-6) return null;
  }

  const { volumen, unidad } = volumenDeTrabajo(p.structure, sesion.zonaDeCelda);
  return {
    texto,
    structure: p.structure,
    status: p.status === "parsed" ? "parsed" : "partial",
    volumen,
    unidad,
    repsTotales: summarizeWorkload(p.structure).total_reps,
  };
}

/** Su texto, para comparar: sin espacios, comillas unificadas, sin separador final. */
export function normalizarTexto(texto: string): string {
  return texto
    .replace(new RegExp(`[${APOS}]`, "g"), "'")
    .replace(new RegExp(`[${COMI}]`, "g"), '"')
    .replace(/\s+/g, "")
    .replace(/[;+,.]+$/, "")
    .toLowerCase();
}
