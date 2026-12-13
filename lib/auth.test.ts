/**
 * Las puertas del ENTRENADOR de `lib/auth.ts` (auditoría oct-2026, A3) y una
 * guardia que recorre las acciones y rutas del entrenador para que ninguna
 * vuelva a quedarse solo con `requireUser` (que deja pasar a un atleta).
 */
import fs from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.hoisted(() =>
  vi.fn((ruta: string) => {
    // Como el de verdad: `redirect()` lanza y corta.
    throw new Error(`REDIRECT:${ruta}`);
  }),
);
vi.mock("next/navigation", () => ({ redirect: redirectMock }));

const estado = vi.hoisted(() => ({
  user: null as { id: string } | null,
  perfil: null as { role: string | null } | null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      // La sesión sale del JWT verificado en local (`getClaims`, 14-nov-2026);
      // `getUser` queda como respaldo si la verificación falla.
      getClaims: async () =>
        estado.user ? { data: { claims: { sub: estado.user.id, aud: "authenticated" } }, error: null } : { data: null, error: null },
      getUser: async () => ({ data: { user: estado.user } }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: estado.perfil, error: null }),
        }),
      }),
    }),
  }),
}));

const auth = await import("./auth");

beforeEach(() => {
  redirectMock.mockClear();
  estado.user = { id: "u1" };
  estado.perfil = { role: "coach" };
});

describe("esRolDeEntrenador", () => {
  it("coach, admin y prueba sí; atleta, vacío o raro no", () => {
    for (const r of ["coach", "admin", "prueba"]) expect(auth.esRolDeEntrenador(r)).toBe(true);
    for (const r of ["athlete", "", null, undefined, "Coach"]) expect(auth.esRolDeEntrenador(r)).toBe(false);
  });
});

