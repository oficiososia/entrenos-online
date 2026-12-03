/**
 * ORIGINAL; `entrenos-atleta/lib/consentimientos/textos.ts` es su ESPEJO idéntico
 * (`npm run espejo:check` del atleta). Un cambio aquí se copia allí en el mismo paso.
 *
 * LOS CONSENTIMIENTOS DEL ATLETA: sus tipos, sus textos con versión y la regla
 * de qué está vigente — el ÚNICO sitio (auditoría 10-nov-2026, R-01/R-03/R-08;
 * borradores del anexo A.3).
 *
 * Se guardan en la tabla `consentimientos` (migración
 * 20261110100000_consentimientos.sql de entrenos-online): una fila por cada
 * «sí» o «no», con la VERSIÓN y el TEXTO literal que salen de aquí. Cambiar
 * una coma de un texto es una versión nueva (art. 7.1 RGPD: hay que poder
 * demostrar qué se aceptó).
 *
 * Tres, separados (decisión del dueño, 10-nov-2026, «consentimiento de IA aparte»):
 *  · `terminos` — términos de uso y política de privacidad. Obligatorio.
 *  · `salud`    — que el entrenador trate sus datos de salud. Obligatorio para
 *    entrenar con él (⚖️ art. 7.4, auditoría §6.3); retirable en Ajustes.
 *  · `ia_salud` — que los asistentes de IA del entrenador vean ESOS datos.
 *    Opcional, desmarcado, retirable. Sin él la IA funciona con el plan, la
 *    carga y lo que no es salud (lib/consentimientos/ia-salud.ts de la app
 *    del entrenador).
 *
 * Lo leen: el alta (`lib/altas/cuestionario.ts`, `lib/altas/enviar.ts`), la
 * pantalla al entrar y Ajustes › Privacidad de Nexo, y la ficha y el filtro de
 * IA de la app del entrenador. Puro: sin red ni base.
 *
 * Y, APARTE (no son del atleta, sino de una PETICIÓN sin cuenta), las dos
 * casillas del formulario público de «Preparar carrera» (al final de este
 * fichero; migraciones 20261127100000/110000; borradores legales
 * docs/legal/preparar-carrera/TEXTOS.md §1.2). Son BORRADOR hasta que las
 * revise el abogado (⚖️ AB-11): su versión lo lleva escrito.
 */

export const TIPOS_DE_CONSENTIMIENTO = ["terminos", "salud", "ia_salud"] as const;
export type TipoDeConsentimiento = (typeof TIPOS_DE_CONSENTIMIENTO)[number];

/** Los que hay que tener para usar Nexo. La IA, nunca. */
export const OBLIGATORIOS: readonly TipoDeConsentimiento[] = ["terminos", "salud"];

/**
 * La versión vigente de cada texto. Cambia el texto ⇒ cambia la versión (y a
 * quien tenía la anterior se le vuelve a preguntar al entrar, si es obligatorio).
 * `terminos` acepta los términos Y la política de privacidad: cambia también
 * cuando cambia la POLÍTICA (art. 13.3 RGPD: informar antes de un uso nuevo).
 * La de 29-nov-2026 publica «Preparar la carrera» (`privacidad-2026-11-29.1`)
 * y que el entrenador puede leer el chat de la carrera: la RLS del entrenador
 * sobre `chat_carrera_mensajes` solo deja ver lo POSTERIOR a aceptar esta
 * versión o una nueva (migración 20261129130000; compara el texto de la
 * versión, así que el formato `terminos-AAAA-MM-DD.N` no se cambia).
 * La de 1-dic-2026 (`privacidad-2026-12-01.1`) añade «dónde te alojas» y a
 * Nominatim (Fundación OpenStreetMap) como destinatario: dato y destinatario
 * nuevos, se vuelve a pedir (VALIDACION-DATOS.md §13). Como la RLS compara con
 * `>=`, quien acepte esta sigue dejando leer su chat como con la de 29-nov.
 */
export const VERSIONES: Record<TipoDeConsentimiento, string> = {
  terminos: "terminos-2026-12-01.1",
  salud: "salud-2026-11-10.1",
  ia_salud: "ia-salud-2026-11-10.1",
};

