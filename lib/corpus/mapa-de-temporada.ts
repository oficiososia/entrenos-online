/**
 * EL MAPA DE LA TEMPORADA, LEÍDO DE SUS SESIONES — qué sesiones planificadas
 * «se parecen» y, de ahí, los bloques, la mini semana de cada bloque, lo común
 * del grupo, el atleta que se separa (posible lesión o restricción) y las
 * carreras probables. PURO: sin BD, sin reloj, sin modelo.
 *
 * Lo pidió el entrenador el 22-oct-2026 («que entiendas de todas sus sesiones
 * cuando se parecen para poder sacar ya el mapa de la temporada»). Diseño,
 * medición y SUS decisiones (D1-D10, 22-oct):
 * `docs/specs/mapa-de-temporada/propuesta.md`. Lo llama
 * `mapa-de-temporada-queries.ts` (F2). F3 (que el borrador del mapa y la mini
 * semana lo reciban como propuesta) aún no existe: ver §3.7 de la propuesta.
 *
 * ── EL MÉTODO (progresiones.md §1, con el umbral por percentil) ─────────────
 *   1. ESQUELETO del texto: números → `#`, sin acentos, comillas ASCII. Nunca
 *      el título (su notación cambia entre años, regla de lectura), salvo en
 *      fuerza, donde el título ES la dosis.
 *   2. Nivel 1, LA MISMA SESIÓN (D1): mismo esqueleto. Se colapsa antes de
 *      medir: medido el 22-oct, 194 sesiones son 37 esqueletos, y sin colapsar
 *      cualquier percentil sale 1,00.
 *   3. Nivel 2, LA FAMILIA: `0,45·J(tokens) + 0,55·J(bigramas)` ≥ el P99 (D2)
 *      de los pares entre esqueletos DISTINTOS de la referencia (su corpus
 *      entero, no la ventana), por disciplina; enlace medio.
 *   4. Sin texto en bici o carrera (D3): rodaje por duración
 *      (`rodajeDeSesionSinTexto`, la regla del 22-oct), una familia propia.
 *      Un nado sin más texto que `0W`/`open water`/`variiaados` (24-oct) se
 *      mide igual, por su duración (`nadoLibreDeSuDuracion`).
 *   5. TIPO de sesión: el ÚNICO deductor del repo, `deducirTipoDeSesion`
 *      (lib/athletes/lesiones/tipo-de-sesion.ts); la zona es la más alta
 *      escrita y «la familia dice técnica» cuando lleva ≥ N marcas de técnica.
 *   6. FIRMA de la semana (día × deporte × tipo) y FRONTERAS: silencio, carrera
 *      probable o semana distinta que persiste. Toda frontera dice qué la puso.
 *   7. MINI SEMANA del bloque: por (día, deporte), la familia presente en al
 *      menos la mitad de sus semanas (D9); lo demás, «fuera de la semana tipo».
 *   8. GRUPO: el núcleo de la semana (los que se parecen entre sí), lo común y
 *      lo que cada uno no tiene. Quien recorta un deporte frente al núcleo es
 *      una POSIBLE RESTRICCIÓN a confirmar (D8: «Iván tiene una lesión»), que
 *      se casa con sus lesiones si las hay — nunca una excepción permanente.
 *
 * ── INNEGOCIABLE ─────────────────────────────────────────────────────────────
 * Nunca lo ejecutado (solo entran filas de `corpus_sesiones`); toda cifra lleva
 * los ids de las sesiones que la prueban; nada de aquí se escribe solo.
 * Lo calibrable vive en `PARAMETROS_MAPA_DE_TEMPORADA`.
 */

import { nadoLibreDeSuDuracion, rodajeDeSesionSinTexto } from "@/lib/workouts/sesion-sin-texto";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { summarizeWorkload } from "@/lib/workouts/progression";
import { deducirTipoDeSesion } from "@/lib/athletes/lesiones/tipo-de-sesion";
import { DISCIPLINAS_DE_LA_MINI_SEMANA, type TipoDeSesion } from "@/lib/periodization/mini-semana";
import { lunesDe } from "@/lib/periodization/mapa-temporada/temporada";
import { shiftIso } from "@/lib/periodization/utils";
import { deporteDeTp } from "@/lib/importacion-tp/deporte";
import { esDeporteDeFuerza, sportToDiscipline } from "@/lib/actividades/discipline";
import { VALID_ZONE_CODES, type ZoneCode } from "@/lib/library/types";
import { isValidStructure, type WorkoutStructure } from "@/lib/workouts/structure";
import { sessionZoneSplit } from "@/lib/workouts/session-zone-split";
import { segundosPorZona } from "@/lib/periodization/totales-por-disciplina";
import { ZONA_MINIMA_DE_CALIDAD } from "@/lib/periodization/mapa-temporada/casilla-deducida";
import type { LoPuestoPorZona } from "@/lib/periodization/carga-del-plan";

/* ========================================================================== */
/* Parámetros (a calibrar con él; los aprobados llevan su decisión)            */
/* ========================================================================== */

export const PARAMETROS_MAPA_DE_TEMPORADA = {
  /** D2 (22-oct): el umbral de familia es este percentil de su corpus, por disciplina. */
  percentilDeFamilia: 99,
  pesoTokens: 0.45,
  pesoBigramas: 0.55,
  /** D10 (22-oct): «mismo volumen» = ±5 %. */
  mismoVolumen: 0.05,
  /** Un trozo «más largo» = su dosis media sube más de esto. */
  trozoMasLargo: 0.1,
  /** Marcas de técnica (PN, PA, AL, TUBO, recobro…) para que la familia «diga técnica». */
  marcasDeTecnica: 4,
  /** Días sin nada planificado que cortan un bloque. */
  silencioMinimoDias: 4,
  /** Parecido de firma con la semana anterior por debajo del cual la semana es «distinta». */
  semanaDistinta: 0.4,
  /** D9 (22-oct): presente en al menos esta fracción de las semanas del bloque. */
  mayoriaDeLaMiniSemana: 0.5,
  /** Parecido (día × familia) mínimo entre dos atletas para estar en el mismo núcleo. */
  parecidoDeGrupo: 0.5,
  /** Un deporte con estas horas menos que el núcleo es un recorte. */
  recorteMinimo: 0.25,
  /** Carrera probable: días sin nada tras la víspera. */
  huecoDeCarrera: 2,
  /** Afinamiento: la semana tiene como mucho esta fracción de la media de las dos anteriores. */
  afinamiento: 0.85,
  /** Víspera: la última sesión dura como mucho esta fracción de la mediana de su deporte. */
  vispera: 0.5,
} as const;

