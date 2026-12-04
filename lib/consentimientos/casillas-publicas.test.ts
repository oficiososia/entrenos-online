import { describe, expect, it } from "vitest";

import { enlaceDelSitio, enlaceParaLlegar } from "@/lib/preparacion-carrera/enlace-al-mapa";

import {
  ENLACES_A_GOOGLE_MAPS,
  informacionCompletaDelFormulario,
  primeraCapaDelFormulario,
  type FilaDeInformacion,
  VERSION_CASILLA_CONDICIONES_AUTO,
  TEXTO_BAJA_COMERCIAL,
  TIPOS_DE_CASILLA_PUBLICA,
  TIPOS_DE_CONSENTIMIENTO,
  textoDeCasillaPublica,
  VERSIONES,
  VERSIONES_CASILLA_PUBLICA,
} from "./textos";

describe("las casillas de la petición pública de «Preparar carrera»", () => {
  it("son DEFINITIVAS desde el 4-dic (sin «borrador» en la versión); caben en el CHECK de la base", () => {
    for (const t of TIPOS_DE_CASILLA_PUBLICA) {
      expect(VERSIONES_CASILLA_PUBLICA[t]).toMatch(/^[a-z0-9.-]{1,40}$/);
      expect(VERSIONES_CASILLA_PUBLICA[t]).not.toContain("borrador");
      const texto = textoDeCasillaPublica(t, "Borja Pérez");
      expect(texto.length).toBeGreaterThan(20);
      expect(texto.length).toBeLessThanOrEqual(2000);
    }
    expect(TEXTO_BAJA_COMERCIAL).toBe("Darme de baja de los avisos de Nexo");
  });

  it("«Avisos de Nexo» nombra al entrenador (LSSI art. 20), dice que es aparte y cómo retirarlo; la del informe, que no es consejo médico", () => {
    const nexo = textoDeCasillaPublica("comunicaciones_entrenador", "Borja Pérez");
    expect(nexo).toContain("Borja Pérez");
    expect(nexo).toMatch(/Nexo/);
    expect(nexo).toMatch(/aparte de mi plan/);
    expect(nexo).toMatch(/enlace personal/);
    expect(VERSIONES_CASILLA_PUBLICA.comunicaciones_entrenador).toBe("pc-nexo-2026-12-04.1");
    expect(textoDeCasillaPublica("informe_carrera", "x")).toMatch(/no consejo médico ni dietético/);
  });

  it("no tocan los consentimientos del atleta (ni tipos ni versiones)", () => {
    expect(TIPOS_DE_CONSENTIMIENTO).toEqual(["terminos", "salud", "ia_salud"]);
    expect(VERSIONES).toEqual({ terminos: "terminos-2026-12-01.1", salud: "salud-2026-11-10.1", ia_salud: "ia-salud-2026-11-10.1" });
  });

  it("los enlaces a Google Maps (2-dic): la línea dice que solo se abren al pulsar y que solo va el sitio; es informativa y no sube versiones", () => {
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/Solo se abre si lo pulsas/);
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/solo va el sitio \(público\), nunca tu hotel ni datos de tu plan/);
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/el PDF no se conecta a Google por sí solo/);
    // Lo que promete, en el código: «cómo llegar» sin origen (ni el hotel ni nada nuestro); un sitio, solo sus coordenadas.
    const llegar = enlaceParaLlegar({ lat: 39.45663, lon: -0.35576 })!.url;
    expect(llegar).not.toMatch(/origin=/);
    expect(new URL(llegar).searchParams.get("destination")).toBe("39.45663,-0.35576");
    expect(new URL(enlaceDelSitio({ lat: 39.45663, lon: -0.35576 })!.url).searchParams.get("query")).toBe("39.45663,-0.35576");
    expect(VERSIONES_CASILLA_PUBLICA.informe_carrera).toBe("pc-condiciones-2026-12-04.1");
  });
});

/** Una capa en texto plano, fila a fila («Título: …»), para buscar en ella. */
const plano = (filas: readonly FilaDeInformacion[]) =>
  filas.map((f) => `${f.titulo}: ${f.trozos.map((t) => (typeof t === "string" ? t : "fuerte" in t ? t.fuerte : t.enlace)).join("")}`).join("\n");

