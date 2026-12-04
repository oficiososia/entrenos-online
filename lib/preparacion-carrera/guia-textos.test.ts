import { describe, expect, it } from "vitest";

import { buscarFrasesProhibidas } from "./frases-prohibidas";
import {
  CIERRE_DE_LA_GUIA,
  CONSULTA_ANTES,
  CONTACTO_POR_DEFECTO,
  contactoPublico,
  DESCARGO_CORTO,
  enlaceDelFormulario,
  GANCHO_DE_COMER,
  horasDeLaPrevisionPersonal,
  llamadaDelCierre,
  MAX_FRASES,
  PAUTAS_DE_COMER_Y_BEBER,
  PRODUCTOS_DE_LA_ORGANIZACION,
  PRUEBA_CORTA,
  puntoCardinal,
  SENALES_DE_ALARMA,
  TEXTOS_DEL_TIEMPO,
  VIENTO_EN_EL_RITMO_DE_LA_GUIA,
  referenciaDelViento,
  ritmoLlanoDeLaGuia,
  textosDeLasSecciones,
} from "./guia-textos";
import { enlaceParaElGrupo, PASALA_A_TU_GRUPO } from "./guia-textos";
import type { SeccionDelInforme } from "./modelo";
import { SEPARADOR_DE_PIEZAS } from "./motor/secciones";

/*
 * Quién escribe cada texto (plantillas, IA, enmiendas) es del motor único y se
 * prueba en `motor/redaccion.test.ts` y `motor/enmiendas.test.ts`. Aquí, solo
 * cómo se reparten las secciones aprobadas en las hojas, y los textos fijos.
 */

const s = (clave: SeccionDelInforme["clave"], texto: string, visible?: boolean): Pick<SeccionDelInforme, "clave" | "texto" | "visible"> => ({ clave, texto, ...(visible === undefined ? {} : { visible }) });
const piezas = (...p: string[]) => p.join(SEPARADOR_DE_PIEZAS);

describe("textosDeLasSecciones", () => {
  it("parte los textos de varias piezas y funde las claves de la guía con las del informe", () => {
    const t = textosDeLasSecciones([
      s("portada", piezas("El titular", "El subtitular")),
      s("prueba", piezas("La entradilla", "Párrafo uno", "Párrafo  dos")),
      s("nutricion", "Comer y beber."),
      s("entorno", "Alrededores."),
      s("frase", piezas("Una", "Dos", "Tres", "Cuatro")),
    ]);
    expect(t.portada).toEqual({ titular: "El titular", subtitular: "El subtitular" });
    expect(t.carrera).toEqual({ entradilla: "La entradilla", parrafos: ["Párrafo uno", "Párrafo dos"] });
    expect(t.comer_y_beber).toBe("Comer y beber.");
    expect(t.alrededores).toBe("Alrededores.");
    expect(t.frases).toHaveLength(MAX_FRASES);
  });

  it("una sección oculta o que falta da texto vacío (la hoja la quita el pintor)", () => {
    const t = textosDeLasSecciones([s("logistica", "Dorsal en FIBES.", false), s("tiempo", "Fresco.", true)]);
    expect(t.logistica).toBe("");
    expect(t.tiempo).toBe("Fresco.");
    expect(t.cierre).toBe("");
    expect(textosDeLasSecciones(null).frases).toEqual([]);
  });
});

describe("los textos fijos de comer y beber", () => {
  it("pasan el validador y no llevan ninguna cifra", () => {
    for (const t of [...PAUTAS_DE_COMER_Y_BEBER, SENALES_DE_ALARMA, PRUEBA_CORTA, DESCARGO_CORTO, CONSULTA_ANTES]) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false }), t).toEqual([]);
      expect(t, t).not.toMatch(/\d/);
    }
  });
});

