/**
 * CALENTAMIENTOS DE CARRERA — reexporta el motor de `lib/ai/bike/`.
 *
 * `docs/ESTRUCTURA.md` promete `lib/ai/bike/` y `lib/ai/run/` como carpetas
 * hermanas, y esta existe para que un import por `@/lib/ai/run/…` encuentre lo
 * que espera. Pero NO hay dos motores, y no es un descuido:
 *
 * La doctrina de calentamiento de bici y de carrera es LA MISMA, medida:
 * dos papeles (entrada + aproximación), 1,5 tramos de media, cero técnica
 * (0 de 147 sesiones de bici, 1 de 228 de carrera), misma unidad (segundos) y
 * el mismo `BIKE_RUN_WARMUP_SCALING`. Escribir el mismo generador dos veces
 * para que las carpetas hicieran juego crearía dos versiones de una regla que
 * divergirían en el primer arreglo que se aplicase solo a una.
 *
 * La disciplina entra como PARÁMETRO (`discipline: "ciclismo" | "carrera"`), y
 * sí cambia lo que toca: la notación de carrera admite metros y la de bici
 * potencia (`PZ`), y el parser las lee distinto. El día que se mida una
 * diferencia de DOCTRINA entre ambas, este fichero deja de ser un reexport y
 * pasa a ser el motor de carrera.
 */

export {
  proposeBikeRunWarmups,
  construirPromptBikeRun,
  duracionDeEstructura,
  leerTramo,
  mencionaTecnica,
  zonaPicoDeEstructura,
  type BikeRunWarmupOpts,
  type BikeRunWarmupParams,
  type BikeRunWarmupProposal,
  type BikeRunWarmupResult,
  type DisciplinaTiempo,
} from "@/lib/ai/bike/warmup-proposals";
