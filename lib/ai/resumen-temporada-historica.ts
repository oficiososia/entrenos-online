/**
 * EL RESUMEN DE UNA TEMPORADA PASADA — lo puro: el prompt, el esquema de la
 * salida y el saneador. La llamada y la base viven en
 * `lib/corpus/resumen-core.ts` (que llama la ruta
 * `app/api/corpus/resumen-temporada/route.ts` y el A/B
 * `scripts/eval/resumen-temporada-ab.ts`); la pantalla solo importa tipos.
 *
 * QUÉ ES (corpus histórico §10, importador §3.2): una llamada al modelo por
 * temporada que lee lo que el entrenador PLANIFICÓ para un atleta en
 * TrainingPeaks y devuelve la IDEA de la temporada —bloques, competiciones,
 * el calendario del club, progresiones—, que se guarda para que él se sitúe
 * antes de planificar y el copiloto no improvise. NO es `season-brief.ts`:
 * aquel traduce el relato del entrenador sobre un plan FUTURO.
 *
 * LAS DOS REGLAS QUE LO SEPARAN DE UNA MÁQUINA DE INVENTAR:
 *   1. PROCEDENCIA en cada afirmación: si dice «bloque de umbral de seis
 *      semanas», dice QUÉ semanas. El modelo cita lunes (`AAAA-MM-DD`) y
 *      referencias `sN` a las filas; el saneador comprueba cada cita contra la
 *      temporada y las filas REALES y descarta la afirmación que no se sostiene
 *      (sin cita, fecha fuera de la temporada, `sN` que no existe). Se guarda
 *      el `corpus_sesiones.id`, no la referencia.
 *   2. El VEREDICTO del entrenador va encima (`lib/corpus/veredicto.ts`).
 *
 * CONFIDENCIALIDAD (§3.6.1, decisión C): al modelo va UNA temporada de UN
 * atleta, solo las 6 columnas planificadas, y los nombres del roster que
 * aparezcan en títulos o descripciones salen como «[atleta]» ANTES de enviar.
 * La garantía no es una instrucción al modelo: es que el dato no le llega.
 *
 * LAS TRAMPAS YA PAGADAS, y cómo se esquivan aquí:
 *   - Un `.min(1)` en un campo opcional congeló una tool y costó 2,58 $
 *     (`tools-schema.test.ts`): ningún `min`, y lo ausentable es `.nullable()`
 *     (con `.optional()` OpenAI en modo estricto rechaza el esquema). El mínimo
 *     («al menos una cita») lo hace el saneador, que sabe decir por qué.
 *   - Una unión discriminada salió PEOR medida: el esquema es plano.
 *   - Dos llamadas devolvieron CERO caracteres y se comieron la mayor parte
 *     del gasto: tope de salida, sin reintento y una salida vacía tras sanear
 *     es un FALLO con su coste registrado (`RESUMEN_GUARDAS`).
 *
 * Puro: sin BD, sin red, sin reloj.
 */

import { z } from "zod";

import type { SesionDeCorpus } from "@/lib/corpus/sesiones";
import { textoDeLasReglas } from "@/lib/corpus/reglas-de-lectura";
import { palabrasDe, palabrasSignificativas } from "@/lib/importacion-tp/nombres";
import { formatDate, getISOWeekStart, parseDate, shiftIso } from "@/lib/periodization/utils";
import { computeCost, MODEL_KEY_FOR_TASK, type ModelKey } from "@/lib/ai/pricing";

/* -------------------------------------------------------------------------- */
/* Las guardas de la llamada                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Las guardas de dinero y tiempo de la llamada (`generateObjectGuarded`).
 *
 * - `maxOutputTokens` 16.000: la salida medida con procedencia es de ~3-6 mil
 *   tokens más el razonamiento (propuesta §5.9); el tope deja holgura y fija
 *   el peor caso en ≈0,16 $ de salida con gpt-5.
 * - `maxRetries` 0: un reintento es pagar dos veces la misma respuesta.
 * - `reasoningEffort` "low": las reglas de lectura van escritas en el prompt,
 *   y el razonamiento cuenta DENTRO del tope de salida (ver model-config.ts).
 * - `timeoutMs` 240 s: cabe en el `maxDuration = 300` de la ruta con margen
 *   para leer y escribir la base.
 */
