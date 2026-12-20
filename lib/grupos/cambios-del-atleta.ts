/**
 * cambios-del-atleta.ts — LO QUE EL ENTRENADOR CAMBIA A MANO EN UN ATLETA
 * sobre un hueco del grupo, y cómo se dice (D3 + petición literal del dueño,
 * 13-oct-2026: «si a un atleta del grupo le estoy cambiando la carrera de
 * series de los martes por otra cosa, que se vea»). Puro: sin BD.
 *
 * Un cambio individual NO se pierde ni se esconde:
 *   · se REGISTRA (una fila de `group_slot_overrides`: quitado / cambiado /
 *     movido, con lo que tenía el grupo y lo que tiene ahora);
 *   · se VE en el plan del atleta y en la ficha del grupo con la misma frase,
 *     corta y con SOLO lo que cambia («Luis · mar · Carrera Z5 → Carrera Z2»,
 *     «Luis · Carrera Z5 · mar → jue», «Luis · mar · Carrera Z5 · quitado»);
 *   · «Aplicar» no lo vuelve a pisar (aplicar-plan.ts);
 *   · «Volver a lo del grupo» lo deshace con un clic.
 *
 * La HORA puesta a mano también lo es (26-oct-2026): antes un «Aplicar»
 * posterior le ponía la del grupo encima. Y la marca «Opcional» puesta a mano
 * (M6, decisión del dueño 20-dic-2026: «manda la marca del atleta»): sin
 * registrarla, el siguiente «Aplicar» le ponía la del hueco al reemplazar.
 *
 * Lo que NO es un cambio individual: marcarla hecha/saltada (lo hace el
 * atleta), el feedback, que el atleta cambie de nivel (eso re-resuelve el
 * hueco, no lo desvincula), y guardar sin cambiar nada (`hayDiferencia`: ni
 * se registra ni se enseña).
 *
 * Lo llaman `plan-del-grupo-escritura.ts` (al registrar) y las pantallas
 * (plan del atleta, ficha del grupo).
 */

import { formatDuration, formatVolume } from "@/lib/format";
import { horaHHMM } from "./aplicar-plan";
import { nombreDelDia } from "./dia-del-hueco";

export type TipoDeCambio = "quitado" | "cambiado" | "movido";

/** Lo que el entrenador hizo sobre la fila, tal como lo ve el camino que lo hizo. */
export type GestoSobreLaFila =
  /** Editar la estructura, el calentamiento, cambiar el entreno por otro. */
  | "editar"
  /** Moverla de día (arrastrar). */
  | "mover"
  /** Quitarla o borrarla. */
  | "quitar";

export function tipoDeCambio(gesto: GestoSobreLaFila): TipoDeCambio {
  if (gesto === "quitar") return "quitado";
  if (gesto === "mover") return "movido";
  return "cambiado";
}

/** Una foto corta de un entreno: lo que hace falta para nombrarlo y para saber si cambió. */
export interface FotoDeEntreno {
  fecha: string;
  titulo: string | null;
  workoutId: number | null;
  disciplina?: string | null;
  zona?: string | null;
  /** `override_warmup_session_id` / `override_cooldown_session_id` (ausentes en fotos antiguas). */
  calentamiento?: string | null;
  vueltaACalma?: string | null;
  /**
   * `planned_duration_s` / `planned_distance_m` (lo planificado del modal del
   * entreno; null = el del entreno). Ausentes en fotos antiguas.
   */
  duracionS?: number | null;
  distanciaM?: number | null;
  /** `scheduled_time` («HH:MM[:SS]»; null = sin hora). Ausente en fotos antiguas. */
  hora?: string | null;
  /** `opcional` (decisión 15). Ausente = no se sabe (fotos antiguas, o la marca no se tocó). */
  opcional?: boolean;
}

/**
 * Lo que `updateAssignment` puede cambiar de una fila, con el nombre de sus
 * columnas (solo importa qué claves vienen).
 */
export interface CambioDeLaFila {
  status?: unknown;
  athlete_feedback?: unknown;
  scheduled_time?: unknown;
  override_warmup_session_id?: unknown;
  override_cooldown_session_id?: unknown;
  planned_duration_s?: unknown;
  planned_distance_m?: unknown;
}

