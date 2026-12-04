/**
 * ORIGINAL desde el motor único (D9: nace en entrenos-online); `entrenos-atleta/
 * lib/preparacion-carrera/correo.ts` es su ESPEJO idéntico (`npm run
 * espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 * En entrenos-online lo usa el cron de D-7 (el aviso a una petición pública).
 *
 * LOS CORREOS DE «PREPARAR CARRERA», detrás de una INTERFAZ. El dueño eligió
 * RESEND (28-nov-2026). (55, 3-dic) Integrado por su API REST
 * (`enviadorDeResend`: `POST https://api.resend.com/emails`, sin paquete) y
 * APAGADO mientras no estén LAS DOS variables, `RESEND_API_KEY` y
 * `CORREO_REMITENTE` (hoy no hay dominio): sin ellas, `enviadorDelEntorno` da
 * el de CONSOLA, que no manda nada y lo dice (sin el cuerpo ni la dirección:
 * G-01), y `real` es false. De ese `real` cuelga TODO lo visible: el campo
 * «Avísame por correo» del formulario de Nexo, su línea en la primera capa y
 * la versión de la casilla (`versionDeLaCasillaDeCondiciones`, textos.ts). Antes
 * de poner las variables: el DPA de Resend y la transferencia a EE. UU. en el
 * registro y en la política (docs/legal/preparar-carrera/CHECKLIST.md DU-03,
 * J-04; VALIDACION-DATOS §16).
 *
 * Los textos son los de docs/legal/preparar-carrera/TEXTOS.md §2 (servicio:
 * confirmación, entrega, D-7) y §3 (comercial, con su pie y las cabeceras
 * `List-Unsubscribe` + `List-Unsubscribe-Post`, RFC 8058). Los del servicio
 * NO llevan ofertas (C-08) ni cifras del informe (H-05). Puro.
 */

import { correoValido, normalizarCorreo } from "./modelo";

export type TipoDeCorreo = "confirmacion" | "entrega" | "d7" | "comercial" | "listo";

export interface Correo {
  tipo: TipoDeCorreo;
  para: string;
  asunto: string;
  texto: string;
  cabeceras: Record<string, string>;
}

export interface EnviadorDeCorreo {
  /** Nombre para los registros («consola», «resend»…). */
  nombre: string;
  /** ¿Sale de verdad? El de consola, no. */
  real: boolean;
  enviar(c: Correo): Promise<{ enviado: boolean }>;
}

/** El de hoy: no envía, deja una línea sin datos personales. */
export const enviadorDeConsola: EnviadorDeCorreo = {
  nombre: "consola",
  real: false,
  async enviar(c) {
    console.info(JSON.stringify({ event: "preparar_carrera.correo_sin_proveedor", tipo: c.tipo }));
    return { enviado: false };
  },
};

