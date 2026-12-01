/**
 * LA PREVISIÓN DE D-2: el contrato con la base y las formas (migración
 * 20261201220000_prevision.sql, la 47). Una FOTO por expediente entregado:
 * el tiempo nuevo (`ClimaDelInforme`, la forma que ya pintan el A4, Nexo y la
 * guía), la estructura que se mandaría y qué cambia. La persona no ve nada
 * hasta que el entrenador la envía (`servidor.ts`).
 *
 * Puro y sin servidor. Lo usan el cron (`pasada.ts`), el servidor del
 * entrenador (`servidor.ts`) y la tarjeta (`components/competiciones/prevision-actualizada.tsx`).
 */
import type { ClimaDelInforme } from "../modelo";
import type { CambioMaterial, CambiosEntreVersiones } from "../motor/ciclo";
import type { EstructuraDelInforme } from "../motor/preparar";

/** Las RPC de la 47. */
export const RPC_PREVISION = {
  /** SECRETO: los expedientes entregados con la carrera en la ventana, con su última foto. */
  paraPrevision: "informes_carrera_para_prevision",
  /** SECRETO: guarda la foto (sustituye la pendiente). */
  guardar: "informe_prevision_guardar",
  /** SECRETO: las pendientes de carreras pasadas, caducadas. */
  caducar: "informes_carrera_previsiones_caducar",
  /** ENTRENADOR: aprobada · en_revision · descartada. */
  decidir: "informe_prevision_decidir",
} as const;

export const TABLA_PREVISIONES = "informes_carrera_previsiones";

export const ESTADOS_DE_PREVISION = ["pendiente", "aprobada", "en_revision", "descartada", "sustituida", "caducada"] as const;
export type EstadoDePrevision = (typeof ESTADOS_DE_PREVISION)[number];

/**
 * Qué pide al entrenador:
 *   · `solo_tiempo`: cambia el tiempo, ningún consejo → un toque, «Enviar previsión»;
 *   · `cambia_consejo`: cambia algún consejo (bebida, hidratos, sodio, ritmo,
 *     neopreno, tomas, el aviso de calor…) → lo ve y «Aprobar y enviar»;
 *   · `revisar`: hay algo que no es del tiempo y que nadie ha visto (prosa
 *     que ya no vale, una enmienda en conflicto, un texto que no pasa, la
 *     organización cambió algo) → se abre como versión y se revisa entera.
 */
export const TIPOS_DE_PREVISION = ["solo_tiempo", "cambia_consejo", "revisar"] as const;
export type TipoDePrevision = (typeof TIPOS_DE_PREVISION)[number];

/** El tiempo de SU ventana (de su salida a su llegada; sin ventana, la de la carrera). */
export interface TiempoDeLaVentana {
  /** Las horas de la previsión que entran (0 con el tiempo típico, que no tiene horas). */
  horas: number;
  aire_min_c: number | null;
  aire_max_c: number | null;
  sensacion_max_c: number | null;
  viento_max_kmh: number | null;
  racha_max_kmh: number | null;
  /** La lluvia sumada de esas horas. */
  lluvia_mm: number | null;
  lluvia_prob_max: number | null;
  humedad_max_pct: number | null;
  wbgt_c: number | null;
}

export const CLAVES_DEL_TIEMPO = ["aire", "sensacion", "wbgt", "viento", "racha", "lluvia", "lluvia_prob", "humedad"] as const;
export type ClaveDelTiempo = (typeof CLAVES_DEL_TIEMPO)[number];

/** Una fila de la tabla antes → ahora. `aire` lleva además el mínimo. */
export interface FilaDelTiempo {
  clave: ClaveDelTiempo;
  antes: number | null;
  ahora: number | null;
  antes_min?: number | null;
  ahora_min?: number | null;
  /** ¿Se movió más que su umbral (`UMBRALES_DEL_TIEMPO`)? */
  cambia: boolean;
}

/** Un consejo que cambia: lo que la persona HACE (las claves de `cambiosEntreVersiones` y los avisos materiales). */
export type ClaveDeConsejo = "hidratos_g_h" | "hidratacion" | "sodio" | "ritmo_s" | "neopreno" | "tomas" | "aviso_nuevo" | "aviso_fuera";
export interface ConsejoQueCambia {
  clave: ClaveDeConsejo;
  /** En `aviso_nuevo` / `aviso_fuera`, la clave del aviso (`calor_previsto`…). */
  aviso?: string;
  antes?: unknown;
  ahora?: unknown;
  /** Se enseña pero NO cuenta como consejo que cambia (el tiempo previsto, menos de `R10.d2_ritmo_minimo_s`). */
  menor?: boolean;
}