/**
 * ¿Este cambio de una fila es un cambio INDIVIDUAL frente al grupo (D3)? Lo
 * son el calentamiento, la vuelta a la calma, lo planificado (duración y
 * distancia) y la hora: «Aplicar» los tiene que respetar. Marcarla
 * hecha/saltada o el feedback, no. PURA.
 */
export function esCambioIndividual(c: CambioDeLaFila): boolean {
  return (
    c.scheduled_time !== undefined ||
    c.override_warmup_session_id !== undefined ||
    c.override_cooldown_session_id !== undefined ||
    c.planned_duration_s !== undefined ||
    c.planned_distance_m !== undefined
  );
}

/**
 * ¿Lo de ahora es distinto de lo que tenía el grupo? Quitar siempre lo es;
 * mover o editar, solo si cambia el día, el entreno, su texto, el
 * calentamiento, la vuelta a la calma, la duración, la distancia, la hora o la
 * marca «Opcional». Guardar
 * sin tocar nada no es un cambio individual. PURA.
 */
export function hayDiferencia(c: Pick<CambioRegistrado, "tipo" | "antes" | "despues">): boolean {
  if (c.tipo === "quitado" || !c.despues) return true;
  return diferencias(c.antes, c.despues).length > 0;
}

type Diferencia = "dia" | "entreno" | "calentamiento" | "vueltaACalma" | "duracion" | "distancia" | "hora" | "opcional";

function diferencias(a: FotoDeEntreno, d: FotoDeEntreno): Diferencia[] {
  const out: Diferencia[] = [];
  if (a.fecha !== d.fecha) out.push("dia");
  if ((a.workoutId ?? null) !== (d.workoutId ?? null) || (a.titulo ?? "").trim() !== (d.titulo ?? "").trim()) {
    out.push("entreno");
  }
  // Una foto antigua no los trae: desconocido no cuenta como cambio.
  if (a.calentamiento !== undefined && d.calentamiento !== undefined && a.calentamiento !== d.calentamiento) {
    out.push("calentamiento");
  }
  if (a.vueltaACalma !== undefined && d.vueltaACalma !== undefined && a.vueltaACalma !== d.vueltaACalma) {
    out.push("vueltaACalma");
  }
  if (a.duracionS !== undefined && d.duracionS !== undefined && (a.duracionS ?? null) !== (d.duracionS ?? null)) {
    out.push("duracion");
  }
  if (a.distanciaM !== undefined && d.distanciaM !== undefined && (a.distanciaM ?? null) !== (d.distanciaM ?? null)) {
    out.push("distancia");
  }
  if (a.hora !== undefined && d.hora !== undefined && horaHHMM(a.hora) !== horaHHMM(d.hora)) out.push("hora");
  if (a.opcional !== undefined && d.opcional !== undefined && a.opcional !== d.opcional) out.push("opcional");
  return out;
}

/** Lo que pesa de una sesión al compararla con la del grupo: su dosis y su hora. */
export interface DosisYHora {
  /** La duración que manda (la planificada, si no la del entreno); null = no se mide en tiempo. */
  duracionS: number | null;
  /** La distancia que manda (la planificada, si no la del entreno); null = no se mide en metros. */
  distanciaM: number | null;
  /** «HH:MM[:SS]»; null = sin hora; `undefined` = no se sabe (no se compara). */
  hora?: string | null;
}

/** Una diferencia de la vista previa de «Aplicar», ya escrita: «1h 30'» frente a «1h». */
export interface DiferenciaDeDosis {
  que: "duracion" | "distancia" | "hora";
  suyo: string;
  grupo: string;
}

/**
 * Lo que cambia entre lo que TIENE el atleta y lo que le daría el grupo: la
 * duración, la distancia y la hora, solo las distintas, escritas como en la
 * tarjeta; sin valor, «—». PURA.
 */
