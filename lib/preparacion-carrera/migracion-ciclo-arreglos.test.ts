// @vitest-environment node
/**
 * LA 34 (20261128210000_ciclo_arreglos.sql) ejecutada DE VERDAD sobre PGlite,
 * encima de la cadena 24 → 33 en su orden; cada arreglo, con y sin ella (sin
 * ella, el fallo se ve):
 *   1. la D-7 que sale sola no tira una versión aprobada sin entregar ni una
 *      petición nueva (D6): `pendiente_posterior` en `informe_d7_contexto` y
 *      `informe_aprobar_previa` se niega;
 *   2. rechazar una petición nueva (D12) no mata la D-7 de lo ya entregado;
 *   3. `informe_aprobar` (y la previa) solo aceptan la versión n con las
 *      enmiendas vigentes;
 *   4. una versión en `error` no deja el expediente en «Error» para siempre
 *      (y las transiciones del disparador);
 *   5. el motivo del rechazo: una fecha no es un teléfono (y la expresión es
 *      la misma en JavaScript).
 *
 * Esquema mínimo como el de migracion-d7-contexto.test.ts. La copia de
 * docs/entregables es idéntica (último test).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const DIR = path.resolve(__dirname, "../../supabase/migrations");
const leer = (f: string) => readFileSync(path.join(DIR, f), "utf8");
const CADENA = [
  "20261127100000_preparar_carrera.sql",
  "20261127110000_preparar_carrera_a_mano.sql",
  "20261128100000_entorno_y_logistica.sql",
  "20261128120000_chat_carrera.sql",
  "20261128130000_chat_carrera_a_mano.sql",
  "20261128140000_seguridad_formulario.sql",
  "20261128150000_chat_por_ficha.sql",
  "20261128160000_motor_unico.sql",
  "20261128170000_motor_unico_a_mano.sql",
  "20261128180000_seguridad_motor_unico.sql",
  "20261128190000_seguridad_fase2.sql",
  "20261128200000_d7_contexto.sql",
];
const LA_34 = "20261128210000_ciclo_arreglos.sql";
const ENTREGABLES = path.resolve(__dirname, "../../docs/entregables/aplicar-en-supabase");

const u = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const COACH = u(1);
const U_ANA = u(11);
const A_ANA = u(21);
const S_PREP = "s3creto-preparar";
const HASH = "ab".repeat(32);

const ESQUEMA = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_secret is null or not (p_name = 'preparar_carrera' and p_secret = '${S_PREP}') then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create table public.profiles (id uuid primary key, role text not null);
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid);
create table public.carreras (id uuid primary key default gen_random_uuid(), coach_id uuid not null, nombre text, fecha date not null);
create table public.consentimientos (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid, alta_id uuid, coach_id uuid,
  tipo text not null, version text not null, otorgado boolean not null, texto text,
  origen text not null, user_id uuid, en timestamptz not null default clock_timestamp(), bloqueada_en timestamptz
);
create table public.carrera_de (user_id uuid, carrera_id uuid);

create function public.fn_mis_atletas_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.user_id = (select auth.uid());
$$;
create function public.fn_mis_atletas_gestionados_ids() returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(a.id), '{}'::uuid[]) from athletes a where a.coach_id = (select auth.uid());
$$;
create function public.fn_mis_carreras() returns setof uuid language sql stable security definer set search_path = public as $$
  select carrera_id from carrera_de where user_id = (select auth.uid());
$$;
create function public.fn_is_coach_or_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin'));
$$;

grant usage on schema public to anon, authenticated;

insert into public.profiles values ('${COACH}', 'coach'), ('${U_ANA}', 'atleta');
insert into public.athletes values ('${A_ANA}', '${COACH}', '${U_ANA}');
`;

/* ── El contenido de una versión y lo que manda el servidor al aprobar ───── */