export const RESUMEN_GUARDAS = {
  maxOutputTokens: 16_000,
  maxRetries: 0,
  reasoningEffort: "low",
  timeoutMs: 240_000,
} as const;

/** Una descripción más larga que esto se corta en el prompt (la base la guarda entera). */
export const TOPE_DESCRIPCION_EN_PROMPT = 1_000;

/* -------------------------------------------------------------------------- */
/* La estimación de coste (lo que enseña el botón antes de gastar)             */
/* -------------------------------------------------------------------------- */

/**
 * Tokens de entrada medidos (propuesta §5.9): 10-12 mil por temporada de
 * ~550 filas (≈20 por fila) + ~3 mil de instrucciones; las cabeceras de
 * semana, ~15 cada una. Salida probable: 3-6 mil con procedencia + el
 * razonamiento bajo → 6 mil. La máxima es el tope de salida.
 */
const TOKENS_INSTRUCCIONES = 3_000;
const TOKENS_POR_SESION = 20;
const TOKENS_POR_SEMANA = 15;
const TOKENS_SALIDA_PROBABLE = 6_000;

export interface EstimacionDeCoste {
  /** Lo esperable. */
  probableUsd: number;
  /** El peor caso: la entrada y el tope de salida enteros. */
  maximoUsd: number;
}

/** Lo que costará resumir una temporada de `sesiones` filas en `semanas` semanas. */
export function estimarCosteDeResumen(
  sesiones: number,
  semanas: number,
  modelo: ModelKey = MODEL_KEY_FOR_TASK.season_history_summary,
): EstimacionDeCoste {
  const entrada = TOKENS_INSTRUCCIONES + sesiones * TOKENS_POR_SESION + semanas * TOKENS_POR_SEMANA;
  return {
    probableUsd: computeCost(modelo, entrada, TOKENS_SALIDA_PROBABLE),
    maximoUsd: computeCost(modelo, entrada, RESUMEN_GUARDAS.maxOutputTokens),
  };
}

/* -------------------------------------------------------------------------- */
/* Fechas                                                                      */
/* -------------------------------------------------------------------------- */

const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function esFecha(s: string): boolean {
  if (!ES_FECHA.test(s)) return false;
  const d = parseDate(s);
  return formatDate(d) === s; // descarta 2025-02-30
}

/** El lunes de la semana de un día `AAAA-MM-DD`. */
export function lunesDeLaSemana(dia: string): string {
  return formatDate(getISOWeekStart(parseDate(dia)));
}

/** Los lunes de todas las semanas que tocan `[desde, hasta]`. */
export function lunesDeLaTemporada(desde: string, hasta: string): string[] {
  const out: string[] = [];
  for (let l = lunesDeLaSemana(desde); l <= hasta; l = shiftIso(l, 7)) out.push(l);
  return out;
}

/* -------------------------------------------------------------------------- */
/* Anonimizar: los nombres del roster → «[atleta]»                             */
/* -------------------------------------------------------------------------- */

export const MARCA_ATLETA = "[atleta]";

/** Una palabra de nombre más corta que esto no se busca: «al», «de»… romperían el texto. */
const LETRAS_MINIMAS_DE_NOMBRE = 3;

/**
 * Las palabras que identifican a los atletas del roster (nombres y apellidos,
 * sin tildes ni mayúsculas, sin partículas), con la MISMA normalización que el
 * emparejado del importador (`lib/importacion-tp/nombres.ts`).
 *
 * Privacidad antes que estilo: una palabra de nombre que también sea palabra
 * de entrenamiento («Mar», «Max») se borra igual. Prefiere un «[atleta]» de
 * más a un nombre que llegue al modelo.
 */
