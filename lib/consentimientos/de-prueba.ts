/**
 * LOS CONSENTIMIENTOS DE LOS ATLETAS DE PRUEBA (inventados, `is_test`): qué
 * filas de `consentimientos` hacen falta para que Nexo los deje pasar de
 * `/consentimientos` (QA de Competiciones, 29-nov, B2; decisión del dueño).
 *
 * Puro. Solo lo llama `scripts/crear-entrenador-de-prueba.ts`; nada de la app.
 *
 * La regla de qué falta es LA DE NEXO (`obligatoriosQueFaltan`, espejo en
 * entrenos-atleta/lib/consentimientos/textos.ts): términos y salud, con la
 * versión vigente. La de la IA, nunca (es opcional). Cada fila lleva la MARCA
 * de prueba delante del texto vigente y `origen = 'migracion'` (no la dio una
 * persona en una pantalla: ni `nexo` ni `ajustes` ni `alta`); el usuario lo
 * deja vacío la base (se escribe con la service role).
 *
 * NUNCA un atleta real: si llega una ficha sin `is_test` o con un correo que no
 * es `.test`, se niega entera (el script ya las lee con `is_test = true`).
 */
import {
  VERSIONES,
  estadoDeConsentimientos,
  obligatoriosQueFaltan,
  textoDe,
  type FilaDeConsentimiento,
  type TipoDeConsentimiento,
} from "./textos";

export const MARCA_DE_PRUEBA =
  "[PRUEBA] Atleta inventada (is_test): lo puso scripts/crear-entrenador-de-prueba.ts, no lo aceptó ninguna persona. Texto vigente: ";

export interface FichaDePrueba {
  id: string;
  is_test: boolean;
  email: string | null;
}

export interface FilaDeConsentimientoDePrueba {
  athlete_id: string;
  tipo: TipoDeConsentimiento;
  version: string;
  otorgado: true;
  texto: string;
  origen: "migracion";
}

/** Las filas que faltan (vacío = ya pasa); `vigentes` = filas de `consentimientos_vigentes`. */
export function consentimientosDePrueba(
  fichas: readonly FichaDePrueba[],
  vigentes: ReadonlyArray<FilaDeConsentimiento & { athlete_id: string }>,
): FilaDeConsentimientoDePrueba[] {
  const real = fichas.find((f) => f.is_test !== true || !(f.email ?? "").toLowerCase().endsWith(".test"));
  if (real) throw new Error(`La ficha ${real.id} no es de prueba (is_test y correo .test): no se le da ningún consentimiento.`);
  return fichas.flatMap((f) =>
    obligatoriosQueFaltan(estadoDeConsentimientos(vigentes.filter((v) => v.athlete_id === f.id))).map((tipo) => ({
      athlete_id: f.id,
      tipo,
      version: VERSIONES[tipo],
      otorgado: true as const,
      texto: MARCA_DE_PRUEBA + textoDe(tipo),
      origen: "migracion" as const,
    })),
  );
}
