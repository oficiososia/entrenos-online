/**
 * cambios-del-atleta.ts — LO QUE EL ENTRENADOR CAMBIA A MANO EN UN ATLETA
 * sobre un hueco del grupo, y cómo se dice (D3 + petición literal del dueño,
 * 13-oct-2026: «si a un atleta del grupo le estoy cambiando la carrera de
 * series de los martes por otra cosa, que se vea»). Puro: sin BD.
 *
 * Un cambio individual NO se pierde ni se esconde:
 *   · se REGISTRA (una fila de `group_slot_overrides`: quitado / cambiado /
 *     movido, con lo que tenía el grupo y lo que tiene ahora);
 *   · se VE en el plan del atleta y en la ficha del grupo con la misma frase
 *     («Cambiado para Luis: el grupo tenía Series Z5 el martes → ahora
 *     Rodaje Z2 el martes»);
 *   · «Aplicar» no lo vuelve a pisar (aplicar-plan.ts);
 *   · «Volver a lo del grupo» lo deshace con un clic.
 *
 * Lo que NO es un cambio individual: marcarla hecha/saltada (lo hace el
 * atleta), el feedback, y que el atleta cambie de nivel (eso re-resuelve el
 * hueco, no lo desvincula).
 *
 * Lo llaman `plan-del-grupo-escritura.ts` (al registrar) y las pantallas
 * (plan del atleta, ficha del grupo).
 */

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

/** Una foto corta de un entreno: lo que hace falta para nombrarlo. */
export interface FotoDeEntreno {
  fecha: string;
  titulo: string | null;
  workoutId: number | null;
  disciplina?: string | null;
  zona?: string | null;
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

function diaDe(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const dow = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); // 0 domingo
  return nombreDelDia(dow === 0 ? 7 : dow);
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
 * La frase que se pinta, igual en el plan del atleta y en la ficha del grupo.
 * PURA.
 *   cambiado → «Cambiado para Luis: el grupo tenía Series Z5 el martes → ahora Rodaje Z2 el martes»
 *   movido   → «Movido para Luis: el grupo tenía Series Z5 el martes → ahora el jueves»
 *   quitado  → «Quitado para Luis: el grupo tenía Series Z5 el martes»
 */
export function fraseDeCambio(nombre: string, c: Pick<CambioRegistrado, "tipo" | "antes" | "despues">): string {
  const grupo = `el grupo tenía ${nombreDeEntreno(c.antes)} el ${diaDe(c.antes.fecha)}`;
  if (c.tipo === "quitado") return `Quitado para ${nombre}: ${grupo}`;
  if (c.tipo === "movido" && c.despues) {
    const mismo = nombreDeEntreno(c.despues) === nombreDeEntreno(c.antes);
    return mismo
      ? `Movido para ${nombre}: ${grupo} → ahora el ${diaDe(c.despues.fecha)}`
      : `Cambiado para ${nombre}: ${grupo} → ahora ${nombreDeEntreno(c.despues)} el ${diaDe(c.despues.fecha)}`;
  }
  const ahora = c.despues ? `${nombreDeEntreno(c.despues)} el ${diaDe(c.despues.fecha)}` : "otra cosa";
  return `Cambiado para ${nombre}: ${grupo} → ahora ${ahora}`;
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
