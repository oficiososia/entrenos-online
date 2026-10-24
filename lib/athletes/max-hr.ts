// ESPEJO de entrenos-atleta/lib/athlete/max-hr.ts — idéntico. El original es el de la app del atleta: un arreglo allí se trae aquí (y al revés). Lo usa lib/athletes/fc-del-historico.ts.
import type { DisciplineCode } from "@/lib/workouts/stringify";
import { sportToDiscipline } from "@/lib/actividades/discipline";

/**
 * Pulso máximo estimado a partir del HISTÓRICO del atleta.
 *
 * POR QUÉ ESTO EXISTE. `/perfil` lleva diciendo «falta pulso de umbral» y el
 * único camino era preguntárselo al atleta, que casi nunca lo sabe. La
 * literatura dice algo más fuerte que «se puede aproximar»:
 *
 *   El máximo OBSERVADO en entrenos y carreras supera al del test de
 *   laboratorio en 12 lpm (207 vs 194) — Semin 2008, PMID 24149950.
 *
 * O sea: calcularlo del histórico NO es un sustituto pobre del test. Es MEJOR
 * que el test, porque el laboratorio corta antes de que el atleta llegue a su
 * techo real. Y las fórmulas por edad (220−edad y compañía) se quedan cortas
 * 5-6 lpm con límites de acuerdo de ±20 lpm sobre 4.375 atletas (Ausland 2026,
 * DOI 10.3389/fspor.2026.1806303) — inservibles para prescribir.
 *
 * POR DISCIPLINA, y no un número único, porque el techo de pulso en bici va
 * sistemáticamente por debajo del de carrera (menos masa muscular implicada,
 * postura sentada). Mezclarlas produce zonas de bici demasiado altas.
 *
 * LA REGLA QUE MANDA SOBRE TODAS. De la doctrina del proyecto: la app NUNCA
 * rellena un umbral en silencio cuando el histórico no lo sostiene. Un número
 * inventado se propaga a las zonas, al TSS y al plan entero — es PEOR que un
 * campo vacío. Por eso todo lo que sale de aquí es o una estimación con su
 * respaldo visible (qué sesiones la sustentan, y cuándo), o un motivo
 * explícito de por qué no hay estimación. Nunca un número a secas.
 *
 * Módulo PURO: ni BD, ni `"use server"`, ni fechas del reloj (el «hoy» entra
 * como argumento). Mismo criterio que `threshold-proposal.ts`.
 */

/** Lo mínimo que hace falta de una actividad (de cualquier fuente: lib/actividades). */
export interface ActividadConPulso {
  sportType: string | null;
  maxHeartrate: number | null;
  /** ISO. `start_date_local` — la hora local del atleta, no UTC. */
  startDateLocal: string;
  movingTimeS: number | null;
}

/**
 * Parámetros de doctrina. Son VARIABLES, no constantes: el entrenador los
 * recalibra cuando quiera. Los valores por defecto salen de la evidencia y de
 * un criterio explícito de prudencia, no de la costumbre.
 */
export interface ParametrosMaxHr {
  /**
   * Ventana hacia atrás. La literatura maneja 6-12 meses: más corto se queda
   * sin muestras, más largo arrastra un techo que la edad ya ha bajado
   * (~1 lpm/año).
   */
  ventanaMeses: number;
  /**
   * Qué puesto del ranking se toma. 1 = el pico absoluto, 3 = el tercero más
   * alto.
   *
   * NO se toma el pico. Una sola lectura mala —correa fría que engancha la
   * cadencia, óptico que dobla el pulso— crea un techo falso, y un techo falso
   * es el error CARO: todas las zonas por %HRmax salen altas y el atleta
   * entrena pasado de vueltas durante meses sin que nada avise. Quedarse corto
   * es un error mucho más benigno, así que el sesgo va a propósito hacia abajo.
   */
  ordinalRobusto: number;
  /**
   * Cuántas actividades con pulso hacen falta para pronunciarse. Con menos, no
   * hay estimación — no una estimación floja.
   */
  minimoActividades: number;
  /** Por encima de esto es artefacto de sensor, no fisiología. */
  techoPlausible: number;
  /** Por debajo de esto la sesión no aporta información sobre el techo. */
  sueloPlausible: number;
  /** Sesiones más cortas que esto se descartan (calentamientos sueltos, registros basura). */
  duracionMinimaS: number;
}