export function diferenciasDeDosis(suyo: DosisYHora, grupo: DosisYHora): DiferenciaDeDosis[] {
  const out: DiferenciaDeDosis[] = [];
  const o = (v: string | null) => v ?? "—";
  if ((suyo.duracionS ?? null) !== (grupo.duracionS ?? null)) {
    out.push({
      que: "duracion",
      suyo: o(suyo.duracionS != null ? formatDuration(suyo.duracionS) : null),
      grupo: o(grupo.duracionS != null ? formatDuration(grupo.duracionS) : null),
    });
  }
  if ((suyo.distanciaM ?? null) !== (grupo.distanciaM ?? null)) {
    out.push({
      que: "distancia",
      suyo: o(suyo.distanciaM != null ? formatVolume(suyo.distanciaM) : null),
      grupo: o(grupo.distanciaM != null ? formatVolume(grupo.distanciaM) : null),
    });
  }
  if (suyo.hora !== undefined && grupo.hora !== undefined) {
    const a = horaHHMM(suyo.hora);
    const b = horaHHMM(grupo.hora);
    if (a !== b) out.push({ que: "hora", suyo: o(a), grupo: o(b) });
  }
  return out;
}

/** Un override tal como se guarda (`group_slot_overrides`). */
export interface CambioRegistrado {
  tipo: TipoDeCambio;
  /** Lo que tenía el grupo para este atleta antes del PRIMER cambio. */
  antes: FotoDeEntreno;
  /** Lo que tiene ahora (null en una lápida). */
  despues: FotoDeEntreno | null;
  assignmentId: string | null;
  revisionVista: number;
}

const PESO: Record<TipoDeCambio, number> = { movido: 1, cambiado: 2, quitado: 3 };

/**
 * Funde un cambio nuevo con el que ya había para el mismo atleta y hueco. PURA.
 *   · `antes` es siempre lo del GRUPO (el del primer cambio): mover y luego
 *     editar no puede olvidar qué tenía el grupo.
 *   · el tipo es el más fuerte (quitado > cambiado > movido).
 *   · `revisionVista` es la del último gesto: lo que tenía delante al tocarlo.
 */
export function fundirCambio(
  previo: CambioRegistrado | null,
  nuevo: Omit<CambioRegistrado, "antes"> & { antes: FotoDeEntreno },
): CambioRegistrado {
  if (!previo) return { ...nuevo };
  const tipo = PESO[nuevo.tipo] >= PESO[previo.tipo] ? nuevo.tipo : previo.tipo;
  return {
    tipo,
    antes: previo.antes,
    despues: tipo === "quitado" ? null : nuevo.despues,
    assignmentId: tipo === "quitado" ? null : (nuevo.assignmentId ?? previo.assignmentId),
    revisionVista: Math.max(previo.revisionVista, nuevo.revisionVista),
  };
}

const NOMBRE_DISCIPLINA: Record<string, string> = {
  natacion: "Natación",
  ciclismo: "Bici",
  carrera: "Carrera",
  gimnasio: "Fuerza",
};

/** «lun», «mié», «sáb». */
function diaDe(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const dow = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); // 0 domingo
  return nombreDelDia(dow === 0 ? 7 : dow).slice(0, 3);
}

/** «Carrera Z5»: la disciplina y la zona; sin ellas, el nombre del entreno. */
function etiquetaCorta(f: FotoDeEntreno): string {
  if (f.disciplina) {
    const disc = NOMBRE_DISCIPLINA[f.disciplina] ?? f.disciplina;
    return f.zona ? `${disc} ${f.zona}` : disc;
  }
  return nombreDeEntreno(f);
}

/**
 * Lo que cambia entre dos notaciones: los trozos («; ») del medio que no
 * comparten, sin el principio y el final comunes. Sin nada en común, enteras.
 */
function trozoQueCambia(antes: string, ahora: string): [string, string] {
  const a = antes.split(";").map((t) => t.trim()).filter(Boolean);
  const b = ahora.split(";").map((t) => t.trim()).filter(Boolean);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const medio = (xs: string[]) => xs.slice(i, xs.length - j).join("; ");
  return [medio(a) || "—", medio(b) || "—"];
}

