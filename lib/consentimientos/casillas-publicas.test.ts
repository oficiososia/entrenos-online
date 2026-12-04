import { describe, expect, it } from "vitest";

import { enlaceDelSitio, enlaceParaLlegar } from "@/lib/preparacion-carrera/enlace-al-mapa";

import {
  ENLACES_A_GOOGLE_MAPS,
  informacionBasicaDelFormulario,
  informacionCompletaDelFormulario,
  type FilaDeInformacion,
  VERSION_CASILLA_CONDICIONES_AUTO,
  TEXTO_BAJA_COMERCIAL,
  TEXTOS_PUBLICOS_SON_BORRADOR,
  TIPOS_DE_CASILLA_PUBLICA,
  TIPOS_DE_CONSENTIMIENTO,
  textoDeCasillaPublica,
  VERSIONES,
  VERSIONES_CASILLA_PUBLICA,
} from "./textos";

describe("las casillas de la petición pública de «Preparar carrera»", () => {
  it("son BORRADOR y su versión lo dice; caben en el CHECK de la base", () => {
    expect(TEXTOS_PUBLICOS_SON_BORRADOR).toBe(true);
    for (const t of TIPOS_DE_CASILLA_PUBLICA) {
      expect(VERSIONES_CASILLA_PUBLICA[t]).toMatch(/^[a-z0-9.-]{1,40}$/);
      expect(VERSIONES_CASILLA_PUBLICA[t]).toContain("borrador");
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
    expect(VERSIONES_CASILLA_PUBLICA.comunicaciones_entrenador).toBe("pc-nexo-borrador-2026-11-30.1");
    expect(textoDeCasillaPublica("informe_carrera", "x")).toMatch(/no consejo médico ni dietético/);
  });

  it("no tocan los consentimientos del atleta (ni tipos ni versiones)", () => {
    expect(TIPOS_DE_CONSENTIMIENTO).toEqual(["terminos", "salud", "ia_salud"]);
    expect(VERSIONES).toEqual({ terminos: "terminos-2026-12-01.1", salud: "salud-2026-11-10.1", ia_salud: "ia-salud-2026-11-10.1" });
  });

  it("los enlaces a Google Maps (2-dic): la línea dice que solo se abren al pulsar y que solo va el sitio; es informativa y no sube versiones", () => {
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/Solo se abre si lo pulsas/);
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/solo va el sitio \(público\), nunca tu hotel ni datos de tu informe/);
    expect(ENLACES_A_GOOGLE_MAPS).toMatch(/el PDF no se conecta a Google por sí solo/);
    // Lo que promete, en el código: «cómo llegar» sin origen (ni el hotel ni nada nuestro); un sitio, solo sus coordenadas.
    const llegar = enlaceParaLlegar({ lat: 39.45663, lon: -0.35576 })!.url;
    expect(llegar).not.toMatch(/origin=/);
    expect(new URL(llegar).searchParams.get("destination")).toBe("39.45663,-0.35576");
    expect(new URL(enlaceDelSitio({ lat: 39.45663, lon: -0.35576 })!.url).searchParams.get("query")).toBe("39.45663,-0.35576");
    expect(VERSIONES_CASILLA_PUBLICA.informe_carrera).toBe("pc-condiciones-borrador-2026-12-03.1");
  });
});

/** Una capa en texto plano, fila a fila («Título: …»), para buscar en ella. */
const plano = (filas: readonly FilaDeInformacion[]) =>
  filas.map((f) => `${f.titulo}: ${f.trozos.map((t) => (typeof t === "string" ? t : "fuerte" in t ? t.fuerte : t.enlace)).join("")}`).join("\n");

describe("la información de protección de datos del formulario público, por capas (3-dic; TEXTOS §1.1, CHECKLIST A-02)", () => {
  const c = { responsable: "Borja Pérez", contacto: "datos@ejemplo.es", conHotel: true, conCorreo: false, entregaAutomatica: false };

  it("la corta lleva lo que pide la LOPDGDD 11.2 —responsable, para qué, perfil, derechos— y que la IA nunca recibe su identidad", () => {
    const corta = plano(informacionBasicaDelFormulario(c));
    expect(informacionBasicaDelFormulario(c).map((f) => f.titulo)).toEqual(["Responsable", "Para qué", "IA y perfil", "Tus derechos"]);
    expect(corta).toContain("Responsable: Borja Pérez, entrenador. Contacto: datos@ejemplo.es.");
    expect(corta).toContain("tu entrenador lo revisa antes de dártelo");
    expect(corta).toContain("«Avisos de Nexo», solo si marcas su casilla.");
    expect(corta).toContain("La IA nunca recibe tu nombre, tu correo ni dónde te alojas.");
    expect(corta).toContain("No se toma ninguna decisión automática que te afecte.");
    expect(corta).toMatch(/Acceder a tus datos, corregirlos, borrarlos, limitarlos, oponerte y llevártelos: desde tu enlace personal o escribiendo a datos@ejemplo\.es\./);
    expect(corta).toContain("Agencia Española de Protección de Datos");
    // Lo largo se queda en la completa.
    expect(corta).not.toMatch(/Nominatim|Google|cláusulas contractuales|30 días|6\.1\.b/);
    expect(plano(informacionBasicaDelFormulario({ ...c, conHotel: false }))).toContain("La IA nunca recibe tu nombre ni tu correo.");
  });

  it("con la entrega automática, la corta lo dice antes del botón (VALIDACION-DATOS §14.1), con las mismas palabras que la completa", () => {
    const auto = { ...c, entregaAutomatica: true };
    const corta = plano(informacionBasicaDelFormulario(auto));
    expect(corta).toContain("Ahora mismo Borja Pérez tiene activada la entrega automática");
    expect(corta).toContain("sin que él lo haya revisado");
    expect(corta).toContain("que el plan llegue sin revisar no cambia eso");
    expect(corta).not.toContain("tu entrenador lo revisa antes de dártelo");
    const fuertes = informacionBasicaDelFormulario(auto).flatMap((f) => f.trozos.filter((t) => typeof t === "object" && "fuerte" in t));
    expect(fuertes).toContainEqual({ fuerte: "sin que él lo haya revisado" });
    const completa = plano(informacionCompletaDelFormulario(auto));
    for (const frase of ["Ahora mismo Borja Pérez tiene activada la entrega automática", "sin que él lo haya revisado", "Con menos de 18, lo revisa antes de dártelo."]) expect(completa).toContain(frase);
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

  it("lo que ve a la vista cambió: la casilla de las condiciones sube de versión (las dos variantes), con el mismo texto", () => {
    expect(VERSIONES_CASILLA_PUBLICA.informe_carrera).toBe("pc-condiciones-borrador-2026-12-03.1");
    expect(VERSION_CASILLA_CONDICIONES_AUTO).toBe("pc-cond-auto-borrador-2026-12-03.1");
    expect(VERSION_CASILLA_CONDICIONES_AUTO).toMatch(/^pc-cond-auto-/); // lo único que mira la base (migración 52)
    expect(textoDeCasillaPublica("informe_carrera", "x")).toMatch(/^He leído la información básica de protección de datos y las condiciones del informe\./);
  });
});
