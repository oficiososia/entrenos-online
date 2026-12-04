/**
 * LA BANDEJA DE COMPETICIONES, la parte PURA (sin `server-only`): pestañas,
 * orden, búsqueda y cuentas. La usan la página de la bandeja (servidor), el
 * componente `components/competiciones/bandeja.tsx` (cliente) y
 * `motor/queries.ts` (el contador del menú). Las lecturas viven en `queries.ts`.
 */
import type { FaseDeLaBandeja } from "./ciclo";
import type { Canal, FilaDeLaBandeja, ResultadoDeEntrega } from "./queries";

/** Las pestañas de la bandeja (§5.1). */
export type GrupoDeLaBandeja = "por_revisar" | "solicitados" | "aprobados" | "entregados" | "guias" | "todo";

export const GRUPO_DE_LA_FASE: Record<FaseDeLaBandeja, Exclude<GrupoDeLaBandeja, "guias" | "todo"> | null> = {
  generando: "por_revisar",
  borrador: "por_revisar",
  en_revision: "por_revisar",
  d7_por_revisar: "por_revisar",
  error: "por_revisar",
  solicitado: "solicitados",
  aprobado: "aprobados",
  entregado: "entregados",
  salio_sola: "entregados",
  // (52) Entregada sin revisar: ya la tiene la persona, pero le toca al entrenador mirarla.
  sin_revisar: "por_revisar",
  // (55) Programada: aún puede detenerla o revisarla antes de su hora.
  programada: "por_revisar",
  rechazado: null,
};

/** Orden de las fases en «Todo»: primero lo que le toca hacer al entrenador. */
const PRIORIDAD_DE_LA_FASE: Record<FaseDeLaBandeja, number> = {
  d7_por_revisar: 0,
  error: 1,
  sin_revisar: 2,
  programada: 3,
  en_revision: 4,
  borrador: 5,
  generando: 6,
  solicitado: 7,
  aprobado: 8,
  entregado: 9,
  salio_sola: 10,
  rechazado: 11,
};

/**
 * ¿Le llegó a la persona esa entrega? La MISMA regla con la que
 * `informe_entregar` pasa la versión a la fila (migración 32): por Nexo
 * SIEMPRE (el resultado es el del aviso push; sin avisos activados, lo ve
 * igual al abrir la app), por correo o PDF solo con «ok». La columna «Canal»
 * de la bandeja sale de aquí (QA 29-nov: una entrega por Nexo sin avisos
 * salía «—»). El correo que dice el entrenador que mandó él
 * (`enviado_por_entrenador`, migración 44) también pasa a la fila.
 */
export const llegoALaPersona = (canal: Canal, resultado: ResultadoDeEntrega): boolean => canal === "nexo" || resultado === "ok" || resultado === "enviado_por_entrenador";

/**
 * Por dónde le llegó, para la columna «Canal» de «Entregados»: el canal y,
 * aparte, el correo que mandó el entrenador desde su buzón (sin prueba de
 * envío: «Correo (lo envió el entrenador)», `VIA` de `etiquetas.ts`).
 */
export type ViaDeEntrega = Canal | "correo_del_entrenador";
export const viaDeLaEntrega = (canal: Canal, resultado: ResultadoDeEntrega): ViaDeEntrega =>
  canal === "correo" && resultado === "enviado_por_entrenador" ? "correo_del_entrenador" : canal;

/**
 * ¿Está aprobado y por ENVIAR POR CORREO? (decisión del dueño, 29-nov: sin envío
 * automático, el correo lo manda el entrenador). Una guía aprobada y sin la entrega
 * apuntada: en «Aprobados» con «por enviar» hasta que marque «Marcar como enviado
 * por correo» (`para-enviar-tu.tsx`; la entrega `correo` + `enviado_por_entrenador`
 * la pasa a la fila y sale en «Entregados»). Una petición pública ya no va por correo
 * (migración 41): se entrega «En su enlace» (`nexo`) o en PDF, como «Entregar ›».
 */