/**
 * Lo que cambió en la versión vigente, para la pantalla que la vuelve a pedir
 * al entrar (`app/consentimientos/` de Nexo): el «aviso en la app» de una
 * versión nueva de la política (VALIDACION-DATOS §10, decisión P-4).
 */
export const NOVEDAD_DE_LA_VERSION: Partial<Record<TipoDeConsentimiento, string>> = {
  terminos:
    "Hemos cambiado la política de privacidad (1-dic-2026): si dices dónde te alojas para una carrera, guardamos solo un punto aproximado (unos 100 m), " +
    "nunca la dirección, y lo escrito se busca en OpenStreetMap (Nominatim) sin nada tuyo. Sigue explicando «Preparar la carrera» (qué datos usa, " +
    "la IA que redacta y cuánto se guarda) y que tu entrenador puede leer tus conversaciones del chat de la carrera desde que aceptaste por primera vez la del 29-nov o una posterior.",
};

/** El correo de contacto (`CONTACTO_DATOS` de entrenos-atleta/lib/legal/titular.ts; un test vigila que coinciden). */
export const CONTACTO_CONSENTIMIENTOS = "oficiososia@gmail.com";

export const URL_TERMINOS = "/terminos";
export const URL_PRIVACIDAD_CONSENTIMIENTOS = "/privacidad";

/** El nombre corto de cada uno (filas de Ajustes y de la ficha del entrenador). */
export const NOMBRE_CONSENTIMIENTO: Record<TipoDeConsentimiento, string> = {
  terminos: "Términos y privacidad",
  salud: "Datos de salud",
  ia_salud: "Salud en el asistente de IA",
};

/** Lo que pasa si dice que no o lo retira, en una línea. */
export const SI_LO_RETIRAS: Record<TipoDeConsentimiento, string> = {
  terminos: "Sin aceptarlos no puedes usar Nexo; para irte, borra tu cuenta.",
  salud: "Tu entrenador deja de usar tus lesiones, dolor, peso y ciclo para planificar, y la IA tampoco los ve.",
  ia_salud: "La app funciona igual; el asistente de IA de tu entrenador deja de ver tus datos de salud.",
};

/** Lo que cubre el de salud (y, por tanto, lo que la IA no ve sin `ia_salud`). */
function listaSalud(conTutor: boolean): string {
  const [activo, mis, mi] = conTutor ? ["lo active", "sus", "su"] : ["lo activo", "mis", "mi"];
  return (
    `lesiones y su evolución, dolor que se reporte, restricciones, peso, ciclo menstrual si ${activo}, ` +
    `notas de salud, el esfuerzo y las sensaciones anotadas tras entrenar y el pulso de ${mis} actividades ` +
    `cuando se use para valorar ${mi} estado`
  );
}

/**
 * El texto de cada casilla, en primera persona del atleta o de su tutor
 * (menos de 14 años: acepta su madre, padre o tutor). `terminos` lleva dos
 * enlaces en pantalla: el texto es lo que se guarda, los enlaces los pone la UI.
 */
export function textoDe(tipo: TipoDeConsentimiento, conTutor = false): string {
  if (tipo === "terminos") {
    return conTutor
      ? "Como su madre, padre o tutor, he leído y acepto en su nombre los términos de uso y la política de privacidad de Entrenos."
      : "He leído y acepto los términos de uso y la política de privacidad de Entrenos.";
  }
  if (tipo === "salud") {
    const lista = listaSalud(conTutor);
    return conTutor
      ? `Como su madre, padre o tutor, acepto que su entrenador trate sus datos de salud (${lista}) para planificar y adaptar sus entrenos. ` +
          `Puedo retirarlo cuando quiera desde Ajustes › Privacidad o escribiendo a ${CONTACTO_CONSENTIMIENTOS}; desde entonces no se usarán.`
      : `Acepto que mi entrenador trate mis datos de salud (${lista}) para planificar y adaptar mis entrenos. ` +
          `Puedo retirarlo cuando quiera desde Ajustes › Privacidad o escribiendo a ${CONTACTO_CONSENTIMIENTOS}; desde entonces no se usarán.`;
  }
  const quien = conTutor ? "Como su madre, padre o tutor, permito" : "Permito";
  const de = conTutor ? "sus" : "mis";
  return (
    `${quien} que los asistentes de inteligencia artificial que usa ${conTutor ? "su" : "mi"} entrenador (de OpenAI y Anthropic, con servidores en EE. UU.) ` +
    `lean también ${de} datos de salud (lesiones, dolor, restricciones, peso, ciclo menstrual, esfuerzo y sensaciones tras entrenar, y pulso) ` +
    `para ayudarle a preparar ${de} sesiones. No se usan para entrenar ningún modelo. ` +
    "Si no lo permito, la app funciona igual y el asistente no los verá. Lo puedo cambiar cuando quiera desde Ajustes › Privacidad."
  );
}

