/**
 * EL BANCO DE PRUEBAS DEL ESCALADO POR NIVEL. SOLO LECTURA — cero escrituras,
 * cero llamadas a ningún modelo.
 *
 * ── Qué encargo cierra ──────────────────────────────────────────────────────
 * *«…para que el motor que lo hace replique cómo actúa él. Puedes ir generando
 * los ejemplos o lo que haga falta para el agente encargado. La idea es
 * probarlo y que esté bien.»*
 *
 * «Que esté bien» hay que poder medirlo. Aquí se mide así: **se le da al motor
 * SU N10 y se le pide N1..N9; su texto es el patrón de oro.**
 *
 * ── LAS TRES PUERTAS, y por qué están separadas ─────────────────────────────
 * Mismo patrón que `scripts/eval/_liston-generador.ts`, y por la misma razón:
 * **una progresión distinta a la suya NO es mala.** Aquí ya se ha fallado tres
 * veces confundiendo «distinto» con «malo».
 *
 *   1. **INNEGOCIABLE** — lo único que RECHAZA. Son propiedades estructurales
 *      que ningún entrenador discutiría: un nivel bajo que pesa más que uno
 *      alto, medio segundo de trabajo, 41 repeticiones, o que N1 salga igual
 *      que N10 (o sea, que no haya escalado nada).
 *   2. **DE SU FAMILIA** — se MARCA, nunca se veta. La pieza está fuera de su
 *      vocabulario en esa celda, la mecánica no es la que él usó en ese
 *      escalón, la meseta cae en otro sitio. Todo eso puede ser variedad
 *      legítima; no es un fallo.
 *   3. **RIQUEZA** — cuánto se parece a él, como número y sin puertas: aciertos
 *      exactos de dosis, distancia media, y mesetas reproducidas.
 *
 * **El juez sigue siendo él leyendo.** Estas puertas dicen dónde mirar y cuánto
 * se ha movido la aguja, no si una escalera es buena.
 *
 * ── LO QUE SE COMPARA SON NÚMEROS, NO PROSA ─────────────────────────────────
 * `propagateFamily` NO reescribe la notación — su cabecera lo dice: «LA
 * NOTACIÓN ES SUYA: esta función escala la ESTRUCTURA y NUNCA escribe encima de
 * la `description`». Así que pedirle que reproduzca su texto sería medirlo por
 * algo que no hace. Se comparan dosis, cuentas y tamaños de pieza.
 *
 * ── LOS MOTORES QUE ENTRAN AL BANCO ─────────────────────────────────────────
 *   · **HOY** — `defaultScalingRule("Z6")` + `resolveWithRule`, que es
 *     exactamente lo que `propagateFamily` escribiría si la familia tuviera
 *     regla. NINGUNA de las tres familias la tiene (`scaling_rule = NULL`), así
 *     que HOY la propagación aborta con `no_scaling_rule` y no escribe nada:
 *     este número es el del motor si se aceptara la regla por defecto.
 *   · **MEDIDO (holdout)** — la escalera sacada de SUS peldaños .1–.5 y aplicada
 *     a los .6–.10, que son los que se puntúan. Está aquí para enseñar cuánta
 *     distancia es recuperable, NO como propuesta de doctrina: **la escalera de
 *     una familia la calibra él, no este guion.**
 *
 *   npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json \
 *     scripts/eval/_escalado-liston.ts [--detalle]
 */
import {
  cargarCorpus,
  escaleraDe,
  recetaDe,
  recetaDeEstructura,
  cuentasDe,
  tamanosDePieza,
  descansosDe,
  OBJETIVO_CORTO,
  type Celda,
  type Receta,
} from "./_escalado-lectura";
import { defaultScalingRule } from "@/lib/library/default-scaling-rule";
import { resolveWithRule, type ProgressionRules } from "@/lib/library/block-resolver";
import type { Json } from "@/lib/database.types";

const DETALLE = process.argv.includes("--detalle");

const pct = (n: number, d: number) => (d === 0 ? "—" : `${((100 * n) / d).toFixed(0)}%`);
const mmss = (s: number) => {
  if (!Number.isFinite(s)) return "—";
  if (s < 60) return `${Math.round(s)}"`;
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return r === 0 ? `${m}'` : `${m}'${String(r).padStart(2, "0")}`;
};