export const porEnviarPorCorreo = (f: Pick<FilaDeLaBandeja, "fase" | "tipo" | "destinatario">): boolean => f.fase === "aprobado" && f.tipo === "guia";

export const esPendiente = (fase: FaseDeLaBandeja) => GRUPO_DE_LA_FASE[fase] === "por_revisar" || GRUPO_DE_LA_FASE[fase] === "solicitados";

/** Las filas de una pestaña, en el orden de la bandeja: fase y, dentro, días a la carrera (las pasadas, al final). */
export function filasDelGrupo(filas: readonly FilaDeLaBandeja[], grupo: GrupoDeLaBandeja): FilaDeLaBandeja[] {
  const dentro = filas.filter((f) =>
    grupo === "todo" ? true : grupo === "guias" ? f.tipo === "guia" : GRUPO_DE_LA_FASE[f.fase] === grupo,
  );
  const clave = (d: number | null) => (d === null ? 1e6 : d < 0 ? 1e5 - d : d);
  return dentro.sort((a, b) => PRIORIDAD_DE_LA_FASE[a.fase] - PRIORIDAD_DE_LA_FASE[b.fase] || clave(a.dias) - clave(b.dias) || a.carrera.nombre.localeCompare(b.carrera.nombre));
}

/** ¿Está la fila en esa pestaña? (una guía está en la suya y en la de su fase). */
export const estaEnElGrupo = (f: Pick<FilaDeLaBandeja, "fase" | "tipo">, grupo: GrupoDeLaBandeja): boolean =>
  grupo === "todo" || (grupo === "guias" ? f.tipo === "guia" : GRUPO_DE_LA_FASE[f.fase] === grupo);

/** La pestaña donde vive una fila (la de su fase; un rechazado solo está en «Todo»). */
export const pestanaDe = (f: Pick<FilaDeLaBandeja, "fase">): GrupoDeLaBandeja => GRUPO_DE_LA_FASE[f.fase] ?? "todo";

/**
 * Lo que enseña la bandeja: sin buscar, las filas de la pestaña; buscando, en
 * TODAS las pestañas (QA 2.3: buscar a alguien ya entregado desde «Por
 * revisar» no puede dar «Nada.»), y cada una dice luego en cuál está.
 */
export function filasDeLaBusqueda(filas: readonly FilaDeLaBandeja[], grupo: GrupoDeLaBandeja, busca: string): FilaDeLaBandeja[] {
  const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const q = sinTildes(busca.trim());
  if (!q) return filasDelGrupo(filas, grupo);
  return filasDelGrupo(filas, "todo").filter((f) => sinTildes(`${f.destinatario.nombre} ${f.carrera.nombre} ${f.carrera.ciudad ?? ""}`).includes(q));
}

export function cuentasPorGrupo(filas: readonly FilaDeLaBandeja[]): Record<GrupoDeLaBandeja, number> {
  const c: Record<GrupoDeLaBandeja, number> = { por_revisar: 0, solicitados: 0, aprobados: 0, entregados: 0, guias: 0, todo: filas.length };
  for (const f of filas) {
    const g = GRUPO_DE_LA_FASE[f.fase];
    if (g) c[g] += 1;
    if (f.tipo === "guia") c.guias += 1;
  }
  return c;
}


/**
 * (55) Las PROGRAMADAS (`leerProgramadas`): un borrador de la versión que sale
 * sola a su hora pasa a «programada», con la hora. Solo si lo abierto es ESA
 * versión (si el entrenador abrió otra encima, manda lo suyo). Puro.
 */
export function conLasProgramadas(filas: readonly FilaDeLaBandeja[], programadas: ReadonlyMap<string, { n: number; entregar_a: string }>): FilaDeLaBandeja[] {
  return filas.map((f) => {
    const p = programadas.get(f.id);
    return p && f.fase === "borrador" && f.abierta === p.n ? { ...f, fase: "programada" as const, entregar_a: p.entregar_a } : f;
  });
}
