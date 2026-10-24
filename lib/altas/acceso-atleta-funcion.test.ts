import { describe, expect, it, vi } from "vitest";

import {
  cabecerasCors,
  decidirAcceso,
  desenlaceDeLaInvitacion,
  enviarAcceso,
  type AltaParaAcceso,
  type ClienteAdmin,
  type ClienteSesion,
  type FichaParaAcceso,
} from "@/supabase/functions/acceso-atleta/acceso";

/**
 * La lógica de la Edge Function `acceso-atleta` (`supabase/functions/acceso-atleta/acceso.ts`):
 * validación del alta, idempotencia y CORS.
 */


const COACH = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const ATLETA = "33333333-3333-4333-8333-333333333333";

const ficha = (o: Partial<FichaParaAcceso> = {}): FichaParaAcceso => ({
  id: ATLETA,
  coach_id: COACH,
  email: "Ana@Ejemplo.test",
  user_id: null,
  ...o,
});
const alta = (o: Partial<AltaParaAcceso> = {}, inv: Partial<NonNullable<AltaParaAcceso["invitacion"]>> = {}): AltaParaAcceso => ({
  coach_id: COACH,
  estado: "creado",
  athlete_id: ATLETA,
  consentimiento_salud_en: "2026-10-20T10:00:00Z",
  invitacion: { coach_id: COACH, tipo: "individual", athlete_id: null, caduca_en: "2026-11-19T10:00:00Z", revocada_en: null, ...inv },
  ...o,
});
const decide = (o: { ficha?: FichaParaAcceso | null; alta?: AltaParaAcceso | null; email?: string; coach?: string } = {}) =>
  decidirAcceso({
    coachId: o.coach ?? COACH,
    emailConfirmado: o.email ?? "ana@ejemplo.test ",
    ficha: o.ficha === undefined ? ficha() : o.ficha,
    alta: o.alta === undefined ? alta() : o.alta,
  });

describe("decidirAcceso: solo se invita con un alta válida del entrenador correcto", () => {
  it("el caso bueno invita al correo de la ficha, normalizado", () => {
    expect(decide()).toEqual({ invitar: true, email: "ana@ejemplo.test" });
  });

  it("idempotente: si la ficha ya tiene cuenta no se invita otra vez", () => {
    expect(decide({ ficha: ficha({ user_id: OTRO }) })).toEqual({ invitar: false, motivo: "ya_tiene_cuenta" });
  });

  it("la ficha de otro entrenador (o que la RLS no deja ver) no", () => {
    expect(decide({ ficha: null })).toMatchObject({ invitar: false, motivo: "sin_ficha" });
    expect(decide({ coach: OTRO })).toMatchObject({ invitar: false, motivo: "sin_ficha" });
  });

  it("el correo que confirmó el entrenador tiene que ser el de la ficha", () => {
    expect(decide({ email: "otra@ejemplo.test" })).toMatchObject({ invitar: false, motivo: "email_distinto" });
    expect(decide({ ficha: ficha({ email: null }) })).toMatchObject({ invitar: false, motivo: "sin_email" });
    expect(decide({ ficha: ficha({ email: "no-es-correo" }), email: "no-es-correo" })).toMatchObject({ motivo: "sin_email" });
  });

  it("sin alta creada para ESA ficha no hay invitación (la ficha a secas no basta)", () => {
    expect(decide({ alta: null })).toMatchObject({ motivo: "sin_alta" });
    expect(decide({ alta: alta({ estado: "pendiente" }) })).toMatchObject({ motivo: "sin_alta" });
    expect(decide({ alta: alta({ estado: "descartado" }) })).toMatchObject({ motivo: "sin_alta" });
    expect(decide({ alta: alta({ athlete_id: OTRO }) })).toMatchObject({ motivo: "sin_alta" });
  });

  it("el alta o el enlace de otro entrenador no", () => {
    expect(decide({ alta: alta({ coach_id: OTRO }) })).toMatchObject({ motivo: "alta_de_otro" });
    expect(decide({ alta: alta({}, { coach_id: OTRO }) })).toMatchObject({ motivo: "alta_de_otro" });
    expect(decide({ alta: alta({ invitacion: null }) })).toMatchObject({ motivo: "alta_de_otro" });
  });

  it("un enlace revocado o que ya había caducado cuando se envió no vale", () => {
    expect(decide({ alta: alta({}, { revocada_en: "2026-10-19T00:00:00Z" }) })).toMatchObject({ motivo: "enlace_no_valido" });
    expect(decide({ alta: alta({ consentimiento_salud_en: "2026-11-20T00:00:00Z" }) })).toMatchObject({ motivo: "enlace_no_valido" });
    expect(decide({ alta: alta({ consentimiento_salud_en: "basura" }) })).toMatchObject({ motivo: "enlace_no_valido" });
  });

  it("un enlace «para completar» solo vale para SU ficha", () => {
    expect(decide({ alta: alta({}, { tipo: "completar", athlete_id: ATLETA }) })).toMatchObject({ invitar: true });
    expect(decide({ alta: alta({}, { tipo: "completar", athlete_id: OTRO }) })).toMatchObject({ motivo: "enlace_no_valido" });
  });
});

