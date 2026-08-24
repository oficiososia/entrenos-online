/**
 * LA PASADA EN SECO — qué va a pasar si escribe, contado, antes de escribir.
 *
 * Su regla, literal: antes de tocar la base hay que decir **qué va a pasar y
 * si se puede deshacer**. Este módulo es la mitad que cuenta; la que escribe
 * vive en `app/(app)/library/import-tp-actions.ts` y no hace nada que este
 * plan no haya dicho antes.
 *
 * ## Las cuatro cuentas, y por qué son cuatro y no una
 *
 * «Se van a importar 70 entrenos» no es información: no se puede decidir sobre
 * eso. Lo que se puede decidir es sobre estas cuatro, separadas:
 *
 *   · **entran nuevos** — la casilla está vacía. No hay nada que perder.
 *   · **pisan** — hay algo distinto guardado, y se sustituye. Se enseña el
 *     texto viejo y el nuevo uno al lado del otro, porque es la única de las
 *     cuatro que destruye.
 *   · **idénticos** — ya está guardado exactamente igual. No se tocan: una
 *     escritura que no cambia nada es ruido que ensucia la procedencia.
 *   · **sin sitio** — el título no dice dónde van, o dice algo que no
 *     entendemos. No entran, y se dice cuál y por qué.
 *
 * Y una quinta que no es una cuenta de filas sino de la celda: **cuántas
 * casillas seguirán vacías** después de importar. Si llegan 70 de las 100 de
 * una celda, decir «70 importados» sin decir «faltan 30» es servir un dato
 * parcial como si fuera el dato.
 *
 * ## La regla de oro
 *
 * El texto que se guarda es `rawPaste`: la descripción **tal cual venía**,
 * byte a byte, apóstrofos tipográficos incluidos. No se normaliza ni se
 * re-parsea al guardar. La estructura es una LECTURA del texto; el texto
 * manda, porque tiene que poder volver a TrainingPeaks idéntico.
 *
 * Puro: ni BD ni React. Se le da lo pegado y lo guardado, y devuelve el plan.
 */

import type { ImportedWorkout } from "@/lib/workouts/import-trainingpeaks";
// De la GRAMÁTICA, no del lector: `import-trainingpeaks` arrastra `next/headers`
// por la cadena del lector de natación, y este módulo lo usa el navegador.
import { normalizarSufijo } from "@/lib/workouts/tp-title-coordinate";
import type { DisciplineCode } from "@/lib/workouts/parser";

/* -------------------------------------------------------------------------- */
/* Vocabulario                                                                 */
/* -------------------------------------------------------------------------- */

export type EstadoFila =
  /** La casilla está vacía: este entreno entra. */
  | "nueva"
  /** Hay algo DISTINTO guardado ahí: se sustituye. */
  | "pisa"
  /** Ya está guardado exactamente igual: no se toca. */
  | "identica"
  /** Dos entrenos del pegado quieren la misma casilla con texto distinto. */
  | "choca"
  /** El título no dice dónde va, o dice algo que no sabemos leer. */
  | "sin_sitio";

export interface FilaDelPlan {
  /** El título tal cual, que es donde vive la coordenada. */
  title: string;
  /** El texto que se guardaría: SU descripción, byte a byte. */
  texto: string;
  /** Lo que hay guardado hoy en esa casilla, si hay algo. */
  textoGuardado: string | null;
  disciplineCode: DisciplineCode | null;
  zoneCode: string | null;
  objectiveCode: string | null;
  level: number | null;
  peldano: number | null;
  estado: EstadoFila;
  /** Qué le falta a la coordenada para servir, en su idioma. */
  falta: string[];
  /**
   * Cuando el título decía el objetivo DOS VECES y una ha ganado, qué se ha
   * preferido y por qué. Se pinta al lado de la fila: preferir en silencio es
   * lo que mete cien entrenos en la celda equivocada sin dar un error.
   */
  avisoObjetivo?: string | null;
  /**
   * El lector de notación no llegó al final. **Se guarda igual** —el texto
   * manda— pero esa casilla no se podrá medir ni progresar hasta que se
   * entienda. Es un aviso, no un motivo para no importarla.
   */
  notacionIlegible: boolean;
  /**
   * Solo en las que PISAN: qué se pierde de lo MEDIDO al sustituir, con su
   * número («6.600 m menos, 2 series menos»). `null` si no se pierde nada.
   *
   * Esto no lo calcula el plan —no parsea— sino la acción del servidor, que es
   * quien tiene el parser y la estructura guardada. Va aquí porque es parte de
   * lo que él tiene que ver ANTES de decir que sí: comparar los dos textos a
   * ojo no dice si el nuevo mide la mitad.
   */
  perdidaMedida?: string | null;
}