export const PARAMETROS_MAX_HR_POR_DEFECTO: ParametrosMaxHr = {
  ventanaMeses: 12,
  ordinalRobusto: 3,
  minimoActividades: 8,
  techoPlausible: 225,
  sueloPlausible: 120,
  duracionMinimaS: 600,
};

/** Una sesión que sustenta la cifra. Se enseña: el atleta puede ir a verla. */
export interface RespaldoMaxHr {
  lpm: number;
  /** `start_date_local` tal cual vino. */
  fecha: string;
}

export interface EstimacionMaxHr {
  disciplina: DisciplineCode;
  lpm: number;
  /** Cuántas sesiones con pulso válido entraron en el cálculo. */
  actividadesConsideradas: number;
  /** Las `ordinalRobusto` más altas, de mayor a menor. La última ES la cifra. */
  respaldo: RespaldoMaxHr[];
  /** Lecturas por encima del techo plausible. Si son muchas, el sensor falla. */
  descartadasPorArtefacto: number;
  /**
   * Distancia entre el pico y la cifra elegida. Un salto grande significa que
   * el pico era ruido y que descartarlo ha servido para algo — merece decirlo
   * en pantalla en vez de esconderlo.
   */
  saltoDescartado: number;
}

export type MotivoSinEstimacion =
  | "sin_actividades_con_pulso"
  | "pocas_actividades"
  | "sensor_no_fiable";

export interface SinEstimacion {
  disciplina: DisciplineCode;
  motivo: MotivoSinEstimacion;
  /** Cuántas había, para poder decir «llevas 3 de las 8 que hacen falta». */
  actividadesConsideradas: number;
}

export interface ResultadoMaxHr {
  estimaciones: EstimacionMaxHr[];
  sinEstimacion: SinEstimacion[];
}

/**
 * Natación queda fuera A PROPÓSITO, y no por falta de datos.
 *
 * El pulso de nado casi siempre viene de un óptico de muñeca bajo el agua, que
 * es justo donde esa tecnología peor mide: la brazada mete artefacto de
 * movimiento y el agua rompe el acoplamiento del sensor. La cifra existe pero
 * no mide lo que dice medir, y eso es peor que no tenerla. Si algún día entra
 * pulso de banda torácica con gorro, se revisa.
 *
 * Se devuelve como motivo explícito (`sensor_no_fiable`), no se filtra en
 * silencio: el atleta merece saber por qué no le calculamos el suyo de nado.
 */
const DISCIPLINAS_CON_PULSO_FIABLE: DisciplineCode[] = ["carrera", "ciclismo"];
const DISCIPLINAS_EVALUADAS: DisciplineCode[] = [
  "carrera",
  "ciclismo",
  "natacion",
];

/** Resta meses a una fecha sin tocar el reloj del sistema. */
function restarMeses(desde: Date, meses: number): Date {
  const d = new Date(desde.getTime());
  d.setMonth(d.getMonth() - meses);
  return d;
}

/**
 * Estima el pulso máximo por disciplina.
 *
 * @param actividades las actividades del atleta, de cualquier fuente (cualquier orden).
 * @param hoy         el «ahora» del llamante — nunca `new Date()` aquí dentro,
 *                    para que el módulo sea testeable y determinista.
 */