describe("el cierre: la llamada y el contacto del entrenador (30-nov)", () => {
  it("sin contacto ni formulario, en su voz: «Escríbeme por privado y te mando el formulario»", () => {
    const l = llamadaDelCierre({ contacto: null, oleadas: true });
    expect(l.accion).toBe("Escríbeme por privado y te mando el formulario.");
    expect(l.pregunta).toBe("¿Quieres el tuyo, con tus tomas, tu ritmo por tramos y tu oleada?");
    expect(l.enlace).toBeNull();
    expect(l.lista).toEqual(["tomas", "ritmo", "dia_con_oleadas", "previos"]);
  });

  it("el contacto de cada entrenador sustituye a «por privado», limpio", () => {
    expect(llamadaDelCierre({ contacto: "  por Instagram, @clubx. ", oleadas: false }).accion).toBe("Escríbeme por Instagram, @clubx y te mando el formulario.");
    expect(llamadaDelCierre({ contacto: "", oleadas: false }).accion).toBe("Escríbeme por privado y te mando el formulario.");
    expect(contactoPublico("   ")).toBe(CONTACTO_POR_DEFECTO);
    expect(llamadaDelCierre({ contacto: null, oleadas: false }).lista).toContain("dia_sin_oleadas");
  });

  it("con el formulario público encendido (solo https://), el enlace; uno inventado o inseguro no entra", () => {
    const l = llamadaDelCierre({ contacto: null, formulario: "https://nexo.example.es/preparar/borja/maraton-valencia", oleadas: true });
    expect(l.enlace).toBe("https://nexo.example.es/preparar/borja/maraton-valencia");
    expect(l.accion).toBe("Déjame tus datos aquí y te lo preparo.");
    expect(enlaceDelFormulario("http://nexo.example.es/preparar")).toBeNull();
    expect(enlaceDelFormulario("javascript:alert(1)")).toBeNull();
    expect(enlaceDelFormulario("no es un enlace")).toBeNull();
    expect(llamadaDelCierre({ contacto: null, formulario: "ftp://x.es", oleadas: false }).accion).toMatch(/^Escríbeme por privado/);
  });

  it("los textos fijos del cierre, de los productos y del tiempo no traen frases prohibidas ni promesas de salud", () => {
    const fijos = [
      CIERRE_DE_LA_GUIA.titulo,
      ...Object.values(CIERRE_DE_LA_GUIA.lista),
      PRODUCTOS_DE_LA_ORGANIZACION.titulo,
      GANCHO_DE_COMER,
      TEXTOS_DEL_TIEMPO.se_actualiza,
      TEXTOS_DEL_TIEMPO.pie_de_las_horas,
      VIENTO_EN_EL_RITMO_DE_LA_GUIA,
      referenciaDelViento("08:30", "3 h 45 min"),
      ritmoLlanoDeLaGuia("sin_prevision"),
      ritmoLlanoDeLaGuia("sin_trazado"),
      ritmoLlanoDeLaGuia("prevision"),
      llamadaDelCierre({ contacto: null, oleadas: true }).pregunta,
    ];
    for (const t of fijos) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false }), t).toEqual([]);
      expect(t).not.toMatch(/rendir|rendimiento|mejor marca|energ[ií]a|nutrici[oó]n/i);
    }
  });
});

describe("puntoCardinal (de dónde viene el viento)", () => {
  it("ocho puntos, con O de oeste", () => {
    expect([0, 44, 46, 90, 180, 225, 270, 315, 359].map(puntoCardinal)).toEqual(["N", "NE", "NE", "E", "S", "SO", "O", "NO", "N"]);
    expect(puntoCardinal(-90)).toBe("O");
  });
});

describe("«Pásala a tu grupo» (F1): el mensaje para reenviar y sus textos", () => {
  it("con el formulario: wa.me SIN número y el enlace tal cual dentro del mensaje", () => {
    const enlace = "https://nexo.example.es/preparar/borja/maraton-valencia-2026";
    const u = enlaceParaElGrupo({ carrera: "Maratón Valencia", entrenador: " Borja Langarica ", enlace })!;
    expect(u.startsWith("https://wa.me/?text=")).toBe(true);
    const texto = decodeURIComponent(u.slice("https://wa.me/?text=".length));
    expect(texto).toBe(`La guía de Maratón Valencia, de Borja Langarica: recorrido, avituallamientos, tiempo y logística. El plan personal se pide aquí: ${enlace}`);
    expect(decodeURIComponent(enlaceParaElGrupo({ carrera: "X", entrenador: null, enlace })!)).toContain("La guía de X: recorrido");
  });

  it("sin formulario no hay mensaje (no se inventa un enlace)", () => {
    expect(enlaceParaElGrupo({ carrera: "X", entrenador: "Borja", enlace: null })).toBeNull();
  });

  it("sus textos no traen frases prohibidas ni promesas de salud", () => {
    for (const t of Object.values(PASALA_A_TU_GRUPO)) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false }), t).toEqual([]);
      expect(t).not.toMatch(/rendir|rendimiento|mejor marca|energ[ií]a|nutrici[oó]n/i);
    }
  });
});

/* El recuadro de la previsión del informe personal (QA 2-dic, el v8 de Carla: «El WBGT, el máximo de la mañana.» no era una frase). */
describe("horasDeLaPrevisionPersonal", () => {
  it("dice sus horas y qué WBGT es, en frases enteras y en la voz del entrenador", () => {
    const t = horasDeLaPrevisionPersonal("09:25", "13:26", "2 de diciembre");
    expect(t).toBe(
      "En tus horas de carrera, de 09:25 a 13:26 (consultada el 2 de diciembre). El calor para correr es el de la hora más dura: con él te ajusto la bebida y, si aprieta, el ritmo.",
    );
    expect(t).not.toContain("El WBGT, el máximo");
    expect(horasDeLaPrevisionPersonal("09:25", "13:26", null)).toMatch(/^En tus horas de carrera, de 09:25 a 13:26\. El calor para correr es /);
  });
});
