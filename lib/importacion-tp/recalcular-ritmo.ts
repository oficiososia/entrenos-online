/**
 * RECALCULAR EL RITMO GUARDADO de las carreras de TrainingPeaks desde sus
 * ficheros .FIT — qué filas de `trainingpeaks_mmp` cambian si se vuelve a
 * contar su `ritmo` con la cuenta de hoy (`ritmoDeRegistrosFit`, la de la
 * curva de picos de «Carga»).
 *
 * Por qué existe: lo guardado entre el 20 y el 23-oct se contó con cada
 * muestra de la «grabación inteligente» del reloj como 1 s (arreglado el
 * 25-oct en `mejoresDeVelocidad`). Una carrera de 19 km se quedaba en 5 km, y
 * a tres atletas no les salía NI UN 10 km aunque tienen más de cien carreras
 * de más de 10 km. Volver a dar el ZIP en el importador lo corrige
 * (`ritmoQueCorrige` en `completarLoQueFalta`); esto es lo mismo para quien
 * tenga los ZIP en el disco, sin pasar por la pantalla.
 *
 * Las MISMAS reglas que el importador: casar con `casarEntrenos` contra las
 * sesiones guardadas del atleta, y corregir con `ritmoQueCorrige` (o rellenar
 * el ritmo vacío de una fila que ya existe). Una sesión SIN fila en
 * `trainingpeaks_mmp` no se crea aquí (la fila lleva el sello de una
 * importación): se cuenta y se deja para el importador.
 *
 * Puro. Lo llama `scripts/recalcular-ritmo-tp.ts` (la lectura y la escritura).
 */
import type { RitmoGuardado } from "@/lib/actividades/mejores-marcas";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { casarEntrenos, type EntrenoACasar, type SesionACasar } from "./casar-entrenos";
import { ritmoQueCorrige } from "./pasada-entrenos";

/** De un fichero leído, lo que hace falta: con qué casa y su ritmo de hoy. */
export interface EntrenoConRitmo extends EntrenoACasar {
  ritmo?: RitmoGuardado | null;
}

/** Una fila de `trainingpeaks_mmp` a la que cambiarle el ritmo. */
export interface CambioDeRitmo {
  actividadId: string;
  dia: string;
  antes: RitmoGuardado | null;
  despues: RitmoGuardado;
}

export interface PlanDeRitmo {
  cambios: CambioDeRitmo[];
  /** Carreras casadas con su fila y el mismo ritmo: nada que hacer. */
  iguales: number;
  /** Carreras casadas cuya sesión no tiene fila en `trainingpeaks_mmp` (las guarda el importador). */
  sinFila: number;
  /** Carreras con ritmo que no casan con ninguna sesión guardada. */
  sinCasar: number;
}

/**
 * Qué filas cambian. `entrenos`: TODOS los ficheros del atleta, sin copias
 * (el casado es uno a uno: un fichero que no es carrera también ocupa su
 * sesión). `guardados`: el ritmo de cada fila de `trainingpeaks_mmp` por id de
 * sesión (`null` = la fila existe sin ritmo); una sesión que no está = sin fila.
 */
export function planDeRitmo(
  entrenos: readonly EntrenoConRitmo[],
  sesiones: readonly SesionACasar[],
  guardados: ReadonlyMap<string, RitmoGuardado | null>,
): PlanDeRitmo {
  const casados = casarEntrenos(entrenos, sesiones);
  const porId = new Map(sesiones.map((s) => [s.id, s]));
  const plan: PlanDeRitmo = { cambios: [], iguales: 0, sinFila: 0, sinCasar: 0 };
  entrenos.forEach((e, i) => {
    const nuevo = e.ritmo ?? null;
    if (!nuevo || sportToDiscipline(e.deporte) !== "carrera") return;
    const id = casados[i];
    if (id == null) {
      plan.sinCasar++;
      return;
    }
    if (!guardados.has(id)) {
      plan.sinFila++;
      return;
    }
    const antes = guardados.get(id) ?? null;
    if (antes == null || ritmoQueCorrige(antes, nuevo)) {
      plan.cambios.push({ actividadId: id, dia: porId.get(id)?.dia ?? e.dia, antes, despues: nuevo });
    } else plan.iguales++;
  });
  plan.cambios.sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0));
  return plan;
}

/** La distancia más larga (m) de un ritmo guardado, o 0. */
export function distanciaMaxima(r: RitmoGuardado | null | undefined): number {
  return r ? Math.max(0, ...Object.keys(r).map(Number)) : 0;
}