export function estimarMaxHr(
  actividades: ActividadConPulso[],
  hoy: Date,
  parametros: ParametrosMaxHr = PARAMETROS_MAX_HR_POR_DEFECTO,
): ResultadoMaxHr {
  const {
    ventanaMeses,
    ordinalRobusto,
    minimoActividades,
    techoPlausible,
    sueloPlausible,
    duracionMinimaS,
  } = parametros;

  const limite = restarMeses(hoy, ventanaMeses);

  const estimaciones: EstimacionMaxHr[] = [];
  const sinEstimacion: SinEstimacion[] = [];

  for (const disciplina of DISCIPLINAS_EVALUADAS) {
    // Las que caen en ventana y disciplina, tengan el pulso que tengan.
    const deLaDisciplina = actividades.filter((a) => {
      if (sportToDiscipline(a.sportType) !== disciplina) return false;
      const fecha = new Date(a.startDateLocal);
      if (Number.isNaN(fecha.getTime())) return false;
      return fecha >= limite && fecha <= hoy;
    });

    if (!DISCIPLINAS_CON_PULSO_FIABLE.includes(disciplina)) {
      // Solo se menciona si el atleta de hecho practica esa disciplina; si no
      // nada, no tiene sentido explicarle por qué no le calculamos el nado.
      if (deLaDisciplina.length > 0) {
        sinEstimacion.push({
          disciplina,
          motivo: "sensor_no_fiable",
          actividadesConsideradas: deLaDisciplina.length,
        });
      }
      continue;
    }

    // El artefacto se CUENTA antes de filtrarlo: si un atleta tiene 30 lecturas
    // por encima de 225 lo que hay es un sensor roto, y eso es información.
    let descartadasPorArtefacto = 0;
    const validas: RespaldoMaxHr[] = [];

    for (const a of deLaDisciplina) {
      const lpm = a.maxHeartrate;
      if (typeof lpm !== "number" || !Number.isFinite(lpm)) continue;
      if ((a.movingTimeS ?? 0) < duracionMinimaS) continue;
      if (lpm > techoPlausible) {
        descartadasPorArtefacto++;
        continue;
      }
      if (lpm < sueloPlausible) continue;
      validas.push({ lpm: Math.round(lpm), fecha: a.startDateLocal });
    }

    if (validas.length === 0) {
      // Solo se explica si el atleta PRACTICA la disciplina. Decirle a un
      // corredor que no podemos darle su pulso máximo de bici, cuando no monta,
      // es ruido: convierte una pantalla de estado en una lista de reproches.
      if (deLaDisciplina.length > 0) {
        sinEstimacion.push({
          disciplina,
          motivo: "sin_actividades_con_pulso",
          actividadesConsideradas: 0,
        });
      }
      continue;
    }

    if (validas.length < minimoActividades) {
      sinEstimacion.push({
        disciplina,
        motivo: "pocas_actividades",
        actividadesConsideradas: validas.length,
      });
      continue;
    }

    // Desempate por fecha (más reciente primero) para que el respaldo sea
    // estable y reproducible cuando hay lpm repetidos.
    const ordenadas = [...validas].sort(
      (x, y) => y.lpm - x.lpm || y.fecha.localeCompare(x.fecha),
    );

    const respaldo = ordenadas.slice(0, ordinalRobusto);
    const elegida = respaldo[respaldo.length - 1];

    estimaciones.push({
      disciplina,
      lpm: elegida.lpm,
      actividadesConsideradas: validas.length,
      respaldo,
      descartadasPorArtefacto,
      saltoDescartado: ordenadas[0].lpm - elegida.lpm,
    });
  }

  return { estimaciones, sinEstimacion };
}

/**
 * `athlete_physiology.max_hr` es UNA columna, así que hay que elegir una.
 *
 * Se prefiere CARRERA: es donde el techo real aparece (más masa muscular
 * implicada, de pie). El de bici va por debajo por fisiología, no por falta de
 * esfuerzo, así que usarlo como HRmax global infraestima el techo y, con él,
 * todas las zonas de carrera.
 *
 * Devuelve `null` si no hay ninguna estimación — nunca un número de relleno.
 */
export function estimacionPrincipal(
  resultado: ResultadoMaxHr,
): EstimacionMaxHr | null {
  const porCarrera = resultado.estimaciones.find(
    (e) => e.disciplina === "carrera",
  );
  if (porCarrera) return porCarrera;
  return (
    resultado.estimaciones.find((e) => e.disciplina === "ciclismo") ?? null
  );
}