/* ========================================================================== */
/* Vocabulario de la celda — sacado de SUS peldaños, no de reglas mías        */
/* ========================================================================== */

interface Vocabulario {
  piezas: Set<number>;
  descansos: Set<number>;
  cuentaMax: number;
}

function vocabularioDe(celda: Celda, posiciones: readonly number[]): Vocabulario {
  const piezas = new Set<number>();
  const descansos = new Set<number>();
  let cuentaMax = 0;
  for (const k of posiciones) {
    for (const p of escaleraDe(celda, k)) {
      if (!p) continue;
      const r = recetaDe(p.description);
      for (const t of tamanosDePieza(r)) piezas.add(t);
      for (const d of descansosDe(r)) if (d > 0) descansos.add(d);
      for (const c of cuentasDe(r)) cuentaMax = Math.max(cuentaMax, c);
    }
  }
  return { piezas, descansos, cuentaMax };
}

/* ========================================================================== */
/* PUERTA 1 — INNEGOCIABLE                                                     */
/* ========================================================================== */

/**
 * Las cinco cosas que RECHAZAN una escalera. Ninguna es cuestión de gusto:
 *
 *  · **desordenada** — un nivel bajo con más trabajo que uno alto. Es la
 *    definición misma de nivel; si esto pasa, la escalera está del revés.
 *  · **no escala** — N1 sale con la misma dosis que N10. El motor no ha hecho
 *    su trabajo.
 *  · **redondeo imposible** — un tiempo que él no podría escribir. MEDIDO sobre
 *    sus 422 piezas y sus 452 descansos: el 100% son múltiplos de 5 s. Es el
 *    equivalente en bici de «LA PISCINA MANDA».
 *  · **cuenta fraccionaria** — `7,4x2’` no existe.
 *  · **más de 30 repeticiones** — su ley dura, la misma que ya vigila
 *    `_liston-generador.ts`.
 */
const REJILLA_SEGUNDOS = 5;
const TOPE_REPETICIONES = 30;

function violacionesDeEscalera(recetas: Array<Receta | null>): string[] {
  const v: string[] = [];
  const dosis = recetas.map((r) => (r ? r.dosis : NaN));

  for (let n = 2; n <= 10; n++) {
    const a = dosis[n - 1];
    const b = dosis[n - 2];
    if (Number.isFinite(a) && Number.isFinite(b) && a! < b! - 0.5) {
      v.push(`desordenada: N${n} (${mmss(a!)}) pesa MENOS que N${n - 1} (${mmss(b!)})`);
    }
  }
  if (Number.isFinite(dosis[0]) && Number.isFinite(dosis[9]) && Math.abs(dosis[0]! - dosis[9]!) < 0.5) {
    v.push(`no escala: N1 y N10 tienen la misma dosis (${mmss(dosis[0]!)})`);
  }
  recetas.forEach((r, i) => {
    if (!r) return;
    for (const t of tamanosDePieza(r)) {
      if (Math.abs(t - Math.round(t)) > 1e-6 || Math.round(t) % REJILLA_SEGUNDOS !== 0) {
        v.push(`redondeo imposible: N${i + 1} tiene una pieza de ${t.toFixed(2)}s (él escribe múltiplos de ${REJILLA_SEGUNDOS}s)`);
      }
    }
    for (const d of descansosDe(r)) {
      if (d > 0 && (Math.abs(d - Math.round(d)) > 1e-6 || Math.round(d) % REJILLA_SEGUNDOS !== 0)) {
        v.push(`redondeo imposible: N${i + 1} tiene un descanso de ${d.toFixed(2)}s`);
      }
    }
    for (const c of cuentasDe(r)) {
      if (!Number.isInteger(c)) v.push(`cuenta fraccionaria: N${i + 1} pide ${c} veces`);
      if (c > TOPE_REPETICIONES) v.push(`ley dura: N${i + 1} pide ${c} repeticiones (tope ${TOPE_REPETICIONES})`);
    }
  });
  return v;
}

/* ========================================================================== */
/* PUERTA 2 — DE SU FAMILIA (marca, no veta)                                   */
/* ========================================================================== */

interface Marcas {
  piezaFuera: number;
  descansoMovido: number;
  mecanicaDistinta: number;
  mesetaFuera: number;
}

