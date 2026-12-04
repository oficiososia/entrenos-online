// @vitest-environment node
/**
 * (55) El aviso «ya está listo»: el cifrado entre las dos apps, Resend por su
 * API REST (apagado sin sus DOS variables), el correo que sale, la firma del
 * barrido y la versión de la casilla (sube SOLA el día que se enseña el campo).
 */
import { describe, expect, it, vi } from "vitest";

import { versionDeLaCasillaDeCondiciones, VERSION_CASILLA_CONDICIONES_AUTO, VERSIONES_CASILLA_PUBLICA, informacionBasicaDelFormulario, informacionCompletaDelFormulario } from "@/lib/consentimientos/textos";

import { cifrarAvisoListo, descifrarAvisoListo, enmascararCorreo } from "./aviso-listo";
import { correoDeAvisoListo, enviadorDelEntorno, enviadorDeResend, remitenteValido } from "./correo";
import { firmaDeVencidasValida, firmarVencidas, firmarAlRecibir } from "./firma-al-recibir";

const SECRETO = "s".repeat(40);
const FICHA = "a".repeat(64);
const ENLACE = `https://nexo.example/preparar/mis-datos/${FICHA}`;

describe("el cifrado del aviso", () => {
  it("ida y vuelta; con otro secreto o tocado, null; la columna admite su forma", () => {
    const c = cifrarAvisoListo(SECRETO, { email: " Ana@Example.COM ", enlace: ENLACE });
    expect(c).toMatch(/^v1\.[A-Za-z0-9_-]+$/);
    expect(c.length).toBeLessThan(2000);
    expect(c).not.toContain("ana");
    expect(descifrarAvisoListo(SECRETO, c)).toEqual({ email: "ana@example.com", enlace: ENLACE });
    expect(descifrarAvisoListo("otro".repeat(10), c)).toBeNull();
    expect(descifrarAvisoListo(SECRETO, c.slice(0, -2) + (c.endsWith("A") ? "BB" : "AA"))).toBeNull();
    expect(descifrarAvisoListo(SECRETO, "texto")).toBeNull();
    expect(descifrarAvisoListo(SECRETO, null)).toBeNull();
    // Dos veces lo mismo, dos cifrados distintos (iv al azar).
    expect(cifrarAvisoListo(SECRETO, { email: "ana@example.com", enlace: ENLACE })).not.toBe(c);
  });

  it("no cifra basura: ni un correo sin forma ni un enlace que no es el personal", () => {
    expect(() => cifrarAvisoListo(SECRETO, { email: "no es correo", enlace: ENLACE })).toThrow();
    expect(() => cifrarAvisoListo(SECRETO, { email: "ana@example.com", enlace: "https://otra.web/phishing" })).toThrow();
  });

  it("enmascarado: «a•••@dominio»", () => {
    expect(enmascararCorreo("ana@example.com")).toBe("a•••@example.com");
  });
});

describe("Resend (API REST), apagado sin sus dos variables", () => {
  it("sin RESEND_API_KEY o sin CORREO_REMITENTE (o con uno raro): el de consola, que no manda nada", () => {
    expect(enviadorDelEntorno({}).real).toBe(false);
    expect(enviadorDelEntorno({ RESEND_API_KEY: "re_1234567890" }).real).toBe(false);
    expect(enviadorDelEntorno({ CORREO_REMITENTE: "Nexo <avisos@nexo.example>" }).real).toBe(false);
    expect(enviadorDelEntorno({ RESEND_API_KEY: "re_1234567890", CORREO_REMITENTE: "Nexo <avisos@nexo.example>\r\nBcc: x@y.z" }).real).toBe(false);
    expect(enviadorDelEntorno({ RESEND_API_KEY: "re_1234567890", CORREO_REMITENTE: "Nexo <avisos@nexo.example>" }).nombre).toBe("resend");
    expect(remitenteValido("avisos@nexo.example")).toBe(true);
    expect(remitenteValido("Borja · Nexo <avisos@nexo.example>")).toBe(true);
  });

  it("un POST a /emails con la clave y el cuerpo; si falla, `enviado: false` sin lanzar ni registrar a nadie", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    const e = enviadorDeResend("re_clave", "Nexo <avisos@nexo.example>", f as unknown as typeof fetch);
    const c = correoDeAvisoListo({ para: "ana@example.com", carrera: "Maratón Valencia", entrenador: "Borja", enlace: ENLACE, privacidadUrl: "https://nexo.example/privacidad" });
    expect(await e.enviar(c)).toEqual({ enviado: true });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_clave");
    expect(JSON.parse(String(init.body))).toMatchObject({ from: "Nexo <avisos@nexo.example>", to: ["ana@example.com"], subject: "Tu plan está listo", tags: [{ name: "tipo", value: "listo" }] });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const mal = enviadorDeResend("re_clave", "avisos@nexo.example", (async () => new Response("{}", { status: 422 })) as unknown as typeof fetch);
    expect(await mal.enviar(c)).toEqual({ enviado: false });
    const caido = enviadorDeResend("re_clave", "avisos@nexo.example", (async () => Promise.reject(new TypeError("red"))) as unknown as typeof fetch);
    expect(await caido.enviar(c)).toEqual({ enviado: false });
    expect(JSON.stringify(error.mock.calls)).not.toContain("ana@example.com");
    error.mockRestore();
  });

  it("el correo: su enlace, sin cifras del plan ni ofertas; el asunto sin la carrera", () => {
    const c = correoDeAvisoListo({ para: "ana@example.com", carrera: "Maratón Valencia", entrenador: "Borja", enlace: ENLACE, privacidadUrl: "https://nexo.example/privacidad" });
    expect(c.asunto).toBe("Tu plan está listo");
    expect(c.texto).toContain(ENLACE);
    expect(c.texto).toContain("Ya he borrado tu correo");
    expect(c.texto).not.toMatch(/g\/h|oferta|descuento|plaza/i);
  });
});

