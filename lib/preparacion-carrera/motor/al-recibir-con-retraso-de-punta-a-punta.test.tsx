// @vitest-environment node
/**
 * (55) «GENERAR Y ENTREGAR AL RECIBIR» CON EL INTERRUPTOR GENERAL Y LA ENTREGA
 * CON RETRASO, de punta a punta: la IA DE MENTIRA (ni un céntimo), la base DE
 * VERDAD (PGlite con la cadena hasta la 52 y la 55) y el correo DE MENTIRA (un
 * enviador «real» que solo apunta lo que mandaría). Lo que hace Nexo al pedir
 * (`informe_publico_pedir` + `informe_aviso_listo_guardar` con el aviso
 * CIFRADO), la app del entrenador (`abrirAlRecibir`, `generarYEntregar`,
 * `barrerYAvisar`) y lo que ve la persona en su enlace (`peticion_informe_ver`
 * → el pintor):
 *   · general ENCENDIDO y el entrenador sin tocar el suyo → se genera y se
 *     PROGRAMA; antes de su hora el enlace dice «hacia las…» y no enseña el
 *     plan; a su hora, mirar el enlace lo ENTREGA y se ve «sin revisar»;
 *   · el aviso por correo sale SOLO cuando ya está en su enlace, con SU enlace
 *     (descifrado aquí), una vez, y se borra;
 *   · el entrenador lo DETIENE → a su hora no sale: espera;
 *   · 14-17 → espera siempre.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/usage-recorder", () => ({ recordAiUsage: vi.fn(async () => null) }));

import { InformeCarrera } from "@/components/preparacion-carrera/informe-carrera";
import { datosDelInformePersonal } from "@/lib/preparacion-carrera/datos-del-informe-personal";
import { textoDelEncargo, VERSION_ENCARGO } from "@/lib/consentimientos/encargo";
import { versionDeLaCasillaDeCondiciones, VERSIONES_CASILLA_PUBLICA } from "@/lib/consentimientos/textos";

import MUESTRAS from "../carreras-de-muestra.json";
import ENTORNO from "../entorno-de-muestra.json";
import { cifrarAvisoListo } from "../aviso-listo";
import type { Correo, EnviadorDeCorreo } from "../correo";
import { informeDeFila, type InformeDeCarrera } from "../modelo";
import { abrirAlRecibir, DEPENDENCIAS_AL_RECIBIR, generarYEntregar } from "./al-recibir";
import { barrerYAvisar } from "./avisos-listo";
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
  "20261203120000_entrega_con_retraso.sql",
];

const BORJA = "9388b85d-83e4-49c9-8627-af64c789cb37";
const CAT = "33333333-3333-4333-8333-333333333333";
const SECRETO = "x";
const NEXO = "https://nexo.example";

const ESQUEMA = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema private; create schema extensions;
create extension pgcrypto with schema extensions;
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
  const condiciones = { tipo: "informe_carrera", version: versionDeLaCasillaDeCondiciones({ entregaAutomatica: o.conAviso !== false, conRetraso: true, conCorreo: true }), otorgado: true, texto: "He leído…" };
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

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto } });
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

/** El correo DE MENTIRA: «real» (como Resend con sus dos variables), apunta lo que mandaría y dice que salió. */
const enviados: Correo[] = [];
const ENVIADOR: EnviadorDeCorreo = { nombre: "de-mentira", real: true, enviar: async (c) => (enviados.push(c), { enviado: true }) };
const barrer = () => barrerYAvisar(clienteSinSesion(), SECRETO, { enviador: ENVIADOR, privacidadUrl: `${NEXO}/privacidad#preparar-carrera` });

/** Lo que hace Nexo tras pedir, si marcó «Avísame»: el correo y SU enlace, cifrados (`guardarAvisoListo`). */
const avisame = (ficha: string, email: string) =>
  como<string>(null, `public.informe_aviso_listo_guardar($1, $2, $3, $4)`, [SECRETO, ficha, email, cifrarAvisoListo(SECRETO, { email, enlace: `${NEXO}/preparar/mis-datos/${ficha}` })]);
const vencer = (informe: string) => admin(`update public.informes_carrera_versiones set entregar_a = now() - interval '1 minute' where informe_id = $1 and entregar_a is not null`, [informe]);

/** Lo que ve la persona en su enlace: el pintor personal (`InformeCarrera`, el mismo del A4 y de Nexo) con la fila leída. */
function pintarLaFila(informe: InformeDeCarrera, entrenador: string): string {
  const datos = datosDelInformePersonal(
    { entradas: { ...informe.entradas, carrera: informe.entradas.carrera! }, cifras: informe.cifras!, secciones: informe.secciones ?? [], n: informe.version },
    { fecha: null, hoy: informe.generado_at?.slice(0, 10) ?? "2026-12-06", sinRevisar: informe.sin_revisar === true, para: null, entrenador },
  );
  return renderToStaticMarkup(<InformeCarrera datos={datos} marcaDePrueba={null} />);
}