export type ParametrosMapaDeTemporada = { -readonly [K in keyof typeof PARAMETROS_MAPA_DE_TEMPORADA]: number };

/* ========================================================================== */
/* Tipos                                                                       */
/* ========================================================================== */

/** Una fila planificada, ya con el atleta (clave opaca: su id, nunca su nombre). */
export interface SesionParaElMapa {
  id: string;
  atleta: string;
  workout_day: string;
  /** WorkoutType de TrainingPeaks, tal cual. */
  tipo: string;
  titulo: string;
  descripcion: string;
  duracion_planificada_h: number | null;
  distancia_planificada_m: number | null;
}

export type DisciplinaDelMapa = (typeof DISCIPLINAS_DE_LA_MINI_SEMANA)[number];

export interface SesionLeida {
  id: string;
  atleta: string;
  dia: string;
  lunes: string;
  /** 1 = lunes … 7 = domingo. */
  diaDeLaSemana: number;
  disciplina: DisciplinaDelMapa;
  esqueleto: string;
  sinTexto: boolean;
  duracionS: number | null;
  /** Metros en natación; segundos en el resto. */
  volumen: number | null;
  /**
   * La zona POR TIEMPO: la de calidad (≥ Z3) con más segundos, o la de más
   * segundos si no hay calidad. Un `30"Z7` dentro de 6′ de Z5/Z6 no la pone.
   */
  zona: ZoneCode | null;
  /** La más alta ESCRITA: decide «series» y la palanca `zona_sube`. */
  zonaMasAlta: ZoneCode | null;
  /** Sus segundos repartidos por zona (la cuenta única, `segundosPorZona`). */
  segundosPorZona: Array<{ zona: ZoneCode; segundos: number }>;
  /** Repeticiones del lector (`summarizeWorkload`); null si no lo lee. */
  reps: number | null;
  tipo: TipoDeSesion;
  familia: string;
}

export type Palanca =
  | "identica"
  | "consolidacion"
  | "zona_sube"
  | "zona_baja"
  | "trozos_mas_largos"
  | "volumen_sube"
  | "volumen_baja"
  | "dosis";

export interface PasoDeLaCadena {
  sesion: string;
  dia: string;
  volumen: number | null;
  reps: number | null;
  /** Por tiempo (ver `SesionLeida.zona`). */
  zona: ZoneCode | null;
  zonaMasAlta: ZoneCode | null;
  /** Respecto al paso anterior del MISMO atleta; null en el primero. */
  palanca: Palanca | null;
  /** (volumen − anterior) / anterior; null en el primero o sin volumen. */
  cambioDeVolumen: number | null;
}

export interface Familia {
  id: string;
  disciplina: DisciplinaDelMapa;
  /** El esqueleto de su primera sesión. */
  esqueleto: string;
  esqueletos: number;
  sinTexto: boolean;
  sesiones: string[];
  atletas: string[];
  diasDeLaSemana: number[];
  tipos: TipoDeSesion[];
  cadenas: Array<{ atleta: string; pasos: PasoDeLaCadena[] }>;
  /** El parecido más alto con la referencia ANTERIOR a la ventana, y con qué sesión. */
  precedente: { parecido: number; sesion: string; vuelve: boolean } | null;
}

export interface Umbral {
  disciplina: DisciplinaDelMapa;
  percentil: number;
  valor: number;
  /** Esqueletos distintos (con texto) de la referencia de los que sale. */
  esqueletosDeReferencia: number;
  /** `ventana` si la referencia tenía menos de 3 esqueletos y se usó la ventana. */
  fuente: "referencia" | "ventana";
}

export interface SemanaDelAtleta {
  atleta: string;
  lunes: string;
  sesiones: string[];
  dias: number;
  /** Segundos planificados por disciplina. */
  segundos: Record<DisciplinaDelMapa, number>;
  metrosDeNado: number;
  /** «día|disciplina|tipo», ordenada. */
  firma: string[];
  /** Jaccard de la firma con la semana anterior CON sesiones; null en la primera. */
  parecidoConLaAnterior: number | null;
}

export type MotivoDeFrontera = "inicio_de_la_lectura" | "silencio" | "carrera_probable" | "semana_distinta";

export interface BloqueLeido {
  atleta: string;
  /** Lunes. */
  desde: string;
  /** Domingo. */
  hasta: string;
  semanas: string[];
  /** Qué abrió el bloque. */
  motivo: MotivoDeFrontera;
  /** Señales que acompañan a la frontera de entrada (regla de lectura). */
  senales: Array<"consolidacion_previa" | "fuerza_cambia">;
  miniSemana: SesionTipoLeida[];
  /** Sesiones del bloque que no son de su semana tipo. */
  fueraDeLaSemanaTipo: string[];
}

/** Una sesión tipo PROPUESTA: la forma de `SesionTipo` (mini-semana.ts) sin id, carácter ni nota, más su procedencia. */
export interface SesionTipoLeida {
  dia: number;
  orden: number;
  disciplina: DisciplinaDelMapa;
  tipo: TipoDeSesion;
  zonas: ZoneCode[];
  /** La de su primera semana en el bloque. */
  duracionS: number | null;
  familia: string;
  semanas: string[];
  sesiones: string[];
}

export interface SemanaDelGrupo {
  lunes: string;
  /** Los atletas que se parecen entre sí esa semana (≥ 2), o vacío. */
  nucleo: string[];
  /** Con sesiones esa semana y fuera del núcleo. */
  fuera: string[];
  /** «día|familia» que tienen TODOS los del núcleo. */
  comun: string[];
  separaciones: Array<{ atleta: string; falta: string[]; extra: string[] }>;
}

export interface PosibleRestriccion {
  atleta: string;
  disciplina: DisciplinaDelMapa;
  semanas: Array<{
    lunes: string;
    segundosDelAtleta: number;
    segundosDelNucleo: number;
    /** Series que el resto del núcleo tiene ese día y él no. */
    seriesQueFaltan: string[];
  }>;
  sesiones: string[];
  /** La lesión suya que lo cubre, si hay (F2 las pasa); si no, «a confirmar». */
  explicadaPor: string | null;
}