export interface CeldaDelPlan {
  disciplineCode: DisciplineCode;
  zoneCode: string;
  objectiveCode: string;
  filas: FilaDelPlan[];
  nuevas: number;
  pisan: number;
  identicas: number;
  chocan: number;
  /** Coordenadas de la celda que SEGUIRÁN vacías después de importar. */
  huecos: Array<{ level: number; peldano: number }>;
}

export interface SufijoPendiente {
  /** El código tal cual él lo escribe: `D.MA`, `M`. */
  suffix: string;
  /** Cuántos entrenos del pegado lo llevan. */
  n: number;
  /** Un título de ejemplo, para que sepa de cuáles hablamos. */
  ejemplo: string;
  /**
   * Si esos títulos decían el objetivo DOS VECES, qué se ha preferido.
   *
   * Va aquí y no solo en la fila porque el caso en el que más importa es
   * justamente éste: mientras el código esté sin confirmar no hay celda, y sin
   * celda no se pinta ninguna fila. Tiene que verlo ANTES de contestar el
   * desplegable — si no, contesta sobre `M` sin saber que el título también
   * decía `D.A`.
   */
  aviso?: string | null;
}

export interface PlanDeImportacion {
  celdas: CeldaDelPlan[];
  /** Las que no se pueden colocar, con el motivo escrito. */
  sinSitio: FilaDelPlan[];
  /**
   * Sufijos de objetivo que aparecen en los títulos y NO están confirmados.
   * No se adivinan: se preguntan. Mientras no diga qué son, sus entrenos
   * quedan fuera de la importación.
   */
  sufijosPendientes: SufijoPendiente[];
  totales: {
    leidos: number;
    nuevas: number;
    pisan: number;
    identicas: number;
    chocan: number;
    sinSitio: number;
    /** Cuántas de las que SÍ entran traen notación que no se entiende. */
    notacionIlegible: number;
    /** Casillas que seguirán vacías en las celdas tocadas. */
    huecos: number;
  };
}

/** Una casilla tal y como está hoy en la base. */
export interface CasillaGuardada {
  disciplineCode: string;
  zoneCode: string;
  objectiveCode: string;
  level: number;
  peldano: number;
  description: string;
}

/** Los diez niveles y los diez peldaños de una celda completa. */
export const NIVELES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const PELDANOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/* -------------------------------------------------------------------------- */
/* El plan                                                                     */
/* -------------------------------------------------------------------------- */

const claveCelda = (d: string, z: string, o: string) => `${d}|${z}|${o}`;
const claveCasilla = (d: string, z: string, o: string, l: number, p: number) => `${d}|${z}|${o}|${l}|${p}`;

/**
 * Compara lo que él trae contra lo que hay guardado y devuelve el plan.
 *
 * `sufijosDecididos` es el mapeo que ÉL confirma para los sufijos que no
 * conocemos (`{ "D.MA": "desarrollo_habilidad" }`). Sin él, esos entrenos no
 * entran — y eso es lo correcto: mapear un sufijo a ojo mete cien entrenos en
 * la celda equivocada sin dar un solo error.
 */