/** «Series Z5» / «Carrera Z5» / el título libre. PURA. */
export function nombreDeEntreno(f: FotoDeEntreno | null | undefined): string {
  if (!f) return "—";
  const titulo = f.titulo?.trim();
  if (titulo) return titulo;
  const disc = f.disciplina ? (NOMBRE_DISCIPLINA[f.disciplina] ?? f.disciplina) : "Entreno";
  return f.zona ? `${disc} ${f.zona}` : disc;
}

/**
 * La frase que se pinta, igual en el plan del atleta y en la ficha del grupo:
 * corta, y con SOLO lo que cambia. PURA.
 *   quitado → «Luis · mar · Carrera Z5 · quitado»
 *   movido  → «Luis · Carrera Z5 · mar → jue»
 *   otro entreno → «Luis · mar · Carrera Z5 → Carrera Z2» (o, con la misma
 *     disciplina y zona, el trozo de la notación que cambia: «7' prog → 5' prog»)
 *   calentamiento / vuelta a la calma → «Luis · mar · Carrera Z5 · calentamiento»
 *   duración / distancia / hora → «Luis · mar · Carrera Z5 · duración», «… · distancia», «… · hora»
 *   la marca «Opcional» → «Luis · mar · opcional» (o «… · no opcional»)
 */
export function fraseDeCambio(nombre: string, c: Pick<CambioRegistrado, "tipo" | "antes" | "despues">): string {
  const antes = c.antes;
  const que = etiquetaCorta(antes);
  if (c.tipo === "quitado" || !c.despues) return `${nombre} · ${diaDe(antes.fecha)} · ${que} · quitado`;
  const ahora = c.despues;
  const cambia = diferencias(antes, ahora);
  const partes: string[] = [];
  if (cambia.includes("entreno")) {
    const queAhora = ahora.disciplina || ahora.zona ? etiquetaCorta({ ...antes, ...ahora }) : null;
    if (queAhora && queAhora !== que) partes.push(`${que} → ${queAhora}`);
    else if ((antes.titulo ?? "").trim() && (ahora.titulo ?? "").trim() && antes.titulo!.trim() !== ahora.titulo!.trim()) {
      const [de, a] = trozoQueCambia(antes.titulo!, ahora.titulo!);
      partes.push(`${que}: ${de} → ${a}`);
    } else if ((antes.titulo ?? "").trim() && (antes.titulo ?? "").trim() === (ahora.titulo ?? "").trim()) {
      partes.push(`${que} · otra versión`);
    } else partes.push(`${que} → ${nombreDeEntreno(ahora)}`);
  }
  if (cambia.includes("calentamiento")) partes.push("calentamiento");
  if (cambia.includes("vueltaACalma")) partes.push("vuelta a la calma");
  if (cambia.includes("duracion")) partes.push("duración");
  if (cambia.includes("distancia")) partes.push("distancia");
  if (cambia.includes("hora")) partes.push("hora");
  if (cambia.includes("opcional")) partes.push(ahora.opcional ? "opcional" : "no opcional");
  const dia = cambia.includes("dia") ? `${diaDe(antes.fecha)} → ${diaDe(ahora.fecha)}` : diaDe(antes.fecha);
  if (partes.length === 0) return `${nombre} · ${que} · ${dia}`;
  return `${nombre} · ${dia} · ${partes.join(" · ")}`;
}

/** Estado de una fila del atleta frente al grupo, para la marca de la tarjeta. */
export type EstadoFrenteAlGrupo =
  /** Viene del grupo y sigue vinculada. */
  | "del_grupo"
  /** La cambiaste tú (o la moviste): el grupo no la vuelve a pisar. */
  | "cambiado"
  /** La cambiaste tú y DESPUÉS el grupo cambió el hueco: hay que decidir. */
  | "conflicto";

export function estadoFrenteAlGrupo(
  override: Pick<CambioRegistrado, "revisionVista"> | null,
  revisionDelHueco: number | null,
): EstadoFrenteAlGrupo {
  if (!override) return "del_grupo";
  if (revisionDelHueco != null && revisionDelHueco > override.revisionVista) return "conflicto";
  return "cambiado";
}