type Seccion = { clave: string; titulo: string; texto: string; fuentes: string[]; origen?: string; visible?: boolean; marcadores?: string[] };
type Contenido = {
  estado: "borrador" | "error";
  entradas: Record<string, unknown>;
  entradas_ia: Record<string, unknown> | null;
  cifras: Record<string, unknown> | null;
  secciones: Seccion[];
  cambios: Record<string, unknown> | null;
  reglas_version: string;
  motor_version: string;
  clima_origen: string | null;
  modelo: string | null;
  coste_usd: number | null;
};

const ENTRADAS = { respuestas: { objetivo: "terminar" }, parametros: { R1: { techo_absoluto_gh: 80 } } };
const SECCIONES = (texto: string): Seccion[] => [
  { clave: "resumen", titulo: "Resumen", texto, fuentes: [], origen: "ia", marcadores: [] },
  { clave: "tiempo", titulo: "El tiempo", texto: "Típico de febrero.", fuentes: ["https://www.aemet.es"], origen: "reglas" },
];
const version = (texto = "Borrador", extra: Partial<Contenido> = {}): Contenido => ({
  estado: "borrador",
  entradas: ENTRADAS,
  entradas_ia: { respuestas: { objetivo: "terminar" } },
  cifras: { hidratos_g_h: [60, 90] },
  secciones: SECCIONES(texto),
  cambios: null,
  reglas_version: "r1",
  motor_version: "m1",
  clima_origen: "tipico",
  modelo: "haiku",
  coste_usd: 0.0123,
  ...extra,
});
/** Como motor/servidor.ts `aprobar`: la versión con `visible` en cada sección; `cambiar` = las enmiendas puestas. */
const finalDe = (c: Contenido, cambiar: (s: Seccion[]) => Seccion[] = (s) => s) => ({
  entradas: c.entradas,
  entradas_ia: c.entradas_ia,
  cifras: c.cifras,
  secciones: cambiar(c.secciones.map((s) => ({ ...s, visible: s.visible !== false }))),
  cambios: c.cambios,
  reglas_version: c.reglas_version,
  clima_origen: c.clima_origen ?? "tipico",
  modelo: c.modelo,
  coste_usd: c.coste_usd,
});
const NOTA = (texto: string, marcadores: string[] = []): Seccion => ({
  clave: "nota",
  titulo: "Nota de tu entrenador",
  texto,
  fuentes: [],
  visible: true,
  origen: "entrenador",
  marcadores,
});
const conResumen = (texto: string, marcadores: string[] = []) => (s: Seccion[]) =>
  s.map((x) => (x.clave === "resumen" ? { ...x, texto, origen: "entrenador", marcadores } : x));

