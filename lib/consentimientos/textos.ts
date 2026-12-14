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
 * fichero; migraciones 20261127100000/110000; textos legales
 * docs/legal/preparar-carrera/TEXTOS.md §1.2). Definitivas desde el 4-dic-2026
 * (validadas por el dueño contra la norma; las de antes llevaban «borrador»).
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
  // `ia_salud` nombra a los DOS proveedores y sigue siendo verdad tras el paso a
  // Claude (14-dic-2026): el copiloto y los borradores van con Anthropic, y OpenAI
  // aún recibe el texto que el copiloto busca en la metodología (puede llevar algo
  // de salud, sin nombre) y el dictado del entrenador. NO quitar a OpenAI de aquí
  // mientras haga esas dos tareas; quitarlo es otra versión (entrenos-online/
  // docs/legal/cambio-encargado-ia-2026-12.md: no obliga a volver a pedirlo).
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

/* ── «Preparar carrera»: las casillas de la petición pública ─────────────── */

/**
 * DEFINITIVAS desde el 4-dic-2026: el dueño valida los textos públicos de
 * «Preparar carrera» contra la norma vigente, sin abogado
 * (docs/legal/preparar-carrera/CHECKLIST.md, VALIDACION-DATOS.md §14 y §18).
 * Hasta el 3-dic las versiones llevaban «borrador»; esas siguen en la base como
 * prueba de lo que aceptó cada uno y NO se reescriben: cambiar una coma es otra
 * versión.
 *
 *  · `informe_carrera` — casilla 1, OBLIGATORIA, sin marcar: deja constancia
 *    de que leyó la información y las condiciones del plan. No es la base
 *    del plan (lo es la petición, art. 6.1.b: REGISTRO.md act. 11), pero la
 *    prueba se guarda igual, por petición.
 *  · `comunicaciones_entrenador` — «AVISOS DE NEXO», OPCIONAL, sin marcar, en
 *    un bloque aparte y solo con 18 o más: que el entrenador le avise por correo
 *    de Nexo y de sus planes (LSSI art. 21.1). El plan llega igual sin ella. Su
 *    correo va APARTE (`destinatarios_comerciales`) y SIN VERIFICAR: nada
 *    comercial hasta verificarlo (VALIDACION-DATOS.md §12.3; 30-nov-2026).
 *
 * El 4-dic (decisión del dueño, VALIDACION-DATOS §14 y §18) la información a la
 * vista en el formulario pasa a ser UNA línea (`primeraCapaDelFormulario`:
 * responsable, finalidad y dónde ejercer los derechos, LOPDGDD 11.1-2) con el
 * enlace a la completa, y ninguna capa dice nada de la revisión del entrenador:
 * lo que tuvo a la vista es otro, así que las dos casillas suben de versión.
 * El nombre visible del producto es «plan» (no «informe»): la casilla dice
 * «las condiciones del plan».
 */
export const TIPOS_DE_CASILLA_PUBLICA = ["informe_carrera", "comunicaciones_entrenador"] as const;
export type TipoDeCasillaPublica = (typeof TIPOS_DE_CASILLA_PUBLICA)[number];

export const VERSIONES_CASILLA_PUBLICA: Record<TipoDeCasillaPublica, string> = {
  informe_carrera: "pc-condiciones-2026-12-04.1",
  comunicaciones_entrenador: "pc-nexo-2026-12-04.1",
};

/**
 * (52, 2-dic) La casilla de las condiciones cuando el formulario se enseña con
 * «Generar y entregar al recibir» ENCENDIDO: el MISMO texto, otra versión,
 * porque la información completa que dice haber leído es otra (dice cuándo
 * llega el plan; TEXTOS §1.1). La prueba tiene que señalar cuál vio (RGPD 5.2
 * y 7.1). La base SOLO entrega sola si la casilla es esta
 * (`private.informe_auto_motivo`, migraciones 52 y 55: `pc-cond-auto-%`), así
 * que TODAS sus versiones empiezan por `pc-cond-auto-`.
 */
export const VERSION_CASILLA_CONDICIONES_AUTO = "pc-cond-auto-2026-12-04.1";