describe("requireCoach (acciones)", () => {
  it("con rol de entrenador devuelve el usuario", async () => {
    for (const role of ["coach", "admin", "prueba"]) {
      estado.perfil = { role };
      await expect(auth.requireCoach()).resolves.toMatchObject({ id: "u1" });
    }
  });

  it("sin sesión redirige a /login, como requireUser", async () => {
    estado.user = null;
    await expect(auth.requireCoach()).rejects.toThrow("REDIRECT:/login");
  });

  it("un atleta (sin fila en profiles) no pasa: lanza, no redirige", async () => {
    estado.perfil = null;
    await expect(auth.requireCoach()).rejects.toBeInstanceOf(auth.SoloEntrenadorError);
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("un perfil con rol que no es de entrenador tampoco", async () => {
    estado.perfil = { role: "athlete" };
    await expect(auth.requireCoach()).rejects.toBeInstanceOf(auth.SoloEntrenadorError);
    estado.perfil = { role: null };
    await expect(auth.requireCoach()).rejects.toBeInstanceOf(auth.SoloEntrenadorError);
  });
});

describe("requireCoachPage (páginas y layout)", () => {
  it("entrenador: el usuario", async () => {
    await expect(auth.requireCoachPage()).resolves.toMatchObject({ id: "u1" });
  });
  it("sin sesión → /login; atleta → /sin-acceso (fuera de (app) y (auth): sin bucle)", async () => {
    estado.user = null;
    await expect(auth.requireCoachPage()).rejects.toThrow("REDIRECT:/login");
    estado.user = { id: "u1" };
    estado.perfil = null;
    await expect(auth.requireCoachPage()).rejects.toThrow("REDIRECT:/sin-acceso");
  });
});

describe("getCurrentCoach", () => {
  it("el usuario solo si es entrenador; null sin sesión o sin rol", async () => {
    await expect(auth.getCurrentCoach()).resolves.toMatchObject({ id: "u1" });
    estado.perfil = null;
    await expect(auth.getCurrentCoach()).resolves.toBeNull();
    estado.user = null;
    await expect(auth.getCurrentCoach()).resolves.toBeNull();
  });
});

describe("coachDeLaRuta (rutas /api)", () => {
  it("entrenador: usuario y sin respuesta", async () => {
    await expect(auth.coachDeLaRuta()).resolves.toMatchObject({ user: { id: "u1" }, respuesta: null });
  });
  it("sin sesión: 401 (o /login si se pide)", async () => {
    estado.user = null;
    const r = await auth.coachDeLaRuta();
    expect(r.respuesta?.status).toBe(401);
    await expect(auth.coachDeLaRuta({ sinSesion: "login" })).rejects.toThrow("REDIRECT:/login");
  });
  it("atleta: 403", async () => {
    estado.perfil = null;
    const r = await auth.coachDeLaRuta();
    expect(r.user).toBeNull();
    expect(r.respuesta?.status).toBe(403);
  });
});

/* -------------------------------------------------------------------------- */
/* Guardia: todas las acciones y rutas del entrenador pasan por la puerta      */
/* -------------------------------------------------------------------------- */

const RAIZ = path.resolve(__dirname, "..");
const PUERTA = /\b(requireCoach|requireCoachPage|getCurrentCoach|coachDeLaRuta)\b/;
/**
 * La puerta LLAMADA de verdad (auditoría 13-dic, B4): `await puerta(`. Antes bastaba
 * con que el nombre apareciera en el trozo, y un comentario lo satisfacía.
 */
const LLAMADA_A_LA_PUERTA = /\bawait\s+(requireCoach|requireCoachPage|getCurrentCoach|coachDeLaRuta)\s*\(/;

/**
 * Quita comentarios (de bloque y de línea) sin tocar las cadenas: lo que queda es
 * código. Basta para la guardia; no es un analizador de TypeScript.
 */
function sinComentarios(src: string): string {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === "/" && d === "*") {
      const fin = src.indexOf("*/", i + 2);
      i = fin === -1 ? src.length : fin + 2;
      out += " ";
      continue;
    }
    if (c === "/" && d === "/") {
      const fin = src.indexOf("\n", i + 2);
      i = fin === -1 ? src.length : fin;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function ficheros(dir: string, cumple: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...ficheros(p, cumple));
    else if (cumple(p)) out.push(p);
  }
  return out;
}
const rel = (p: string) => path.relative(RAIZ, p).split(path.sep).join("/");
const esCodigo = (p: string) => /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p);

/**
 * Lo que un atleta SÍ usa legítimamente (su perfil en esta app, por las RPC del
 * atleta) y lo que tiene su propia autenticación.
 */
const EXCEPCIONES_ACCIONES = ["app/(app)/perfil/messages-actions.ts", "lib/athletes/field-actions.ts"];
// (52) `al-recibir`: el aviso de Nexo, con su firma HMAC (`firma-al-recibir.ts`), como el webhook de intervals.
// (55) `vencidas`: el barrido de pg_cron + pg_net, con su firma HMAC (`firmaDeVencidasValida`).
const RUTAS_CON_SU_AUTENTICACION = ["app/api/atleta/", "app/api/cron/", "app/api/intervals/webhook/", "app/api/mcp/", "app/api/preparar-carrera/al-recibir/", "app/api/preparar-carrera/vencidas/"];

describe("guardia: ninguna acción ni ruta del entrenador sin puerta de entrenador", () => {
  it("cada función exportada de un fichero «use server» de (app) y lib llama a la puerta", () => {
    const acciones = [
      ...ficheros(path.join(RAIZ, "app", "(app)"), esCodigo),
      ...ficheros(path.join(RAIZ, "lib"), esCodigo),
    ].filter((f) => /^\s*["']use server["']/.test(fs.readFileSync(f, "utf8")));
    expect(acciones.length).toBeGreaterThan(50);

    const sinPuerta: string[] = [];
    for (const f of acciones) {
      if (EXCEPCIONES_ACCIONES.includes(rel(f))) continue;
      const src = fs.readFileSync(f, "utf8");
      const re = /^export (?:async )?function (\w+)|^export const (\w+) = async/gm;
      const marcas: Array<[number, string]> = [];
      for (let m = re.exec(src); m; m = re.exec(src)) marcas.push([m.index, m[1] ?? m[2]]);
      marcas.forEach(([i, nombre], k) => {
        const cuerpo = sinComentarios(src.slice(i, k + 1 < marcas.length ? marcas[k + 1][0] : src.length));
        if (!LLAMADA_A_LA_PUERTA.test(cuerpo)) sinPuerta.push(`${rel(f)} → ${nombre}`);
      });
    }
    expect(sinPuerta).toEqual([]);
  });

  it("cada ruta /api del entrenador llama a la puerta", () => {
    const rutas = ficheros(path.join(RAIZ, "app", "api"), (f) => /[\\/]route\.ts$/.test(f));
    const sinPuerta = rutas
      .map(rel)
      .filter((r) => !RUTAS_CON_SU_AUTENTICACION.some((x) => r.startsWith(x)))
      .filter((r) => !LLAMADA_A_LA_PUERTA.test(sinComentarios(fs.readFileSync(path.join(RAIZ, r), "utf8"))));
    expect(sinPuerta).toEqual([]);
  });

  it("un comentario con el nombre de la puerta NO la satisface (B4)", () => {
    const evasion = `export async function x() {\n  // requireCoach() aquí no cuenta\n  /* await requireCoach() */\n  return 1;\n}`;
    expect(PUERTA.test(evasion)).toBe(true);
    expect(LLAMADA_A_LA_PUERTA.test(sinComentarios(evasion))).toBe(false);
    expect(LLAMADA_A_LA_PUERTA.test(sinComentarios("export async function y() { await requireCoach(); }"))).toBe(true);
    // Una URL en una cadena no se come el resto de la línea.
    expect(sinComentarios('const u = "https://x"; await requireCoach();')).toContain("await requireCoach(");
  });

  it("ninguna página de (app) se queda con requireUser", () => {
    const paginas = ficheros(path.join(RAIZ, "app", "(app)"), (f) => /[\\/](page|layout)\.tsx$/.test(f));
    const conRequireUser = paginas.map(rel).filter((r) => /\brequireUser\b/.test(fs.readFileSync(path.join(RAIZ, r), "utf8")));
    expect(conRequireUser).toEqual([]);
  });
});

describe("usuarioDeLosClaims", () => {
  it("saca id, correo y metadatos del JWT; sin `sub`, null", () => {
    expect(
      auth.usuarioDeLosClaims({ sub: "u9", aud: "authenticated", email: "c@x.es", user_metadata: { a: 1 } } as never),
    ).toMatchObject({ id: "u9", aud: "authenticated", email: "c@x.es", user_metadata: { a: 1 }, app_metadata: {} });
    expect(auth.usuarioDeLosClaims({ aud: "x" } as never)).toBeNull();
    expect(auth.usuarioDeLosClaims(null)).toBeNull();
  });
});
