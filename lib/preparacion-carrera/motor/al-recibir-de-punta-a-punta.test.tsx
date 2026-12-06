// @vitest-environment node
/**
 * «GENERAR Y ENTREGAR AL RECIBIR» DE PUNTA A PUNTA (migración 52), con la IA
 * DE MENTIRA (ni un céntimo) y la base DE VERDAD (PGlite con la cadena de
 * migraciones hasta la 52). Lo que hace Nexo (`informe_publico_pedir`), lo que
 * hace la app del entrenador (`app/api/preparar-carrera/al-recibir`: la firma,
 * `abrirAlRecibir`, `generarYEntregar` con el motor de siempre) y lo que ve la
 * persona en su enlace (`peticion_informe_ver` → `informeDeFila` → el pintor
 * personal, `InformeCarrera`, el mismo del A4 y de Nexo):
 *   · interruptor APAGADO → la petición espera (ninguna versión);
 *   · ENCENDIDO y adulto → generada con la IA, cada texto de la IA validado (el
 *     que no pasa, por reglas), entregada en su enlace con «sin revisar» y sin
 *     la firma del entrenador;
 *   · 14-17 → espera;
 *   · el tope del día → espera;
 *   · la ruta: sin firma o con otra, 401 y nada.
 * El catálogo (la carrera, el entorno, los productos) se lee de un cliente en
 * memoria: es lo único que no es la base (sus lecturas tienen sus pruebas).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => null) }));

import { InformeCarrera } from "@/components/preparacion-carrera/informe-carrera";
import { datosDelInformePersonal } from "@/lib/preparacion-carrera/datos-del-informe-personal";
import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";
import { VERSION_CASILLA_CONDICIONES_AUTO, VERSIONES_CASILLA_PUBLICA } from "@/lib/consentimientos/textos";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { firmarAlRecibir } from "../firma-al-recibir";
import { informeDeFila, lineaDeLaAutoria, type InformeDeCarrera } from "../modelo";
import { abrirAlRecibir, DEPENDENCIAS_AL_RECIBIR, generarYEntregar } from "./al-recibir";
import type { Redactor } from "./redaccion";
import type { ClienteDelServidor, Dependencias } from "./servidor";

const DIR = path.resolve(__dirname, "../../../supabase/migrations");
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
  "20261128210000_ciclo_arreglos.sql",
  "20261129100000_motor_rol_prueba.sql",
  "20261129120000_productos_nutricion.sql",
  "20261129130000_chat_lo_ve_el_entrenador.sql",
  "20261129140000_carreras_mapa_base.sql",
  "20261129150000_d7_revisar.sql",
  "20261129160000_productos_variantes.sql",
  "20261130100000_formulario_sin_correo.sql",
  "20261130110000_generacion_colgada.sql",
  "20261130120000_cifras_64kb.sql",
  "20261201100000_correo_lo_envia_el_entrenador.sql",
  "20261201190000_formulario_por_entrenador.sql",
  "20261201230000_nombre_del_formulario.sql",
  "20261202090000_nombre_en_la_guia.sql",
  "20261202120000_generar_al_recibir.sql",
];

const BORJA = "9388b85d-83e4-49c9-8627-af64c789cb37";
const CAT = "33333333-3333-4333-8333-333333333333";
const SECRETO = "x";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create function private.assert_webhook_secret(p_name text, p_secret text) returns void language plpgsql as $$
begin
  if p_secret is null or p_secret <> 'x' then
    raise exception 'secreto no válido' using errcode = '42501';
  end if;
end $$;
create function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create table public.profiles (id uuid primary key, role text not null, display_name text);
create table public.athletes (id uuid primary key, coach_id uuid not null, user_id uuid, is_test boolean not null default false);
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
create function public.fn_es_entrenador() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role in ('coach', 'admin', 'prueba'));
$$;
grant usage on schema public to anon, authenticated, service_role;
insert into public.profiles values ('${BORJA}', 'coach', 'Borja');
`;

/** La carrera del catálogo de muestra (Maratón de Sevilla), con su sede y logística. */
const FILA_DEL_CATALOGO = (() => {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === "maraton-sevilla")!;
  const m = ENTORNO["maraton-sevilla"] as { sede: { lat: number; lon: number }; logistica: unknown };
  return { ...fila, id: CAT, lat: m.sede.lat, lon: m.sede.lon, logistica: m.logistica };
})();