/** El remitente de `CORREO_REMITENTE`: «correo@dominio» o «Nombre <correo@dominio>», en una línea. */
export function remitenteValido(r: string | null | undefined): boolean {
  return !!r && r.length <= 200 && /^(?:[^<>\r\n"]{1,80} <[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}>|[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,})$/i.test(r.trim());
}

/**
 * (55) RESEND por su API REST. Un correo, un POST; si falla (red, 4xx, 5xx)
 * devuelve `enviado: false` y deja una línea con el tipo y el código, sin el
 * cuerpo ni la dirección (G-01). Nunca lanza.
 */
export function enviadorDeResend(clave: string, remitente: string, f: typeof fetch = (...a) => fetch(...a)): EnviadorDeCorreo {
  return {
    nombre: "resend",
    real: true,
    async enviar(c) {
      try {
        const r = await f("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
          body: JSON.stringify(cuerpoParaResend(c, remitente)),
          signal: AbortSignal.timeout(10_000),
        });
        if (!r.ok) console.error(JSON.stringify({ event: "preparar_carrera.correo_fallo", tipo: c.tipo, status: r.status }));
        return { enviado: r.ok };
      } catch (e) {
        console.error(JSON.stringify({ event: "preparar_carrera.correo_fallo", tipo: c.tipo, error: e instanceof Error ? e.name : "error" }));
        return { enviado: false };
      }
    },
  };
}

/** El enviador del servidor: Resend con `RESEND_API_KEY` y `CORREO_REMITENTE` (las dos); si falta una, el de consola. */
export function enviadorDelEntorno(env: Record<string, string | undefined> = process.env, f?: typeof fetch): EnviadorDeCorreo {
  const clave = env.RESEND_API_KEY?.trim();
  const remitente = env.CORREO_REMITENTE?.trim();
  if (clave && clave.length >= 10 && remitente && remitenteValido(remitente)) return enviadorDeResend(clave, remitente, f);
  return enviadorDeConsola;
}

/**
 * EL CORREO EN LA FORMA DE LA API DE RESEND (`POST /emails`): un destinatario,
 * texto plano, las cabeceras propias (la baja en un clic de los comerciales) y
 * una etiqueta con el tipo, sin datos personales. Defensa en profundidad
 * (entrenos-online/docs/specs/preparar-carrera/SEGURIDAD-FORMULARIO.md S-13): el destinatario
 * con la forma estricta de la base (`correoValido`) o se lanza, y el asunto en
 * UNA línea: nada de lo que alguien escriba llega a una cabecera.
 */
export interface CuerpoDeResend {
  from: string;
  to: [string];
  reply_to?: string;
  subject: string;
  text: string;
  headers?: Record<string, string>;
  tags: Array<{ name: string; value: string }>;
}

export function cuerpoParaResend(c: Correo, remitente: string, responderA?: string): CuerpoDeResend {
  const para = normalizarCorreo(c.para);
  if (!correoValido(para)) throw new Error("destinatario no válido");
  return {
    from: remitente,
    to: [para],
    ...(responderA ? { reply_to: responderA } : {}),
    subject: c.asunto.replace(/[\r\n]+/g, " ").trim(),
    text: c.texto,
    ...(Object.keys(c.cabeceras).length > 0 ? { headers: c.cabeceras } : {}),
    tags: [{ name: "tipo", value: c.tipo }],
  };
}

export interface DatosDelCorreo {
  para: string;
  carrera: string;
  /** El nombre del entrenador (`RESPONSABLE_NOMBRE`) y su contacto. */
  responsable: string;
  contacto: string;
  /**
   * URL absolutas. `paginaUrl`, la del formulario de SU entrenador
   * (`/preparar/<entrenador>/<carrera>`, `rutaDelFormularioPublico`); null si no
   * la hay (el pie lo dice sin enlace: nunca uno roto).
   */
  paginaUrl: string | null;
  privacidadUrl: string;
  enlacePersonalUrl: string | null;
}

/** El pie común de los correos del servicio (TEXTOS §2). `pedido`: lo que pidió (la guía lo dice de sí). */
export const pieDelServicio = (d: DatosDelCorreo, pedido = "un informe de carrera") =>
  [
    "",
    "—",
    d.paginaUrl ? `Te escribimos porque pediste ${pedido} en ${d.paginaUrl}.` : `Te escribimos porque pediste ${pedido}.`,
    d.enlacePersonalUrl ? `Gestiona tus datos (ver, descargar o borrar): ${d.enlacePersonalUrl}` : null,
    `Privacidad: ${d.privacidadUrl}. Responsable: ${d.responsable} · ${d.contacto}`,
  ]
    .filter((x): x is string => x !== null)
    .join("\n");

/** TEXTOS §2.2. Sin cifras ni PDF adjunto (H-05). */
export function correoDeEntrega(d: DatosDelCorreo, informeUrl: string, fechaD7: string | null, sinD7Url: string | null): Correo {
  const texto = [
    `Tu informe para ${d.carrera} está listo: ${informeUrl}`,
    "",
    "Recuerda: es una pauta orientativa general, no consejo médico ni dietético. Prueba en tus entrenos lo que vayas a tomar en carrera.",
    ...(fechaD7 ? ["", `El ${fechaD7} te mandaremos la versión con la previsión del tiempo.${sinD7Url ? ` ¿No la quieres? ${sinD7Url}` : ""}`] : []),
    pieDelServicio(d),
  ].join("\n");
  return { tipo: "entrega", para: d.para, asunto: `Tu informe para ${d.carrera}`, texto, cabeceras: {} };
}

/**
 * La ENTREGA DE LA GUÍA (genérica, igual para todos) a quien la pidió por
 * correo. Sin texto propio en TEXTOS todavía: el de §2.2 con lo de la guía (es
 * independiente, manda el reglamento) y el pie común. Sin cifras (H-05) ni
 * ofertas (C-08): la guía ya dice lo que no tiene.
 */
export function correoDeEntregaDeLaGuia(d: DatosDelCorreo, guiaUrl: string): Correo {
  const texto = [
    `Tu guía de ${d.carrera} está lista: ${guiaUrl}`,
    "",
    "Es una guía independiente: no es de la organización ni está avalada por ella. Manda siempre el reglamento oficial.",
    pieDelServicio(d, "la guía de carrera"),
  ].join("\n");
  return { tipo: "entrega", para: d.para, asunto: `Tu guía de ${d.carrera}`, texto, cabeceras: {} };
}

/** TEXTOS §2.3. */
export function correoDeD7(d: DatosDelCorreo, informeUrl: string, cambioLaCarrera: boolean): Correo {
  const texto = [
    `Hemos rehecho tu informe con la previsión para el día de la carrera: ${informeUrl}`,
    ...(cambioLaCarrera ? ["", "Ha cambiado información de la carrera desde tu primer informe; compruébala en la web oficial."] : []),
    pieDelServicio(d),
  ].join("\n");
  return { tipo: "d7", para: d.para, asunto: `Tu informe de ${d.carrera}, actualizado con el tiempo`, texto, cabeceras: {} };
}

/** TEXTOS §3.1: el pie obligatorio y la baja en un clic (RFC 8058). El cuerpo lo escribe el entrenador. */
export function correoComercial(d: DatosDelCorreo & { fechaConsentimiento: string }, asunto: string, cuerpo: string, bajaUrl: string, bajaPostUrl: string, avisoLegalUrl: string): Correo {
  const texto = [
    cuerpo,
    "",
    "—",
    `Recibes este correo porque pediste a ${d.responsable} información sobre sus servicios cuando solicitaste tu informe de ${d.carrera} el ${d.fechaConsentimiento}.`,
    `Darme de baja (un toque, sin contraseña): ${bajaUrl} · o escribe «baja» a ${d.contacto}.`,
    `${d.responsable} · ${d.contacto} · Privacidad: ${d.privacidadUrl} · Aviso legal: ${avisoLegalUrl}`,
  ].join("\n");
  return {
    tipo: "comercial",
    para: d.para,
    asunto,
    texto,
    cabeceras: { "List-Unsubscribe": `<${bajaPostUrl}>, <mailto:${d.contacto}?subject=baja>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

/**
 * (55) «YA ESTÁ LISTO» (TEXTOS §2.5): el único correo a quien pidió que le
 * avisáramos, con SU enlace personal (VALIDACION-DATOS §16: solo 18+, se pidió
 * con el correo escrito por ella, y el correo se borra al enviarlo). Servicio,
 * no comercial (LSSI anexo f): sin ofertas (C-08) ni cifras del plan (H-05).
 * La voz es la del entrenador. El asunto, sin la carrera.
 */
export function correoDeAvisoListo(d: { para: string; carrera: string | null; entrenador: string | null; enlace: string; privacidadUrl: string }): Correo {
  const quien = d.entrenador ?? "Tu entrenador";
  const texto = [
    d.carrera ? `Tu plan para ${d.carrera} ya está listo:` : "Tu plan ya está listo:",
    d.enlace,
    "",
    "Es tu enlace personal: guárdalo. Con él ves tu plan y tus datos, y puedes borrarlos cuando quieras.",
    "",
    "Te escribo porque me pediste que te avisara. Ya he borrado tu correo: no te escribiré más por esto.",
    "",
    "—",
    `${quien} · Privacidad: ${d.privacidadUrl}`,
  ].join("\n");
  return { tipo: "listo", para: d.para, asunto: "Tu plan está listo", texto, cabeceras: {} };
}