class Base {
  constructor(readonly db: PGlite) {}
  async como(uid: string | null) {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  }
  async rpc<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
    await this.como(uid);
    return (await this.db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0]!.r;
  }
  async falla(uid: string | null, sql: string, params: unknown[] = []): Promise<string> {
    try {
      await this.rpc(uid, sql, params);
    } catch (e) {
      return (e as Error).message;
    }
    return "NO FALLÓ";
  }
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    await this.db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
    return (await this.db.query<T>(sql, params)).rows;
  }

  abrir = (id: string, motivo = "regenerar") => this.rpc<number>(COACH, `public.informe_version_abrir($1, $2, null)`, [id, motivo]);
  guardar = (id: string, n: number, c: unknown) => this.rpc<number>(COACH, `public.informe_version_guardar(null, $1, $2, $3::jsonb)`, [id, n, JSON.stringify(c)]);
  enmendar = (id: string, n: number, ruta: string, despues: unknown) =>
    this.rpc<string>(COACH, `public.informe_enmendar($1, $2, $3, $4::jsonb, null)`, [id, n, ruta, JSON.stringify(despues)]);
  aprobarSql = `public.informe_aprobar($1, $2, $3::jsonb, $4, 'sola_si_no_cambia')`;
  aprobar = (id: string, n: number, final: unknown) => this.rpc<number>(COACH, this.aprobarSql, [id, n, JSON.stringify(final), HASH]);
  aprobarFalla = (id: string, n: number, final: unknown) => this.falla(COACH, this.aprobarSql, [id, n, JSON.stringify(final), HASH]);
  entregar = (id: string, n: number) => this.rpc(COACH, `public.informe_entregar(null, $1, $2, 'nexo', 'ok')`, [id, n]);
  solicitar = (cat: string, respuestas: unknown) =>
    this.rpc<string>(U_ANA, `public.informe_carrera_solicitar($1, $2, null, $3::jsonb)`, [A_ANA, cat, JSON.stringify(respuestas)]);
  rechazarFalla = (id: string, motivo: string) => this.falla(COACH, `public.informe_carrera_rechazar($1, $2)`, [id, motivo]);

  // El cron de D-7 (sin sesión, con el secreto).
  abrirD7 = (id: string) => this.rpc<number>(null, `public.informe_version_abrir($1, 'd7', $2)`, [id, S_PREP]);
  abrirD7Falla = (id: string) => this.falla(null, `public.informe_version_abrir($1, 'd7', $2)`, [id, S_PREP]);
  guardarD7 = (id: string, n: number, c: unknown) => this.rpc<number>(null, `public.informe_version_guardar($1, $2, $3, $4::jsonb)`, [S_PREP, id, n, JSON.stringify(c)]);
  contexto = (id: string) => this.rpc<Record<string, unknown>>(null, `public.informe_d7_contexto($1, $2)`, [S_PREP, id]);
  previaFalla = (id: string, n: number, final: unknown) =>
    this.falla(null, `public.informe_aprobar_previa($1, $2, $3, $4::jsonb, $5)`, [S_PREP, id, n, JSON.stringify(final), HASH]);

  fila = async (id: string) => (await this.admin<{ version: number; estado: string; rechazado_at: string | null }>(`select * from public.informes_carrera where id = $1`, [id]))[0]!;
  versionDe = async (id: string, n: number) =>
    (await this.admin<{ estado: string; error_mensaje: string | null; final: Record<string, unknown> | null }>(
      `select * from public.informes_carrera_versiones where informe_id = $1 and n = $2`,
      [id, n],
    ))[0]!;

  private carreras = 0;

  /** Un expediente NUEVO de Ana, solicitado por el entrenador (cada uno con su carrera del catálogo). */
  async expediente(): Promise<{ id: string; cat: string }> {
    const cat = u(1000 + ++this.carreras);
    await this.admin(
      `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
       values ($1, $2, 2027, 'Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
      [cat, `maraton-${this.carreras}`],
    );
    const id = await this.rpc<string>(COACH, `public.informe_carrera_lanzar($1::jsonb, $2, '{}'::jsonb, null)`, [JSON.stringify({ tipo: "atleta", athlete_id: A_ANA }), cat]);
    return { id, cat };
  }

  /** Con una versión abierta (en borrador) y, si se da, las enmiendas sobre ella. */
  async abierto(enmiendas?: (id: string, n: number) => Promise<unknown>) {
    const { id, cat } = await this.expediente();
    const n = await this.abrir(id, "solicitud");
    const c = version();
    await this.guardar(id, n, c);
    if (enmiendas) await enmiendas(id, n);
    return { id, cat, n, c };
  }

  /** La versión 1 aprobada con «sale sola si no cambia» y entregada por Nexo (con una nota, si se da). */
  async entregado(nota?: string) {
    const r = await this.abierto(nota ? (id, n) => this.enmendar(id, n, "nota.cabecera", nota) : undefined);
    await this.aprobar(r.id, r.n, finalDe(r.c, (s) => (nota ? [NOTA(nota), ...s] : s)));
    await this.entregar(r.id, r.n);
    return r;
  }
}

async function montar(conLa34: boolean): Promise<Base> {
  const db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  if (conLa34) {
    // Pegarla dos veces.
    await db.exec(leer(LA_34));
    await db.exec(leer(LA_34));
  }
  return new Base(db);
}

let con: Base;
let sin: Base;

beforeAll(async () => {
  [con, sin] = await Promise.all([montar(true), montar(false)]);
}, 60_000);

/* ── 1 ────────────────────────────────────────────────────────────────────── */

describe("1 · ALTO: la D-7 que sale sola no tira lo aprobado sin entregar ni una petición nueva", () => {
  /** v1 entregada; luego lo pendiente; luego el cron abre y guarda la de D-7 desde lo entregado. */
  const preparar = async (b: Base, pendiente: "aprobada" | "peticion" | "nada") => {
    const { id, cat } = await b.entregado();
    if (pendiente === "aprobada") {
      // El entrenador regenera con otras respuestas y pulsa «Solo aprobar».
      const n2 = await b.abrir(id, "respuestas");
      const c2 = version("Con otras respuestas", { entradas: { ...ENTRADAS, respuestas: { objetivo: "mejorar" } } });
      await b.guardar(id, n2, c2);
      await b.aprobar(id, n2, finalDe(c2));
    } else if (pendiente === "peticion") {
      // D6: el atleta vuelve a pedirlo con otras respuestas.
      await b.solicitar(cat, { objetivo: "mejorar" });
    }
    const n = await b.abrirD7(id);
    const c = version("Con la previsión", { clima_origen: "prevision" });
    await b.guardarD7(id, n, c);
    return { id, n, c };
  };

  for (const pendiente of ["aprobada", "peticion"] as const) {
    it(`${pendiente}: sin la 34, la previa la tira y entrega lo de antes; con ella, pendiente_posterior y se niega`, async () => {
      const s = await preparar(sin, pendiente);
      expect(await sin.previaFalla(s.id, s.n, finalDe(s.c))).toBe("NO FALLÓ");
      expect((await sin.fila(s.id)).version).toBe(s.n);
      if (pendiente === "aprobada") expect((await sin.versionDe(s.id, 2)).estado).toBe("sustituida");

      const c = await preparar(con, pendiente);
      expect((await con.contexto(c.id)).pendiente_posterior).toBe(true);
      expect(await con.previaFalla(c.id, c.n, finalDe(c.c))).toMatch(/^informe_aprobar_previa: pendiente_posterior$/);
      expect((await con.fila(c.id)).version).toBe(1);
      expect((await con.versionDe(c.id, c.n)).estado).toBe("borrador");
      if (pendiente === "aprobada") expect((await con.versionDe(c.id, 2)).estado).toBe("aprobada");
    });
  }

  it("sin nada pendiente, pendiente_posterior = false y sale sola", async () => {
    const { id, n, c } = await preparar(con, "nada");
    expect((await con.contexto(id)).pendiente_posterior).toBe(false);
    expect(await con.previaFalla(id, n, finalDe(c))).toBe("NO FALLÓ");
    expect((await con.fila(id)).version).toBe(n);
  });

  it("entregada la aprobada pendiente, ya no hay nada pendiente", async () => {
    const { id } = await con.entregado();
    const n2 = await con.abrir(id, "respuestas");
    const c2 = version("Otra");
    await con.guardar(id, n2, c2);
    await con.aprobar(id, n2, finalDe(c2));
    expect((await con.contexto(id)).pendiente_posterior).toBe(true);
    await con.entregar(id, n2);
    expect((await con.contexto(id)).pendiente_posterior).toBe(false);
  });
});

/* ── 2 ────────────────────────────────────────────────────────────────────── */

describe("2 · rechazar una petición nueva no mata la D-7 de lo entregado (D6 + D12)", () => {
  const rechazada = async (b: Base) => {
    const { id, cat } = await b.entregado();
    await b.solicitar(cat, { objetivo: "mejorar" });
    expect(await b.rechazarFalla(id, "Esta vez no; seguimos con el plan de siempre")).toBe("NO FALLÓ");
    return id;
  };

  it("sin la 34 el cron no puede abrir la D-7 («rechazado»); con ella, la abre y sale sola", async () => {
    expect(await sin.abrirD7Falla(await rechazada(sin))).toMatch(/informe_version_abrir: rechazado/);

    const id = await rechazada(con);
    const n = await con.abrirD7(id);
    const c = version("Con la previsión", { clima_origen: "prevision" });
    await con.guardarD7(id, n, c);
    // La petición rechazada no está pendiente.
    expect((await con.contexto(id)).pendiente_posterior).toBe(false);
    expect(await con.previaFalla(id, n, finalDe(c))).toBe("NO FALLÓ");
    const f = await con.fila(id);
    expect(f.version).toBe(n);
    expect(f.rechazado_at).not.toBeNull();
  });

  it("con sesión, el entrenador sigue sin poder abrir uno rechazado", async () => {
    const id = await rechazada(con);
    expect(await con.falla(COACH, `public.informe_version_abrir($1, 'regenerar', null)`, [id])).toMatch(/informe_version_abrir: rechazado/);
  });
});

/* ── 3 ────────────────────────────────────────────────────────────────────── */

describe("3 · lo aprobado es la versión con las enmiendas vigentes, no lo que mande el cliente", () => {
  const MALOS: [string, (c: Contenido) => unknown][] = [
    ["cifras", (c) => ({ ...finalDe(c), cifras: { hidratos_g_h: [90, 120] } })],
    ["entradas", (c) => ({ ...finalDe(c), entradas: { ...ENTRADAS, respuestas: { objetivo: "mejorar" } } })],
    ["entradas_ia", (c) => ({ ...finalDe(c), entradas_ia: { respuestas: { objetivo: "ganar" } } })],
    ["un texto sin enmienda", (c) => finalDe(c, (s) => s.map((x) => (x.clave === "resumen" ? { ...x, texto: "Bebe tres litros." } : x)))],
    ["ocultar sin enmienda", (c) => finalDe(c, (s) => s.map((x) => (x.clave === "tiempo" ? { ...x, visible: false } : x)))],
    ["una nota sin enmienda", (c) => finalDe(c, (s) => [NOTA("Hola"), ...s])],
    ["una sección de menos", (c) => finalDe(c, (s) => s.slice(0, 1))],
    ["una sección de más", (c) => finalDe(c, (s) => [...s, { clave: "extra", titulo: "Extra", texto: "Mira esto.", fuentes: [] }])],
    ["otro orden", (c) => finalDe(c, (s) => [...s].reverse())],
    ["otro título", (c) => finalDe(c, (s) => s.map((x) => (x.clave === "resumen" ? { ...x, titulo: "Otro" } : x)))],
    ["otras fuentes", (c) => finalDe(c, (s) => s.map((x) => (x.clave === "tiempo" ? { ...x, fuentes: ["https://malo.example"] } : x)))],
    ["otro origen", (c) => finalDe(c, (s) => s.map((x) => (x.clave === "resumen" ? { ...x, origen: "entrenador" } : x)))],
    ["sin secciones", (c) => ({ ...finalDe(c), secciones: null })],
  ];

  it("sin la 34 aprueba un final cualquiera (otras cifras, otro texto)", async () => {
    for (const [nombre, f] of MALOS.filter(([n]) => n === "cifras" || n === "un texto sin enmienda")) {
      const a = await sin.abierto();
      expect(await sin.aprobarFalla(a.id, a.n, f(a.c)), nombre).toBe("NO FALLÓ");
    }
  });

  it("con la 34, final_no_valido para todo lo que no es la versión", async () => {
    const a = await con.abierto();
    for (const [nombre, f] of MALOS) expect(await con.aprobarFalla(a.id, a.n, f(a.c)), nombre).toMatch(/^informe_aprobar: final_no_valido/);
    // El de verdad, sí.
    expect(await con.aprobarFalla(a.id, a.n, finalDe(a.c))).toBe("NO FALLÓ");
  });

  it("con las enmiendas vigentes, sí: el texto (espacios normalizados y marcadores puestos), ocultar y la nota", async () => {
    const a = await con.abierto(async (id, n) => {
      await con.enmendar(id, n, "texto.resumen", "Toma {{hidratos}} cada hora.\n\n   Y bebe   a sorbos ({{hidratos}}).");
      await con.enmendar(id, n, "ocultar.tiempo", true);
      await con.enmendar(id, n, "nota.cabecera", "Sal tranquila, {{ nombre }}.");
    });
    const f = finalDe(a.c, (s) => [
      NOTA("Sal tranquila, Ana.", ["nombre"]),
      ...conResumen("Toma 60–90 g/h cada hora.\n\nY bebe a sorbos (60–90 g/h).", ["hidratos"])(s).map((x) => (x.clave === "tiempo" ? { ...x, visible: false } : x)),
    ]);
    expect(await con.aprobarFalla(a.id, a.n, f)).toBe("NO FALLÓ");
    expect((await con.versionDe(a.id, a.n)).estado).toBe("aprobada");
  });

  it("y lo que no sale de ellas, no: otro texto, un marcador con dos valores o con «@», ocultar al revés, la enmienda retirada", async () => {
    let oculta = "";
    const a = await con.abierto(async (id, n) => {
      await con.enmendar(id, n, "texto.resumen", "Toma {{hidratos}} cada hora; repito: {{hidratos}}.");
      oculta = await con.enmendar(id, n, "ocultar.tiempo", true);
    });
    const ocultarTiempo = (s: Seccion[]) => s.map((x) => (x.clave === "tiempo" ? { ...x, visible: false } : x));
    const malos: [string, unknown][] = [
      ["dos valores", finalDe(a.c, (s) => ocultarTiempo(conResumen("Toma 60–90 g/h cada hora; repito: 30 g/h.")(s)))],
      ["con @", finalDe(a.c, (s) => ocultarTiempo(conResumen("Toma a@b.es cada hora; repito: a@b.es.")(s)))],
      ["otro literal", finalDe(a.c, (s) => ocultarTiempo(conResumen("Toma 60–90 g/h cada hora; repito: 60–90 g/h. Llámame.")(s)))],
      ["el de la versión", finalDe(a.c, ocultarTiempo)],
      ["origen ia", finalDe(a.c, (s) => ocultarTiempo(conResumen("Toma 60–90 g/h cada hora; repito: 60–90 g/h.")(s).map((x) => ({ ...x, origen: "ia" }))))],
      ["sin ocultar", finalDe(a.c, conResumen("Toma 60–90 g/h cada hora; repito: 60–90 g/h."))],
    ];
    for (const [nombre, f] of malos) expect(await con.aprobarFalla(a.id, a.n, f), nombre).toMatch(/final_no_valido/);

    // Retirada la de ocultar, la sección vuelve a verse.
    await con.rpc(COACH, `public.informe_enmienda_retirar($1)`, [oculta]);
    const bueno = conResumen("Toma 60–90 g/h cada hora; repito: 60–90 g/h.");
    expect(await con.aprobarFalla(a.id, a.n, finalDe(a.c, (s) => ocultarTiempo(bueno(s))))).toMatch(/final_no_valido \(visible tiempo\)/);
    expect(await con.aprobarFalla(a.id, a.n, finalDe(a.c, bueno))).toBe("NO FALLÓ");
  });

  it("los espacios son los de `\\s` de JavaScript (normalizarTexto), no los del locale; y lo especial de una expresión, literal", async () => {
    const raro = "  a   b\n\n\tc﻿ ";
    expect((await con.admin<{ r: string }>(`select private.informe_espacios($1) as r`, [raro]))[0]!.r).toBe(raro.replace(/\s+/g, " ").trim());
    const casa = async (final: string, despues: string) =>
      (await con.admin<{ r: boolean }>(`select private.informe_texto_de_enmienda($1, $2) as r`, [final, despues]))[0]!.r;
    expect(await casa("¿(1+1)*[2]? $5 ^ a|b \\ .", "¿(1+1)*[2]? $5 ^ a|b \\ .")).toBe(true);
    expect(await casa("¿(1+1)*[2]? $5", "¿(1+1)*[2]?  $5.")).toBe(false);
    expect(await casa("A 8:30 y a las 8:30.", "A {{hora}} y a las {{hora}}.")).toBe(true);
    expect(await casa("A 8:30 y a las 9:00.", "A {{hora}} y a las {{hora}}.")).toBe(false);
    expect(await casa("A {{hora}}.", "A {{hora}}.")).toBe(false);
  });

  it("una enmienda de texto vigente sin su sección no deja aprobar", async () => {
    const a = await con.abierto((id, n) => con.enmendar(id, n, "texto.no_existe", "Hola."));
    expect(await con.aprobarFalla(a.id, a.n, finalDe(a.c))).toMatch(/final_no_valido \(enmienda_sin_seccion\)/);
  });

  it("en `final` guarda lo comprobado y, de la versión, el modelo, el coste, el clima, las reglas y los cambios", async () => {
    const a = await con.abierto();
    const f = { ...finalDe(a.c), modelo: "otro", coste_usd: 99, reglas_version: "x", clima_origen: "prevision", cambios: { hidratos_g_h: 1 }, colado: "no" };
    await con.aprobar(a.id, a.n, f);
    const g = (await con.versionDe(a.id, a.n)).final!;
    expect(g).toMatchObject({ modelo: "haiku", coste_usd: 0.0123, reglas_version: "r1", clima_origen: "tipico", cambios: null, cifras: a.c.cifras });
    expect(Object.keys(g).sort()).toEqual(["cambios", "cifras", "clima_origen", "coste_usd", "entradas", "entradas_ia", "modelo", "reglas_version", "secciones"]);
  });

  it("la D-7 que sale sola pasa por lo mismo (con la nota arrastrada)", async () => {
    const { id } = await con.entregado("Sal tranquila.");
    const n = await con.abrirD7(id);
    const c = version("Con la previsión", { clima_origen: "prevision" });
    await con.guardarD7(id, n, c);
    expect(await con.previaFalla(id, n, finalDe(c))).toMatch(/^informe_aprobar_previa: final_no_valido \(secciones\)/);
    expect(await con.previaFalla(id, n, finalDe(c, (s) => [NOTA("Sal con prisa."), ...s]))).toMatch(/final_no_valido \(nota\)/);
    expect(await con.previaFalla(id, n, finalDe(c, (s) => [NOTA("Sal tranquila."), ...s]))).toBe("NO FALLÓ");
  });
});

/* ── 4 ────────────────────────────────────────────────────────────────────── */

describe("4 · una versión en error no deja el expediente en «Error» para siempre", () => {
  const ERROR = { estado: "error", error_mensaje: "fallo_del_motor" };

  it("abrir la siguiente la pasa a sustituida (sin la 34 se quedaba en error)", async () => {
    for (const [b, esperado] of [
      [sin, "error"],
      [con, "sustituida"],
    ] as const) {
      const { id } = await b.expediente();
      const n1 = await b.abrir(id, "solicitud");
      await b.guardar(id, n1, ERROR);
      await b.abrir(id, "regenerar");
      expect((await b.versionDe(id, n1)).estado).toBe(esperado);
    }
  });

  it("la abandonada (más de 15 min generando) pasa por error y queda sustituida, con su motivo", async () => {
    const { id } = await con.expediente();
    const n1 = await con.abrir(id, "solicitud");
    await con.admin(`update public.informes_carrera_versiones set creada_at = now() - interval '20 minutes' where informe_id = $1 and n = $2`, [id, n1]);
    await con.abrir(id, "regenerar");
    expect(await con.versionDe(id, n1)).toMatchObject({ estado: "sustituida", error_mensaje: "abandonada" });
  });

  it("el disparador: error → sustituida sí; generando → sustituida y error → otra cosa, no", async () => {
    const mover = (b: Base, id: string, n: number, a: string) =>
      b
        .admin(`update public.informes_carrera_versiones set estado = $3 where informe_id = $1 and n = $2`, [id, n, a])
        .then(() => "NO FALLÓ")
        .catch((e: Error) => e.message);
    for (const [b, conElla] of [
      [sin, false],
      [con, true],
    ] as const) {
      const { id } = await b.expediente();
      const n1 = await b.abrir(id, "solicitud");
      await b.guardar(id, n1, ERROR);
      expect(await mover(b, id, n1, "borrador")).toMatch(/transicion_no_valida \(error → borrador\)/);
      expect(await mover(b, id, n1, "sustituida")).toMatch(conElla ? /NO FALLÓ/ : /transicion_no_valida/);
      const { id: otro } = await b.expediente();
      const g = await b.abrir(otro, "solicitud");
      expect(await mover(b, otro, g, "sustituida")).toMatch(conElla ? /transicion_no_valida \(generando → sustituida\)/ : /NO FALLÓ/);
    }
    // Descartar una que se está generando sigue valiendo.
    const { id } = await con.expediente();
    const g = await con.abrir(id, "solicitud");
    expect(await con.falla(COACH, `public.informe_version_descartar($1, $2)`, [id, g])).toBe("NO FALLÓ");
  });
});

/* ── 5 ────────────────────────────────────────────────────────────────────── */

describe("5 · el motivo del rechazo: una fecha no es un teléfono", () => {
  const FECHA = "Nos vemos el 12-12-2026";

  it("sin la 34 «Nos vemos el 12-12-2026» era un teléfono; con ella, vale", async () => {
    expect(await sin.rechazarFalla((await sin.expediente()).id, FECHA)).toMatch(/motivo_no_valido/);
    expect(await con.rechazarFalla((await con.expediente()).id, FECHA)).toBe("NO FALLÓ");
  });

  it("los teléfonos, los correos, los enlaces y los saltos siguen fuera", async () => {
    const { id } = await con.expediente();
    for (const m of ["Llama al 600 123 456", "+34 600123456", "Al 600-12-34-56", "Escríbeme a a@b.es", "Mira https://x.es", "Uno\ndos", "", "x".repeat(201)]) {
      expect(await con.rechazarFalla(id, m), m).toMatch(/motivo_no_valido/);
    }
    for (const m of ["El 12.12.2026 a las 10", "Dorsal 1234567", "El día 12 o el 13"]) expect(await con.rechazarFalla(id, m), m).toBe("NO FALLÓ");
  });

  it("la expresión de la cabecera es la del validador y en JavaScript dice lo mismo que en la base", async () => {
    const sql = leer(LA_34);
    const expr = /TELÉFONO es ahora[\s-]*`([^`]+)`/.exec(sql)?.[1];
    expect(expr).toBe("\\+?[0-9](?:[ .-]?[0-9]){8,}");
    expect(sql).toContain(`and p !~ '${expr}';`);
    const re = new RegExp(expr!);
    const muestras = [FECHA, "Llama al 600 123 456", "+34 600123456", "600-12-34-56", "12.12.2026 10:00", "1234567", "600 12 34 5", "6 0 0 1 2 3 4 5 6", "6  00123456"];
    const enLaBase: boolean[] = [];
    for (const m of muestras) enLaBase.push(await con.rpc<boolean>(null, `$1::text ~ $2::text`, [m, expr]));
    expect(enLaBase).toEqual(muestras.map((m) => re.test(m)));
    expect(enLaBase.filter(Boolean).length).toBeGreaterThan(2);
  });
});

it("la copia de docs/entregables es idéntica", () => {
  expect(readFileSync(path.join(ENTREGABLES, "34-ciclo-arreglos.sql"), "utf8")).toBe(leer(LA_34));
});