function marcasDeEscalera(suya: Array<Receta | null>, dela: Array<Receta | null>, voc: Vocabulario): Marcas {
  const m: Marcas = { piezaFuera: 0, descansoMovido: 0, mecanicaDistinta: 0, mesetaFuera: 0 };
  for (let n = 1; n <= 9; n++) {
    const g = dela[n - 1];
    const s = suya[n - 1];
    if (!g || !s) continue;
    if (tamanosDePieza(g).some((t) => !voc.piezas.has(Math.round(t)))) m.piezaFuera++;
    const dg = descansosDe(g).filter((x) => x > 0).join(",");
    const ds = descansosDe(s).filter((x) => x > 0).join(",");
    if (dg !== ds) m.descansoMovido++;
    // ¿movió la misma palanca que él en ese escalón?
    const arriba = { g: dela[n], s: suya[n] };
    if (arriba.g && arriba.s) {
      const elCambioCuenta = cuentasDe(arriba.s).join(",") !== cuentasDe(s).join(",");
      const elCambioPieza = tamanosDePieza(arriba.s).join(",") !== tamanosDePieza(s).join(",");
      const motorCuenta = cuentasDe(arriba.g).join(",") !== cuentasDe(g).join(",");
      const motorPieza = tamanosDePieza(arriba.g).join(",") !== tamanosDePieza(g).join(",");
      if (elCambioCuenta !== motorCuenta || elCambioPieza !== motorPieza) m.mecanicaDistinta++;
      // meseta: él no se mueve y el motor sí, o al revés
      const elQuieto = !elCambioCuenta && !elCambioPieza;
      const motorQuieto = !motorCuenta && !motorPieza;
      if (elQuieto !== motorQuieto) m.mesetaFuera++;
    }
  }
  return m;
}

/* ========================================================================== */
/* PUERTA 3 — RIQUEZA                                                          */
/* ========================================================================== */

interface Riqueza {
  n: number;
  exactos: number;
  dentroDel5: number;
  distanciaMedia: number;
  peor: { nivel: number; suya: number; dela: number } | null;
}

function riquezaDeEscalera(suya: Array<Receta | null>, dela: Array<Receta | null>): Riqueza {
  let n = 0;
  let exactos = 0;
  let dentro = 0;
  let suma = 0;
  let peor: Riqueza["peor"] = null;
  for (let k = 1; k <= 9; k++) {
    const s = suya[k - 1];
    const g = dela[k - 1];
    if (!s || !g || s.dosis <= 0) continue;
    n++;
    const d = Math.abs(g.dosis / s.dosis - 1);
    if (Math.abs(g.dosis - s.dosis) < 0.5) exactos++;
    if (d <= 0.05) dentro++;
    suma += d;
    if (!peor || d > Math.abs(peor.dela / peor.suya - 1)) peor = { nivel: k, suya: s.dosis, dela: g.dosis };
  }
  return { n, exactos, dentroDel5: dentro, distanciaMedia: n > 0 ? suma / n : NaN, peor };
}

/* ========================================================================== */
/* Los motores                                                                 */
/* ========================================================================== */

/** El de HOY: la regla por defecto de la zona sobre su N10. Semana 1, sin descarga. */
function motorDeHoy(semilla: unknown): Array<Receta | null> {
  const regla = defaultScalingRule("Z6", null, null, 10);
  return derivarConRegla(semilla, regla);
}

function derivarConRegla(semilla: unknown, regla: ProgressionRules): Array<Receta | null> {
  const out: Array<Receta | null> = [];
  for (let n = 1; n <= 10; n++) {
    try {
      const r = resolveWithRule(semilla as Json, n, 1, regla);
      out.push(recetaDeEstructura(r.structure, `motor N${n}`));
    } catch {
      out.push(null);
    }
  }
  return out;
}

/**
 * La escalera MEDIDA de sus propios peldaños de entrenamiento (.1–.5), en el
 * formato de `ProgressionRules` para poder pasarla por el MISMO motor.
 *
 * ⚠️ NO ES DOCTRINA. Es una medición, y el que decide si una familia escala así
 * es él. Está aquí sólo para enseñar cuánta de la distancia que separa al motor
 * de su patrón de oro es recuperable sin tocar el motor: sólo la tabla.
 */
