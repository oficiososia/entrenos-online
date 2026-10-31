import { describe, expect, it, vi } from "vitest";

import {
  cabecerasCors,
  decidirAcceso,
  enlaceDeAcceso,
  generarAcceso,
  type AltaParaAcceso,
  type ClienteAdmin,
  type ClienteSesion,
  type FichaParaAcceso,
} from "@/supabase/functions/acceso-atleta/acceso";

/**
 * La lógica de la Edge Function `acceso-atleta` (`supabase/functions/acceso-atleta/acceso.ts`):
 * validación del alta, qué enlace se da (invite / recovery / ninguno),
 * idempotencia, que NUNCA se manda correo, y CORS.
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

describe("decidirAcceso: solo con un alta válida del entrenador correcto", () => {
  it("el caso bueno da acceso al correo de la ficha, normalizado", () => {
    expect(decide()).toEqual({ puede: true, email: "ana@ejemplo.test", userId: null });
  });

  it("con la cuenta ya creada sigue pudiendo (idempotente) y dice cuál es", () => {
    expect(decide({ ficha: ficha({ user_id: OTRO }) })).toEqual({ puede: true, email: "ana@ejemplo.test", userId: OTRO });
  });

  it("la ficha de otro entrenador (o que la RLS no deja ver) no", () => {
    expect(decide({ ficha: null })).toMatchObject({ puede: false, motivo: "sin_ficha" });
    expect(decide({ coach: OTRO })).toMatchObject({ puede: false, motivo: "sin_ficha" });
  });

  it("el correo que se confirma tiene que ser el de la ficha", () => {
    expect(decide({ email: "otra@ejemplo.test" })).toMatchObject({ puede: false, motivo: "email_distinto" });
    expect(decide({ ficha: ficha({ email: null }) })).toMatchObject({ puede: false, motivo: "sin_email" });
    expect(decide({ ficha: ficha({ email: "no-es-correo" }), email: "no-es-correo" })).toMatchObject({ motivo: "sin_email" });
  });

  it("sin alta creada para ESA ficha no hay acceso (la ficha a secas no basta)", () => {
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
    expect(decide({ alta: alta({}, { tipo: "completar", athlete_id: ATLETA }) })).toMatchObject({ puede: true });
    expect(decide({ alta: alta({}, { tipo: "completar", athlete_id: OTRO }) })).toMatchObject({ motivo: "enlace_no_valido" });
  });
});

describe("enlaceDeAcceso", () => {
  it("lleva a la página CON BOTÓN de la app del atleta (no a /auth/confirm, que gastaría el token en la vista previa)", () => {
    expect(enlaceDeAcceso("https://atleta.test", "ab+c/=", "invite")).toBe(
      "https://atleta.test/auth/enlace?token_hash=ab%2Bc%2F%3D&type=invite",
    );
    expect(enlaceDeAcceso("https://atleta.test", "h", "recovery")).toBe("https://atleta.test/auth/enlace?token_hash=h&type=recovery");
  });
});

/** La base, vista con la sesión del entrenador: la ficha (o sus lecturas seguidas) y su alta. */
function sesion(fichas: unknown, altas: unknown[] = [ALTA], variasLecturas = false): ClienteSesion {
  const cola = variasLecturas ? [...(fichas as unknown[])] : [fichas];
  return {
    from: (tabla: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: tabla === "athletes" ? (cola.length > 1 ? cola.shift() : cola[0]) : null, error: null }),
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

type Err = { code?: string; status?: number; message?: string } | null;
function admin(o: { generar?: Err; usuario?: { email?: string; last_sign_in_at?: string | null } | null } = {}) {
  const generateLink = vi.fn(async () =>
    o.generar ? { data: null, error: o.generar } : { data: { properties: { hashed_token: "HASH" } }, error: null },
  );
  const getUserById = vi.fn(async () => ({
    data: { user: o.usuario === undefined ? { email: "ana@ejemplo.test", last_sign_in_at: null } : o.usuario },
    error: null,
  }));
  // Lo que NO debe llamarse nunca: lo que manda correo.
  const inviteUserByEmail = vi.fn();
  const resetPasswordForEmail = vi.fn();
  return {
    cliente: { auth: { admin: { generateLink, getUserById, inviteUserByEmail }, resetPasswordForEmail } } as unknown as ClienteAdmin,
    generateLink,
    getUserById,
    correos: () => inviteUserByEmail.mock.calls.length + resetPasswordForEmail.mock.calls.length,
  };
}

const base = {
  coachId: COACH,
  athleteId: ATLETA,
  emailConfirmado: "ana@ejemplo.test",
  app: "https://atleta.test",
  accion: "enlace" as const,
};

describe("generarAcceso", () => {
  it("sin cuenta: enlace de invitación (crea el usuario) SIN mandar correo", async () => {
    const a = admin();
    const r = await generarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: a.cliente });
    expect(r).toEqual({ estado: "enlace", tipo: "invite", enlace: "https://atleta.test/auth/enlace?token_hash=HASH&type=invite" });
    expect(a.generateLink).toHaveBeenCalledWith({ type: "invite", email: "ana@ejemplo.test" });
    expect(a.correos()).toBe(0);
  });

  it("idempotente: con cuenta en la que no ha entrado nunca, enlace de recuperación al correo de SU cuenta", async () => {
    // El correo de la cuenta coincide con el de la ficha salvo mayúsculas y espacios.
    const a = admin({ usuario: { email: " Ana@Ejemplo.TEST", last_sign_in_at: null } });
    const r = await generarAcceso({ ...base, sesion: sesion({ ...FICHA_BD, user_id: "u1" }), admin: a.cliente });
    expect(r).toEqual({ estado: "enlace", tipo: "recovery", enlace: "https://atleta.test/auth/enlace?token_hash=HASH&type=recovery" });
    expect(a.getUserById).toHaveBeenCalledWith("u1");
    expect(a.generateLink).toHaveBeenCalledWith({ type: "recovery", email: " Ana@Ejemplo.TEST" });
    expect(a.correos()).toBe(0);
  });

  it("si `user_id` apunta a una cuenta con OTRO correo que el de la ficha, ningún enlace (A2: sería dar la cuenta de otro)", async () => {
    const a = admin({ usuario: { email: "victima@ejemplo.test", last_sign_in_at: null } });
    const registrar = vi.fn();
    const r = await generarAcceso({ ...base, sesion: sesion({ ...FICHA_BD, user_id: "u1" }), admin: a.cliente, registrar });
    expect(r).toEqual({ estado: "no_disponible", motivo: "cuenta_ajena" });
    expect(a.generateLink).not.toHaveBeenCalled();
    expect(registrar).toHaveBeenCalledWith("email_cuenta_distinto");
    expect(JSON.stringify(registrar.mock.calls)).not.toMatch(/@/);
    // Ni con «estado» dice nada de esa cuenta (ni «dentro» ni «sin_entrar»).
    const dentro = admin({ usuario: { email: "victima@ejemplo.test", last_sign_in_at: "2026-10-24T09:00:00Z" } });
    expect(
      await generarAcceso({ ...base, accion: "estado", sesion: sesion({ ...FICHA_BD, user_id: "u1" }), admin: dentro.cliente }),
    ).toEqual({ estado: "no_disponible", motivo: "cuenta_ajena" });
  });

  it("si ya entró alguna vez, ningún enlace: el entrenador no entra en una cuenta que el atleta ya usa", async () => {
    const a = admin({ usuario: { email: "ana@ejemplo.test", last_sign_in_at: "2026-10-24T09:00:00Z" } });
    const r = await generarAcceso({ ...base, sesion: sesion({ ...FICHA_BD, user_id: "u1" }), admin: a.cliente });
    expect(r).toEqual({ estado: "dentro" });
    expect(a.generateLink).not.toHaveBeenCalled();
  });

  it("si Auth ya tiene ese correo y NO es la cuenta de la ficha, ningún enlace (sería la cuenta de otro)", async () => {
    const a = admin({ generar: { code: "email_exists", status: 422 } });
    const r = await generarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: a.cliente });
    expect(r).toEqual({ estado: "no_disponible", motivo: "cuenta_ajena" });
    expect(a.generateLink).toHaveBeenCalledTimes(1);
    expect(a.getUserById).not.toHaveBeenCalled();
  });

  it("dos toques a la vez: si el otro acaba de crear la cuenta de ESTA ficha, sigue con ella (recuperación)", async () => {
    const generateLink = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { code: "email_exists", status: 422 } })
      .mockResolvedValueOnce({ data: { properties: { hashed_token: "H2" } }, error: null });
    const getUserById = vi.fn(async () => ({ data: { user: { email: "ana@ejemplo.test", last_sign_in_at: null } }, error: null }));
    const cliente = { auth: { admin: { generateLink, getUserById } } } as unknown as ClienteAdmin;
    const r = await generarAcceso({ ...base, sesion: sesion([FICHA_BD, { ...FICHA_BD, user_id: "u1" }], [ALTA], true), admin: cliente });
    expect(r).toMatchObject({ estado: "enlace", tipo: "recovery" });
    expect(generateLink).toHaveBeenLastCalledWith({ type: "recovery", email: "ana@ejemplo.test" });
  });

  it("«estado» solo mira: ni crea cuentas ni gasta tokens", async () => {
    const a = admin();
    expect(await generarAcceso({ ...base, accion: "estado", sesion: sesion(FICHA_BD), admin: a.cliente })).toEqual({ estado: "sin_cuenta" });
    expect(
      await generarAcceso({ ...base, accion: "estado", sesion: sesion({ ...FICHA_BD, user_id: "u1" }), admin: a.cliente }),
    ).toEqual({ estado: "sin_entrar" });
    const dentro = admin({ usuario: { email: "ana@ejemplo.test", last_sign_in_at: "2026-10-24T09:00:00Z" } });
    expect(
      await generarAcceso({ ...base, accion: "estado", sesion: sesion({ ...FICHA_BD, user_id: "u1" }), admin: dentro.cliente }),
    ).toEqual({ estado: "dentro" });
    expect(a.generateLink).not.toHaveBeenCalled();
    expect(dentro.generateLink).not.toHaveBeenCalled();
  });

  it("sin alta creada para la ficha no se da nada", async () => {
    const a = admin();
    const r = await generarAcceso({ ...base, sesion: sesion(FICHA_BD, []), admin: a.cliente });
    expect(r).toEqual({ estado: "no_disponible", motivo: "sin_alta" });
    expect(a.generateLink).not.toHaveBeenCalled();
    expect(a.getUserById).not.toHaveBeenCalled();
  });

  it("la ficha que la RLS no deja ver (de otro entrenador) no", async () => {
    const a = admin();
    expect(await generarAcceso({ ...base, sesion: sesion(null), admin: a.cliente })).toEqual({
      estado: "no_disponible",
      motivo: "sin_ficha",
    });
    expect(a.generateLink).not.toHaveBeenCalled();
  });

  it("si Auth falla, al log va el código y nunca el correo ni el token", async () => {
    const a = admin({ generar: { code: "unexpected_failure", status: 500 } });
    const registrar = vi.fn();
    const r = await generarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: a.cliente, registrar });
    expect(r).toEqual({ estado: "no_disponible", motivo: "fallo" });
    expect(registrar).toHaveBeenCalledWith("unexpected_failure");
    expect(JSON.stringify(registrar.mock.calls)).not.toMatch(/@|HASH/);
  });

  it("cuando sale bien no se registra nada", async () => {
    const registrar = vi.fn();
    await generarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: admin().cliente, registrar });
    expect(registrar).not.toHaveBeenCalled();
  });

  it("sin la clave de servicio lo dice, no revienta", async () => {
    expect(await generarAcceso({ ...base, sesion: sesion(FICHA_BD), admin: null })).toEqual({
      estado: "no_disponible",
      motivo: "sin_clave",
    });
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