describe("desenlaceDeLaInvitacion", () => {
  it("sin error, enviado", () => {
    expect(desenlaceDeLaInvitacion("a@b.test", null)).toEqual({ estado: "enviado", email: "a@b.test" });
  });
  it("si ya hay una cuenta confirmada con ese correo: a entrar o recuperar, no otra cuenta", () => {
    expect(desenlaceDeLaInvitacion("a@b.test", { code: "email_exists", status: 422 })).toEqual({ estado: "ya_tiene_cuenta" });
    expect(desenlaceDeLaInvitacion("a@b.test", { message: "A user with this email address has already been registered" })).toEqual({
      estado: "ya_tiene_cuenta",
    });
  });
  it("cualquier otro fallo, no enviado", () => {
    expect(desenlaceDeLaInvitacion("a@b.test", { code: "over_email_send_rate_limit", status: 429 })).toEqual({
      estado: "no_enviado",
      motivo: "fallo",
    });
  });
});



/** La base, vista con la sesión del entrenador: una ficha y su alta. */
function sesion(ficha: unknown, altas: unknown[] = [ALTA]): ClienteSesion {
  return {
    from: (tabla: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: tabla === "athletes" ? ficha : null, error: null }),
          eq: () => ({ order: () => ({ limit: async () => ({ data: altas, error: null }) }) }),
        }),
      }),
    }),
  } as unknown as ClienteSesion;
}
const FICHA_BD = { id: ATLETA, coach_id: COACH, email: "ana@ejemplo.test", user_id: null };
const ALTA = {
  coach_id: COACH,
  estado: "creado",
  athlete_id: ATLETA,
  consentimiento_salud_en: "2026-10-20T10:00:00Z",
  alta_invitaciones: { coach_id: COACH, tipo: "individual", athlete_id: null, caduca_en: "2026-11-19T10:00:00Z", revocada_en: null },
};

function admin(error: { code?: string; status?: number } | null = null) {
  const inviteUserByEmail = vi.fn(async () => ({ error }));
  return { cliente: { auth: { admin: { inviteUserByEmail } } } as ClienteAdmin, inviteUserByEmail };
}

const base = { coachId: COACH, athleteId: ATLETA, emailConfirmado: "ana@ejemplo.test", redirectTo: "https://atleta.test/auth/confirm" };

describe("enviarAcceso", () => {
  it("invita al correo de la ficha y vuelve a /auth/confirm de la app del atleta", async () => {
    const a = admin();
    const r = await enviarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: a.cliente });
    expect(r).toEqual({ estado: "enviado", email: "ana@ejemplo.test" });
    expect(a.inviteUserByEmail).toHaveBeenCalledWith("ana@ejemplo.test", { redirectTo: "https://atleta.test/auth/confirm" });
  });

  it("idempotente: con la cuenta ya enlazada no llama a Auth", async () => {
    const a = admin();
    const r = await enviarAcceso({ ...base, sesion: sesion({ ...FICHA_BD, user_id: "u1" }), admin: a.cliente });
    expect(r).toEqual({ estado: "ya_tiene_cuenta" });
    expect(a.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("idempotente: si Auth ya tiene ese correo confirmado, no crea otra cuenta", async () => {
    const a = admin({ code: "email_exists", status: 422 });
    expect(await enviarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: a.cliente })).toEqual({ estado: "ya_tiene_cuenta" });
  });

  it("sin alta creada para la ficha no se invita", async () => {
    const a = admin();
    const r = await enviarAcceso({ ...base, sesion: sesion(FICHA_BD, []), admin: a.cliente });
    expect(r).toEqual({ estado: "no_enviado", motivo: "sin_alta" });
    expect(a.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("la ficha que la RLS no deja ver (de otro entrenador) no se invita", async () => {
    const a = admin();
    expect(await enviarAcceso({ ...base, sesion: sesion(null), admin: a.cliente })).toEqual({ estado: "no_enviado", motivo: "sin_ficha" });
    expect(a.inviteUserByEmail).not.toHaveBeenCalled();
  });

  it("si Auth falla, al log va el código y nunca el correo", async () => {
    const a = admin({ code: "over_email_send_rate_limit", status: 429 });
    const registrar = vi.fn();
    const r = await enviarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: a.cliente, registrar });
    expect(r).toEqual({ estado: "no_enviado", motivo: "fallo" });
    expect(registrar).toHaveBeenCalledWith("over_email_send_rate_limit");
    expect(JSON.stringify(registrar.mock.calls)).not.toContain("@");
  });

  it("sin la clave de servicio lo dice, no revienta", async () => {
    expect(await enviarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: null })).toEqual({ estado: "no_enviado", motivo: "sin_clave" });
  });
});

describe("cabecerasCors: solo las dos apps", () => {
  it("las dos apps sí", () => {
    expect(cabecerasCors("https://entrenos-online.vercel.app")["Access-Control-Allow-Origin"]).toBe("https://entrenos-online.vercel.app");
    expect(cabecerasCors("https://entrenos-atleta.vercel.app")["Access-Control-Allow-Origin"]).toBe("https://entrenos-atleta.vercel.app");
  });
  it("cualquier otro origen, o ninguno, sin permiso", () => {
    expect(cabecerasCors("https://malo.test")["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(cabecerasCors(null)["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(cabecerasCors("*")["Access-Control-Allow-Origin"]).toBeUndefined();
  });
});