/**
 * (55) La de la entrega automática CON RETRASO: el plan llega «a la hora que te
 * decimos al pedirlo», no «en unos minutos» (TEXTOS §1.1). Otra información,
 * otra versión. Empieza por `pc-cond-auto-` (lo único que mira la base).
 */
export const VERSION_CASILLA_CONDICIONES_AUTO_CON_RETRASO = "pc-cond-auto-2026-12-04.2";

/** (55) Lo que se añade a la versión cuando la página enseña el campo del correo (hay enviador de verdad). */
export const SUFIJO_DE_VERSION_CON_CORREO = "-c";

/**
 * (55) LA VERSIÓN de la casilla de las condiciones, según la información que se
 * le ENSEÑÓ (RGPD 5.2 y 7.1: la prueba señala cuál vio). UN sitio:
 *   · la de siempre, la de la entrega automática o la de la entrega con retraso;
 *   · y, si la página enseñó el campo «Avísame por correo» (solo con proveedor
 *     de correo, `enviadorDelEntorno().real`), con `-c`: esa capa nombra el
 *     correo, para qué y quién lo manda. Sin proveedor NO cambia nada: ni texto
 *     ni versión. El día que el dueño pone `RESEND_API_KEY` y `CORREO_REMITENTE`,
 *     la versión sube SOLA para quien la vea desde entonces (VALIDACION-DATOS §16.2).
 * Cabe en el formato de la base (`^[a-z0-9.-]{1,40}$`).
 */
export function versionDeLaCasillaDeCondiciones(c: { entregaAutomatica?: boolean; conRetraso?: boolean; conCorreo?: boolean }): string {
  const base = !c.entregaAutomatica ? VERSIONES_CASILLA_PUBLICA.informe_carrera : c.conRetraso ? VERSION_CASILLA_CONDICIONES_AUTO_CON_RETRASO : VERSION_CASILLA_CONDICIONES_AUTO;
  return c.conCorreo ? `${base}${SUFIJO_DE_VERSION_CON_CORREO}` : base;
}

export const NOMBRE_CASILLA_PUBLICA: Record<TipoDeCasillaPublica, string> = {
  informe_carrera: "Condiciones del plan",
  comunicaciones_entrenador: "Avisos de Nexo",
};

/**
 * El texto literal de cada casilla, el que se GUARDA. `responsable` es el
 * nombre del entrenador que escribiría (LSSI art. 20: remitente identificado).
 * Los enlaces («Leer las condiciones») los pone la pantalla.
 */