export interface CarreraProbable {
  atleta: string;
  /** El primer día tras la víspera. */
  fecha: string;
  senales: Array<"afinamiento" | "vispera" | "silencio">;
  /** La víspera y las sesiones de la semana de afinamiento. */
  sesiones: string[];
}

export interface LesionParaElMapa {
  atleta: string;
  id: string;
  desde: string | null;
  hasta: string | null;
}

export interface EntradaDelMapa {
  /** Las de la ventana que se lee. */
  sesiones: readonly SesionParaElMapa[];
  /** Su corpus entero (para el percentil y los precedentes); si falta, la ventana. */
  referencia?: readonly SesionParaElMapa[];
  lesiones?: readonly LesionParaElMapa[];
  parametros?: Partial<ParametrosMapaDeTemporada>;
}

export interface LecturaDeTemporada {
  umbrales: Umbral[];
  sesiones: SesionLeida[];
  familias: Familia[];
  semanas: SemanaDelAtleta[];
  bloques: BloqueLeido[];
  grupo: SemanaDelGrupo[];
  posiblesRestricciones: PosibleRestriccion[];
  carrerasProbables: CarreraProbable[];
  /** Filas que no son de nado, bici, carrera ni fuerza (Brick, Custom, Day Off…). */
  sinDisciplina: string[];
}

/* ========================================================================== */
/* El esqueleto y el parecido                                                  */
/* ========================================================================== */