function reglaMedida(celda: Celda, posicionesDeAjuste: readonly number[]): ProgressionRules {
  const acumulado: number[][] = Array.from({ length: 10 }, () => []);
  for (const k of posicionesDeAjuste) {
    const esc = escaleraDe(celda, k);
    const dosis = esc.map((p) => (p ? recetaDe(p.description).dosis : 0));
    const top = dosis[9]!;
    if (!(top > 0)) continue;
    dosis.forEach((d, i) => acumulado[i]!.push(d / top));
  }
  const by_level: Record<string, { base: number; increment: number }> = {};
  for (let n = 1; n <= 10; n++) {
    const xs = acumulado[n - 1]!;
    const media = xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 1;
    by_level[`N${n}`] = { base: Math.round(media * 10000) / 10000, increment: 0 };
  }
  return { weeks: 4, deload_week: 4, deload_pct: 0.6, dimension: "reps", mode: "relative", by_level };
}

/* ========================================================================== */

function main() {
  const celdas = cargarCorpus();
  const AJUSTE = [1, 2, 3, 4, 5];
  const JUICIO = [6, 7, 8, 9, 10];

  console.log("=".repeat(104));
  console.log("EL BANCO DE PRUEBAS DEL ESCALADO — dado SU N10, generar N1..N9 y compararlo con lo que él escribió");
  console.log("=".repeat(104));
  console.log(
    "\nHOLDOUT: la regla MEDIDA se ajusta con sus peldaños .1–.5 y se puntúa sobre los .6–.10.\n" +
      "Sin eso, la regla vería de ejemplo la misma escalera que se le pide reproducir.\n" +
      "El motor de HOY no se ajusta a nada: su tabla es fija, así que el holdout no le afecta.",
  );

  interface Fila {
    celda: string;
    motor: string;
    escaleras: number;
    violaciones: Map<string, number>;
    sinViolaciones: number;
    marcas: Marcas;
    riqueza: { n: number; exactos: number; dentro: number; suma: number };
  }
  const filas: Fila[] = [];

  for (const celda of celdas) {
    // EL VOCABULARIO SE SACA DE LA CELDA ENTERA, no de la mitad de ajuste.
    // Con la mitad, los tamaños que solo viven en los peldaños juzgados (`1’`,
    // `1’30` en D.A y M) salían «fuera de su vocabulario» 18 veces — y son
    // SUYOS, copiados tal cual de su N10. Es la misma trampa que ya documenta
    // `_liston-generador.ts`: «juzgar el vocabulario contra media celda sería
    // inventarse infracciones». El holdout es para la REGLA, no para el juicio.
    const voc = vocabularioDe(celda, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const medida = reglaMedida(celda, AJUSTE);
    const motores: Array<{ nombre: string; derivar: (semilla: unknown) => Array<Receta | null> }> = [
      { nombre: "HOY (defaultScalingRule)", derivar: motorDeHoy },
      { nombre: "MEDIDO (holdout .1–.5)", derivar: (s) => derivarConRegla(s, medida) },
    ];

    for (const motor of motores) {
      const fila: Fila = {
        celda: OBJETIVO_CORTO[celda.objetivo] ?? celda.objetivo,
        motor: motor.nombre,
        escaleras: 0,
        violaciones: new Map(),
        sinViolaciones: 0,
        marcas: { piezaFuera: 0, descansoMovido: 0, mecanicaDistinta: 0, mesetaFuera: 0 },
        riqueza: { n: 0, exactos: 0, dentro: 0, suma: 0 },
      };

      for (const k of JUICIO) {
        const esc = escaleraDe(celda, k);
        const suyas = esc.map((p) => (p ? recetaDe(p.description) : null));
        const semilla = esc[9]?.structure ?? null;
        if (!semilla) continue;
        const suyo = motor.derivar(semilla);
        fila.escaleras++;

        const v = violacionesDeEscalera(suyo);
        if (v.length === 0) fila.sinViolaciones++;
        for (const x of v) {
          const clave = x.split(":")[0]!;
          fila.violaciones.set(clave, (fila.violaciones.get(clave) ?? 0) + 1);
        }
        const m = marcasDeEscalera(suyas, suyo, voc);
        fila.marcas.piezaFuera += m.piezaFuera;
        fila.marcas.descansoMovido += m.descansoMovido;
        fila.marcas.mecanicaDistinta += m.mecanicaDistinta;
        fila.marcas.mesetaFuera += m.mesetaFuera;
        const r = riquezaDeEscalera(suyas, suyo);
        fila.riqueza.n += r.n;
        fila.riqueza.exactos += r.exactos;
        fila.riqueza.dentro += r.dentroDel5;
        fila.riqueza.suma += r.distanciaMedia * r.n;

        if (DETALLE) {
          console.log(`\n── ${fila.celda} · peldaño .${k} · ${motor.nombre}`);
          console.log(`   SU N10: ${esc[9]!.description}`);
          for (let n = 9; n >= 1; n--) {
            const s = suyas[n - 1];
            const g = suyo[n - 1];
            if (!s || !g) continue;
            const marca = Math.abs(g.dosis - s.dosis) < 0.5 ? "=" : Math.abs(g.dosis / s.dosis - 1) <= 0.05 ? "~" : "✗";
            console.log(
              `   N${String(n).padStart(2)} ${marca} él ${mmss(s.dosis).padStart(6)} · motor ${mmss(g.dosis).padStart(6)}` +
                `  (${((g.dosis / s.dosis - 1) * 100).toFixed(0)}%)   ${s.texto}`,
            );
          }
          for (const x of v) console.log(`        ✗ ${x}`);
        }
      }
      filas.push(fila);
    }
  }

  /* --------------------------------------------------------------- El cuadro */
  const nombres = filas.map((f) => `${f.celda} / ${f.motor}`);
  const ancho = Math.max(...nombres.map((n) => n.length)) + 1;
  console.log("\n" + "=".repeat(104));
  console.log("EL LISTÓN DEL ESCALADO — tres puertas");
  console.log("=".repeat(104));

  const linea = (etiqueta: string, f: (x: Fila) => string) =>
    console.log(`${etiqueta.padEnd(34)}` + filas.map((x) => f(x).padStart(12)).join(""));

  console.log(`${"".padEnd(34)}` + filas.map((_, i) => `   [${i + 1}]`.padStart(12)).join(""));
  filas.forEach((f, i) => console.log(`   [${i + 1}] ${f.celda} · ${f.motor}`));
  console.log("-".repeat(34 + 12 * filas.length));
  linea("escaleras juzgadas", (f) => String(f.escaleras));

  console.log("-- 1. INNEGOCIABLE (rechaza) " + "-".repeat(20));
  linea("escaleras SIN violaciones", (f) => `${f.sinViolaciones}/${f.escaleras}`);
  const tipos = [...new Set(filas.flatMap((f) => [...f.violaciones.keys()]))].sort();
  for (const t of tipos) linea(`  · ${t}`, (f) => String(f.violaciones.get(t) ?? 0));

  console.log("-- 2. DE SU FAMILIA (marca) " + "-".repeat(21));
  linea("pieza fuera de su vocabulario", (f) => String(f.marcas.piezaFuera));
  linea("descanso movido (él no lo mueve)", (f) => String(f.marcas.descansoMovido));
  linea("palanca distinta a la suya", (f) => String(f.marcas.mecanicaDistinta));
  linea("meseta en otro sitio", (f) => String(f.marcas.mesetaFuera));

  console.log("-- 3. RIQUEZA (la distancia a batir) " + "-".repeat(12));
  linea("niveles comparados", (f) => String(f.riqueza.n));
  linea("dosis EXACTA que la suya", (f) => `${f.riqueza.exactos} (${pct(f.riqueza.exactos, f.riqueza.n)})`);
  linea("dosis dentro del ±5%", (f) => `${f.riqueza.dentro} (${pct(f.riqueza.dentro, f.riqueza.n)})`);
  linea("distancia media a su dosis", (f) => `${((f.riqueza.suma / f.riqueza.n) * 100).toFixed(1)}%`);

  console.log("\n" + "=".repeat(104));
  console.log("CÓMO LEER ESTO");
  console.log("=".repeat(104));
  console.log(
    "· La puerta 1 vacía NO quiere decir que la escalera sea suya: quiere decir que no es imposible.\n" +
      "· La puerta 2 NO resta. Un motor que marque mucho puede estar generando variedad legítima; es\n" +
      "  el aviso de «mira esto», no un fallo.\n" +
      "· La puerta 3 es el número que hay que mover. «Dosis exacta» es el listón duro; «±5%» el blando.\n" +
      "· La fila MEDIDO no es una propuesta de doctrina: es el techo que se alcanza cambiando SOLO la\n" +
      "  tabla de la zona, sin tocar una línea del motor. La diferencia entre las dos filas es lo que\n" +
      "  hoy se está dejando encima de la mesa.",
  );
}

main();
