/**
 * EL ENCARGO DEL TRATAMIENTO (art. 28 RGPD) que acepta el ENTRENADOR: su
 * versión y su texto, en UN sitio (docs/legal/preparar-carrera/
 * VALIDACION-DATOS.md §3.3; el mismo texto, para leerlo entero, en
 * docs/legal/preparar-carrera/CONTRATO-ENCARGADO.md: un test vigila que
 * coinciden).
 *
 * El entrenador es RESPONSABLE de los datos de sus atletas y de las personas
 * que le piden un informe; los titulares de la plataforma, ENCARGADOS. Tratar
 * sin contrato escrito es infracción GRAVE (LOPDGDD art. 73.k); el contrato
 * electrónico vale (art. 28.9). Se acepta con una casilla SIN marcar en
 * Ajustes › Cuenta (`components/settings/encargo-card.tsx`) y se guarda una
 * fila por aceptación, con esta versión y este texto literal, en
 * `encargos_del_entrenador` (migración 20261129150000; RPC `encargo_aceptar`).
 * Sin el vigente aceptado no se lanzan informes (`informe_carrera_lanzar`,
 * `sin_encargo`). Es aparte de los consentimientos del ATLETA (`textos.ts`):
 * aquí no hay atleta, y no se retira (es un contrato: se termina al cerrar la
 * cuenta, cláusula 10).
 *
 * Cambiar una coma del texto es una versión NUEVA: se cambia `VERSION_ENCARGO`
 * aquí y `private.encargo_version_vigente()` en una migración nueva (un test
 * vigila que dicen lo mismo), y al entrenador se le vuelve a pedir.
 *
 * Lo usan la tarjeta de Ajustes, su acción y `lib/consentimientos/encargo-queries.ts`.
 * Puro: sin red ni base.
 */

import { OPERADOR_MARCA, OPERADOR_NOMBRE } from "@/lib/legal/titular";

/** La versión vigente (la misma que `private.encargo_version_vigente()` de la base). */
export const VERSION_ENCARGO = "encargo-2026-11-29.1";

/** El texto de la casilla (sin marcar). */
export const CASILLA_ENCARGO = "Acepto el encargo del tratamiento en estas condiciones.";

/** El título del contrato. */
export const TITULO_ENCARGO = "Encargo del tratamiento";

/**
 * Las cláusulas, en orden (VALIDACION-DATOS §3.3, con los titulares y la marca
 * puestos). La lista de subencargados es la de la política de privacidad.
 */
export const CLAUSULAS_ENCARGO: readonly string[] = [
  `Al marcar la casilla, tú (el Responsable) encargas a ${OPERADOR_NOMBRE} (${OPERADOR_MARCA}) (el Encargado) el tratamiento de los datos de tus atletas y de las personas que te pidan un informe de carrera, con estas condiciones (art. 28 del RGPD):`,
  "1. Objeto y duración. Dar el servicio de la plataforma (planificación, seguimiento, mensajes, Preparar la carrera, la página pública si la activas) mientras tengas cuenta.",
  "2. Datos e interesados. Los descritos en la política de privacidad: tus atletas (también los de salud que consientan), los externos y quienes usen tu página pública.",
  "3. Instrucciones. El Encargado trata los datos solo para darte el servicio, según este texto y lo que configures. Si una instrucción le parece ilegal, te avisa. No los usa para fines propios, no los vende ni los cede, y ni él ni sus proveedores entrenan modelos de IA con ellos.",
  "4. Confidencialidad de todas las personas autorizadas.",
  "5. Seguridad del art. 32: cifrado en tránsito, acceso por fila, mínimo privilegio, IA sin identidad ni salud en Preparar la carrera, y registros técnicos sin contenido.",
  "6. Subencargados. Autorizas los de la lista publicada en la política de privacidad: Supabase, Vercel, Anthropic (Anthropic Ireland y Anthropic, PBC), OpenAI, Resend cuando se active, los servicios push y, sin datos personales, los de mapas y tiempo. Cada cambio se avisa con 15 días, y puedes oponerte y darte de baja. Cada uno queda obligado con las mismas garantías.",
  "7. Transferencias fuera del EEE solo con garantía del capítulo V (cláusulas tipo o Marco de Privacidad), apuntada por proveedor.",
  "8. Derechos. Te ayuda a atenderlos. La plataforma da descarga y borrado. Lo que le llegue a él, te lo pasa en 5 días.",
  "9. Brechas. Te avisa en menos de 48 h con lo necesario para la AEPD (72 h). También te ayuda con la EIPD y la consulta previa (arts. 33-36).",
  "10. Fin. Al cerrar tu cuenta eliges que te devuelva (exportación) o que borre los datos en 30 días. Solo se queda bloqueado lo que exija la ley (LOPDGDD art. 33.3 y 33.4).",
  "11. Auditoría. Te da la información para demostrar que cumple y te deja revisarlo.",
  "12. Tú, como Responsable: tienes base para lo que metes, informas a tus atletas y a los externos (la política de la plataforma vale como tuya) y no metes datos que no hagan falta.",
];

/** El texto literal que se GUARDA al aceptar: título, versión, cláusulas y la casilla. */
export function textoDelEncargo(): string {
  return [`${TITULO_ENCARGO} (${VERSION_ENCARGO})`, ...CLAUSULAS_ENCARGO, `[x] ${CASILLA_ENCARGO}`].join("\n");
}

/** Lo que dice la base de quien entra: la última aceptación (o ninguna). */
export interface EncargoAceptado {
  version: string;
  aceptado_at: string;
}

/** ¿Tiene aceptada la versión vigente? (falla cerrado: sin dato, no). */
export function encargoVigente(filas: readonly EncargoAceptado[] | null): boolean {
  return (filas ?? []).some((f) => f.version === VERSION_ENCARGO);
}