export function normalizar(t: string): string {
  return t
    .replace(/[’‘´`]/g, "'")
    .replace(/[”“″]/g, '"')
    .replace(/×/g, "x")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function esqueletoDe(texto: string): string {
  return normalizar(texto).replace(/\d+([.,]\d+)?/g, "#").replace(/-{3,}/g, "---");
}

function tokensDe(esq: string): string[] {
  return esq.match(/pz#|z#|#|[a-zñ]+|---|['"/()x+\-=:]/g) ?? [];
}

interface Huella {
  tokens: Set<string>;
  bigramas: Set<string>;
}

function huellaDe(esq: string): Huella {
  const t = tokensDe(esq);
  const bigramas = new Set<string>();
  for (let i = 0; i + 1 < t.length; i++) bigramas.add(`${t[i]} ${t[i + 1]}`);
  return { tokens: new Set(t), bigramas };
}

function jaccard<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let comun = 0;
  for (const x of a) if (b.has(x)) comun++;
  return comun / (a.size + b.size - comun);
}

/** El parecido de dos esqueletos (0-1). */
export function parecido(a: string, b: string, p: Pick<ParametrosMapaDeTemporada, "pesoTokens" | "pesoBigramas"> = PARAMETROS_MAPA_DE_TEMPORADA): number {
  const ha = huellaDe(a);
  const hb = huellaDe(b);
  return p.pesoTokens * jaccard(ha.tokens, hb.tokens) + p.pesoBigramas * jaccard(ha.bigramas, hb.bigramas);
}

/** Percentil con interpolación lineal; NaN sin datos. */
export function percentil(xs: readonly number[], p: number): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const i = (p / 100) * (s.length - 1);
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo]! + (s[hi]! - s[lo]!) * (i - lo);
}

/* ========================================================================== */
/* Una sesión, leída                                                           */
/* ========================================================================== */

/** La disciplina de la mini semana de un WorkoutType de TP, por la cadena de siempre (deporte.ts → discipline.ts). */
export function disciplinaDeTp(tipo: string): DisciplinaDelMapa | null {
  const deporte = deporteDeTp(tipo);
  if (deporte == null) return null;
  if (esDeporteDeFuerza(deporte)) return "gimnasio";
  return sportToDiscipline(deporte) as DisciplinaDelMapa | null;
}

/** Sus marcas de técnica (vocabulario-natacion.ts las traduce); pegadas a un número cuentan igual («4ESP», «25PN»). */
const MARCAS_DE_TECNICA = /(?<![a-z])(pn|ps|pies|punos|recobros?|est|esp|bz|tca|desc|sub|ond|rem|mat|n1bzo|al|tubo|lat|resp|tecnica|cl)(?![a-z])/g;

/** La zona más alta escrita (`Z5`, `PZ6`); null si no escribe ninguna. */
export function zonaMasAlta(texto: string): ZoneCode | null {
  let max = 0;
  for (const m of normalizar(texto).matchAll(/([a-z]?)z(\d)/g)) {
    if (m[1] !== "" && m[1] !== "p") continue;
    const z = Number(m[2]);
    if (z >= 1 && z <= 8 && z > max) max = z;
  }
  return max > 0 ? (`Z${max}` as ZoneCode) : null;
}

function zonaNum(z: ZoneCode | null): number {
  return z ? Number(z.slice(1)) : 0;
}

function esZoneCode(z: string): z is ZoneCode {
  return (VALID_ZONE_CODES as readonly string[]).includes(z);
}

/**
 * La zona TITULAR de una estructura: la de más dosis. Es la que hereda la dosis
 * sin zona escrita (`4x40" PROG`) en `segundosPorZona`; si heredase la más alta
 * escrita, 160″ de progresivos irían a Z7.
 */
function zonaTitular(estructura: WorkoutStructure | null): string | null {
  if (!estructura || !isValidStructure(estructura)) return null;
  let mejor: [string, number] | null = null;
  for (const [z, dosis] of sessionZoneSplit(estructura).byZone) if (!mejor || dosis > mejor[1]) mejor = [z, dosis];
  return mejor?.[0] ?? null;
}

/**
 * La zona de una sesión POR TIEMPO: la de calidad (≥ `ZONA_MINIMA_DE_CALIDAD`)
 * con más segundos; sin calidad, la de más segundos. Empate → la más baja.
 */
export function zonaPorTiempo(porZona: ReadonlyArray<{ zona: ZoneCode; segundos: number }>): ZoneCode | null {
  const calidad = porZona.filter((x) => zonaNum(x.zona) >= ZONA_MINIMA_DE_CALIDAD);
  const lista = calidad.length ? calidad : porZona;
  let mejor: { zona: ZoneCode; segundos: number } | null = null;
  for (const x of lista) if (!mejor || x.segundos > mejor.segundos + 1e-9) mejor = x;
  return mejor?.zona ?? null;
}

interface SesionEnCurso extends Omit<SesionLeida, "tipo" | "familia"> {
  titulo: string;
  texto: string;
  tecnica: boolean;
}

function prepararSesion(s: SesionParaElMapa, disciplina: DisciplinaDelMapa, p: ParametrosMapaDeTemporada): SesionEnCurso {
  const texto = (s.descripcion ?? "").trim();
  const sinTexto = texto === "";
  const base = disciplina === "gimnasio" ? `${s.titulo ?? ""} ${texto}` : sinTexto ? `<sin texto ${disciplina}>` : texto;
  const duracionS = s.duracion_planificada_h != null && s.duracion_planificada_h > 0 ? Math.round(s.duracion_planificada_h * 3600) : null;
  let masAlta = disciplina === "gimnasio" ? null : zonaMasAlta(texto);
  let reps: number | null = null;
  let estructura: WorkoutStructure | null = null;
  if (!sinTexto && disciplina !== "gimnasio") {
    const r = parseWorkoutDescription(texto, disciplina as DisciplineCode);
    if (r.structure && r.status !== "unparsed") {
      estructura = r.structure;
      reps = summarizeWorkload(r.structure).total_reps;
    } else {
      const libre = nadoLibreDeSuDuracion({ discipline: disciplina as DisciplineCode, descripcion: texto, duracionPlanificadaH: s.duracion_planificada_h });
      if (libre) {
        estructura = libre.structure;
        if (libre.structure.steps[0]?.target?.zone === "Z1") masAlta = "Z1";
      }
    }
  } else if (sinTexto && (disciplina === "ciclismo" || disciplina === "carrera")) {
    const rodaje = rodajeDeSesionSinTexto({ discipline: disciplina, descripcion: texto, duracionPlanificadaH: s.duracion_planificada_h });
    if (rodaje) {
      masAlta = "Z1";
      estructura = rodaje.structure;
    }
  }
  const porZona =
    disciplina === "gimnasio"
      ? []
      : segundosPorZona({ segundos: duracionS, estructura, zona: zonaTitular(estructura) ?? masAlta })
          .filter((x): x is { zona: ZoneCode; segundos: number } => x.zona != null && esZoneCode(x.zona) && x.segundos > 0)
          .sort((a, b) => a.zona.localeCompare(b.zona));
  const marcas = disciplina === "natacion" ? (normalizar(texto).match(MARCAS_DE_TECNICA) ?? []).length : 0;
  return {
    id: s.id,
    atleta: s.atleta,
    dia: s.workout_day,
    lunes: lunesDe(s.workout_day),
    diaDeLaSemana: ((new Date(`${s.workout_day}T00:00:00Z`).getUTCDay() + 6) % 7) + 1,
    disciplina,
    esqueleto: esqueletoDe(base),
    sinTexto,
    duracionS,
    volumen: disciplina === "natacion" ? (s.distancia_planificada_m ?? null) : duracionS,
    zona: zonaPorTiempo(porZona) ?? masAlta,
    zonaMasAlta: masAlta,
    segundosPorZona: porZona,
    reps,
    titulo: s.titulo ?? "",
    texto,
    tecnica: marcas >= p.marcasDeTecnica,
  };
}

/* ========================================================================== */
/* Familias                                                                    */
/* ========================================================================== */

/** Enlace medio aglomerativo: grupos de índices cuyo parecido medio ≥ umbral. */
function agrupar(esqueletos: readonly string[], umbral: number, p: ParametrosMapaDeTemporada): number[][] {
  const m = esqueletos.map((a) => esqueletos.map((b) => parecido(a, b, p)));
  const grupos: number[][] = esqueletos.map((_, i) => [i]);
  for (;;) {
    let mejor = -1;
    let bi = -1;
    let bj = -1;
    for (let i = 0; i < grupos.length; i++) {
      for (let j = i + 1; j < grupos.length; j++) {
        let suma = 0;
        for (const a of grupos[i]!) for (const b of grupos[j]!) suma += m[a]![b]!;
        const medio = suma / (grupos[i]!.length * grupos[j]!.length);
        if (medio > mejor) {
          mejor = medio;
          bi = i;
          bj = j;
        }
      }
    }
    if (bi < 0 || mejor < umbral) return grupos;
    grupos[bi] = [...grupos[bi]!, ...grupos[bj]!];
    grupos.splice(bj, 1);
  }
}

function umbralDe(
  disciplina: DisciplinaDelMapa,
  referencia: readonly SesionEnCurso[],
  ventana: readonly string[],
  p: ParametrosMapaDeTemporada,
): Umbral {
  const deRef = [...new Set(referencia.filter((s) => s.disciplina === disciplina && !s.sinTexto).map((s) => s.esqueleto))];
  const fuente = deRef.length >= 3 ? "referencia" : "ventana";
  const lista = fuente === "referencia" ? deRef : ventana;
  const pares: number[] = [];
  for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) pares.push(parecido(lista[i]!, lista[j]!, p));
  const v = percentil(pares, p.percentilDeFamilia);
  // Sin pares (0 o 1 esqueleto): solo es familia lo idéntico.
  return { disciplina, percentil: p.percentilDeFamilia, valor: Number.isFinite(v) ? v : 1, esqueletosDeReferencia: deRef.length, fuente };
}

function palancaEntre(a: SesionEnCurso, b: SesionEnCurso, p: ParametrosMapaDeTemporada): { palanca: Palanca; cambio: number | null } {
  const cambio = a.volumen != null && b.volumen != null && a.volumen > 0 ? (b.volumen - a.volumen) / a.volumen : null;
  const mismoTexto = a.sinTexto && b.sinTexto ? true : normalizar(a.texto) === normalizar(b.texto) && (a.disciplina !== "gimnasio" || a.titulo === b.titulo);
  if (mismoTexto && (cambio == null || Math.abs(cambio) <= p.mismoVolumen)) return { palanca: "identica", cambio };
  const mismoVolumen = cambio != null && Math.abs(cambio) <= p.mismoVolumen;
  if (mismoVolumen && a.reps != null && b.reps != null && b.reps < a.reps) return { palanca: "consolidacion", cambio };
  const za = zonaNum(a.zonaMasAlta);
  const zb = zonaNum(b.zonaMasAlta);
  if (!a.sinTexto && !b.sinTexto && za !== zb && za > 0 && zb > 0) return { palanca: zb > za ? "zona_sube" : "zona_baja", cambio };
  // Menos trozos y más largos SIN subir volumen (si sube, la palanca es el volumen).
  if (cambio != null && cambio <= p.mismoVolumen && a.reps != null && b.reps != null && b.reps < a.reps && a.volumen != null && b.volumen != null && a.reps > 0 && b.reps > 0) {
    const dosisA = a.volumen / a.reps;
    const dosisB = b.volumen / b.reps;
    if (dosisB > dosisA * (1 + p.trozoMasLargo)) return { palanca: "trozos_mas_largos", cambio };
  }
  if (cambio != null && cambio > p.mismoVolumen) return { palanca: "volumen_sube", cambio };
  if (cambio != null && cambio < -p.mismoVolumen) return { palanca: "volumen_baja", cambio };
  return { palanca: "dosis", cambio };
}

/* ========================================================================== */
/* La lectura                                                                  */
/* ========================================================================== */

const DOMINGO = (lunes: string) => shiftIso(lunes, 6);
const diasEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const ORDEN_DISCIPLINA = (d: DisciplinaDelMapa) => DISCIPLINAS_DE_LA_MINI_SEMANA.indexOf(d);

function ordenar<T extends { workout_day: string; atleta: string; id: string }>(xs: readonly T[]): T[] {
  return [...xs].sort((a, b) => a.workout_day.localeCompare(b.workout_day) || a.atleta.localeCompare(b.atleta) || a.id.localeCompare(b.id));
}

function mediana(xs: readonly number[]): number {
  return xs.length ? percentil(xs, 50) : 0;
}

export function leerMapaDeTemporada(entrada: EntradaDelMapa): LecturaDeTemporada {
  const p: ParametrosMapaDeTemporada = { ...PARAMETROS_MAPA_DE_TEMPORADA, ...(entrada.parametros ?? {}) };
  const sinDisciplina: string[] = [];
  const preparar = (xs: readonly SesionParaElMapa[], apuntar: boolean) =>
    ordenar(xs).flatMap((s) => {
      const d = disciplinaDeTp(s.tipo);
      if (!d) {
        if (apuntar) sinDisciplina.push(s.id);
        return [];
      }
      return [prepararSesion(s, d, p)];
    });
  const enCurso = preparar(entrada.sesiones, true);
  const referencia = entrada.referencia ? preparar(entrada.referencia, false) : enCurso;
  const desde = enCurso[0]?.dia ?? null;

  // ── Familias, por disciplina ──────────────────────────────────────────────
  const umbrales: Umbral[] = [];
  const familiaDe = new Map<string, string>();
  const familias: Familia[] = [];
  for (const disciplina of DISCIPLINAS_DE_LA_MINI_SEMANA) {
    const deEsta = enCurso.filter((s) => s.disciplina === disciplina);
    if (deEsta.length === 0) continue;
    const conTexto = [...new Set(deEsta.filter((s) => !s.sinTexto).map((s) => s.esqueleto))];
    const umbral = umbralDe(disciplina, referencia, conTexto, p);
    umbrales.push(umbral);
    const grupos = agrupar(conTexto, umbral.valor, p).map((g) => g.map((i) => conTexto[i]!));
    const sinTexto = [...new Set(deEsta.filter((s) => s.sinTexto).map((s) => s.esqueleto))];
    if (sinTexto.length) grupos.push(sinTexto);
    // Orden estable: por la primera sesión de cada familia.
    const primera = (g: string[]) => deEsta.findIndex((s) => g.includes(s.esqueleto));
    grupos.sort((a, b) => primera(a) - primera(b));
    grupos.forEach((g, i) => {
      const id = `${disciplina}-${i + 1}`;
      for (const e of g) familiaDe.set(`${disciplina}|${e}`, id);
    });
  }

  // ── Tipo de sesión, en su semana (el deductor único) ─────────────────────
  const porAtletaSemana = new Map<string, SesionEnCurso[]>();
  for (const s of enCurso) {
    const k = `${s.atleta}|${s.lunes}`;
    porAtletaSemana.set(k, [...(porAtletaSemana.get(k) ?? []), s]);
  }
  const paraTipo = (s: SesionEnCurso) => ({
    disciplina: s.disciplina,
    zona: s.zona,
    titulo: s.tecnica ? "técnica" : null,
    duracionS: s.duracionS,
  });
  const sesiones: SesionLeida[] = enCurso.map((s) => {
    const semana = porAtletaSemana.get(`${s.atleta}|${s.lunes}`)!.map(paraTipo);
    const { titulo: _t, texto: _x, tecnica: _c, ...resto } = s;
    return { ...resto, tipo: deducirTipoDeSesion(paraTipo(s), semana), familia: familiaDe.get(`${s.disciplina}|${s.esqueleto}`)! };
  });
  const leidaPorId = new Map(sesiones.map((s) => [s.id, s]));
  const enCursoPorId = new Map(enCurso.map((s) => [s.id, s]));

  for (const id of [...new Set(sesiones.map((s) => s.familia))]) {
    const miembros = sesiones.filter((s) => s.familia === id);
    const atletas = [...new Set(miembros.map((s) => s.atleta))];
    const primera = enCursoPorId.get(miembros[0]!.id)!;
    let precedente: Familia["precedente"] = null;
    if (!primera.sinTexto && desde) {
      const umbral = umbrales.find((u) => u.disciplina === primera.disciplina)!.valor;
      for (const r of referencia) {
        if (r.disciplina !== primera.disciplina || r.sinTexto || r.dia >= desde) continue;
        const v = parecido(primera.esqueleto, r.esqueleto, p);
        if (!precedente || v > precedente.parecido) precedente = { parecido: v, sesion: r.id, vuelve: v >= umbral };
      }
    }
    familias.push({
      id,
      disciplina: primera.disciplina,
      esqueleto: primera.esqueleto,
      esqueletos: new Set(miembros.map((s) => s.esqueleto)).size,
      sinTexto: primera.sinTexto,
      sesiones: miembros.map((s) => s.id),
      atletas,
      diasDeLaSemana: [...new Set(miembros.map((s) => s.diaDeLaSemana))].sort(),
      tipos: [...new Set(miembros.map((s) => s.tipo))],
      cadenas: atletas.map((atleta) => {
        const suyas = miembros.filter((s) => s.atleta === atleta);
        return {
          atleta,
          pasos: suyas.map((s, i) => {
            const pl = i === 0 ? null : palancaEntre(enCursoPorId.get(suyas[i - 1]!.id)!, enCursoPorId.get(s.id)!, p);
            return { sesion: s.id, dia: s.dia, volumen: s.volumen, reps: s.reps, zona: s.zona, zonaMasAlta: s.zonaMasAlta, palanca: pl?.palanca ?? null, cambioDeVolumen: pl?.cambio ?? null };
          }),
        };
      }),
      precedente,
    });
  }

  // ── Semanas de cada atleta ───────────────────────────────────────────────
  const atletas = [...new Set(sesiones.map((s) => s.atleta))].sort();
  const semanas: SemanaDelAtleta[] = [];
  for (const atleta of atletas) {
    const lunesSuyos = [...new Set(sesiones.filter((s) => s.atleta === atleta).map((s) => s.lunes))].sort();
    let anterior: Set<string> | null = null;
    for (const lunes of lunesSuyos) {
      const w = sesiones.filter((s) => s.atleta === atleta && s.lunes === lunes);
      const segundos = Object.fromEntries(DISCIPLINAS_DE_LA_MINI_SEMANA.map((d) => [d, 0])) as Record<DisciplinaDelMapa, number>;
      for (const s of w) segundos[s.disciplina] += s.duracionS ?? 0;
      const firma = new Set(w.map((s) => `${s.diaDeLaSemana}|${s.disciplina}|${s.tipo}`));
      semanas.push({
        atleta,
        lunes,
        sesiones: w.map((s) => s.id),
        dias: new Set(w.map((s) => s.dia)).size,
        segundos,
        metrosDeNado: w.filter((s) => s.disciplina === "natacion").reduce((n, s) => n + (s.volumen ?? 0), 0),
        firma: [...firma].sort(),
        parecidoConLaAnterior: anterior ? jaccard(anterior, firma) : null,
      });
      anterior = firma;
    }
  }

  // ── Carreras probables (por la forma: afinamiento, víspera, hueco) ───────
  const carrerasProbables: CarreraProbable[] = [];
  for (const atleta of atletas) {
    const suyas = sesiones.filter((s) => s.atleta === atleta);
    const dias = [...new Set(suyas.map((s) => s.dia))].sort();
    const medianaDe = new Map(
      DISCIPLINAS_DE_LA_MINI_SEMANA.map((d) => [d, mediana(suyas.filter((s) => s.disciplina === d && s.duracionS).map((s) => s.duracionS!))]),
    );
    const semanasSuyas = semanas.filter((w) => w.atleta === atleta);
    const total = (w: SemanaDelAtleta) => Object.values(w.segundos).reduce((n, x) => n + x, 0);
    for (let i = 0; i + 1 < dias.length; i++) {
      const hueco = diasEntre(dias[i]!, dias[i + 1]!) - 1;
      if (hueco < p.huecoDeCarrera) continue;
      const vispera = suyas.filter((s) => s.dia === dias[i]);
      const esVispera = vispera.length > 0 && vispera.some((s) => s.duracionS != null && s.duracionS <= p.vispera * (medianaDe.get(s.disciplina) ?? 0));
      const iw = semanasSuyas.findIndex((w) => w.lunes === lunesDe(dias[i]!));
      const previas = semanasSuyas.slice(Math.max(0, iw - 2), iw);
      const esAfinamiento = iw >= 1 && previas.length > 0 && total(semanasSuyas[iw]!) <= p.afinamiento * (previas.reduce((n, w) => n + total(w), 0) / previas.length);
      if (!esVispera || !esAfinamiento) continue;
      const senales: CarreraProbable["senales"] = ["afinamiento", "vispera"];
      if (hueco >= p.silencioMinimoDias) senales.push("silencio");
      carrerasProbables.push({ atleta, fecha: shiftIso(dias[i]!, 1), senales, sesiones: [...semanasSuyas[iw]!.sesiones] });
    }
  }

  // ── Fronteras y bloques ──────────────────────────────────────────────────
  const bloques: BloqueLeido[] = [];
  for (const atleta of atletas) {
    const ws = semanas.filter((w) => w.atleta === atleta);
    const cortes: Array<{ i: number; motivo: MotivoDeFrontera }> = [{ i: 0, motivo: "inicio_de_la_lectura" }];
    for (let i = 1; i < ws.length; i++) {
      const ultimoAntes = sesiones.filter((s) => s.atleta === atleta && s.lunes === ws[i - 1]!.lunes).map((s) => s.dia).sort().at(-1)!;
      const primeroAhora = sesiones.filter((s) => s.atleta === atleta && s.lunes === ws[i]!.lunes).map((s) => s.dia).sort()[0]!;
      const carrera = carrerasProbables.some((c) => c.atleta === atleta && c.fecha > ultimoAntes && c.fecha <= primeroAhora);
      const silencio = diasEntre(ultimoAntes, primeroAhora) - 1 >= p.silencioMinimoDias;
      const distinta = (ws[i]!.parecidoConLaAnterior ?? 1) < p.semanaDistinta;
      const persiste = i + 1 >= ws.length || (ws[i + 1]!.parecidoConLaAnterior ?? 0) >= p.semanaDistinta;
      const motivo: MotivoDeFrontera | null = carrera ? "carrera_probable" : silencio ? "silencio" : distinta && persiste ? "semana_distinta" : null;
      if (motivo) cortes.push({ i, motivo });
    }
    cortes.forEach((c, k) => {
      const fin = k + 1 < cortes.length ? cortes[k + 1]!.i : ws.length;
      const suyas = ws.slice(c.i, fin);
      const lunes = suyas.map((w) => w.lunes);
      bloques.push({ atleta, desde: lunes[0]!, hasta: DOMINGO(lunes.at(-1)!), semanas: lunes, motivo: c.motivo, senales: senalesDeEntrada(c.i), ...miniSemanaDe(atleta, lunes) });
    });

    function senalesDeEntrada(i: number): BloqueLeido["senales"] {
      if (i === 0) return [];
      const out: BloqueLeido["senales"] = [];
      const antes = new Set(ws.slice(Math.max(0, i - 2), i).flatMap((w) => w.sesiones));
      const pasos = familias.flatMap((f) => f.cadenas.filter((c) => c.atleta === atleta).flatMap((c) => c.pasos));
      if (pasos.some((x) => antes.has(x.sesion) && x.palanca === "consolidacion")) out.push("consolidacion_previa");
      const fuerza = (w: SemanaDelAtleta) => new Set(w.sesiones.map((id) => leidaPorId.get(id)!).filter((s) => s.disciplina === "gimnasio").map((s) => s.esqueleto));
      const fa = fuerza(ws[i - 1]!);
      const fb = fuerza(ws[i]!);
      if (fa.size && fb.size && jaccard(fa, fb) < 1) out.push("fuerza_cambia");
      return out;
    }
  }

  function miniSemanaDe(atleta: string, lunes: string[]): Pick<BloqueLeido, "miniSemana" | "fueraDeLaSemanaTipo"> {
    const delBloque = sesiones.filter((s) => s.atleta === atleta && lunes.includes(s.lunes));
    const dentro = new Set<string>();
    const miniSemana: SesionTipoLeida[] = [];
    const huecos = new Map<string, SesionLeida[]>();
    for (const s of delBloque) {
      const k = `${s.diaDeLaSemana}|${s.disciplina}`;
      huecos.set(k, [...(huecos.get(k) ?? []), s]);
    }
    for (const [k, xs] of huecos) {
      const porFamilia = new Map<string, SesionLeida[]>();
      for (const s of xs) porFamilia.set(s.familia, [...(porFamilia.get(s.familia) ?? []), s]);
      const candidatas = [...porFamilia.entries()]
        .map(([familia, ss]) => ({ familia, ss, semanas: [...new Set(ss.map((s) => s.lunes))].sort() }))
        .filter((c) => c.semanas.length / lunes.length >= p.mayoriaDeLaMiniSemana)
        .sort((a, b) => b.semanas.length - a.semanas.length || a.ss[0]!.dia.localeCompare(b.ss[0]!.dia));
      const elegida = candidatas[0];
      if (!elegida) continue;
      for (const s of elegida.ss) dentro.add(s.id);
      const [dia, disciplina] = k.split("|") as [string, DisciplinaDelMapa];
      const tipo = masFrecuente(elegida.ss.map((s) => s.tipo));
      const zona = masFrecuente(elegida.ss.map((s) => s.zona ?? ""));
      miniSemana.push({
        dia: Number(dia),
        orden: 0,
        disciplina,
        tipo,
        zonas: disciplina === "gimnasio" || zona === "" ? [] : [zona as ZoneCode],
        duracionS: elegida.ss[0]!.duracionS,
        familia: elegida.familia,
        semanas: elegida.semanas,
        sesiones: elegida.ss.map((s) => s.id),
      });
    }
    miniSemana.sort((a, b) => a.dia - b.dia || ORDEN_DISCIPLINA(a.disciplina) - ORDEN_DISCIPLINA(b.disciplina));
    const ordenDelDia = new Map<number, number>();
    for (const s of miniSemana) {
      s.orden = ordenDelDia.get(s.dia) ?? 0;
      ordenDelDia.set(s.dia, s.orden + 1);
    }
    return { miniSemana, fueraDeLaSemanaTipo: delBloque.filter((s) => !dentro.has(s.id)).map((s) => s.id) };
  }

  // ── El grupo: núcleo, común y separaciones, semana a semana ──────────────
  const grupo: SemanaDelGrupo[] = [];
  const todosLosLunes = [...new Set(semanas.map((w) => w.lunes))].sort();
  const itemsDe = (atleta: string, lunes: string) =>
    new Set(sesiones.filter((s) => s.atleta === atleta && s.lunes === lunes).map((s) => `${s.diaDeLaSemana}|${s.familia}`));
  for (const lunes of todosLosLunes) {
    const presentes = atletas.filter((a) => semanas.some((w) => w.atleta === a && w.lunes === lunes));
    const items = new Map(presentes.map((a) => [a, itemsDe(a, lunes)]));
    let nucleo: string[] = [];
    // El subconjunto más grande (≥ 2) con todos los pares parecidos; con pocos atletas, a fuerza bruta.
    for (let mascara = 1; mascara < 1 << presentes.length; mascara++) {
      const sub = presentes.filter((_, i) => mascara & (1 << i));
      if (sub.length < 2 || sub.length < nucleo.length) continue;
      let ok = true;
      for (let i = 0; i < sub.length && ok; i++) for (let j = i + 1; j < sub.length && ok; j++) ok = jaccard(items.get(sub[i]!)!, items.get(sub[j]!)!) >= p.parecidoDeGrupo;
      if (ok && sub.length > nucleo.length) nucleo = sub;
    }
    const comun = nucleo.length ? [...items.get(nucleo[0]!)!].filter((x) => nucleo.every((a) => items.get(a)!.has(x))).sort() : [];
    const separaciones = nucleo
      .map((a) => {
        const otros = nucleo.filter((b) => b !== a);
        const suyo = items.get(a)!;
        const falta = [...new Set(otros.flatMap((b) => [...items.get(b)!]))].filter((x) => !suyo.has(x) && otros.every((b) => items.get(b)!.has(x))).sort();
        const extra = [...suyo].filter((x) => !comun.includes(x) && !otros.some((b) => items.get(b)!.has(x))).sort();
        return { atleta: a, falta, extra };
      })
      .filter((x) => x.falta.length || x.extra.length);
    grupo.push({ lunes, nucleo, fuera: presentes.filter((a) => !nucleo.includes(a)), comun, separaciones });
  }

  // ── Posibles restricciones: quien recorta un deporte frente a su núcleo ──
  const posiblesRestricciones: PosibleRestriccion[] = [];
  for (const atleta of atletas) {
    for (const disciplina of DISCIPLINAS_DE_LA_MINI_SEMANA) {
      if (disciplina === "gimnasio") continue;
      const semanasDelRecorte: PosibleRestriccion["semanas"] = [];
      const ids: string[] = [];
      for (const g of grupo) {
        if (!g.nucleo.includes(atleta)) continue;
        const otros = g.nucleo.filter((b) => b !== atleta);
        const seg = (a: string) => semanas.find((w) => w.atleta === a && w.lunes === g.lunes)!.segundos[disciplina];
        const suyo = seg(atleta);
        const delNucleo = Math.max(...otros.map(seg));
        const series = (a: string) =>
          new Set(sesiones.filter((s) => s.atleta === a && s.lunes === g.lunes && s.disciplina === disciplina && s.tipo === "series").map((s) => `${s.diaDeLaSemana}|${s.familia}`));
        const mias = series(atleta);
        const faltan = [...new Set(otros.flatMap((b) => [...series(b)]))].filter((x) => !mias.has(x) && otros.every((b) => series(b).has(x))).sort();
        if (delNucleo > 0 && suyo <= (1 - p.recorteMinimo) * delNucleo) {
          semanasDelRecorte.push({ lunes: g.lunes, segundosDelAtleta: suyo, segundosDelNucleo: delNucleo, seriesQueFaltan: faltan });
          ids.push(...sesiones.filter((s) => s.atleta === atleta && s.lunes === g.lunes && s.disciplina === disciplina).map((s) => s.id));
        }
      }
      if (semanasDelRecorte.length === 0) continue;
      const primera = semanasDelRecorte[0]!.lunes;
      const ultima = DOMINGO(semanasDelRecorte.at(-1)!.lunes);
      const lesion = (entrada.lesiones ?? []).find((l) => l.atleta === atleta && (l.desde == null || l.desde <= ultima) && (l.hasta == null || l.hasta >= primera));
      posiblesRestricciones.push({ atleta, disciplina, semanas: semanasDelRecorte, sesiones: ids, explicadaPor: lesion?.id ?? null });
    }
  }

  return { umbrales, sesiones, familias, semanas, bloques, grupo, posiblesRestricciones, carrerasProbables, sinDisciplina };
}

function masFrecuente<T>(xs: readonly T[]): T {
  const n = new Map<T, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  let mejor = xs[0] as T;
  for (const [x, c] of n) if (c > (n.get(mejor) ?? 0)) mejor = x;
  return mejor;
}

/* ========================================================================== */
/* Lo que el mapa del grupo recibe (F3)                                        */
/* ========================================================================== */

/** Una semana leída de TrainingPeaks para el mapa: las horas de su atleta de REFERENCIA. */
export interface SemanaParaElMapa {
  lunes: string;
  /** El atleta del núcleo cuyas horas valen para el grupo (el que no recorta; si son varios, el de en medio). */
  atleta: string;
  horas: number;
  /** Las sesiones que lo prueban (ids de `corpus_sesiones`). */
  sesiones: string[];
}

/** Una sesión de calidad de la referencia: lo que prueba la zona de una casilla. */
export interface CalidadParaElMapa {
  sesion: string;
  dia: string;
  disciplina: "natacion" | "ciclismo" | "carrera";
}

/**
 * Lo que el borrador del mapa recibe de lo leído: horas por semana y lo puesto
 * por zona (la MISMA forma que `LoPuestoPorZona` del calendario, para que la
 * casilla se lea con `calidadPuesta`/`zonasDominantes` y no con una cuenta
 * nueva). Serializable: viaja al navegador.
 */
export interface LoLeidoParaElMapa {
  semanas: SemanaParaElMapa[];
  porZona: LoPuestoPorZona;
  calidad: CalidadParaElMapa[];
}

/**
 * De la lectura al mapa: por semana, el atleta de referencia del núcleo del
 * grupo —quien no tiene posible restricción en la lectura (D8: el que recorta
 * no marca las horas del grupo); con varios, el de horas medianas— y lo suyo. Un
 * grupo de un solo atleta con sesiones: él. Sin núcleo con varios atletas que
 * no se parecen: esa semana no se lee. PURA.
 */
export function loLeidoParaElMapa(lectura: LecturaDeTemporada): LoLeidoParaElMapa {
  const recorta = new Set(lectura.posiblesRestricciones.flatMap((r) => r.semanas.map((s) => `${r.atleta}|${s.lunes}`)));
  const recortaAlguna = new Set(lectura.posiblesRestricciones.map((r) => r.atleta));
  const total = (w: SemanaDelAtleta) => Object.values(w.segundos).reduce((n, x) => n + x, 0);
  const semanas: SemanaParaElMapa[] = [];
  const porZona: LoPuestoPorZona = {};
  const calidad: CalidadParaElMapa[] = [];
  const porId = new Map(lectura.sesiones.map((s) => [s.id, s]));
  for (const g of lectura.grupo) {
    const presentes = [...g.nucleo, ...g.fuera];
    // Primero los del núcleo que no recortan NUNCA en la lectura; si no hay, los que no recortan esa semana; si no, el núcleo.
    let candidatos = g.nucleo.length ? g.nucleo.filter((a) => !recortaAlguna.has(a)) : presentes.length === 1 ? presentes : [];
    if (candidatos.length === 0) candidatos = g.nucleo.filter((a) => !recorta.has(`${a}|${g.lunes}`));
    if (candidatos.length === 0) candidatos = g.nucleo;
    if (candidatos.length === 0) continue;
    const suyas = candidatos
      .map((a) => lectura.semanas.find((w) => w.atleta === a && w.lunes === g.lunes)!)
      .sort((a, b) => total(a) - total(b) || a.atleta.localeCompare(b.atleta));
    const w = suyas[Math.floor((suyas.length - 1) / 2)]!;
    semanas.push({ lunes: g.lunes, atleta: w.atleta, horas: Math.round((total(w) / 3600) * 10) / 10, sesiones: [...w.sesiones] });
    for (const id of w.sesiones) {
      const s = porId.get(id)!;
      if (s.disciplina === "gimnasio") continue;
      const d = s.disciplina;
      const totalS = s.segundosPorZona.reduce((n, x) => n + x.segundos, 0);
      for (const z of s.segundosPorZona) {
        const dia = (porZona[s.dia] ??= {});
        const zonas = (dia[d] ??= {});
        const x = (zonas[z.zona] ??= { segundos: 0, sesiones: 0 });
        x.segundos += z.segundos;
        x.sesiones += totalS > 0 ? z.segundos / totalS : 0;
      }
      if (s.segundosPorZona.some((z) => zonaNum(z.zona) >= ZONA_MINIMA_DE_CALIDAD)) calidad.push({ sesion: s.id, dia: s.dia, disciplina: d });
    }
  }
  return { semanas, porZona, calidad };
}