/* ── El estado vigente ───────────────────────────────────────────────────── */

/** Una fila de la vista `consentimientos_vigentes` (la última por tipo). */
export interface FilaDeConsentimiento {
  tipo: string;
  otorgado: boolean;
  version: string;
  en: string;
}

/** Lo que dijo de cada uno. `null` = nunca le preguntamos (o no consta). */
export type EstadoDeConsentimientos = Record<
  TipoDeConsentimiento,
  { otorgado: boolean; version: string; en: string } | null
>;

const esTipo = (t: string): t is TipoDeConsentimiento => (TIPOS_DE_CONSENTIMIENTO as readonly string[]).includes(t);

/** De las filas vigentes al estado (si llegan varias del mismo tipo, manda la más reciente). */
export function estadoDeConsentimientos(filas: readonly FilaDeConsentimiento[]): EstadoDeConsentimientos {
  const estado: EstadoDeConsentimientos = { terminos: null, salud: null, ia_salud: null };
  for (const f of filas) {
    if (!esTipo(f.tipo)) continue;
    const previa = estado[f.tipo];
    if (!previa || previa.en < f.en) estado[f.tipo] = { otorgado: f.otorgado, version: f.version, en: f.en };
  }
  return estado;
}

/**
 * Los obligatorios que hay que pedirle al entrar: los que nunca dio, y los que
 * dio con un texto anterior. Uno que RETIRÓ él mismo no se le vuelve a pedir
 * (art. 7.3: retirar es tan válido como dar; se le recuerda en Ajustes).
 * `terminos` sí: sin ellos no hay servicio.
 */
export function obligatoriosQueFaltan(estado: EstadoDeConsentimientos): TipoDeConsentimiento[] {
  return OBLIGATORIOS.filter((t) => {
    const e = estado[t];
    if (!e) return true;
    if (t === "terminos" && !e.otorgado) return true;
    return e.otorgado && e.version !== VERSIONES[t];
  });
}

/**
 * ¿Pueden salir sus datos de salud hacia un proveedor de IA? Solo con los
 * DOS en «sí»: el de salud (sin él no se tratan) y el de IA. Cualquier otra
 * cosa —no consta, retirado, no se pudo leer— es NO (falla cerrado).
 */
export function iaPuedeVerSalud(estado: EstadoDeConsentimientos | null): boolean {
  if (!estado) return false;
  return estado.salud?.otorgado === true && estado.ia_salud?.otorgado === true;
}

/* ── «Preparar carrera»: las casillas de la petición pública (BORRADOR) ───── */

/**
 * BORRADOR PENDIENTE DEL ABOGADO (⚖️ AB-11, docs/legal/preparar-carrera/
 * CHECKLIST.md). No se publican hasta su visto bueno; el formulario está
 * apagado en la base (`formularios_publicos.activo`, uno por entrenador). Cuando se aprueben,
 * versión NUEVA sin «borrador» (cambiar una coma es otra versión).
 *
 *  · `informe_carrera` — casilla 1, OBLIGATORIA, sin marcar: deja constancia
 *    de que leyó la información y las condiciones del informe. No es la base
 *    del informe (lo es la petición, art. 6.1.b: REGISTRO.md act. 11), pero la
 *    prueba se guarda igual, por petición.
 *  · `comunicaciones_entrenador` — «AVISOS DE NEXO», OPCIONAL, sin marcar, en
 *    un bloque aparte y solo con 18 o más: que el entrenador le avise por correo
 *    de Nexo y de sus planes (LSSI art. 21.1). El plan llega igual sin ella. Su
 *    correo va APARTE (`destinatarios_comerciales`) y SIN VERIFICAR: nada
 *    comercial hasta verificarlo (VALIDACION-DATOS.md §12.3; 30-nov-2026).
 * Desde el 30-nov ya no hay confirmación por correo (el botón «Confirmar solo el
 * informe» se retiró con ella). El 1-dic, `informe_carrera` sube de versión SIN
 * cambiar su texto: la información básica que dice haber leído ahora nombra
 * «dónde te alojas» y Nominatim (TEXTOS §1.1), y la prueba tiene que señalar
 * cuál vio (RGPD 5.2 y 7.1; VALIDACION-DATOS.md §13).
 */