describe("la firma del barrido", () => {
  it("vale la suya dentro del margen; no la del aviso al recibir, ni vieja, ni con otro secreto", () => {
    const t = 1_764_800_000_000;
    expect(firmaDeVencidasValida(SECRETO, firmarVencidas(SECRETO, t), t + 60_000)).toBe(true);
    expect(firmaDeVencidasValida(SECRETO, firmarVencidas(SECRETO, t), t + 10 * 60_000)).toBe(false);
    expect(firmaDeVencidasValida("otro".repeat(10), firmarVencidas(SECRETO, t), t)).toBe(false);
    expect(firmaDeVencidasValida(SECRETO, firmarAlRecibir(SECRETO, "44444444-4444-4444-8444-444444444444", t), t)).toBe(false);
    expect(firmaDeVencidasValida(SECRETO, null, t)).toBe(false);
  });
});

describe("la versión de la casilla y la primera capa", () => {
  it("sin el campo del correo NO cambia nada; con él, `-c`; con retraso, la .2; todas caben en la base", () => {
    expect(versionDeLaCasillaDeCondiciones({})).toBe(VERSIONES_CASILLA_PUBLICA.informe_carrera);
    expect(versionDeLaCasillaDeCondiciones({ entregaAutomatica: true })).toBe(VERSION_CASILLA_CONDICIONES_AUTO);
    expect(versionDeLaCasillaDeCondiciones({ entregaAutomatica: true, conRetraso: true })).toBe("pc-cond-auto-borrador-2026-12-03.2");
    expect(versionDeLaCasillaDeCondiciones({ entregaAutomatica: true, conRetraso: true, conCorreo: true })).toBe("pc-cond-auto-borrador-2026-12-03.2-c");
    expect(versionDeLaCasillaDeCondiciones({ conCorreo: true })).toBe(`${VERSIONES_CASILLA_PUBLICA.informe_carrera}-c`);
    for (const a of [false, true]) for (const b of [false, true]) for (const c of [false, true]) {
      const v = versionDeLaCasillaDeCondiciones({ entregaAutomatica: a, conRetraso: b, conCorreo: c });
      expect(v).toMatch(/^[a-z0-9.-]{1,40}$/);
      expect(v.startsWith("pc-cond-auto-")).toBe(a);
    }
  });

  it("con retraso, la capa ya no dice «en unos minutos»; el correo y Resend, solo con el campo a la vista", () => {
    const base = { responsable: "Borja", contacto: "datos@nexo.example", conHotel: false, entregaAutomatica: true };
    const texto = (f: ReturnType<typeof informacionBasicaDelFormulario>) => JSON.stringify(f);
    expect(texto(informacionBasicaDelFormulario({ ...base, conCorreo: false }))).toContain("en unos minutos");
    const conRetraso = texto(informacionBasicaDelFormulario({ ...base, conCorreo: false, conRetraso: true }));
    expect(conRetraso).not.toContain("en unos minutos");
    expect(conRetraso).toContain("a la hora que te decimos al pedirlo");
    expect(conRetraso).not.toContain("avisarte cuando esté listo");
    expect(texto(informacionCompletaDelFormulario({ ...base, conCorreo: false }))).not.toContain("Resend");
    const conCorreo = texto(informacionCompletaDelFormulario({ ...base, conCorreo: true, conRetraso: true }));
    expect(conCorreo).toContain("Resend");
    expect(conCorreo).toContain("lo borramos al enviarlo");
  });
});