export function textoDeCasillaPublica(tipo: TipoDeCasillaPublica, responsable: string): string {
  if (tipo === "informe_carrera") {
    return (
      "He leído la información sobre protección de datos y las condiciones del plan. " +
      "Entiendo que el plan es una pauta orientativa general, no consejo médico ni dietético."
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
 * LOS ENLACES A GOOGLE MAPS de los sitios del plan (`enlace-al-mapa.ts`), dichos
 * en la información completa del formulario público («Quién más los trata», TEXTOS §1.1) y en
 * la política de Nexo («Preparar la carrera», junto a «Dónde te alojas»). Es
 * TRANSPARENCIA (RGPD 5.1.a y 13), no un destinatario nuevo de nuestros datos: no
 * enviamos nada a Google; lo abre su navegador si lo pulsa (VALIDACION-DATOS.md §13.9).
 */
export const ENLACES_A_GOOGLE_MAPS =
  "Los sitios del plan llevan un enlace a Google Maps. Solo se abre si lo pulsas: tu navegador va entonces a Google, que trata tus datos con su propia política. En el enlace solo va el sitio (público), nunca tu hotel ni datos de tu plan; el PDF no se conecta a Google por sí solo.";


/* ── «Preparar carrera»: la información de protección de datos del formulario público ── */

/**
 * LA INFORMACIÓN DE PROTECCIÓN DE DATOS DEL FORMULARIO PÚBLICO, por capas
 * (art. 11 LOPDGDD; WP260 rev.01 §§ 35-38; RGPD 12.1 y 13; AEPD, «Guía para el
 * cumplimiento del deber de informar»; TEXTOS §1.1, CHECKLIST A-02):
 *  · `primeraCapaDelFormulario` — UNA línea, junto a la casilla (4-dic, decisión
 *    del dueño): responsable, finalidad y dónde ejercer los derechos (LOPDGDD
 *    11.2), con el enlace a lo demás;
 *  · `informacionCompletaDelFormulario` — la tabla entera, en su propia página
 *    (`/preparar/<entrenador>/privacidad`), que enlaza a la política.
 * Ninguna de las dos dice nada de la revisión del entrenador (decisión del dueño,
 * 4-dic, VALIDACION-DATOS §14): se informa de cómo se hace el plan (reglas y una
 * IA) y de cuándo llega, nada más. Un trozo es texto, texto en negrita
 * (`fuerte`) o un enlace. Puro.
 */
export interface CircunstanciasDelFormulario {
  /** El entrenador de esa dirección, de la base. */
  responsable: string;
  contacto: string;
  /** «Mi hotel» en el formulario (`HOTEL_EN_EL_FORMULARIO_PUBLICO`). */
  conHotel: boolean;
  /** Existe la casilla (a) «Avísame por correo» (hay enviador; VALIDACION-DATOS §12.2 y §16). */
  conCorreo: boolean;
  /** (52) Su «Generar y entregar al recibir» está encendido: con 18 o más llega en unos minutos. */
  entregaAutomatica: boolean;
  /** (55) …y se entrega con retraso (`retraso_entrega_automatica_min` > 0): «a la hora que te decimos», no «en unos minutos». */
  conRetraso?: boolean;
}

export type TrozoDeInformacion = string | { fuerte: string } | { enlace: string; href: string };

export interface FilaDeInformacion {
  titulo: string;
  trozos: readonly TrozoDeInformacion[];
}

export const TITULO_INFORMACION_COMPLETA = "Información sobre tus datos";
export const ENLACE_INFORMACION_COMPLETA = "Información sobre tus datos";

/**
 * LA PRIMERA CAPA del formulario: una línea, letra pequeña, junto a la casilla
 * (art. 11.1-2 LOPDGDD: responsable, finalidad y cómo ejercer los derechos, con
 * el enlace a lo demás; WP260 rev.01 §§ 35-38). Igual con o sin la entrega
 * automática: lo que cambia (cuándo llega) está en la completa.
 */
export function primeraCapaDelFormulario(c: Pick<CircunstanciasDelFormulario, "responsable">, href: string): TrozoDeInformacion[] {
  return [`Responsable: ${c.responsable}. Para preparar tu plan. Tus derechos y todo lo demás, en `, { enlace: ENLACE_INFORMACION_COMPLETA, href }, "."];
}

function responsableYContacto(c: CircunstanciasDelFormulario): string {
  return `${c.responsable}, entrenador. Contacto: ${c.contacto}.`;
}

/** Para qué es el plan, cómo se hace (reglas e IA) y cuándo llega. Nada de la revisión (4-dic). */
function paraQueDelPlan(c: CircunstanciasDelFormulario): string {
  const cuando = !c.entregaAutomatica
    ? ""
    : c.conRetraso
      ? " Si tienes 18 años o más, te llega a la hora que te decimos al pedirlo."
      : " Si tienes 18 años o más, te llega en unos minutos.";
  return (
    "Preparar tu plan para la carrera que eliges y dártelo en tu enlace personal. " +
    "Las cifras salen de reglas basadas en estudios publicados y parte del texto lo redacta una inteligencia artificial." +
    cuando
  );
}

const AVISOS_SOLO_SI_LOS_MARCAS = "«Avisos de Nexo», solo si marcas su casilla.";

/**
 * (55) La casilla del aviso «ya está listo» en el formulario público (solo 18+ y
 * con proveedor de correo). La voz es la de quien pide, como «Actualiza mi plan…».
 */
export const TEXTO_AVISO_POR_CORREO = "Avísame por correo cuando esté listo: un solo correo con mi enlace, y borras mi correo al enviarlo.";

/** (55) El correo del aviso «ya está listo» (solo con el campo a la vista). */
const CORREO_SOLO_PARA_AVISARTE = "Tu correo, solo si nos lo das para avisarte cuando esté listo: un único correo con tu enlace, y lo borramos al enviarlo.";

function laIaNuncaRecibe(conHotel: boolean): string {
  return conHotel ? "La IA nunca recibe tu nombre, tu correo ni dónde te alojas." : "La IA nunca recibe tu nombre ni tu correo.";
}

const PERFIL = "Las cifras se adaptan a tu objetivo y a tu nivel. No se toma ninguna decisión automática que te afecte: es una pauta que sigues o no.";

/** La tabla ENTERA (TEXTOS §1.1), en su propia página. */
export function informacionCompletaDelFormulario(c: CircunstanciasDelFormulario): FilaDeInformacion[] {
  return [
    { titulo: "Responsable", trozos: [responsableYContacto(c)] },
    {
      titulo: "Para qué",
      trozos: [
        paraQueDelPlan(c) +
          " Si dejas marcada la casilla, lo actualizamos 7 días antes con la previsión del tiempo." +
          (c.conHotel ? " Si nos dices dónde duermes la noche antes, guardamos solo un punto aproximado (unos 100 m), nunca la dirección, para medir los trayectos a pie y ver qué tiendas tienes cerca." : "") +
          (c.conCorreo ? ` ${CORREO_SOLO_PARA_AVISARTE} Solo con 18 años o más; no lo usamos para nada más.` : "") +
          ` ${AVISOS_SOLO_SI_LOS_MARCAS}`,
      ],
    },
    {
      titulo: "Por qué podemos",
      trozos: ["Porque nos pides el plan (art. 6.1.b del RGPD). Avisos de Nexo: tu consentimiento (art. 6.1.a del RGPD y art. 21 de la LSSI), que puedes retirar cuando quieras."],
    },
    {
      titulo: "Quién más los trata",
      trozos: [
        (c.conHotel
          ? "Nadie los recibe para sus propios fines, salvo el nombre o la dirección de tu alojamiento si lo escribes: ese texto, sin nada tuyo, se busca en OpenStreetMap (Nominatim, de la Fundación OpenStreetMap, en el Reino Unido, con decisión de adecuación de la UE), que lo trata con su propia política; nosotros no lo guardamos. "
          : "Nadie los recibe para sus propios fines. ") +
          (c.conCorreo
            ? "Los tratan por encargo del entrenador quienes mantienen la plataforma y sus proveedores (alojamiento, base de datos, la inteligencia artificial de Anthropic y, si nos das tu correo para el aviso, el envío de correo de Resend), algunos en EE. UU. con las garantías del RGPD (cláusulas contractuales tipo). "
            : "Los tratan por encargo del entrenador quienes mantienen la plataforma y sus proveedores (alojamiento, base de datos y la inteligencia artificial de Anthropic), algunos en EE. UU. con las garantías del RGPD (cláusulas contractuales tipo). "),
        { fuerte: laIaNuncaRecibe(c.conHotel) },
        ` ${ENLACES_A_GOOGLE_MAPS}`,
      ],
    },
    { titulo: "Perfil", trozos: [PERFIL] },
    {
      titulo: "Cuánto tiempo",
      trozos: [
        "Hasta 30 días después de tu carrera, y nunca más de 12 meses. Avisos de Nexo: 12 meses o hasta que lo retires." +
          (c.conCorreo ? " El correo del aviso: hasta enviarlo (o antes, si lo quitas desde tu enlace)." : ""),
      ],
    },
    {
      titulo: "Tus derechos",
      trozos: [
        `Desde tu enlace personal: ver y descargar tus datos, borrarlos y retirar Avisos de Nexo. Para corregir, oponerte o limitar, escribe a ${c.contacto}. ` +
          "Puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).",
      ],
    },
    { titulo: "Más información", trozos: [{ enlace: "Política de privacidad › Preparar la carrera", href: `${URL_PRIVACIDAD_CONSENTIMIENTOS}#preparar-carrera` }] },
  ];
}
