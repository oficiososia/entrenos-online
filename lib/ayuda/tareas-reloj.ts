/**
 * tareas-reloj.ts — Las tareas de ayuda de Reloj e intervals.icu: traer sus
 * actividades sin esperar, ver lo planificado frente a lo hecho (con «marcado
 * sin datos ≈») y comprobar si le llegan los entrenos al reloj. Escritas
 * contra la ficha del atleta (`/athletes/[id]`, su tarjeta de intervals.icu) y
 * su temporada (`/athletes/[id]/temporada`). Mismo formato que
 * `tareas-atletas.ts`; las junta `tareas.ts`.
 */

import type { PasoDeAyuda, TareaDeAyuda } from "@/lib/ayuda/tipos";

/** Opcional: si ya está en su ficha o en su temporada, se salta. */
const ABRIR_SU_FICHA: PasoDeAyuda = { donde: "atletas-fila", frase: "Abre su ficha.", opcional: true };

const SU_FICHA = ["/athletes", "/athletes/[id]", "/athletes/[id]/temporada"];

export const TAREAS_DEL_RELOJ: TareaDeAyuda[] = [
  {
    id: "reloj-traer-actividades",
    seccion: "reloj",
    titulo: "Traer sus actividades ahora",
    empieza: "/athletes",
    pantallas: SU_FICHA,
    palabras: ["traer", "actividades", "sincronizar", "garmin", "hecho", "importar", "ahora"],
    pasos: [
      ABRIR_SU_FICHA,
      { donde: "icu-buscar", frase: "¿Sin enlazar? Toca antes «Buscar su cuenta».", avanza: "siguiente", opcional: true },
      { donde: "icu-traer", frase: "Toca «Traer»: no hace falta esperar a la noche." },
      { donde: "pestana-actividades", frase: "Lo traído sale en «Actividades» y en su semana.", avanza: "siguiente" },
    ],
  },
  {
    id: "reloj-planificado-y-hecho",
    seccion: "reloj",
    titulo: "Ver lo planificado frente a lo hecho",
    empieza: "/athletes",
    pantallas: SU_FICHA,
    palabras: ["hecho", "planificado", "cumplido", "marcado", "sin datos", "≈", "comparar"],
    pasos: [
      ABRIR_SU_FICHA,
      { donde: "pestana-temporada", frase: "Toca «Temporada»." },
      { donde: "semana-entreno", frase: "Toca un entreno de su semana." },
      { donde: "planificado-hecho", frase: "A la izquierda lo planificado, a la derecha lo hecho.", avanza: "siguiente" },
      {
        donde: "planificado-sin-datos",
        frase: "«Marcado sin datos»: lo hecho es lo planificado, con «≈».",
        avanza: "siguiente",
        opcional: true,
      },
    ],
  },
  {
    id: "reloj-comprobar-que-le-llega",
    seccion: "reloj",
    titulo: "Comprobar si le llegan los entrenos al reloj",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["reloj", "garmin", "coros", "llega", "no le llega", "intervals", "comprobar"],
    pasos: [
      ABRIR_SU_FICHA,
      { donde: "ficha-conexiones", frase: "Su conexión con intervals.icu.", avanza: "siguiente" },
      { donde: "icu-comprobar", frase: "Toca «Comprobar ahora»." },
      { donde: "icu-estado", frase: "Aquí ves si el entreno le baja al reloj.", avanza: "siguiente" },
    ],
  },
  {
    // Nov-2026: intervals.icu exige que el atleta permita a las apps de su
    // entrenador leer sus datos. Solo lo cambia él, en su intervals.icu.
    id: "reloj-permiso-de-apps",
    seccion: "reloj",
    titulo: "Si intervals.icu no te deja ver a un atleta",
    empieza: "/athletes",
    pantallas: ["/athletes", "/athletes/[id]"],
    palabras: ["403", "permiso", "no te deja", "acceso", "apps", "settings", "no le llegan"],
    pasos: [
      ABRIR_SU_FICHA,
      {
        donde: "ficha-conexiones",
        frase: "Él, en intervals.icu: Settings → Apps y pon «Your coaches».",
        avanza: "siguiente",
      },
      { donde: "icu-comprobar", frase: "Cuando lo cambie, toca «Comprobar ahora»." },
    ],
  },
];
