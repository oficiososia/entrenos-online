// ESPEJO de entrenos-atleta/lib/legal/titular.ts — idéntico. Nace en Nexo; aquí lo lee el pie del informe de Nexo (`components/preparacion-carrera/informe-impreso.tsx`, la pestaña «Nexo» de la revisión). Lo vigila `npm run espejo:check` del atleta (COPIAS_EN_EL_ENTRENADOR).
/**
 * QUIÉN ES QUIÉN en lo legal del producto — el ÚNICO sitio.
 *
 * Lo leen la política de privacidad (`app/privacidad`), los términos de uso
 * (`app/terminos`) y el consentimiento de salud del alta
 * (`lib/altas/cuestionario.ts`). El entrenador tiene su copia (ESPEJO) solo para el pie del informe de
 * Nexo que ve en su revisión; sus rutas `/privacy` y `/terms` redirigen a las de aquí.
 *
 * Dos papeles, y no son el mismo (RGPD arts. 4.7, 4.8 y 28):
 *
 *  · RESPONSABLE del tratamiento: el ENTRENADOR. Decide para qué se usan los
 *    datos de sus atletas (entrenarlos). Decisión del dueño, 20-oct-2026.
 *  · ENCARGADOS del tratamiento y titulares de la plataforma: DOS personas
 *    físicas, co-titulares, con la marca OficiosOsIA (dicho por el dueño,
 *    24-oct-2026). Operan la plataforma y piden las altas de API. Tratan los
 *    datos por cuenta del entrenador, con el contrato de
 *    `docs/legal/contrato-encargo.md` (repo entrenos-online; a 1-nov-2026, un
 *    borrador SIN FIRMAR: lo que falta, en `docs/legal/PENDIENTE-responsable.md`).
 *
 * Los mismos nombres van en el aviso legal de la web de OficiosOsIA
 * (`site/legal.html`) y en los formularios de alta: si cambian aquí, cambian
 * allí. Los corchetes los rellena el dueño (los NIF no salen en la app: no los
 * exige el RGPD art. 13.1.a, sí el aviso legal de la web). Mientras quede
 * alguno, la política y los términos NO están listos para publicarse ni para
 * declararse en un alta (`datosLegalesCompletos`).
 *
 * Hoy NO hay ánimo de lucro (dicho por el dueño, 23-oct-2026): el producto es
 * gratuito para el entrenador y sus atletas. Si eso cambia, cambian los
 * términos, la respuesta del alta de Garmin (§5.2(e) de su acuerdo) y
 * probablemente la forma jurídica de los titulares.
 */

/** El entrenador: nombre con el que se identifica ante sus atletas. */
export const RESPONSABLE_NOMBRE = "Borja Langarica Gines";

/** Los dos co-titulares de la plataforma (encargados del tratamiento). */
export const TITULARES = [
  "Miguel Benito Castellanos",
  "Pablo Antonio Candela Córcoles",
] as const;

/** Los titulares dichos en una frase: «A y B». */
export const OPERADOR_NOMBRE = TITULARES.join(" y ");

/** Marca con la que se presentan los titulares. */
export const OPERADOR_MARCA = "OficiosOsIA";

/**
 * Correo para TODO: los datos de los atletas, los términos, la web y los
 * avisos de los programas de API (dado por el dueño el 24-oct-2026; sustituye
 * al correo personal y a `hola@oficiososia.com`, cuyo dominio no existe).
 * Cambiarlo cambia el texto del consentimiento de salud: subir
 * `CONSENTIMIENTO_VERSION` en `lib/altas/cuestionario.ts`.
 */
export const CONTACTO_DATOS = "oficiososia@gmail.com";

/** Ciudad cuyos juzgados se citan en los términos (la del domicilio de los titulares). */
export const CIUDAD_TITULAR = "Logroño";

/**
 * Un dato que falta y que SOLO puede dar el dueño. Sale TAL CUAL en pantalla
 * («[POR COMPLETAR: …]»), a la vista: nunca se inventa un NIF ni un domicilio
 * (auditoría 10-nov-2026, L-01). La lista de lo que falta y dónde se hace,
 * en `entrenos-online/docs/legal/PENDIENTE-DUENO.md`.
 */
export function porCompletar(que: string): string {
  return `[POR COMPLETAR: ${que}]`;
}

/** ¿Es un marcador de `porCompletar` (o un corchete sin rellenar)? */
export function faltaPorCompletar(valor: string): boolean {
  return valor.includes("[");
}

/**
 * Los NIF de los dos titulares, en el orden de `TITULARES`. Solo los pide el
 * aviso legal (LSSI art. 10.1.a y d), no la política (RGPD art. 13.1.a).
 * ⚖️ El abogado decide si el art. 10 aplica a un servicio gratuito y sin
 * lucro de dos personas físicas (auditoría L-01).
 */
export const NIF_TITULARES: readonly [string, string] = [
  porCompletar(`NIF de ${TITULARES[0]}`),
  porCompletar(`NIF de ${TITULARES[1]}`),
];

/** Domicilio postal de los titulares (LSSI art. 10.1.a). */
export const DOMICILIO_TITULARES = porCompletar("domicilio postal de los titulares");

/**
 * ¿Están los datos de la POLÍTICA y los TÉRMINOS? (nombres, entrenador,
 * ciudad de los juzgados). Mientras no, no se publican ni se declaran.
 */
export function datosLegalesCompletos(): boolean {
  return ![RESPONSABLE_NOMBRE, ...TITULARES, CIUDAD_TITULAR].some(faltaPorCompletar);
}

/** ¿Está el AVISO LEGAL completo? (además, NIF y domicilio de los titulares). */
export function avisoLegalCompleto(): boolean {
  return datosLegalesCompletos() && ![...NIF_TITULARES, DOMICILIO_TITULARES].some(faltaPorCompletar);
}