export const TIPOS_DE_CASILLA_PUBLICA = ["informe_carrera", "comunicaciones_entrenador"] as const;
export type TipoDeCasillaPublica = (typeof TIPOS_DE_CASILLA_PUBLICA)[number];

export const TEXTOS_PUBLICOS_SON_BORRADOR = true;

export const VERSIONES_CASILLA_PUBLICA: Record<TipoDeCasillaPublica, string> = {
  informe_carrera: "pc-condiciones-borrador-2026-12-01.1",
  comunicaciones_entrenador: "pc-nexo-borrador-2026-11-30.1",
};

/**
 * (52, 2-dic) La casilla de las condiciones cuando el formulario se enseña con
 * «Generar y entregar al recibir» ENCENDIDO: el MISMO texto, otra versión,
 * porque la información básica que dice haber leído es otra (dice que el plan
 * puede llegar sin que el entrenador lo revise; TEXTOS §1.1). La prueba tiene
 * que señalar cuál vio (RGPD 5.2 y 7.1). La base SOLO entrega sin revisar si la
 * casilla es esta (`private.informe_auto_motivo`, migración 52: `pc-cond-auto-%`).
 */
export const VERSION_CASILLA_CONDICIONES_AUTO = "pc-cond-auto-borrador-2026-12-02.1";

export const NOMBRE_CASILLA_PUBLICA: Record<TipoDeCasillaPublica, string> = {
  informe_carrera: "Condiciones del informe",
  comunicaciones_entrenador: "Avisos de Nexo",
};

/**
 * El texto literal de cada casilla, el que se GUARDA. `responsable` es el
 * nombre del entrenador que escribiría (LSSI art. 20: remitente identificado).
 * Los enlaces («condiciones del informe») los pone la pantalla.
 */
export function textoDeCasillaPublica(tipo: TipoDeCasillaPublica, responsable: string): string {
  if (tipo === "informe_carrera") {
    return (
      "He leído la información básica de protección de datos y las condiciones del informe. " +
      "Entiendo que el informe es una pauta orientativa general, no consejo médico ni dietético."
    );
  }
  return (
    `Sí, quiero que ${responsable} me avise por correo de Nexo, su app de entrenamiento, y de sus planes y plazas. ` +
    "Es aparte de mi plan: lo recibo igual aunque no marque esto. " +
    "Puedo retirarlo cuando quiera desde mi enlace personal o con el enlace de baja de cada correo."
  );
}

/** El botón del enlace personal que da de baja de los avisos de Nexo (TEXTOS.md §1.2 y §2.4): se guarda como retirada. */
export const TEXTO_BAJA_COMERCIAL = "Darme de baja de los avisos de Nexo";

/**
 * LOS ENLACES A GOOGLE MAPS de los sitios del informe (`enlace-al-mapa.ts`), dichos
 * en la primera capa del formulario público («Quién más los trata», TEXTOS §1.1) y en
 * la política de Nexo («Preparar la carrera», junto a «Dónde te alojas»). Es
 * TRANSPARENCIA (RGPD 5.1.a y 13), no un destinatario nuevo de nuestros datos: no
 * enviamos nada a Google; lo abre su navegador si lo pulsa. Por eso NO sube ninguna
 * versión (`VERSIONES`, `VERSIONES_CASILLA_PUBLICA`): VALIDACION-DATOS.md §13.9.
 */
export const ENLACES_A_GOOGLE_MAPS =
  "Los sitios del informe llevan un enlace a Google Maps. Solo se abre si lo pulsas: tu navegador va entonces a Google, que trata tus datos con su propia política. En el enlace solo va el sitio (público), nunca tu hotel ni datos de tu informe; el PDF no se conecta a Google por sí solo.";

