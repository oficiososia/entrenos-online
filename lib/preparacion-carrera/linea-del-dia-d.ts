/**
 * LAS FILAS DE UNA LÍNEA DE TIEMPO (`FilaDeLaLinea`) y las del DÍA D
 * (`filasDelDiaD`): las horas de la regla o de la organización, con el
 * amanecer y una llegada, ordenadas por hora.
 *
 * Puro, sin React: lo leen los dos pintores, cada uno con su propia
 * `LineaDeTiempo` (la guía, `components/preparacion-carrera/guia-carrera.tsx`,
 * y el informe personal, `components/preparacion-carrera/piezas-del-informe.tsx`
 * e `informe-carrera.tsx`, que también la usa para los días previos).
 */
import { fmtHoraDelDiaD, TEXTO_DEL_DIA_D, textoDeLaOleada, type DiaD } from "./dia-d";

/** Una fila de la línea de tiempo del día D (y de los días previos del informe personal). */
export interface FilaDeLaLinea {
  hora: string;
  /** Para ordenar (HH:MM). */
  orden: string;
  texto: string;
  tipo: "regla" | "oficial" | "luz";
  /** El rótulo pequeño de debajo; si no, el de su origen. */
  de?: string;
  salida?: boolean;
}

/** Las horas del día D (regla u oficial) con la luz y una llegada, ordenadas. La guía y el informe personal. */
export function filasDelDiaD(
  diaD: DiaD | null,
  luz: { amanecer: string | null } | null,
  llegada: { hora: string; texto: string } | null,
): FilaDeLaLinea[] {
  const filas: FilaDeLaLinea[] = [];
  // La salida de SU oleada lleva la oficial al lado («oleada 8 · salida oficial 08:15»).
  const oleada = textoDeLaOleada(diaD);
  for (const f of diaD?.filas ?? [])
    filas.push({
      hora: fmtHoraDelDiaD(f),
      orden: f.hora,
      texto: TEXTO_DEL_DIA_D[f.clave],
      tipo: f.origen.tipo,
      ...(f.clave === "salida" && oleada ? { de: oleada } : {}),
    });
  if (luz?.amanecer)
    filas.push({
      hora: luz.amanecer,
      orden: luz.amanecer,
      texto: "Amanece",
      tipo: "luz",
    });
  if (llegada)
    filas.push({
      hora: `~${llegada.hora}`,
      orden: llegada.hora,
      texto: llegada.texto,
      tipo: "luz",
    });
  return filas.sort((a, b) => a.orden.localeCompare(b.orden));
}