/** Lo que enseña la tarjeta: solo claves y números (G-01: ni un texto de nadie). */
export interface ResumenDeLaPrevision {
  dias_antes: number;
  /** Su ventana: de su salida (su oleada) a su llegada con el tiempo más lento. `null` = la de la carrera. */
  ventana: { salida: string; llegada: string; oleada: number | null } | null;
  origen_antes: "tipico" | "prevision" | null;
  consultado_antes: string | null;
  antes: TiempoDeLaVentana | null;
  ahora: TiempoDeLaVentana | null;
  filas: FilaDelTiempo[];
  consejos: ConsejoQueCambia[];
  /** Lo material (`cambioMaterial`, D1). */
  motivos: CambioMaterial[];
  tipo: TipoDePrevision;
}

/** Lo que se guarda: la foto entera (`informe_prevision_guardar`). */
export interface ContenidoDeLaPrevision {
  fecha_carrera: string;
  dias_antes: number;
  clima: ClimaDelInforme;
  /** La versión que se mandaría (sin las enmiendas: se ponen al aprobar), con sus versiones de reglas y motor. */
  estructura: EstructuraDelInforme & { reglas_version: string; motor_version: string | null };
  cambios: CambiosEntreVersiones;
  /** Las enmiendas vigentes que quedan en conflicto al arrastrarlas (ids). */
  conflictos: string[];
  resumen: ResumenDeLaPrevision;
  tipo: TipoDePrevision;
  consultado_at: string | null;
}

/** La última foto de un expediente (la que trae `informes_carrera_para_prevision`). */
export interface UltimaPrevision {
  id: string;
  estado: EstadoDePrevision;
  base_version: number;
  tipo: TipoDePrevision;
  creada_at: string;
}

/** Una fila de `informes_carrera_previsiones` como la lee el entrenador (RLS). */
export interface PrevisionGuardada {
  id: string;
  informe_id: string;
  base_version: number;
  fecha_carrera: string;
  dias_antes: number;
  clima: ClimaDelInforme;
  /** `{}` en cuanto se decide. */
  estructura: Partial<ContenidoDeLaPrevision["estructura"]>;
  cambios: CambiosEntreVersiones | null;
  conflictos: string[];
  resumen: ResumenDeLaPrevision;
  tipo: TipoDePrevision;
  estado: EstadoDePrevision;
  version_n: number | null;
  consultado_at: string | null;
  creada_at: string;
}

export const COLUMNAS_DE_LA_PREVISION =
  "id, informe_id, base_version, fecha_carrera, dias_antes, clima, estructura, cambios, conflictos, resumen, tipo, estado, version_n, consultado_at, creada_at";

/** Sin la estructura (que pesa): la lista y la tarjeta. */
export const COLUMNAS_LIGERAS = "id, informe_id, base_version, fecha_carrera, dias_antes, clima, resumen, tipo, estado, version_n, consultado_at, creada_at";

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const deLista = <T extends string>(v: unknown, lista: readonly T[]): T | null => (typeof v === "string" && (lista as readonly string[]).includes(v) ? (v as T) : null);

/** Una fila de la base → `PrevisionGuardada`; `null` si le falta lo esencial. */
export function previsionDeFila(f: unknown): PrevisionGuardada | null {
  const o = objeto(f);
  if (!o || typeof o.id !== "string" || typeof o.informe_id !== "string") return null;
  const estado = deLista(o.estado, ESTADOS_DE_PREVISION);
  const tipo = deLista(o.tipo, TIPOS_DE_PREVISION);
  const resumen = objeto(o.resumen);
  const clima = objeto(o.clima);
  if (!estado || !tipo || !resumen || !clima || typeof o.base_version !== "number" || typeof o.fecha_carrera !== "string") return null;
  return {
    id: o.id,
    informe_id: o.informe_id,
    base_version: o.base_version,
    fecha_carrera: o.fecha_carrera,
    dias_antes: typeof o.dias_antes === "number" ? o.dias_antes : 0,
    clima: clima as unknown as ClimaDelInforme,
    estructura: (objeto(o.estructura) ?? {}) as PrevisionGuardada["estructura"],
    cambios: (objeto(o.cambios) as CambiosEntreVersiones | null) ?? null,
    conflictos: Array.isArray(o.conflictos) ? o.conflictos.filter((x): x is string => typeof x === "string") : [],
    resumen: resumen as unknown as ResumenDeLaPrevision,
    tipo,
    estado,
    version_n: typeof o.version_n === "number" ? o.version_n : null,
    consultado_at: typeof o.consultado_at === "string" ? o.consultado_at : null,
    creada_at: typeof o.creada_at === "string" ? o.creada_at : "",
  };
}

/** `ultima` de `informes_carrera_para_prevision` → `UltimaPrevision`; `null` si no hay o no se entiende. */
export function ultimaDe(v: unknown): UltimaPrevision | null {
  const o = objeto(v);
  if (!o || typeof o.id !== "string" || typeof o.base_version !== "number" || typeof o.creada_at !== "string") return null;
  const estado = deLista(o.estado, ESTADOS_DE_PREVISION);
  const tipo = deLista(o.tipo, TIPOS_DE_PREVISION);
  if (!estado || !tipo) return null;
  return { id: o.id, estado, base_version: o.base_version, tipo, creada_at: o.creada_at };
}