export function palabrasDelRoster(
  roster: ReadonlyArray<{ nombre: string | null; apellidos: string | null }>,
): Set<string> {
  const out = new Set<string>();
  for (const a of roster) {
    for (const p of palabrasSignificativas(`${a.nombre ?? ""} ${a.apellidos ?? ""}`)) {
      if (p.length >= LETRAS_MINIMAS_DE_NOMBRE) out.add(p);
    }
  }
  return out;
}

/** Cambia cada palabra del roster por «[atleta]» (y una racha de ellas por UNO). */
export function anonimizar(texto: string, palabras: ReadonlySet<string>): string {
  if (!texto || palabras.size === 0) return texto;
  const cambiado = texto.replace(/[\p{L}\p{M}\p{N}]+/gu, (palabra) =>
    palabras.has(palabrasDe(palabra).join("")) ? MARCA_ATLETA : palabra,
  );
  // «Ana María Pérez» → «[atleta] [atleta] [atleta]» → «[atleta]».
  return cambiado.replace(/\[atleta\](?:[\s\-.,]+\[atleta\])+/g, MARCA_ATLETA);
}

/* -------------------------------------------------------------------------- */
/* El prompt                                                                   */
/* -------------------------------------------------------------------------- */

/** Lo que entra al resumen: UNA temporada de UN perfil. */
export interface EntradaDelResumen {
  temporada: { desde: string; hasta: string };
  /** Ordenadas por día (`sesionesDeTemporada`). */
  sesiones: readonly SesionDeCorpus[];
  /** `palabrasDelRoster(...)` del entrenador. */
  palabrasDelRoster: ReadonlySet<string>;
}

/** La referencia con la que el modelo cita la fila `i` (0-based): `s1`, `s2`… */
export function refDeSesion(i: number): string {
  return `s${i + 1}`;
}

const DIAS = ["do", "lu", "ma", "mi", "ju", "vi", "sá"];

function diaDeLaSemana(dia: string): string {
  return DIAS[parseDate(dia).getUTCDay()]!;
}

function horas(h: number | null): string {
  if (h == null) return "—";
  const min = Math.round(h * 60);
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")} h`;
}