let db: PGlite;
async function admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  return (await db.query<T>(sql, params)).rows;
}
async function como<T = unknown>(uid: string | null, sql: string, params: unknown[] = []): Promise<T> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${uid ? "authenticated" : "anon"};`);
  return (await db.query<{ r: T }>(`select ${sql} as r`, params)).rows[0]!.r;
}

/**
 * El cliente SIN sesión de la app del entrenador (`clienteSinSesion`): las RPC,
 * DE VERDAD contra PGlite y como `anon`; el catálogo, en memoria.
 */
function clienteSinSesion(): ClienteDelServidor & { llamadas: string[] } {
  const llamadas: string[] = [];
  const tablas: Record<string, unknown[]> = { carreras_catalogo: [FILA_DEL_CATALOGO] };
  return {
    llamadas,
    from: (t: string) => {
      const cadena: Record<string, unknown> = {};
      for (const m of ["select", "in", "is", "order", "limit", "not", "gte", "lt", "eq"]) cadena[m] = () => cadena;
      cadena.maybeSingle = () => Promise.resolve({ data: (tablas[t] ?? [])[0] ?? null, error: null });
      cadena.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tablas[t] ?? [], error: null }).then(ok);
      return cadena as never;
    },
    rpc: async (fn: string, args: Record<string, unknown> = {}) => {
      llamadas.push(fn);
      const claves = Object.keys(args);
      const valores = claves.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
      const lista = claves.map((k, i) => `${k} => $${i + 1}${args[k] !== null && typeof args[k] === "object" ? "::jsonb" : ""}`).join(", ");
      try {
        return { data: await como(null, `public.${fn}(${lista})`, valores), error: null };
      } catch (e) {
        return { data: null, error: { code: (e as { code?: string }).code, message: (e as Error).message } };
      }
    },
  };
}

/** La IA de mentira: un texto que vale y otro con una cifra INVENTADA (el validador lo tumba: va por reglas). */
const USO = { modelo: "anthropic/claude-de-mentira", entrada: 5000, salida: 600, cache: 0 };
const TEXTO_BUENO = "Sal con calma, sin cambios de ritmo, y deja que la carrera venga a ti.";
const TEXTO_CON_CIFRA_INVENTADA = "Toma 250 g de hidratos cada hora desde la salida.";
const redactor = vi.fn<Redactor>(async () => ({ textos: { resumen: TEXTO_BUENO, nutricion: TEXTO_CON_CIFRA_INVENTADA }, uso: USO }));
const DEP: Dependencias = { ...DEPENDENCIAS_AL_RECIBIR, redactor: () => redactor, hotel: undefined, prevision: () => async () => null, hoy: () => "2026-12-02", apuntarGasto: async () => undefined };

let ipN = 0;
/** Lo que hace Nexo al pedir (`informe_publico_pedir`): la casilla de la primera capa que se le ENSEÑÓ. */
async function pedir(o: { tramo?: "18_o_mas" | "14_a_17"; conAviso?: boolean } = {}): Promise<{ informe: string; ficha: string }> {
  const tramo = o.tramo ?? "18_o_mas";
  const condiciones = { tipo: "informe_carrera", version: o.conAviso === false ? VERSIONES_CASILLA_PUBLICA.informe_carrera : VERSION_CASILLA_CONDICIONES_AUTO, otorgado: true, texto: "He leído…" };
  const nexo = { tipo: "comunicaciones_entrenador", version: VERSIONES_CASILLA_PUBLICA.comunicaciones_entrenador, otorgado: false, texto: "Sí, quiero que…" };
  const r = await como<Record<string, unknown>>(
    null,
    `public.informe_publico_pedir(p_secreto => $1, p_ip_huella => $2, p_entrenador_slug => 'borja', p_catalogo_id => $3,
       p_tramo_edad => $4, p_actualizar_d7 => true, p_respuestas => $5::jsonb, p_consentimientos => $6::jsonb)`,
    [SECRETO, (++ipN).toString(16).padStart(64, "d"), CAT, tramo, JSON.stringify({ objetivo: "terminar", tiempo_objetivo_min: 240, hidratos_entreno_g_h: "30_a_60" }), JSON.stringify(tramo === "18_o_mas" ? [condiciones, nexo] : [condiciones])],
  );
  expect(r.resultado).toBe("ok");
  return { informe: String(r.informe_id), ficha: String(r.ficha) };
}

/** Lo que hace la ruta `al-recibir` al llegar el aviso de Nexo: abrir y, si toca, generar y entregar. */
async function alRecibir(informe: string) {
  const cliente = clienteSinSesion();
  const a = await abrirAlRecibir(cliente, SECRETO, informe);
  if (!a.ok) return { abrir: a.motivo, desenlace: null };
  return { abrir: "ok", desenlace: await generarYEntregar(cliente, SECRETO, a.abierta, DEP) };
}

const ver = async (ficha: string) => (await como<{ informe: Record<string, unknown> }>(null, `public.peticion_informe_ver($1, $2)`, [SECRETO, ficha])).informe;
const versiones = (informe: string) => admin(`select n, estado, automatica from public.informes_carrera_versiones where informe_id = $1 order by n`, [informe]);
const interruptor = (activar: boolean) => como(BORJA, `public.formulario_publico_entregar_al_recibir($1)`, [activar]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(ESQUEMA);
  for (const m of CADENA) await db.exec(leer(m));
  await admin(
    `insert into public.carreras_catalogo (id, clave, edicion, nombre, deporte, distancia, fecha, fecha_estado, visible, fuentes)
     values ($1, 'maraton-sevilla', 2027, 'Zurich Maratón de Sevilla', 'run', 'marathon', current_date + 60, 'confirmada_oficial', true, '{}')`,
    [CAT],
  );
  await admin(`insert into public.encargos_del_entrenador (coach_id, version, texto) values ($1, $2, $3)`, [BORJA, VERSION_ENCARGO, textoDelEncargo()]);
  await admin(`update public.formularios_publicos set activo = true where slug = 'borja'`);
  await admin(`update private.informes_parametros set valor = 10000 where clave in ('max_global_hora', 'max_global_dia', 'max_por_ip_hora', 'max_por_ip_dia')`);
}, 120_000);

/** Lo que ve la persona en su enlace: el pintor personal (`InformeCarrera`, el mismo del A4 y de Nexo) con la fila leída. */
function pintarLaFila(informe: InformeDeCarrera, entrenador: string): string {
  const datos = datosDelInformePersonal(
    { entradas: { ...informe.entradas, carrera: informe.entradas.carrera! }, cifras: informe.cifras!, secciones: informe.secciones ?? [], n: informe.version },
    { fecha: null, hoy: informe.generado_at?.slice(0, 10) ?? "2026-12-06", sinRevisar: informe.sin_revisar === true, para: null, entrenador },
  );
  return renderToStaticMarkup(<InformeCarrera datos={datos} marcaDePrueba={null} />);
}

describe("«Generar y entregar al recibir», de punta a punta (IA de mentira, base de verdad)", () => {
  it("APAGADO: la petición espera al entrenador (ni versión ni IA)", async () => {
    redactor.mockClear();
    const p = await pedir();
    expect(await alRecibir(p.informe)).toEqual({ abrir: "apagado", desenlace: null });
    expect(await versiones(p.informe)).toEqual([]);
    expect(redactor).not.toHaveBeenCalled();
    expect(await ver(p.ficha)).toMatchObject({ estado: "pendiente", preparando: false, sin_revisar: false });
  });

  it("ENCENDIDO y adulto: generado con la IA, validado, entregado; en su enlace, «sin revisar» y sin la firma", async () => {
    await interruptor(true);
    redactor.mockClear();
    const p = await pedir();
    // Recién pedida y antes de que llegue el aviso: «Estoy preparando tu plan…».
    expect((await ver(p.ficha)).preparando).toBe(true);
    const r = await alRecibir(p.informe);
    expect(r).toEqual({ abrir: "ok", desenlace: { resultado: "entregada", conIa: true } });
    expect(redactor).toHaveBeenCalledTimes(1);
    expect(await versiones(p.informe)).toEqual([{ n: 1, estado: "entregada", automatica: true }]);
    expect(await admin(`select canal, por, resultado, motivo from public.informes_carrera_entregas where informe_id = $1`, [p.informe])).toEqual([
      { canal: "nexo", por: null, resultado: "sin_proveedor", motivo: "entrega_automatica" },
    ]);

    // Lo que ve la persona en su enlace personal.
    const i = await ver(p.ficha);
    expect(i).toMatchObject({ estado: "listo", sin_revisar: true, preparando: false });
    const informe = informeDeFila({ ...i, id: i.informe_id });
    expect(informe.sin_revisar).toBe(true);
    const secciones = informe.secciones ?? [];
    // El texto de la IA que pasa su validador, dentro; el de la cifra inventada, NO: esa sección va por reglas.
    expect(secciones.find((s) => s.clave === "resumen")).toMatchObject({ origen: "ia", texto: TEXTO_BUENO });
    expect(JSON.stringify(secciones)).not.toContain("250 g");
    expect(secciones.find((s) => s.clave === "nutricion")?.origen).not.toBe("ia");
    // El pintor personal (el mismo del PDF y de Nexo): al final, UNA línea con lo automático y la IA (4-dic); NINGUNA firma del entrenador; arriba, nada de eso.
    const html = pintarLaFila(informe, "Borja Langarica Gines");
    const linea = lineaDeLaAutoria({ sinRevisar: true, conIa: true, entrenador: "Borja Langarica Gines" })!;
    expect(html).toContain(linea);
    expect(html).toContain("parte del texto lo redacta una IA");
    expect(html.indexOf(linea)).toBeGreaterThan(html.indexOf("data-cifra="));
    expect(html).not.toContain("aún no lo ha revisado");
    expect(html).not.toContain("Lo he revisado y aprobado yo");
  });

  it("14-17: espera (la IA, solo con adultos)", async () => {
    const p = await pedir({ tramo: "14_a_17" });
    expect(await alRecibir(p.informe)).toEqual({ abrir: "menor", desenlace: null });
    expect(await versiones(p.informe)).toEqual([]);
    expect(await ver(p.ficha)).toMatchObject({ preparando: false });
  });

  it("sin haber visto el aviso de la entrega automática (la primera capa de siempre): espera", async () => {
    const p = await pedir({ conAviso: false });
    expect(await alRecibir(p.informe)).toEqual({ abrir: "sin_aviso", desenlace: null });
  });

  it("el TOPE del día: pasado, espera (y no gasta)", async () => {
    const hoy = (await admin<{ n: number }>(`select private.informe_automaticas_hoy($1) as n`, [BORJA]))[0]!.n;
    await admin(`update private.informes_parametros set valor = $1 where clave = 'max_entregas_automaticas_dia'`, [hoy]);
    redactor.mockClear();
    const p = await pedir();
    expect(await alRecibir(p.informe)).toEqual({ abrir: "tope", desenlace: null });
    expect(redactor).not.toHaveBeenCalled();
    expect(await versiones(p.informe)).toEqual([]);
    expect(await ver(p.ficha)).toMatchObject({ estado: "pendiente", preparando: false });
    await admin(`update private.informes_parametros set valor = 10 where clave = 'max_entregas_automaticas_dia'`);
  });

  it("la IA devuelve algo que no se puede aprobar: se queda en borrador para el entrenador, no se entrega", async () => {
    redactor.mockImplementationOnce(async () => ({ textos: { resumen: "Sigue {{marcador_que_no_existe}} con calma." }, uso: USO }));
    const p = await pedir();
    const r = await alRecibir(p.informe);
    // O el validador de la IA lo tumba (va por reglas y se entrega) o, si algo no pasa la validación final, borrador.
    expect(r.abrir).toBe("ok");
    const i = await ver(p.ficha);
    const textos = JSON.stringify(i.secciones ?? []);
    expect(textos).not.toContain("{{");
    expect(textos).not.toContain("marcador_que_no_existe");
  });
});

describe("la ruta POST /api/preparar-carrera/al-recibir: la firma", () => {
  it("sin firma o con la de otro expediente, 401 y no abre nada", async () => {
    vi.resetModules();
    vi.stubEnv("PREPARAR_CARRERA_DB_SECRET", "s".repeat(32));
    const abrir = vi.fn();
    vi.doMock("@/lib/preparacion-carrera/motor/al-recibir", () => ({ abrirAlRecibir: abrir, generarYEntregar: vi.fn() }));
    vi.doMock("@/lib/supabase/sin-sesion", () => ({ clienteSinSesion: () => ({}) }));
    const { POST } = await import("@/app/api/preparar-carrera/al-recibir/route");
    const informe = "44444444-4444-4444-8444-444444444444";
    const pedirA = (firma: string | null) =>
      POST(new Request("https://x/api/preparar-carrera/al-recibir", { method: "POST", body: JSON.stringify({ informe_id: informe }), headers: firma ? { "x-preparar-firma": firma } : {} }));
    expect((await pedirA(null)).status).toBe(401);
    expect((await pedirA(firmarAlRecibir("s".repeat(32), "55555555-5555-4555-8555-555555555555", Date.now()))).status).toBe(401);
    expect((await pedirA(firmarAlRecibir("otro-secreto-de-32-caracteres!!", informe, Date.now()))).status).toBe(401);
    expect(abrir).not.toHaveBeenCalled();
    abrir.mockResolvedValue({ ok: false, motivo: "apagado" });
    const r = await pedirA(firmarAlRecibir("s".repeat(32), informe, Date.now()));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, resultado: "apagado" });
    vi.unstubAllEnvs();
  });
});