describe("la información de protección de datos del formulario público, por capas (4-dic; art. 11 LOPDGDD; WP260 rev.01 §§ 35-38)", () => {
  const c = { responsable: "Borja Pérez", contacto: "datos@ejemplo.es", conHotel: true, conCorreo: false, entregaAutomatica: false };

  it("la primera capa es UNA línea: responsable, para qué y dónde están los derechos y lo demás, con el enlace", () => {
    const t = primeraCapaDelFormulario(c, "/preparar/borja/privacidad");
    expect(t).toEqual(["Responsable: Borja Pérez. Para preparar tu plan. Tus derechos y todo lo demás, en ", { enlace: "Información sobre tus datos", href: "/preparar/borja/privacidad" }, "."]);
  });

  it("ninguna capa dice nada de la revisión del entrenador (decisión del dueño, 4-dic, VALIDACION-DATOS §14); la completa sí informa de la IA y de cuándo llega", () => {
    for (const auto of [false, true]) for (const conRetraso of [false, true]) {
      const t = plano(informacionCompletaDelFormulario({ ...c, entregaAutomatica: auto, conRetraso }));
      expect(t).not.toMatch(/\brevis|entrega automática|sin que él/i);
      expect(t).toContain("parte del texto lo redacta una inteligencia artificial");
      expect(t).toContain("No se toma ninguna decisión automática que te afecte");
    }
    expect(plano(informacionCompletaDelFormulario({ ...c, entregaAutomatica: true }))).toContain("Si tienes 18 años o más, te llega en unos minutos.");
    expect(plano(informacionCompletaDelFormulario({ ...c, entregaAutomatica: false }))).not.toContain("en unos minutos");
  });

  it("la completa es la tabla de TEXTOS §1.1, entera: base, quién más (Nominatim con «mi hotel», Google Maps), plazos y la política", () => {
    const filas = informacionCompletaDelFormulario(c);
    expect(filas.map((f) => f.titulo)).toEqual(["Responsable", "Para qué", "Por qué podemos", "Quién más los trata", "Perfil", "Cuánto tiempo", "Tus derechos", "Más información"]);
    const t = plano(filas);
    expect(t).toContain("Porque nos pides el plan (art. 6.1.b del RGPD).");
    expect(t).toContain("se busca en OpenStreetMap (Nominatim, de la Fundación OpenStreetMap, en el Reino Unido, con decisión de adecuación de la UE)");
    expect(t).toContain("guardamos solo un punto aproximado (unos 100 m), nunca la dirección");
    expect(t).toContain(ENLACES_A_GOOGLE_MAPS);
    expect(t).toContain("Hasta 30 días después de tu carrera, y nunca más de 12 meses.");
    expect(t).not.toContain("Tu correo, solo si nos lo das");
    expect(t).not.toContain("Resend");
    // (55) Con el campo a la vista (Resend configurado): para qué, solo 18+, quién lo manda y hasta cuándo.
    const conCorreo = plano(informacionCompletaDelFormulario({ ...c, conCorreo: true }));
    expect(conCorreo).toContain("Tu correo, solo si nos lo das para avisarte cuando esté listo: un único correo con tu enlace, y lo borramos al enviarlo. Solo con 18 años o más; no lo usamos para nada más.");
    expect(conCorreo).toContain("el envío de correo de Resend");
    expect(conCorreo).toContain("El correo del aviso: hasta enviarlo");
    const sinHotel = plano(informacionCompletaDelFormulario({ ...c, conHotel: false }));
    expect(sinHotel).toContain("Nadie los recibe para sus propios fines. Los tratan");
    expect(sinHotel).not.toMatch(/Nominatim|tu alojamiento|unos 100 m|dónde te alojas/);
    expect(filas.at(-1)!.trozos).toEqual([{ enlace: "Política de privacidad › Preparar la carrera", href: "/privacidad#preparar-carrera" }]);
  });

  it("lo que ve a la vista cambió (4-dic): las casillas suben a versiones definitivas; la auto sigue empezando por `pc-cond-auto-`", () => {
    expect(VERSIONES_CASILLA_PUBLICA.informe_carrera).toBe("pc-condiciones-2026-12-04.1");
    expect(VERSION_CASILLA_CONDICIONES_AUTO).toBe("pc-cond-auto-2026-12-04.1");
    expect(VERSION_CASILLA_CONDICIONES_AUTO).toMatch(/^pc-cond-auto-/); // lo único que mira la base (migraciones 52 y 55)
    expect(textoDeCasillaPublica("informe_carrera", "x")).toMatch(/^He leído la información sobre protección de datos y las condiciones del plan\./);
  });
});