function distancia(m: number | null): string {
  if (m == null) return "—";
  return m < 10_000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

/** Una línea por fila: sin saltos (van como « | »), cortada y anonimizada. */
function textoDeDescripcion(descripcion: string, palabras: ReadonlySet<string>): string {
  const plano = descripcion.replace(/\s*\r?\n\s*/g, " | ").replace(/\s+/g, " ").trim();
  if (!plano) return "—";
  const corto =
    plano.length > TOPE_DESCRIPCION_EN_PROMPT ? `${plano.slice(0, TOPE_DESCRIPCION_EN_PROMPT)}…` : plano;
  return anonimizar(corto, palabras);
}

const SYSTEM_BASE = `Eres un entrenador de triatlón senior. Lees UNA temporada pasada de otro entrenador —lo que él PLANIFICÓ para un atleta en TrainingPeaks— y escribes la IDEA de la temporada: sus bloques, sus competiciones, el calendario del club de natación si lo hay y las progresiones que se ven. Lo leerán él, para situarse antes de planificar la siguiente, y un copiloto, como contexto.

CÓMO LEER (sus reglas, medidas sobre dos años de sus temporadas):
__REGLAS__

PROCEDENCIA (obligatoria):
- Cada afirmación lleva "citas": "semanas" (el LUNES AAAA-MM-DD de cada semana que la prueba, tal como sale en «Semana del lunes …») y "sesiones" (las referencias sN de las filas que la prueban). Al menos una de las dos con algo.
- Si dices «bloque de umbral de seis semanas», citas esas seis semanas. En un bloque o una progresión, cita solo semanas y filas DE su tramo.
- Una afirmación sin citas se descarta. Una cita a una fecha fuera de la temporada o a una sN que no existe descarta la afirmación entera.
- No inventes: lo que no ves en las filas no lo digas. Mejor pocas afirmaciones bien citadas que muchas sin prueba.

QUÉ DEVUELVES:
- idea: 2-3 frases de entrenador: de dónde venía el atleta, hacia qué iba y cómo se ordenó la temporada. Cita las semanas clave.
- bloques: los mesociclos, en orden: desde (lunes) y hasta (domingo), fase, foco en 8 palabras como mucho (disciplina y estímulo: «umbral de bici Z4», «base aeróbica»), y cierre (cómo acaba: descarga, competición, consolidación; null si no se ve). Cita sus semanas y las filas que lo definen.
- competiciones: las que tienen fila y las que deduces por la forma; "senales" dice qué te lo indica; "prueba" la distancia o el tipo si se ve, si no null.
- calendario_club: el tramo de la natación del club, o null si no se distingue.
- progresiones: las escaleras que ves: disciplina, zona (null si no la hay), los peldaños en SU notación separados por « → » («8x2' → 4x6' → 3x8' Z4»), desde, hasta, y la fila de cada peldaño.
- Todas las fechas en AAAA-MM-DD y dentro de la temporada. Español, frases cortas. «[atleta]» es un nombre borrado: no lo interpretes.`;

/** El prompt de UNA temporada: instrucciones (con las reglas) y las filas por semana. */
export function construirPromptDeTemporada(entrada: EntradaDelResumen): { system: string; prompt: string } {
  const { temporada, sesiones, palabrasDelRoster: palabras } = entrada;
  const porSemana = new Map<string, Array<{ s: SesionDeCorpus; i: number }>>();
  sesiones.forEach((s, i) => {
    const l = lunesDeLaSemana(s.workout_day);
    const lista = porSemana.get(l) ?? [];
    lista.push({ s, i });
    porSemana.set(l, lista);
  });

  const semanas = lunesDeLaTemporada(temporada.desde, temporada.hasta);
  const lineas: string[] = [
    `TEMPORADA ${temporada.desde} → ${temporada.hasta} · ${sesiones.length} sesiones planificadas en ${semanas.length} semanas`,
    "Cada fila: ref · fecha · día · tipo · «título» · duración planificada · distancia planificada · descripción («—» = no la trae).",
  ];
  for (const lunes of semanas) {
    const filas = porSemana.get(lunes) ?? [];
    lineas.push("");
    if (filas.length === 0) {
      lineas.push(`Semana del lunes ${lunes} · sin sesiones`);
      continue;
    }
    const totalH = filas.reduce((a, { s }) => a + (s.duracion_planificada_h ?? 0), 0);
    lineas.push(`Semana del lunes ${lunes} · ${filas.length} sesiones · ${horas(totalH)}`);
    for (const { s, i } of filas) {
      lineas.push(
        [
          refDeSesion(i),
          s.workout_day,
          diaDeLaSemana(s.workout_day),
          s.tipo || "—",
          `«${anonimizar(s.titulo.trim(), palabras) || "—"}»`,
          horas(s.duracion_planificada_h),
          distancia(s.distancia_planificada_m),
          textoDeDescripcion(s.descripcion, palabras),
        ].join(" · "),
      );
    }
  }

  return {
    system: SYSTEM_BASE.replace("__REGLAS__", textoDeLasReglas()),
    prompt: lineas.join("\n"),
  };
}

/* -------------------------------------------------------------------------- */
/* El esquema de la salida del modelo                                          */
/* -------------------------------------------------------------------------- */

export const FASES = ["base", "construccion", "especifico", "afinamiento", "transicion"] as const;
export const CIERRES = ["descarga", "competicion", "consolidacion"] as const;
export const SENALES = ["fila", "afinamiento", "vispera", "silencio"] as const;
export const DISCIPLINAS = ["natacion", "ciclismo", "carrera", "fuerza", "otra"] as const;

export type Fase = (typeof FASES)[number];
export type Cierre = (typeof CIERRES)[number];
export type Senal = (typeof SENALES)[number];
export type Disciplina = (typeof DISCIPLINAS)[number];

// SIN `.min(1)` y SIN `.optional()`: lo ausentable es `.nullable()`; los
// mínimos («al menos una cita», «foco no vacío») los aplica `sanearResumen`.
const citasLlm = z
  .object({
    semanas: z.array(z.string()).describe("Lunes AAAA-MM-DD de las semanas que lo prueban"),
    sesiones: z.array(z.string()).describe("Referencias sN de las filas que lo prueban"),
  })
  .describe("Procedencia: al menos una de las dos listas con algo");

export const resumenLlmSchema = z.object({
  idea: z.object({
    texto: z.string().describe("2-3 frases: de dónde venía, hacia dónde iba, cómo se ordenó"),
    citas: citasLlm,
  }),
  bloques: z.array(
    z.object({
      desde: z.string().describe("AAAA-MM-DD, el lunes de su primera semana"),
      hasta: z.string().describe("AAAA-MM-DD, el domingo de su última semana"),
      fase: z.enum(FASES).nullable(),
      foco: z.string().describe("8 palabras como mucho: disciplina y estímulo"),
      cierre: z.enum(CIERRES).nullable(),
      citas: citasLlm,
    }),
  ),
  competiciones: z.array(
    z.object({
      fecha: z.string().describe("AAAA-MM-DD"),
      prueba: z.string().nullable(),
      senales: z.array(z.enum(SENALES)),
      citas: citasLlm,
    }),
  ),
  calendario_club: z
    .object({
      desde: z.string(),
      hasta: z.string(),
      nota: z.string(),
      citas: citasLlm,
    })
    .nullable(),
  progresiones: z.array(
    z.object({
      disciplina: z.enum(DISCIPLINAS),
      zona: z.string().nullable(),
      peldanos: z.string().describe("Los peldaños en su notación, separados por « → »"),
      desde: z.string(),
      hasta: z.string(),
      citas: citasLlm,
    }),
  ),
});

export type ResumenLlm = z.infer<typeof resumenLlmSchema>;

/* -------------------------------------------------------------------------- */
/* Lo que se guarda en `corpus_temporadas.resumen`                             */
/* -------------------------------------------------------------------------- */

const citasGuardadas = z.object({
  /** Lunes `AAAA-MM-DD`. */
  semanas: z.array(z.string()),
  /** `corpus_sesiones.id`. */
  sesiones: z.array(z.string()),
});

export const resumenGuardadoSchema = z.object({
  version: z.literal(1),
  idea: z.object({ texto: z.string(), citas: citasGuardadas }).nullable(),
  bloques: z.array(
    z.object({
      desde: z.string(),
      hasta: z.string(),
      fase: z.enum(FASES).nullable(),
      foco: z.string(),
      cierre: z.enum(CIERRES).nullable(),
      citas: citasGuardadas,
    }),
  ),
  competiciones: z.array(
    z.object({
      fecha: z.string(),
      prueba: z.string().nullable(),
      senales: z.array(z.enum(SENALES)),
      citas: citasGuardadas,
    }),
  ),
  calendario_club: z
    .object({ desde: z.string(), hasta: z.string(), nota: z.string(), citas: citasGuardadas })
    .nullable(),
  progresiones: z.array(
    z.object({
      disciplina: z.enum(DISCIPLINAS),
      zona: z.string().nullable(),
      peldanos: z.string(),
      desde: z.string(),
      hasta: z.string(),
      citas: citasGuardadas,
    }),
  ),
  /** Cuántas afirmaciones tiró el saneador, y por qué. */
  descartes: z.object({
    sin_evidencia: z.number(),
    fuera_de_temporada: z.number(),
    sesion_desconocida: z.number(),
    incompleta: z.number(),
  }),
});

export type ResumenTemporada = z.infer<typeof resumenGuardadoSchema>;
export type Citas = z.infer<typeof citasGuardadas>;
export type MotivoDeDescarte = keyof ResumenTemporada["descartes"];

/** El `resumen` guardado, leído con su esquema; `null` si no lo es (o es de otra versión). */
export function leerResumenGuardado(json: unknown): ResumenTemporada | null {
  const r = resumenGuardadoSchema.safeParse(json);
  return r.success ? r.data : null;
}

/** Cuántas evidencias (semanas + filas) lleva una afirmación. */
export function numeroDeEvidencias(citas: Citas): number {
  return citas.semanas.length + citas.sesiones.length;
}

/** Cuántas afirmaciones citadas tiene un resumen. */
export function numeroDeAfirmaciones(r: ResumenTemporada): number {
  return (
    (r.idea ? 1 : 0) +
    r.bloques.length +
    r.competiciones.length +
    (r.calendario_club ? 1 : 0) +
    r.progresiones.length
  );
}

/* -------------------------------------------------------------------------- */
/* El saneador                                                                 */
/* -------------------------------------------------------------------------- */

const TOPES_DE_TEXTO = { idea: 600, foco: 120, prueba: 60, nota: 300, zona: 20, peldanos: 240 } as const;

function recortar(s: string | null | undefined, tope: number): string {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > tope ? `${t.slice(0, tope - 1)}…` : t;
}

/** Por qué una afirmación no pasa. */
class Descarte {
  constructor(readonly motivo: MotivoDeDescarte) {}
}

interface Rango {
  desde: string;
  hasta: string;
}

/** ¿Toca la semana del lunes `l` el rango? */
function semanaToca(l: string, r: Rango): boolean {
  return l <= r.hasta && shiftIso(l, 6) >= r.desde;
}

/**
 * Lee un rango de la afirmación. Vale una fecha de una semana que TOCA la
 * temporada (un bloque empieza en lunes aunque la temporada empiece en
 * martes); se guarda recortado a la temporada.
 */
function rangoDe(desde: string, hasta: string, temporada: Rango): Rango {
  const d = desde.trim();
  const h = hasta.trim();
  if (!esFecha(d) || !esFecha(h)) throw new Descarte("fuera_de_temporada");
  const [a, b] = d <= h ? [d, h] : [h, d];
  if (!semanaToca(lunesDeLaSemana(a), temporada) || !semanaToca(lunesDeLaSemana(b), temporada)) {
    throw new Descarte("fuera_de_temporada");
  }
  return {
    desde: a < temporada.desde ? temporada.desde : a,
    hasta: b > temporada.hasta ? temporada.hasta : b,
  };
}

interface Contexto {
  temporada: Rango;
  /** `s12` → la fila. */
  porRef: Map<string, { id: string; dia: string; orden: number }>;
}

/** «s12», «S12», «12» → «s12». */
function normalizarRef(ref: string): string | null {
  const m = /^\s*s?(\d+)\s*$/i.exec(ref);
  return m ? `s${Number(m[1])}` : null;
}

/**
 * Comprueba las citas de una afirmación. Una fecha fuera de la temporada o una
 * fila que no existe DESCARTAN la afirmación (es señal de que el modelo se lo
 * ha inventado). Una cita válida pero fuera del tramo de la propia afirmación
 * (`tramo`) solo se quita. Sin nada que citar, se descarta.
 */
function sanearCitas(c: ResumenLlm["idea"]["citas"], ctx: Contexto, tramo: Rango | null): Citas {
  const semanas = new Set<string>();
  for (const s of c.semanas ?? []) {
    const f = s.trim();
    if (!esFecha(f)) throw new Descarte("fuera_de_temporada");
    const l = lunesDeLaSemana(f);
    if (!semanaToca(l, ctx.temporada)) throw new Descarte("fuera_de_temporada");
    if (tramo && !semanaToca(l, tramo)) continue;
    semanas.add(l);
  }
  const filas = new Map<string, number>();
  for (const r of c.sesiones ?? []) {
    const ref = normalizarRef(r);
    const fila = ref ? ctx.porRef.get(ref) : undefined;
    if (!fila) throw new Descarte("sesion_desconocida");
    if (tramo && (fila.dia < tramo.desde || fila.dia > tramo.hasta)) continue;
    filas.set(fila.id, fila.orden);
  }
  if (semanas.size === 0 && filas.size === 0) throw new Descarte("sin_evidencia");
  return {
    semanas: [...semanas].sort(),
    sesiones: [...filas.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id),
  };
}

/**
 * Sanea la salida del modelo contra la temporada y sus filas REALES: cada
 * afirmación queda con citas que existen y caen dentro, o se descarta (y se
 * cuenta por qué). `vacio` = no queda ningún bloque: sin bloques no hay
 * resumen (el grano del corpus es el bloque, §4), y la ruta lo trata como un
 * fallo con su coste.
 */
export function sanearResumen(
  crudo: ResumenLlm,
  entrada: Pick<EntradaDelResumen, "temporada" | "sesiones">,
): { resumen: ResumenTemporada; vacio: boolean } {
  const ctx: Contexto = {
    temporada: entrada.temporada,
    porRef: new Map(entrada.sesiones.map((s, i) => [refDeSesion(i), { id: s.id, dia: s.workout_day, orden: i }])),
  };
  const descartes: ResumenTemporada["descartes"] = {
    sin_evidencia: 0,
    fuera_de_temporada: 0,
    sesion_desconocida: 0,
    incompleta: 0,
  };

  /** Una afirmación: o sale entera, o se cuenta su descarte. */
  function una<T>(construir: () => T): T | null {
    try {
      return construir();
    } catch (e) {
      if (e instanceof Descarte) {
        descartes[e.motivo] += 1;
        return null;
      }
      throw e;
    }
  }
  const presentes = <T,>(xs: Array<T | null>): T[] => xs.filter((x): x is T => x !== null);

  const idea = crudo.idea
    ? una(() => {
        const texto = recortar(crudo.idea.texto, TOPES_DE_TEXTO.idea);
        if (!texto) throw new Descarte("incompleta");
        return { texto, citas: sanearCitas(crudo.idea.citas, ctx, null) };
      })
    : null;

  const bloques = presentes(
    (crudo.bloques ?? []).map((b) =>
      una(() => {
        const foco = recortar(b.foco, TOPES_DE_TEXTO.foco);
        if (!foco) throw new Descarte("incompleta");
        const tramo = rangoDe(b.desde, b.hasta, ctx.temporada);
        return { ...tramo, fase: b.fase ?? null, foco, cierre: b.cierre ?? null, citas: sanearCitas(b.citas, ctx, tramo) };
      }),
    ),
  ).sort((a, b) => a.desde.localeCompare(b.desde));

  const competiciones = presentes(
    (crudo.competiciones ?? []).map((c) =>
      una(() => {
        const { desde: fecha } = rangoDe(c.fecha, c.fecha, ctx.temporada);
        return {
          fecha,
          prueba: recortar(c.prueba, TOPES_DE_TEXTO.prueba) || null,
          senales: [...new Set(c.senales ?? [])],
          citas: sanearCitas(c.citas, ctx, null),
        };
      }),
    ),
  ).sort((a, b) => a.fecha.localeCompare(b.fecha));

  const calendario_club = crudo.calendario_club
    ? una(() => {
        const club = crudo.calendario_club!;
        const tramo = rangoDe(club.desde, club.hasta, ctx.temporada);
        return { ...tramo, nota: recortar(club.nota, TOPES_DE_TEXTO.nota), citas: sanearCitas(club.citas, ctx, tramo) };
      })
    : null;

  const progresiones = presentes(
    (crudo.progresiones ?? []).map((p) =>
      una(() => {
        const peldanos = recortar(p.peldanos, TOPES_DE_TEXTO.peldanos);
        if (!peldanos) throw new Descarte("incompleta");
        const tramo = rangoDe(p.desde, p.hasta, ctx.temporada);
        return {
          disciplina: p.disciplina,
          zona: recortar(p.zona, TOPES_DE_TEXTO.zona) || null,
          peldanos,
          ...tramo,
          citas: sanearCitas(p.citas, ctx, tramo),
        };
      }),
    ),
  ).sort((a, b) => a.desde.localeCompare(b.desde));

  const resumen: ResumenTemporada = {
    version: 1,
    idea,
    bloques,
    competiciones,
    calendario_club,
    progresiones,
    descartes,
  };
  return { resumen, vacio: bloques.length === 0 };
}