export function planificarImportacion(
  workouts: readonly ImportedWorkout[],
  guardado: readonly CasillaGuardada[],
  sufijosDecididos: Readonly<Record<string, string>> = {},
): PlanDeImportacion {
  const porCasilla = new Map<string, string>();
  for (const g of guardado)
    porCasilla.set(
      claveCasilla(g.disciplineCode, g.zoneCode, g.objectiveCode, g.level, g.peldano),
      g.description,
    );

  const decididos = new Map<string, string>();
  for (const [k, v] of Object.entries(sufijosDecididos)) decididos.set(normalizarSufijo(k), v);

  const filas: FilaDelPlan[] = [];
  const pendientes = new Map<string, SufijoPendiente>();

  for (const w of workouts) {
    const c = w.coordinate;
    // SU TEXTO, byte a byte. Ni `notation` ni nada normalizado: medido sobre
    // sus 70 reales, `notation` difiere de lo que él escribió en 70 de 70
    // (el apóstrofo tipográfico U+2019 se convierte en recto).
    const texto = w.rawPaste;
    const notacionIlegible = w.status === "unparsed";
    const title = w.title ?? "";

    if (!c) {
      filas.push({
        title,
        texto,
        textoGuardado: null,
        disciplineCode: w.discipline,
        zoneCode: null,
        objectiveCode: null,
        level: null,
        peldano: null,
        estado: "sin_sitio",
        falta: [title ? "el título no trae coordenada" : "el entreno no trae título"],
        notacionIlegible,
      });
      continue;
    }

    /*
     * El objetivo, que es la única parte de la coordenada que puede faltar sin
     * que el título esté roto. Dos casos y el mismo trato:
     *
     *   · sufijo que no conocemos (`D.MA`)      → se pregunta
     *   · título SIN sufijo (`5N.1-Z8`, 21 de   → se pregunta
     *     sus 96 títulos con coordenada)
     *
     * Ninguno se adivina. La diferencia con el resto de la coordenada es que
     * ésta se puede contestar de una vez para todos los que comparten sufijo,
     * que es justo lo que hace la pantalla.
     */
    const clave = normalizarSufijo(c.objectiveToken);
    const objectiveCode = c.objectiveCode ?? decididos.get(clave) ?? null;
    if (c.objectiveCode === null && !decididos.has(clave)) {
      const y = pendientes.get(clave);
      if (y) {
        y.n++;
        y.aviso ??= c.avisoObjetivo;
      } else pendientes.set(clave, { suffix: c.objectiveToken, n: 1, ejemplo: title, aviso: c.avisoObjetivo });
    }

    const falta =
      objectiveCode !== null
        ? c.falta.filter((f) => !f.startsWith("no sabemos qué objetivo") && !f.startsWith("el título no dice el objetivo"))
        : [...c.falta];
    const colocable =
      w.discipline !== null && c.level !== null && c.peldano !== null && c.zoneCode !== null && objectiveCode !== null;
    if (w.discipline === null) falta.push("el tipo de entreno no es nado, bici ni carrera");

    filas.push({
      title,
      texto,
      textoGuardado: null,
      disciplineCode: w.discipline,
      zoneCode: c.zoneCode,
      objectiveCode,
      level: c.level,
      peldano: c.peldano,
      estado: colocable ? "nueva" : "sin_sitio",
      falta: colocable ? [] : falta,
      notacionIlegible,
      avisoObjetivo: c.avisoObjetivo,
    });
  }

  /* ── Choques dentro del propio pegado ────────────────────────────────────
   * Dos entrenos que quieren la misma casilla con texto distinto no se
   * resuelven «se queda el último»: eso escribe uno de los dos en silencio y
   * pierde el otro. Se paran los dos y se dice.                            */
  const porCoordenada = new Map<string, FilaDelPlan[]>();
  for (const f of filas) {
    if (f.estado === "sin_sitio") continue;
    const k = claveCasilla(f.disciplineCode!, f.zoneCode!, f.objectiveCode!, f.level!, f.peldano!);
    const l = porCoordenada.get(k);
    if (l) l.push(f);
    else porCoordenada.set(k, [f]);
  }
  for (const grupo of porCoordenada.values()) {
    if (grupo.length === 1) continue;
    const textos = new Set(grupo.map((f) => f.texto));
    // Duplicado exacto: no es un choque, es el mismo entreno dos veces.
    if (textos.size === 1) {
      for (const f of grupo.slice(1)) f.estado = "identica";
      continue;
    }
    for (const f of grupo) {
      f.estado = "choca";
      f.falta = [`otro entreno del pegado quiere esta misma casilla con texto distinto (${grupo.length} en total)`];
    }
  }

  /* ── Contra lo guardado ───────────────────────────────────────────────── */
  for (const f of filas) {
    if (f.estado !== "nueva") continue;
    const guardadoAqui = porCasilla.get(
      claveCasilla(f.disciplineCode!, f.zoneCode!, f.objectiveCode!, f.level!, f.peldano!),
    );
    if (guardadoAqui === undefined) continue;
    f.textoGuardado = guardadoAqui;
    f.estado = guardadoAqui === f.texto ? "identica" : "pisa";
  }

  /* ── Agrupado por celda, con los huecos ───────────────────────────────── */
  const celdas = new Map<string, CeldaDelPlan>();
  for (const f of filas) {
    if (f.estado === "sin_sitio") continue;
    const k = claveCelda(f.disciplineCode!, f.zoneCode!, f.objectiveCode!);
    let celda = celdas.get(k);
    if (!celda) {
      celda = {
        disciplineCode: f.disciplineCode as DisciplineCode,
        zoneCode: f.zoneCode!,
        objectiveCode: f.objectiveCode!,
        filas: [],
        nuevas: 0,
        pisan: 0,
        identicas: 0,
        chocan: 0,
        huecos: [],
      };
      celdas.set(k, celda);
    }
    celda.filas.push(f);
    if (f.estado === "nueva") celda.nuevas++;
    else if (f.estado === "pisa") celda.pisan++;
    else if (f.estado === "identica") celda.identicas++;
    else if (f.estado === "choca") celda.chocan++;
  }

  for (const celda of celdas.values()) {
    celda.filas.sort((a, b) => (a.level! - b.level!) || (a.peldano! - b.peldano!));
    // Ocupadas DESPUÉS de importar: lo que ya hay + lo que va a entrar. Un
    // choque no ocupa nada, porque no se escribe.
    const ocupadas = new Set<string>();
    for (const g of guardado)
      if (
        g.disciplineCode === celda.disciplineCode &&
        g.zoneCode === celda.zoneCode &&
        g.objectiveCode === celda.objectiveCode
      )
        ocupadas.add(`${g.level}|${g.peldano}`);
    for (const f of celda.filas) if (f.estado !== "choca") ocupadas.add(`${f.level}|${f.peldano}`);
    for (const l of NIVELES)
      for (const p of PELDANOS) if (!ocupadas.has(`${l}|${p}`)) celda.huecos.push({ level: l, peldano: p });
  }

  const lista = [...celdas.values()].sort(
    (a, b) =>
      a.disciplineCode.localeCompare(b.disciplineCode) ||
      a.zoneCode.localeCompare(b.zoneCode) ||
      a.objectiveCode.localeCompare(b.objectiveCode),
  );
  const sinSitio = filas.filter((f) => f.estado === "sin_sitio");

  return {
    celdas: lista,
    sinSitio,
    sufijosPendientes: [...pendientes.values()].sort((a, b) => b.n - a.n),
    totales: {
      leidos: workouts.length,
      nuevas: lista.reduce((s, c) => s + c.nuevas, 0),
      pisan: lista.reduce((s, c) => s + c.pisan, 0),
      identicas: lista.reduce((s, c) => s + c.identicas, 0),
      chocan: lista.reduce((s, c) => s + c.chocan, 0),
      sinSitio: sinSitio.length,
      notacionIlegible: lista.reduce(
        (s, c) => s + c.filas.filter((f) => f.notacionIlegible && (f.estado === "nueva" || f.estado === "pisa")).length,
        0,
      ),
      huecos: lista.reduce((s, c) => s + c.huecos.length, 0),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Decirlo en su idioma                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Los huecos, dichos como se leen: **«N7, N8 y N9 enteros»**, no una lista de
 * treinta pares de números. Un nivel al que le faltan los diez peldaños se
 * nombra por el nivel; al que le faltan tres, por sus tres peldaños.
 */
export function describirHuecos(huecos: ReadonlyArray<{ level: number; peldano: number }>): string {
  if (huecos.length === 0) return "";
  const porNivel = new Map<number, number[]>();
  for (const h of huecos) {
    const l = porNivel.get(h.level);
    if (l) l.push(h.peldano);
    else porNivel.set(h.level, [h.peldano]);
  }
  const trozos: string[] = [];
  const enteros: number[] = [];
  for (const nivel of [...porNivel.keys()].sort((a, b) => a - b)) {
    const peldanos = porNivel.get(nivel)!.sort((a, b) => a - b);
    if (peldanos.length === PELDANOS.length) enteros.push(nivel);
    else trozos.push(`N${nivel} (${peldanos.length === 1 ? "peldaño" : "peldaños"} ${unirY(peldanos.map(String))})`);
  }
  const partes: string[] = [];
  if (enteros.length > 0)
    partes.push(`${unirY(enteros.map((n) => `N${n}`))} ${enteros.length === 1 ? "entero" : "enteros"}`);
  partes.push(...trozos);
  return unirY(partes);
}

/** `["a","b","c"]` → `"a, b y c"`. */
function unirY(xs: readonly string[]): string {
  if (xs.length === 0) return "";
  if (xs.length === 1) return xs[0];
  return `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}
