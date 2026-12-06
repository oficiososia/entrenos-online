/**
 * LOS DATOS DEL PINTOR PERSONAL (`DatosDelInformePersonal`, de
 * `components/preparacion-carrera/informe-carrera.tsx`) a partir de una
 * versión: lo que se congela en ella (`entradas`: la foto de la carrera, las
 * respuestas, el entorno y los parámetros del entrenador; las cifras y las
 * secciones con sus enmiendas) más lo que pone quien llama (el día, para
 * quién, el entrenador y lo que solo se sabe en el servidor: el crédito del
 * tiempo, los mapas y la política de privacidad).
 *
 * UN SOLO SITIO para armarlos: la hoja para imprimir
 * (`app/(app)/competiciones/[id]/imprimir/page.tsx`, la versión aprobada) y la
 * revisión (`components/competiciones/revision.tsx`: sus pestañas «A4» y
 * «Nexo» y el PDF). Puro.
 */
import type { DatosDelInformePersonal } from "@/components/preparacion-carrera/informe-carrera";

import type { CifrasDelInforme, EntradasDelInforme, FotoDeLaCarrera, SeccionDelInforme } from "./modelo";
import type { PlanoParaPintar } from "./mapa/plano";

export interface VersionParaElInforme {
  /** Lo congelado en la versión que lee el pintor; `carrera` ya comprobada por quien llama. */
  entradas: Partial<Pick<EntradasDelInforme, "respuestas" | "entorno" | "parametros">> & { carrera: FotoDeLaCarrera };
  cifras: CifrasDelInforme;
  /** Las secciones con las enmiendas aplicadas (lo aprobado = lo que se ve). */
  secciones: readonly SeccionDelInforme[];
  /** El número de la versión. */
  n: number;
}

export interface ContextoDelInforme {
  /** AAAA-MM-DD de la aprobación; null = sin aprobar (vista previa). */
  fecha: string | null;
  /** AAAA-MM-DD a la que cuentan los días para la salida. */
  hoy: string;
  /** (52) Entregada por el sistema al recibir: sin la firma del entrenador. */
  sinRevisar: boolean;
  para: string | null;
  entrenador: string | null;
  atribucionDelTiempo?: string | null;
  mapas?: readonly PlanoParaPintar[] | null;
  informeId?: string | null;
  esExterno?: boolean;
  politicaPrivacidadUrl?: string | null;
}

/** `DatosDelInformePersonal` de una versión y su contexto (sin nada más: lo que no consta, null). */
export function datosDelInformePersonal(v: VersionParaElInforme, c: ContextoDelInforme): DatosDelInformePersonal {
  return {
    carrera: v.entradas.carrera,
    cifras: v.cifras,
    secciones: v.secciones,
    respuestas: v.entradas.respuestas ?? {},
    version: v.n,
    fecha: c.fecha,
    sinRevisar: c.sinRevisar,
    hoy: c.hoy,
    para: c.para,
    entrenador: c.entrenador,
    entorno: v.entradas.entorno ?? null,
    parametros: v.entradas.parametros ?? null,
    atribucionDelTiempo: c.atribucionDelTiempo ?? null,
    mapas: c.mapas ?? null,
    informeId: c.informeId ?? null,
    esExterno: c.esExterno ?? false,
    politicaPrivacidadUrl: c.politicaPrivacidadUrl ?? null,
  };
}