describe("(55) general encendido + entrega con retraso, de punta a punta (IA y correo de mentira, base de verdad)", () => {
  it("general ENCENDIDO, el entrenador sin tocar el suyo: se genera, se valida y se PROGRAMA; antes de su hora, nada a la vista", async () => {
    await admin(`update private.informes_parametros set valor = 1 where clave = 'entregar_al_recibir_general'`);
    redactor.mockClear();
    const p = await pedir();
    expect(await avisame(p.ficha, "Ana@Example.com")).toBe("ok");
    const r = await alRecibir(p.informe);
    expect(r.abrir).toBe("ok");
    expect(r.desenlace).toMatchObject({ resultado: "programada", conIa: true });
    expect(redactor).toHaveBeenCalledTimes(1);
    expect(await versiones(p.informe)).toEqual([{ n: 1, estado: "borrador", automatica: true }]);
    const i = await ver(p.ficha);
    expect(i).toMatchObject({ estado: "pendiente", sin_revisar: false, secciones: null });
    expect(typeof i.listo_hacia).toBe("string");
    // El barrido antes de la hora: ni entrega ni correo.
    enviados.length = 0;
    expect(await barrer()).toMatchObject({ entregadas: 0, enviados: 0 });
    expect(enviados).toEqual([]);
  });

  it("A SU HORA: mirar el enlace lo entrega, se ve «sin revisar» con el pintor, y el aviso sale UNA vez con SU enlace", async () => {
    const p = await pedir();
    expect(await avisame(p.ficha, "luis@example.com")).toBe("ok");
    await alRecibir(p.informe);
    await vencer(p.informe);
    const i = await ver(p.ficha);
    expect(i).toMatchObject({ estado: "listo", sin_revisar: true, listo_hacia: null });
    const informe = informeDeFila({ ...i, id: i.informe_id });
    const html = pintarLaFila(informe, "Borja Langarica Gines");
    expect(html).toContain('data-autoria="sin-revisar"');
    expect(html).toContain("Plan generado automáticamente a partir de tus respuestas");
    expect(html).not.toContain("Lo he revisado y aprobado yo");
    // Lo vio ella en su enlace: el aviso ya sobra y se borró (no se manda).
    enviados.length = 0;
    await barrer();
    expect(enviados.filter((c) => c.para === "luis@example.com")).toEqual([]);
  });

  it("a su hora SIN que nadie mire: el barrido lo entrega y manda el aviso con su enlace; luego se borra", async () => {
    const p = await pedir();
    expect(await avisame(p.ficha, "marta@example.com")).toBe("ok");
    await alRecibir(p.informe);
    await vencer(p.informe);
    enviados.length = 0;
    const b = await barrer();
    expect(b.entregadas).toBeGreaterThanOrEqual(1);
    const suyo = enviados.filter((c) => c.para === "marta@example.com");
    expect(suyo).toHaveLength(1);
    expect(suyo[0]).toMatchObject({ tipo: "listo", asunto: "Tu plan está listo" });
    expect(suyo[0]!.texto).toContain(`${NEXO}/preparar/mis-datos/${p.ficha}`);
    expect(suyo[0]!.texto).not.toMatch(/\d+ ?g\/h/);
    expect(await admin(`select 1 from private.informes_avisos_listo a join public.peticiones_informe pi on pi.id = a.peticion_id where pi.derechos_hash = private.preparar_huella($1)`, [p.ficha])).toEqual([]);
    enviados.length = 0;
    await barrer();
    expect(enviados.filter((c) => c.para === "marta@example.com")).toEqual([]);
    expect((await ver(p.ficha)).estado).toBe("listo");
  });

  it("el entrenador lo DETIENE: a su hora no sale, espera a que lo apruebe él", async () => {
    const p = await pedir();
    await alRecibir(p.informe);
    expect(await como(BORJA, `public.informe_auto_detener($1)`, [p.informe])).toBe("detenida");
    await vencer(p.informe);
    expect(await ver(p.ficha)).toMatchObject({ estado: "pendiente", listo_hacia: null, sin_revisar: false });
    expect(await versiones(p.informe)).toEqual([{ n: 1, estado: "borrador", automatica: true }]);
  });

  it("su apagado manda sobre el general: espera", async () => {
    await como(BORJA, `public.formulario_publico_entregar_al_recibir(false)`);
    const p = await pedir();
    expect(await alRecibir(p.informe)).toEqual({ abrir: "apagado", desenlace: null });
    await como(BORJA, `public.formulario_publico_entregar_al_recibir(true)`);
  });

  it("14-17: espera SIEMPRE (y el aviso por correo, no se guarda)", async () => {
    const p = await pedir({ tramo: "14_a_17" });
    expect(await alRecibir(p.informe)).toEqual({ abrir: "menor", desenlace: null });
    expect(await avisame(p.ficha, "menor@example.com")).toBe("menor");
    expect(await ver(p.ficha)).toMatchObject({ preparando: false, listo_hacia: null });
  });
});
