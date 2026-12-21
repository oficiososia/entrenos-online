/**
 * LO QUE PIDE QUIEN ABRE LA VENTANA «METER UN ENTRENO» — el contrato entre las
 * puertas (rejilla, pantalla de niveles, «+ Nuevo», copiloto, planificación y
 * la hoja) y la ventana (`ventana-de-entreno.tsx`). El panel lateral que lo
 * tenía se retiró en la fase 10, y su nombre viejo (`escribir-entreno-panel.tsx`)
 * el 21-dic, cuando «Escribir otro» pasó a importar la ventana.
 */

import type { DisciplineCode } from "@/lib/workouts/parser";

/**
 * De dónde viene el texto. `propuesta` = una derivada de la REJILLA que él
 * guarda tal cual: se firma `coach_approved`, que desde el 15-oct cuenta como
 * SUYO (`esDelEntrenador`). `maquina` (un peldaño de máquina) y `copiloto` (lo
 * que prepara el copiloto) guardados tal cual siguen siendo de máquina. Si lo
 * toca, pasa a `escrito`.
 */
export type OrigenDelTexto = "escrito" | "dictado" | "pegado" | "ia" | "propuesta" | "maquina" | "copiloto";

/** Disciplina · zona · objetivo · nivel: el bloque (su palabra) y el nivel. */
export interface CoordenadaFija {
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  objetivoNombre?: string;
  nivel: number;
  /** `workout_blocks.id` de ese nivel, si ya existe: para medir el calendario. */
  blockId?: number | null;
}

/**
 * La casilla [su «celda»] que ha tocado en la rejilla del nivel: en qué
 * columna, de qué peldaño sale y las otras derivadas de esa columna.
 */
export interface CasillaTocada {
  /** La cabecera de la columna: «−vol», «−dens», «tuyo», «+dens», «+vol». */
  eje: string;
  /** El peldaño de su fila: se ofrece sustituirlo. */
  de: { indice: number; texto: string };
  /**
   * Todas las derivadas de esa columna, la tocada incluida (sale marcada): se
   * cambia de una a otra sin cerrar. Vacío al tocar «tuyo».
   */
  delEje: string[];
  /** Las de `delEje` que son «nuevas» (no guardadas): solo ésas se pueden descartar. */
  nuevas?: string[];
}

export interface PeticionDeEscribir {
  /** Sin coordenada: él la elige (o la trae el título de lo pegado). */
  coordenada?: CoordenadaFija;
  casilla?: CasillaTocada;
  /** Texto con el que se abre (el copiloto lo trae relleno). */
  texto?: string;
  origen?: OrigenDelTexto;
  /** Una línea de quien lo abre (p. ej. el copiloto explicando qué ha puesto). */
  nota?: string;
  /** Se ha guardado (o deshecho): quien lo abrió tiene que releer. */
  onGuardado?: () => void;
  /**
   * Quien lo abre se queda con el peldaño recién escrito (la planificación lo
   * pone en su semana). Con esto, al guardar el panel se cierra y NO ofrece
   * bajar a otros niveles.
   */
  onEscrito?: (escrito: PeldanoEscritoEnElPanel) => void;
}

/** El peldaño que acaba de guardar el panel, con su celda y su nivel. */
export interface PeldanoEscritoEnElPanel {
  workoutId: number;
  blockId: number;
  variationIndex: number;
  disciplina: DisciplineCode;
  zona: string;
  objetivo: string;
  nivel: number;
}
