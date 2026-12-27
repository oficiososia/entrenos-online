/**
 * crear-entrenador-de-prueba.ts — LA CUENTA DE ENTRENADOR DE PRUEBA para que
 * los agentes (y quien sea) verifiquen la app EN PANTALLA sin entrar con la
 * cuenta real del entrenador.
 *
 *   PARA VERIFICAR EN PANTALLA: usad `tests/.auth/coach-prueba.json` (la
 *   cuenta por defecto del arnés, tests/helpers/cuenta.ts y tests/README.md).
 *   `tests/.auth/coach.json` es la cuenta REAL del entrenador y NO se usa.
 *
 * Lo llama el dueño a mano con `npm run entrenador:prueba`. Nada de la app lo importa.
 *
 * QUÉ CREA (todo inventado; nada copiado de atletas reales):
 *   1. En Supabase Auth, `entrenador.prueba@entrenos.test` (dominio `.test`,
 *      nunca un correo real) con una contraseña aleatoria fuerte generada en el
 *      momento y `app_metadata.entrenos_rol = "prueba"`; y su perfil con
 *      `role = 'prueba'`. Ese rol (migración 20261024120000) LEE la biblioteca
 *      compartida pero NO la escribe (su RLS exige 'coach'), y en lo aislado por
 *      `coach_id = auth.uid()` (atletas, grupos, planes, lesiones, carreras,
 *      actividades) trabaja como un entrenador, sobre lo SUYO.
 *      Las credenciales van SOLO a `.env.local` (`E2E_TEST_COACH_EMAIL`,
 *      `E2E_TEST_COACH_PASSWORD`); el script nunca las imprime.
 *   2. Con la SESIÓN de esa cuenta (no con la service role: así se escribe por
 *      la RLS, como en la app) y por las funciones de `lib/`:
 *        · «Grupo de prueba» (ciclo 3+1) con cuatro atletas de prueba
 *          (`scripts/demo/atletas-de-prueba.ts`: `is_test`, sin login,
 *          « (prueba)»); Carla con una tendinopatía con las ETAPAS de la
 *          plantilla de tendón (controlada pasada, vuelta en curso);
 *        · su plan de temporada (`crearPlanDelGrupo`): «Base» 6 semanas con
 *          su MINI SEMANA (`guardarMiniSemana`) + «Construcción» 4, desde el
 *          primer lunes de la temporada siguiente si faltan ≤ 21 días para el
 *          1-nov (el cruce del corte queda a la vista) o desde el lunes que viene;
 *        · las dos primeras semanas de la Base con huecos (`ponerHueco`):
 *          entrenos del catálogo (solo LEÍDOS) y Libres; y «Aplicar»
 *          (`aplicarPlanDelGrupo`) a los cuatro;
 *        · las dos semanas pasadas y la actual de cada atleta con Libres «de TP»
 *          con texto, duración y DISTANCIA (como `importar-planificado-tp`), en
 *          semanas creadas por `asegurarSemanas`; los de días ya pasados,
 *          hechos, con su actividad de TrainingPeaks inventada
 *          (`tp_importaciones` + `trainingpeaks_activities`): así la tabla de
 *          volúmenes y el resumen de la semana tienen «hecho»;
 *        · tres actividades de intervals.icu de Ana con su SERIE inventada
 *          (`sembrarActividadesConSerie`): una carrera y una salida en bici con
 *          traza GPS (bucles geométricos alrededor de un punto inventado, con
 *          cuesta y vueltas) y una de piscina sin GPS: el detalle de la
 *          actividad tiene así mapa, perfil, parciales, vueltas, largos, marcas
 *          y clima. Idempotente, y también en una cuenta ya creada.
 *        · los PICOS «de TP» de Carla y Ana (`sembrarPicosDeTp`): 14 meses de
 *          sesiones inventadas de bici y carrera, cada una con su MMP o su
 *          ritmo por distancia (`trainingpeaks_mmp`) y sus minutos por zona
 *          (`datos`), de un nivel inventado que mejora hacia hoy: las curvas de
 *          potencia y de ritmo y el tiempo en zonas de las DOS apps tienen
 *          así histórico, temporada y 90 días. Idempotente.
 *   3. ATLETAS CON USUARIO (para la APP DEL ATLETA): Carla y Ana reciben un
 *      correo `.test` (`carla.prueba@entrenos.test`, `ana.prueba@entrenos.test`)
 *      puesto en su ficha con la sesión del entrenador de prueba, y luego su
 *      usuario de Auth creado por la API de administración YA CONFIRMADO (el alta
 *      pública está cerrada y hay «Confirm email»), con contraseña aleatoria y
 *      `app_metadata.entrenos_atleta_prueba = true`. Lo enlaza a su ficha el
 *      trigger `handle_new_user` (por el email, si `user_id` está vacío); sin
 *      `entrenos_rol`, no crea perfil. Credenciales SOLO en los `.env.local`:
 *      el de este repo y el de la app del atleta (`../entrenos-atleta`, o
 *      `--atleta-dir=`): Carla en `E2E_TEST_ATHLETE_EMAIL` /
 *      `E2E_TEST_ATHLETE_PASSWORD` (la que usa el arnés de la app del atleta,
 *      `tests/.auth/atleta-prueba.json`) y Ana en `E2E_TEST_ATHLETE_2_*`.
 *      Y los CONSENTIMIENTOS que Nexo exige para pasar de `/consentimientos`
 *      (términos y salud, versión vigente; nunca el de IA), con la service role,
 *      `origen = 'migracion'` y la marca de prueba delante del texto
 *      (`lib/consentimientos/de-prueba.ts`; decisión del dueño, 29-nov). Solo a
 *      fichas leídas con `is_test = true` de esta cuenta; solo lo que falta.
 *   4. Comprueba la RLS COMO ESOS USUARIOS: el entrenador de prueba solo ve lo
 *      suyo, no ve el grupo ni el atleta del entrenador real, no puede escribir
 *      la biblioteca compartida ni cambiarse el rol; cada atleta ve SOLO su
 *      ficha, sus entrenos y su lesión (`fn_mis_lesiones`, sin las notas del
 *      entrenador), escribe su feedback, su dolor y sus mensajes, y no puede ni
 *      leer ni escribir los de otro atleta.
 *
 * Modos:
 *   (por defecto)    ENSAYO EN SECO: dice qué haría. No escribe nada.
 *   --apply          crea. Idempotente: el usuario no se duplica (si ya existe y
 *                    `.env.local` no tiene su contraseña, se le pone una nueva);
 *                    si su «Grupo de prueba» ya existe, los datos no se tocan.
 *   --clean          borra TODO lo de la cuenta de prueba y los usuarios de Auth
 *                    (el del entrenador solo si el correo es `.test` y su rol es
 *                    'prueba'; los de los atletas solo si son `.test`, llevan la
 *                    marca `entrenos_atleta_prueba` y su ficha es `is_test`).
 *   --clean --apply  lo rehace desde cero.
 *   --check          solo la comprobación de RLS (con el usuario ya creado).
 *   --hoy=AAAA-MM-DD ancla las fechas.  --email=<x@y.test> otro correo.
 *   --atleta-dir=<ruta> el repo de la app del atleta (por defecto ../entrenos-atleta).
 *
 *   npm run entrenador:prueba                     # ensayo
 *   npm run entrenador:prueba -- --apply          # crear
 *   npm run entrenador:prueba -- --check          # solo la RLS
 *   npm run entrenador:prueba -- --clean          # borrarlo todo
 *
 * Después, con el servidor en marcha, se graba su sesión en
 * `tests/.auth/coach-prueba.json` (el arnés lee de .env.local SOLO sus dos variables):
 *   npx playwright test --project=setup
 * y la del atleta de prueba, en la app del atleta, en `tests/.auth/atleta-prueba.json`:
 *   (en entrenos-atleta) npx playwright test --project=setup
 */

import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database, Json } from "@/lib/database.types";
import { compactarStreams } from "@/lib/actividades/streams";
import { consentimientosDePrueba, type FichaDePrueba } from "@/lib/consentimientos/de-prueba";
import { crearGrupo, guardarHerenciaDelGrupo } from "@/lib/grupos/grupos-escritura";
import { aplicarPlanDelGrupo, crearPlanDelGrupo, ponerHueco } from "@/lib/grupos/plan-del-grupo-escritura";
import { cargarTraducciones } from "@/lib/grupos/plan-del-grupo-queries";
import { lunesDe } from "@/lib/grupos/estructura-del-plan";
import { temporadaDe } from "@/lib/importacion-tp/temporada";
import { libreDeSesionPlanificada } from "@/lib/importacion-tp/planificadas-al-calendario";
import type { BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import { guardarMiniSemana } from "@/lib/periodization/mini-semana-queries";
import type { SesionTipo } from "@/lib/periodization/mini-semana";
import { asegurarSemanas } from "@/lib/periodization/semanas-del-dueno-escritura";
import { cargarIndiceDelCatalogo } from "@/lib/periodization/duplicar-semanas";
import { shiftIso } from "@/lib/periodization/utils";
import {
  SUFIJO,
  atletaDemo,
  comprobarRestricciones,
  crearAtletaDePrueba,
  esFechaReal,
  leerCatalogos,
  planDeAtleta,
  todayMadrid,
  type AtletaDemo,
  type Sb,
} from "./demo/atletas-de-prueba";

// ─── Config ─────────────────────────────────────────────────────────────────

const APPLY = process.argv.includes("--apply");
const CLEAN = process.argv.includes("--clean");
const CHECK = process.argv.includes("--check");
const EMAIL = (argValue("--email") ?? process.env.E2E_TEST_COACH_EMAIL ?? "entrenador.prueba@entrenos.test").trim().toLowerCase();
const HOY = argValue("--hoy") ?? todayMadrid();

const ROL = "prueba";
const NOMBRE_VISIBLE = "Entrenador de prueba";
const NOMBRE_GRUPO = "Grupo de prueba";
const ENV_EMAIL = "E2E_TEST_COACH_EMAIL";
const ENV_PASSWORD = "E2E_TEST_COACH_PASSWORD";
const ENV_LOCAL = path.resolve(process.cwd(), ".env.local");
/** El `.env.local` de la app del atleta: ahí lee su arnés las credenciales del atleta de prueba. */
const ENV_LOCAL_ATLETA = path.resolve(argValue("--atleta-dir") ?? path.resolve(process.cwd(), "..", "entrenos-atleta"), ".env.local");

/**
 * Los atletas de la cuenta que tienen USUARIO para entrar en la app del atleta.
 * Carla (lesión en vuelta) es la del arnés; Ana, la segunda, sirve para
 * comprobar que uno no ve lo del otro.
 */
const ATLETAS_CON_USUARIO = [
  { nombre: "Carla", email: "carla.prueba@entrenos.test", envEmail: "E2E_TEST_ATHLETE_EMAIL", envPassword: "E2E_TEST_ATHLETE_PASSWORD" },
  { nombre: "Ana", email: "ana.prueba@entrenos.test", envEmail: "E2E_TEST_ATHLETE_2_EMAIL", envPassword: "E2E_TEST_ATHLETE_2_PASSWORD" },
] as const;
type AtletaConUsuario = (typeof ATLETAS_CON_USUARIO)[number];
/** La marca en `app_metadata` (solo la escribe la service role) que deja a --clean borrar el usuario. */
const MARCA_ATLETA = "entrenos_atleta_prueba";
const MIGRACION = "20261024120000_rol_prueba_y_alta_cerrada";
/** Lo que se sabe del entrenador REAL, solo para comprobar que NO se ve. */
const COACH_REAL = "9388b85d-83e4-49c9-8627-af64c789cb37";
const GRUPO_REAL = "660892d4-16d1-48dd-af1a-000258b2b284";
const ATLETA_REAL = "f9c80290-70b2-4c30-8bfd-158a38746fd5";

function argValue(name: string): string | null {
  const a = process.argv.find((x) => x.startsWith(`${name}=`));
  return a ? a.slice(name.length + 1) : null;
}

// ─── Los cuatro ─────────────────────────────────────────────────────────────

const NOTA = "Atleta de PRUEBA de la cuenta de entrenador de prueba (scripts/crear-entrenador-de-prueba.ts). Datos inventados.";

const ATLETAS_DE_LA_CUENTA: AtletaDemo[] = [
  { ...atletaDemo("Ana"), coach_notes: NOTA },
  { ...atletaDemo("Luis"), coach_notes: NOTA },
  (() => {
    const c = atletaDemo("Carla");
    return {
      ...c,
      coach_notes: `${NOTA} Vuelve de una tendinopatía rotuliana: carrera solo suave.`,
      lesion: { ...c.lesion!, tejido: "tendon" as const },
      casuistica: "lesión con etapas (tendón: controlada pasada, vuelta en curso), excepción días/horas",
    };
  })(),
  { ...atletaDemo("Marta"), coach_notes: NOTA },
];

// ─── Libres «de TP» (inventados) ────────────────────────────────────────────

interface LibreTp {
  disciplina: "natacion" | "ciclismo" | "carrera";
  texto: string;
  duracionS: number;
  distanciaM: number;
}

const LIBRES: Record<LibreTp["disciplina"], LibreTp[]> = {
  natacion: [
    { disciplina: "natacion", texto: "Nado continuo 2.000 m Z2", duracionS: 2400, distanciaM: 2000 },
    { disciplina: "natacion", texto: "400 suave + 10x100 Z3 r20\" + 200 suave", duracionS: 3000, distanciaM: 1600 },
  ],
  carrera: [
    { disciplina: "carrera", texto: "Rodaje 50' Z2", duracionS: 3000, distanciaM: 9000 },
    { disciplina: "carrera", texto: "Rodaje 40' Z1-Z2 + 6 rectas", duracionS: 2700, distanciaM: 7500 },
  ],
  ciclismo: [
    { disciplina: "ciclismo", texto: "Bici 1h30 Z2 en llano", duracionS: 5400, distanciaM: 45000 },
    { disciplina: "ciclismo", texto: "Rodillo 1h: 3x10' Z3 r5'", duracionS: 3600, distanciaM: 30000 },
  ],
};
const ORDEN_DISCIPLINAS: LibreTp["disciplina"][] = ["natacion", "carrera", "ciclismo"];
const SPORT_TYPE: Record<LibreTp["disciplina"], string> = { natacion: "Swim", carrera: "Run", ciclismo: "Ride" };
/** El `WorkoutType` de TrainingPeaks de cada disciplina. */
const TIPO_TP: Record<LibreTp["disciplina"], string> = { natacion: "Swim", carrera: "Run", ciclismo: "Bike" };

/**
 * La fila Libre de una sesión «planificada en TP», por EL MISMO camino que el
 * importador (`libreDeSesionPlanificada`): la cabecera con la disciplina en la
 * primera línea es lo que deja a los totales saber de qué deporte es.
 */
function libreComoTp(l: LibreTp, fecha: string): { texto: string; duracionS: number | null; distanciaM: number | null } {
  const r = libreDeSesionPlanificada({
    workout_day: fecha,
    tipo: TIPO_TP[l.disciplina],
    titulo: null,
    descripcion: l.texto,
    duracion_planificada_h: l.duracionS / 3600,
    distancia_planificada_m: l.distanciaM,
  });
  if (!r.ok) throw new Error(`Libre de prueba «${l.texto}»: ${r.motivo}`);
  return r.libre;
}

// ─── Clientes ───────────────────────────────────────────────────────────────

function entorno(): { url: string; anon: string; service: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE_KEY. Lánzalo con: npm run entrenador:prueba");
  }
  return { url, anon, service };
}

function clienteAdmin(): Sb {
  const e = entorno();
  return createClient<Database>(e.url, e.service, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** El cliente CON LA SESIÓN de la cuenta de prueba: todo lo que escribe pasa por la RLS. */
async function clienteDeLaCuenta(email: string, password: string): Promise<{ sb: Sb; uid: string }> {
  const e = entorno();
  const sb = createClient<Database>(e.url, e.anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw new Error(`No se pudo entrar como ${email}: ${error?.message ?? "sin usuario"}`);
  return { sb, uid: data.user.id };
}

// ─── Credenciales en .env.local ─────────────────────────────────────────────

function contrasenaNueva(): string {
  // 32 bytes → 43 caracteres base64url, más un sufijo con las cuatro clases.
  return `${randomBytes(32).toString("base64url")}aZ9!`;
}

/**
 * Escribe (o reemplaza) un bloque de variables en un `.env.local`, con su
 * comentario encima. Nunca las imprime. Es la ÚNICA escritura de credenciales:
 * la usan el entrenador y los atletas de prueba.
 */
function guardarEnEnv(fichero: string, comentario: string, vars: Record<string, string>): void {
  const texto = existsSync(fichero) ? readFileSync(fichero, "utf8") : "";
  const eol = texto.includes("\r\n") ? "\r\n" : "\n";
  const claves = Object.keys(vars);
  const lineas = texto.split(/\r?\n/).filter((l) => !claves.some((k) => l.startsWith(`${k}=`)) && l !== comentario);
  while (lineas.length > 0 && lineas[lineas.length - 1] === "") lineas.pop();
  // base64url + «aZ9!»: sin comillas ni $ que dotenv interprete.
  lineas.push("", comentario, ...claves.map((k) => `${k}=${vars[k]}`), "");
  writeFileSync(fichero, lineas.join(eol), "utf8");
}

function guardarCredenciales(email: string, password: string): void {
  guardarEnEnv(ENV_LOCAL, "# Cuenta de ENTRENADOR DE PRUEBA (rol 'prueba'): la escribe scripts/crear-entrenador-de-prueba.ts", {
    [ENV_EMAIL]: email,
    [ENV_PASSWORD]: password,
  });
}

// ─── El usuario ─────────────────────────────────────────────────────────────

async function buscarUsuario(adm: Sb, email: string): Promise<{ id: string; app_metadata: Record<string, unknown> } | null> {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await adm.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`listar usuarios: ${error.message}`);
    const u = data.users.find((x) => (x.email ?? "").toLowerCase() === email);
    if (u) return { id: u.id, app_metadata: (u.app_metadata ?? {}) as Record<string, unknown> };
    if (data.users.length < 200) return null;
  }
  return null;
}

async function rolDe(adm: Sb, id: string): Promise<string | null> {
  const { data, error } = await adm.from("profiles").select("role").eq("id", id).maybeSingle();
  if (error) throw new Error(`leer el perfil: ${error.message}`);
  return (data as { role: string } | null)?.role ?? null;
}

/** Deja el perfil con rol 'prueba'. Sin la migración, el CHECK lo rechaza: se dice cuál falta. */
async function asegurarPerfil(adm: Sb, id: string): Promise<void> {
  const { error } = await adm
    .from("profiles")
    .upsert({ id, role: ROL, display_name: NOMBRE_VISIBLE }, { onConflict: "id" });
  if (error) {
    if (error.code === "23514") throw new Error(`El rol '${ROL}' no existe todavía en la base: falta aplicar la migración ${MIGRACION}.`);
    throw new Error(`guardar el perfil: ${error.message}`);
  }
}

/** Crea el usuario (o lo reutiliza) y devuelve su id y una contraseña que funciona. */
async function asegurarUsuario(adm: Sb): Promise<{ id: string; password: string; creado: boolean }> {
  const existente = await buscarUsuario(adm, EMAIL);
  if (existente) {
    const rol = await rolDe(adm, existente.id);
    if (rol && rol !== ROL) throw new Error(`${EMAIL} existe con rol «${rol}», no «${ROL}»: no se toca.`);
    let password = process.env.E2E_TEST_COACH_EMAIL?.toLowerCase() === EMAIL ? process.env[ENV_PASSWORD] ?? null : null;
    if (password) {
      try {
        await clienteDeLaCuenta(EMAIL, password);
      } catch {
        password = null;
      }
    }
    if (!password) {
      password = contrasenaNueva();
      const { error } = await adm.auth.admin.updateUserById(existente.id, { password, app_metadata: { ...existente.app_metadata, entrenos_rol: ROL } });
      if (error) throw new Error(`poner contraseña nueva: ${error.message}`);
      guardarCredenciales(EMAIL, password);
      console.log(`   contraseña nueva guardada en .env.local (${ENV_EMAIL} / ${ENV_PASSWORD})`);
    }
    await asegurarPerfil(adm, existente.id);
    return { id: existente.id, password, creado: false };
  }
  const password = contrasenaNueva();
  const { data, error } = await adm.auth.admin.createUser({
    email: EMAIL,
    password,
    email_confirm: true,
    app_metadata: { entrenos_rol: ROL },
    user_metadata: { display_name: NOMBRE_VISIBLE },
  });
  if (error || !data.user) throw new Error(`crear el usuario: ${error?.message ?? "sin usuario"}`);
  try {
    await asegurarPerfil(adm, data.user.id);
  } catch (e) {
    // Sin el rol no hay cuenta de prueba: no se deja un usuario a medias.
    await adm.auth.admin.deleteUser(data.user.id);
    throw e;
  }
  guardarCredenciales(EMAIL, password);
  return { id: data.user.id, password, creado: true };
}

// ─── Los atletas con usuario (app del atleta) ───────────────────────────────

interface AtletaConSesion {
  a: AtletaConUsuario;
  athleteId: string;
  userId: string;
  password: string;
}

/** La ficha de prueba de ese atleta en la cuenta (de su entrenador de prueba y `is_test`). */
async function fichaDe(sb: Sb, coachUid: string, nombre: string): Promise<{ id: string; email: string | null; user_id: string | null } | null> {
  const { data, error } = await sb.from("athletes").select("id, email, user_id").eq("coach_id", coachUid).eq("first_name", nombre).eq("is_test", true);
  if (error) throw new Error(`leer la ficha de ${nombre}: ${error.message}`);
  if ((data ?? []).length > 1) throw new Error(`hay ${(data ?? []).length} fichas de prueba «${nombre}» en la cuenta: no se elige una a ciegas.`);
  return data?.[0] ?? null;
}

async function puedeEntrar(email: string, password: string): Promise<boolean> {
  try {
    await clienteDeLaCuenta(email, password);
    return true;
  } catch {
    return false;
  }
}

/**
 * Da usuario a los atletas de `ATLETAS_CON_USUARIO`: el correo en su ficha (con
 * la sesión del entrenador de prueba, por la RLS) y el usuario creado ya
 * confirmado; el enlace ficha↔usuario lo hace `handle_new_user`. Idempotente.
 */
async function asegurarAtletasConUsuario(adm: Sb, sb: Sb, coachUid: string): Promise<AtletaConSesion[]> {
  const hechos: AtletaConSesion[] = [];
  for (const a of ATLETAS_CON_USUARIO) {
    if (!a.email.endsWith(".test")) throw new Error(`El correo del atleta de prueba tiene que ser .test (es «${a.email}»).`);
    const ficha = await fichaDe(sb, coachUid, a.nombre);
    if (!ficha) throw new Error(`No está la ficha de prueba de ${a.nombre} en la cuenta: rehazla con --clean --apply.`);

    // Nadie más puede tener ese correo: handle_new_user enlazaría la primera ficha que casara.
    const { data: otras, error: oErr } = await adm.from("athletes").select("id").ilike("email", a.email).neq("id", ficha.id);
    if (oErr) throw new Error(`buscar el correo ${a.email}: ${oErr.message}`);
    if ((otras ?? []).length > 0) throw new Error(`${a.email} ya está en OTRA ficha: no se toca.`);
    if ((ficha.email ?? "").toLowerCase() !== a.email) {
      const { data: upd, error } = await sb.from("athletes").update({ email: a.email }).eq("id", ficha.id).select("id");
      if (error || !(upd ?? []).length) throw new Error(`poner el correo a ${a.nombre}: ${error?.message ?? "0 filas (RLS)"}`);
    }

    let u = await buscarUsuario(adm, a.email);
    let password: string | null = null;
    let creado = false;
    if (u) {
      if (u.app_metadata[MARCA_ATLETA] !== true) throw new Error(`${a.email} existe SIN la marca ${MARCA_ATLETA}: no se toca.`);
      if (await rolDe(adm, u.id)) throw new Error(`${a.email} tiene perfil (de entrenador): no se toca.`);
      const delEnv = process.env[a.envEmail]?.toLowerCase() === a.email ? process.env[a.envPassword] ?? null : null;
      if (delEnv && (await puedeEntrar(a.email, delEnv))) password = delEnv;
      if (!password) {
        password = contrasenaNueva();
        const { error } = await adm.auth.admin.updateUserById(u.id, { password });
        if (error) throw new Error(`poner contraseña nueva a ${a.nombre}: ${error.message}`);
      }
    } else {
      password = contrasenaNueva();
      const { data, error } = await adm.auth.admin.createUser({
        email: a.email,
        password,
        email_confirm: true,
        app_metadata: { [MARCA_ATLETA]: true },
        user_metadata: { display_name: `${a.nombre}${SUFIJO}` },
      });
      if (error || !data.user) throw new Error(`crear el usuario de ${a.nombre}: ${error?.message ?? "sin usuario"}`);
      u = { id: data.user.id, app_metadata: { [MARCA_ATLETA]: true } };
      creado = true;
    }

    const { data: f2, error: fErr } = await adm.from("athletes").select("user_id").eq("id", ficha.id).single();
    if (fErr) throw new Error(`releer la ficha de ${a.nombre}: ${fErr.message}`);
    const enlazado = (f2 as { user_id: string | null }).user_id;
    if (enlazado && enlazado !== u.id) throw new Error(`la ficha de ${a.nombre} está enlazada a OTRO usuario: no se toca.`);
    if (!enlazado) {
      // Solo pasa si el usuario existía de antes que el correo en la ficha.
      console.log(`   ${a.nombre}: handle_new_user no la enlazó (el usuario ya existía): se enlaza aquí`);
      const { error } = await adm.from("athletes").update({ user_id: u.id }).eq("id", ficha.id).eq("is_test", true).is("user_id", null);
      if (error) throw new Error(`enlazar la ficha de ${a.nombre}: ${error.message}`);
    } else if (creado) {
      console.log(`   ${a.nombre}: usuario creado ya confirmado y enlazado a su ficha por handle_new_user (por el email)`);
    } else {
      console.log(`   ${a.nombre}: usuario reutilizado, ya enlazado`);
    }
    if (await rolDe(adm, u.id)) throw new Error(`a ${a.email} le ha salido perfil de entrenador: revisa handle_new_user.`);
    hechos.push({ a, athleteId: ficha.id, userId: u.id, password });
  }

  const comentario = "# ATLETAS DE PRUEBA (app del atleta): los escribe scripts/crear-entrenador-de-prueba.ts de entrenos-online";
  const vars = Object.fromEntries(hechos.flatMap((h) => [[h.a.envEmail, h.a.email], [h.a.envPassword, h.password]]));
  guardarEnEnv(ENV_LOCAL, comentario, vars);
  const nombres = hechos.map((h) => `${h.a.envEmail} / ${h.a.envPassword}`).join(", ");
  console.log(`   credenciales en .env.local (${nombres})`);
  if (existsSync(path.dirname(ENV_LOCAL_ATLETA))) {
    try {
      guardarEnEnv(ENV_LOCAL_ATLETA, comentario, vars);
      console.log(`   y en ${ENV_LOCAL_ATLETA}`);
    } catch (e) {
      console.log(`   ✗ no se pudo escribir ${ENV_LOCAL_ATLETA} (${e instanceof Error ? e.message : e}): copia a mano esas variables de .env.local`);
    }
  } else {
    console.log(`   ✗ no está la app del atleta en ${path.dirname(ENV_LOCAL_ATLETA)} (--atleta-dir=): copia a mano esas variables de .env.local`);
  }
  return hechos;
}

/**
 * Los consentimientos que exige Nexo (términos y salud, versión vigente) para
 * los atletas de prueba CON usuario, con la marca de prueba
 * (`lib/consentimientos/de-prueba.ts`; decisión del dueño, QA 29-nov B2). Las
 * fichas se leen con `is_test = true` y de la cuenta de prueba EN LA MISMA
 * consulta: una ficha real no puede llegar aquí. Idempotente: solo lo que
 * falta según la regla de Nexo. Sin `escribir`, solo dice qué daría.
 */
async function asegurarConsentimientosDePrueba(adm: Sb, coachUid: string, athleteIds: string[], escribir: boolean): Promise<void> {
  if (athleteIds.length === 0) return;
  const { data: fichas, error } = await adm
    .from("athletes")
    .select("id, first_name, is_test, email")
    .eq("coach_id", coachUid)
    .eq("is_test", true)
    .in("id", athleteIds);
  if (error) throw new Error(`leer las fichas de prueba: ${error.message}`);
  const deprueba = (fichas ?? []) as Array<FichaDePrueba & { first_name: string }>;
  if (deprueba.length !== athleteIds.length) throw new Error("alguna ficha no es is_test de la cuenta de prueba: no se da ningún consentimiento.");

  const { data: vig, error: vErr } = await (adm.from("consentimientos_vigentes" as "athletes") as unknown as ReturnType<Sb["from"]>)
    .select("athlete_id, tipo, otorgado, version, en")
    .in("athlete_id", athleteIds);
  if (vErr) throw new Error(`leer sus consentimientos: ${vErr.message}`);
  const vigentes = ((vig ?? []) as unknown as Array<Record<string, unknown>>).map((v) => ({
    athlete_id: String(v.athlete_id),
    tipo: String(v.tipo),
    otorgado: v.otorgado === true,
    version: String(v.version ?? ""),
    en: String(v.en ?? ""),
  }));

  const filas = consentimientosDePrueba(deprueba, vigentes);
  for (const f of deprueba) {
    const suyas = filas.filter((x) => x.athlete_id === f.id).map((x) => `${x.tipo} ${x.version}`);
    console.log(`   consentimientos de ${f.first_name}: ${suyas.length ? `${escribir ? "dados" : "daría"} ${suyas.join(", ")} (marca de prueba, origen migracion)` : "ya los tiene"}`);
  }
  if (!escribir || filas.length === 0) return;
  const { error: iErr } = await (adm.from("consentimientos" as "athletes") as unknown as ReturnType<Sb["from"]>).insert(filas as never);
  if (iErr) throw new Error(`dar los consentimientos de prueba: ${iErr.message}`);
}

/** Las credenciales de los atletas, de las variables (para --check). */
function atletasDelEntorno(): Array<{ a: AtletaConUsuario; password: string }> {
  return ATLETAS_CON_USUARIO.flatMap((a) => {
    const p = process.env[a.envEmail]?.toLowerCase() === a.email ? process.env[a.envPassword] : undefined;
    return p ? [{ a, password: p }] : [];
  });
}

// ─── Fechas ─────────────────────────────────────────────────────────────────

/** Primer lunes del plan: el de la temporada siguiente si el corte está cerca, si no el que viene. */
function inicioDelPlan(hoy: string): string {
  const siguienteLunes = shiftIso(lunesDe(hoy), 7);
  const t = temporadaDe(hoy);
  const corte = shiftIso(t.fin, 1);
  const dias = Math.round((Date.parse(`${corte}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
  if (dias <= 21) {
    const l = lunesDe(corte);
    return l < corte ? shiftIso(l, 7) : l;
  }
  return siguienteLunes;
}

// ─── Siembra (con la sesión de la cuenta) ───────────────────────────────────

function sesion(dia: number, orden: number, disciplina: SesionTipo["disciplina"], tipo: SesionTipo["tipo"], zonas: SesionTipo["zonas"]): SesionTipo {
  return {
    id: randomUUID(),
    dia,
    orden,
    disciplina,
    tipo,
    zonas,
    caracter: disciplina === "gimnasio" ? null : "base",
    duracionS: null,
    nota: null,
  };
}

/** La mini semana del bloque de base. */
const MINI_SEMANA_BASE = (): SesionTipo[] => [
  sesion(1, 0, "natacion", "tecnica", ["Z2"]),
  sesion(1, 1, "gimnasio", "gym", []),
  sesion(2, 0, "carrera", "suave", ["Z2"]),
  sesion(3, 0, "ciclismo", "suave", ["Z2"]),
  sesion(3, 1, "natacion", "series", ["Z3"]),
  sesion(4, 0, "carrera", "suave", ["Z2"]),
  sesion(4, 1, "gimnasio", "gym", []),
  sesion(5, 0, "natacion", "tecnica", ["Z2"]),
  sesion(6, 0, "ciclismo", "larga", ["Z2"]),
  sesion(7, 0, "carrera", "larga", ["Z2"]),
];

interface HuecoPlantilla {
  dia: number;
  disciplina: "natacion" | "ciclismo" | "carrera";
  /** Del catálogo (zona, a nivel 5) o un Libre con su texto y duración. */
  catalogo?: { zona: string };
  libre?: { titulo: string; duracionS: number };
}

const HUECOS_DE_LA_SEMANA: HuecoPlantilla[] = [
  { dia: 1, disciplina: "natacion", catalogo: { zona: "Z2" } },
  { dia: 2, disciplina: "carrera", libre: { titulo: "Rodaje 45' Z2 + 6 rectas", duracionS: 2700 } },
  { dia: 3, disciplina: "ciclismo", catalogo: { zona: "Z2" } },
  { dia: 3, disciplina: "natacion", libre: { titulo: "Nado 2.500 m: 10x100 Z3 r20\"", duracionS: 3000 } },
  { dia: 4, disciplina: "carrera", catalogo: { zona: "Z2" } },
  { dia: 6, disciplina: "ciclismo", libre: { titulo: "Rodaje largo 2h30 Z2 en llano", duracionS: 9000 } },
  { dia: 7, disciplina: "carrera", libre: { titulo: "Tirada larga 1h15 Z2", duracionS: 4500 } },
];

async function sembrar(sb: Sb, uid: string, hoy: string): Promise<void> {
  const { data: ya, error: yaErr } = await sb.from("athlete_groups").select("id").eq("coach_id", uid).eq("name", NOMBRE_GRUPO).maybeSingle();
  if (yaErr) throw new Error(`leer sus grupos: ${yaErr.message}`);
  if (ya) {
    console.log(`   «${NOMBRE_GRUPO}» ya existe (${(ya as { id: string }).id}): los datos no se tocan (rehacer: --clean --apply).`);
    return;
  }

  // 1 · El grupo.
  const g = await crearGrupo(sb, uid, { nombre: NOMBRE_GRUPO, color: "turquesa" });
  if (!g.ok) throw new Error(`grupo: ${g.error}`);
  const grupoId = g.data.id;
  const h = await guardarHerenciaDelGrupo(sb, grupoId, { recovery_cycle_weeks: 3 });
  if (!h.ok) throw new Error(`lo que decide el grupo: ${h.error}`);
  console.log(`   grupo «${NOMBRE_GRUPO}»: ${grupoId}`);

  // 2 · Los atletas.
  const cat = await leerCatalogos(sb);
  const planes = ATLETAS_DE_LA_CUENTA.map((a) => planDeAtleta(a, uid, cat, hoy));
  await comprobarRestricciones(sb, planes);
  const errores = planes.flatMap((p) => p.errores.map((e) => `${p.demo.first_name}: ${e}`));
  if (errores.length > 0) throw new Error(`validación de los atletas:\n  ${errores.join("\n  ")}`);
  const atletas: Array<{ id: string; demo: AtletaDemo }> = [];
  for (const p of planes) {
    const id = await crearAtletaDePrueba(sb, p, grupoId, "Umbral inventado, derivado del ancla de su nivel (scripts/crear-entrenador-de-prueba.ts).");
    atletas.push({ id, demo: p.demo });
    console.log(`   ${p.fila.first_name} ${p.fila.last_name}: ${id}${p.lesion ? ` · lesión con ${p.lesion.etapas.length} etapas (en la ${p.lesion.actual}ª)` : ""}`);
  }

  // 3 · El plan de la temporada: Base (con su mini semana) + Construcción.
  const inicio = inicioDelPlan(hoy);
  const borrador: BorradorDelMapa = {
    inicio,
    bloques: [
      {
        clave: "base",
        id: null,
        semanas: 6,
        objetivo: "Base",
        horas_semana: null,
        fase_sugerida: "base",
        tipos: { natacion: { fase: "base" }, ciclismo: { fase: "base" }, carrera: { fase: "base" }, gimnasio: { fase: "aa" } },
      },
      {
        clave: "construccion",
        id: null,
        semanas: 4,
        objetivo: "Construcción",
        horas_semana: null,
        fase_sugerida: "especifico",
        tipos: { natacion: { fase: "especifico" }, ciclismo: { fase: "especifico" }, carrera: { fase: "especifico" }, gimnasio: { fase: "mxs" } },
      },
    ],
  };
  const plan = await crearPlanDelGrupo(sb, grupoId, { borrador, nombre: `${NOMBRE_GRUPO} · temporada` });
  if (!plan.ok) throw new Error(`plan del grupo: ${plan.error}`);
  const planId = plan.data.planId;
  console.log(`   plan del grupo: ${planId} (${plan.data.semanas} semanas desde ${inicio})${plan.data.aviso ? ` · ${plan.data.aviso}` : ""}`);

  const { data: mesos, error: mErr } = await sb.from("mesocycles").select("id, order_index").eq("periodization_id", planId).order("order_index");
  if (mErr || !mesos?.length) throw new Error(`leer los bloques: ${mErr?.message ?? "ninguno"}`);
  const base = mesos[0]!.id;
  const ms = await guardarMiniSemana(sb, { planId, mesocicloId: base, sesiones: MINI_SEMANA_BASE() });
  if (!ms.ok) throw new Error(`mini semana: ${ms.error}`);
  console.log(`   mini semana de la Base: ${ms.sesiones.length} sesiones`);

  // 4 · Huecos de las dos primeras semanas (catálogo LEÍDO + Libres) y «Aplicar».
  const [index, t] = await Promise.all([cargarIndiceDelCatalogo(sb), cargarTraducciones(sb)]);
  const delCatalogo = (disc: string, zona: string): number | null =>
    // El de nivel 5 de una escalera de esa zona o, si no lo hay, el del nivel más cercano.
    index
      .filter((r) => r.familyId && t.discCodigoPorId.get(r.disciplineId) === disc && r.zoneCode === zona)
      .sort((x, y) => Math.abs((t.nByLevelId.get(x.levelId) ?? 99) - 5) - Math.abs((t.nByLevelId.get(y.levelId) ?? 99) - 5))[0]?.workoutId ?? null;
  const { data: micros, error: sErr } = await sb.from("microcycles").select("id, week_start").eq("mesocycle_id", base).order("week_start").limit(2);
  if (sErr || !micros?.length) throw new Error(`leer las semanas: ${sErr?.message ?? "ninguna"}`);
  let huecos = 0;
  for (const m of micros) {
    for (const hp of HUECOS_DE_LA_SEMANA) {
      const workoutId = hp.catalogo ? delCatalogo(hp.disciplina, hp.catalogo.zona) : null;
      const r = await ponerHueco(sb, {
        planId,
        microcycleId: m.id,
        dia: hp.dia,
        disciplina: hp.disciplina,
        ...(workoutId != null
          ? { workoutId }
          : { titulo: hp.libre?.titulo ?? `${hp.disciplina} ${hp.catalogo?.zona ?? ""} suave`, duracionPedidaS: hp.libre?.duracionS ?? 3600 }),
      });
      if (!r.ok) throw new Error(`hueco ${m.week_start} día ${hp.dia}: ${r.error}`);
      huecos++;
    }
  }
  console.log(`   huecos puestos: ${huecos}`);
  const ap = await aplicarPlanDelGrupo(sb, planId, { hoy });
  if (!ap.ok) throw new Error(`aplicar: ${ap.error}`);
  if (ap.data.errores.length > 0) throw new Error(`aplicar: ${ap.data.errores.map((e) => `${e.nombre}: ${e.error}`).join("; ")}`);
  console.log(`   «Aplicar»: versión ${ap.data.version}`);

  // 5 · Lo «de TP»: Libres con distancia en las dos semanas pasadas y la actual; lo pasado, hecho.
  const { data: imp, error: iErr } = await sb
    .from("tp_importaciones")
    .insert({
      coach_id: uid,
      consentimiento_declarado_at: new Date().toISOString(),
      consentimiento_version: "prueba: datos inventados",
      resumen: { origen: "scripts/crear-entrenador-de-prueba.ts" },
    })
    .select("id")
    .single();
  if (iErr || !imp) throw new Error(`importación de TP de prueba: ${iErr?.message}`);
  const lunesHoy = lunesDe(hoy);
  const lunesPasados = [shiftIso(lunesHoy, -14), shiftIso(lunesHoy, -7), lunesHoy];
  let libres = 0;
  let hechas = 0;
  for (const [ai, a] of atletas.entries()) {
    const fechas = lunesPasados.flatMap((l) => a.demo.available_days.map((d) => shiftIso(l, d - 1)));
    const s = await asegurarSemanas(sb, { tipo: "atleta", id: a.id }, fechas);
    if (!s.ok) throw new Error(`semanas de ${a.demo.first_name}: ${s.error}`);
    const semana = new Map(s.data.semanas.map((x) => [x.lunes, x.microcycleId] as const));
    const filas = fechas.map((fecha, i) => {
      const disc = ORDEN_DISCIPLINAS[(i + ai) % ORDEN_DISCIPLINAS.length]!;
      const l = LIBRES[disc][(i + ai) % LIBRES[disc].length]!;
      const hecha = fecha < hoy;
      return { fecha, l, hecha, fila: {
        microcycle_id: semana.get(lunesDe(fecha))!,
        scheduled_date: fecha,
        workout_id: null,
        custom_description: libreComoTp(l, fecha).texto,
        planned_duration_s: libreComoTp(l, fecha).duracionS,
        planned_distance_m: libreComoTp(l, fecha).distanciaM,
        is_manual_override: true,
        status: hecha ? "completed" : "planned",
        completed_at: hecha ? `${fecha}T19:00:00Z` : null,
        completed_by: hecha ? "coach" : null,
      } };
    });
    const { error: wErr } = await sb.from("workout_assignments").insert(filas.map((f) => f.fila));
    if (wErr) throw new Error(`Libres de ${a.demo.first_name}: ${wErr.message}`);
    libres += filas.length;
    const act = filas
      .filter((f) => f.hecha)
      .map((f, k) => {
        const factor = 0.95 + ((k * 7 + ai * 3) % 10) / 100; // 0,95-1,04: lo hecho no es lo puesto al segundo
        const dur = Math.round(f.l.duracionS * factor);
        return {
          athlete_id: a.id,
          importacion_id: (imp as { id: string }).id,
          huella: `prueba|${a.id}|${f.fecha}|${k}`,
          workout_day: f.fecha,
          sport_type: SPORT_TYPE[f.l.disciplina],
          name: f.l.texto,
          moving_time_s: dur,
          distance_m: Math.round(f.l.distanciaM * factor),
          average_heartrate: 132 + ((k + ai) % 12),
          tss_tp: Math.round((dur / 3600) * 55),
          datos: {},
        };
      });
    if (act.length > 0) {
      const { error: aErr } = await sb.from("trainingpeaks_activities").insert(act);
      if (aErr) throw new Error(`actividades de ${a.demo.first_name}: ${aErr.message}`);
      hechas += act.length;
    }
  }
  console.log(`   Libres «de TP» con distancia: ${libres} (${hechas} hechos, con su actividad de TP inventada)`);
}

// ─── Actividades con serie (el detalle: mapa, parciales, clima) ─────────────

/** Ids de intervals.icu INVENTADOS (los reales no llegan a 12 cifras): no chocan con ninguno. */
const IDS_CON_SERIE = { carrera: "i990000000001", bici: "i990000000002", piscina: "i990000000003" } as const;

/** Un punto INVENTADO de la meseta: el centro de un bucle geométrico, no la casa de nadie. */
const CENTRO: readonly [number, number] = [40.45, -3.83];

type Compactos = NonNullable<ReturnType<typeof compactarStreams>>;

/**
 * La serie de un bucle INVENTADO: `segundos` a velocidad `v(t)` sobre una
 * elipse de semiejes `rx`,`ry` m alrededor de `CENTRO`, con una cuesta de
 * `cuesta` m por vuelta, y la FC, los vatios y la cadencia que se le pasen.
 */
function serieDeBucle(o: {
  segundos: number;
  v: (t: number) => number;
  rx: number;
  ry: number;
  cuesta: number;
  fc: (t: number) => number;
  vatios?: (t: number) => number;
  cadencia?: (t: number) => number;
}): Compactos {
  const perimetro = Math.PI * (3 * (o.rx + o.ry) - Math.sqrt((3 * o.rx + o.ry) * (o.rx + 3 * o.ry)));
  const col = { time: [] as number[], distance: [] as number[], velocity_smooth: [] as number[], lat: [] as number[], lng: [] as number[], altitude: [] as number[], heartrate: [] as number[], watts: [] as number[], cadence: [] as number[] };
  let d = 0;
  for (let t = 0; t <= o.segundos; t++) {
    const v = o.v(t);
    if (t > 0) d += v;
    const ang = (2 * Math.PI * d) / perimetro;
    col.time.push(t);
    col.distance.push(+d.toFixed(1));
    col.velocity_smooth.push(v);
    col.lat.push(CENTRO[0] + ((o.ry * Math.sin(ang)) / 6_371_000) * (180 / Math.PI));
    col.lng.push(CENTRO[1] + ((o.rx * (1 - Math.cos(ang))) / (6_371_000 * Math.cos((CENTRO[0] * Math.PI) / 180))) * (180 / Math.PI));
    col.altitude.push(+(690 + (o.cuesta / 2) * (1 - Math.cos(ang)) + Math.sin(t / 7) * 0.4).toFixed(1));
    col.heartrate.push(Math.round(o.fc(t)));
    if (o.vatios) col.watts.push(Math.round(o.vatios(t)));
    if (o.cadencia) col.cadence.push(Math.round(o.cadencia(t)));
  }
  const { watts, cadence, ...resto } = col;
  return compactarStreams({ ...resto, ...(o.vatios ? { watts } : {}), ...(o.cadencia ? { cadence } : {}) })!;
}

/** Las vueltas (con la forma de `intervalosComoVueltas`) de trozos iguales de la serie. */
function vueltasDe(st: Compactos, cuantas: number) {
  const n = st.sampled_at_s.length;
  return Array.from({ length: cuantas }, (_, k) => {
    const a = Math.floor((k * (n - 1)) / cuantas);
    const b = Math.floor(((k + 1) * (n - 1)) / cuantas);
    const tiempo = st.sampled_at_s[b] - st.sampled_at_s[a];
    const dist = st.distance![b] - st.distance![a];
    const media = (xs?: number[]) => (xs ? Math.round(xs.slice(a + 1, b + 1).reduce((x, y) => x + y, 0) / (b - a)) : null);
    return {
      lap_index: k + 1,
      name: `Vuelta ${k + 1}`,
      distance: Math.round(dist),
      moving_time: tiempo,
      elapsed_time: tiempo,
      average_speed: +(dist / tiempo).toFixed(3),
      average_heartrate: media(st.heartrate),
      average_watts: media(st.watts),
      start_index: a,
      end_index: b,
    };
  });
}

/** Las filas (actividad + detalle) de las actividades con serie de un atleta. Pura: sin red ni base. */
function actividadesConSerie(athleteId: string, hoy: string): Array<{ actividad: Record<string, unknown>; detalle: Record<string, unknown> }> {
  const ruido = (t: number, k: number) => Math.sin(t / k) + Math.sin(t / (k * 3.1));
  const cambio = (t: number) => (t > 1200 && t < 1500) || (t > 2200 && t < 2500);

  // Carrera: ~10 km en 52 min con dos cambios de ritmo; bucle de ~2,6 km con 25 m de cuesta; cuatro vueltas.
  const carrera = serieDeBucle({
    segundos: 3120,
    v: (t) => (cambio(t) ? 3.9 : 3.2 + 0.08 * ruido(t, 40)),
    rx: 520,
    ry: 310,
    cuesta: 25,
    fc: (t) => 128 + Math.min(22, t / 90) + (cambio(t) ? 12 : 0) + 2 * ruido(t, 25),
  });
  // Bici: ~41 km en 1 h 25 min; bucle de ~13,6 km con 120 m de puerto; tres vueltas.
  const bici = serieDeBucle({
    segundos: 5100,
    v: (t) => 8.1 + 1.6 * Math.cos((2 * Math.PI * t) / 1700) + 0.3 * ruido(t, 30),
    rx: 2600,
    ry: 1700,
    cuesta: 120,
    fc: (t) => 135 + 10 * Math.sin((2 * Math.PI * t) / 1700 + Math.PI) + 3 * ruido(t, 20),
    vatios: (t) => Math.max(0, 205 + 55 * Math.sin((2 * Math.PI * t) / 1700 + Math.PI) + 25 * ruido(t, 9)),
    cadencia: (t) => 86 + 4 * ruido(t, 15),
  });
  // Piscina: 1.500 m en piscina de 25, en 15 vueltas de 100 m (sin GPS: sin mapa).
  const vueltasPiscina = Array.from({ length: 15 }, (_, k) => ({
    lap_index: k + 1,
    name: `100 m · ${k + 1}`,
    distance: 100,
    moving_time: 104 + (k % 3) * 3,
    average_speed: +(100 / (104 + (k % 3) * 3)).toFixed(3),
    average_heartrate: 138 + (k % 4),
    total_strokes: 68 + (k % 3) * 2,
  }));
  const tPiscina = vueltasPiscina.reduce((a, v) => a + v.moving_time, 0);

  const filas = [
    { id: IDS_CON_SERIE.carrera, type: "Run", name: "Rodaje con cambios (prueba)", dia: shiftIso(hoy, -2), hora: "07:30", st: carrera as Compactos | null, vueltas: vueltasDe(carrera, 4) as unknown[], pool: null as number | null, desnivel: 100 as number | null },
    { id: IDS_CON_SERIE.bici, type: "Ride", name: "Salida con puerto (prueba)", dia: shiftIso(hoy, -3), hora: "08:15", st: bici, vueltas: vueltasDe(bici, 3), pool: null, desnivel: 360 },
    { id: IDS_CON_SERIE.piscina, type: "Swim", name: "Piscina 1.500 (prueba)", dia: shiftIso(hoy, -4), hora: "19:00", st: null, vueltas: vueltasPiscina, pool: 25, desnivel: null },
  ];
  const media = (xs?: number[]) => (xs && xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return filas.map((f) => {
    const st = f.st;
    const n = st ? st.sampled_at_s.length - 1 : 0;
    const distancia = st ? st.distance![n] : 1500;
    const tiempo = st ? st.sampled_at_s[n] : tPiscina;
    return {
      actividad: {
        id: f.id,
        athlete_id: athleteId,
        source: "GARMIN_CONNECT",
        external_id: `prueba-${f.id}`,
        start_date: new Date(`${f.dia}T${f.hora}:00+02:00`).toISOString(),
        start_date_local: `${f.dia}T${f.hora}:00`,
        type: f.type,
        name: f.name,
        distance_m: Math.round(distancia),
        moving_time_s: tiempo,
        elapsed_time_s: tiempo,
        average_speed: +(distancia / tiempo).toFixed(3),
        average_heartrate: st ? media(st.heartrate) : 139,
        max_heartrate: st?.heartrate ? Math.max(...st.heartrate) : 152,
        average_watts: media(st?.watts),
        total_elevation_gain: f.desnivel,
        pool_length: f.pool,
        trainer: false,
        has_heartrate: true,
        device_name: "Reloj de prueba",
        lap_count: f.vueltas.length,
      },
      detalle: { activity_id: f.id, streams: st ?? null, laps: f.vueltas },
    };
  });
}

async function sembrarActividadesConSerie(sb: Sb, uid: string, hoy: string): Promise<void> {
  const { data: ana, error: aErr } = await sb.from("athletes").select("id").eq("coach_id", uid).eq("first_name", "Ana").maybeSingle();
  if (aErr) throw new Error(`leer a Ana: ${aErr.message}`);
  if (!ana) {
    console.log("   sin Ana (prueba): no se siembran las actividades con serie.");
    return;
  }
  const { data: ya, error: yErr } = await sb.from("intervals_activities").select("id").in("id", Object.values(IDS_CON_SERIE));
  if (yErr) throw new Error(`leer sus actividades de intervals.icu: ${yErr.message}`);
  const estan = new Set((ya ?? []).map((x) => (x as { id: string }).id));
  if (estan.size === Object.keys(IDS_CON_SERIE).length) {
    console.log("   actividades con serie: ya estaban (no se tocan).");
    return;
  }
  for (const { actividad, detalle } of actividadesConSerie((ana as { id: string }).id, hoy)) {
    if (estan.has(actividad.id as string)) continue;
    const { error: e1 } = await sb.from("intervals_activities").insert(actividad as never);
    if (e1) throw new Error(`actividad ${actividad.id}: ${e1.message}`);
    const { error: e2 } = await sb
      .from("intervals_activity_details")
      .upsert({ ...(detalle as { activity_id: string }), streams: detalle.streams as Json, laps: detalle.laps as Json, updated_at: new Date().toISOString() }, { onConflict: "activity_id" });
    if (e2) throw new Error(`detalle de ${actividad.id}: ${e2.message}`);
  }
  console.log(`   actividades con serie de Ana: ${Object.values(IDS_CON_SERIE).join(", ")} (carrera y bici con GPS inventado; piscina sin GPS)`);
}

// ─── Picos «de TP» (las curvas de potencia y de ritmo, y el tiempo en zonas) ─

/** Marca de las sesiones de picos sembradas: así se reconocen y no se duplican. */
const HUELLA_PICOS = "prueba-picos";

/** El nivel INVENTADO de cada atleta con usuario: CP y W' de bici, y su 5 km. */
const NIVEL_PICOS: Record<string, { cp: number; wPrima: number; t5k: number }> = {
  Ana: { cp: 235, wPrima: 19000, t5k: 1265 },
  Carla: { cp: 185, wPrima: 15000, t5k: 1490 },
};

/** Duraciones (s) y distancias (m) que se guardan de cada fichero, como el importador. */
const VENTANAS_SEMILLA_S = [5, 10, 30, 60, 120, 300, 600, 1200, 1800, 3600, 5400, 7200, 10800];
const DISTANCIAS_SEMILLA_M = [400, 800, 1000, 3000, 5000, 10000, 21097, 42195];

/**
 * Las sesiones de picos de un atleta: una cada 4 días durante 14 meses,
 * alternando bici y carrera, con una forma que sube hacia hoy (un 8 %) y un
 * día bueno o malo determinista (sin azar: la semilla da lo mismo cada vez).
 * Cada una con su MMP o su ritmo por distancia (`trainingpeaks_mmp`) y sus
 * minutos por zona en `datos` (`HRZone*` / `PWRZone*`, como el CSV).
 */
function sesionesDePicos(nivel: { cp: number; wPrima: number; t5k: number }, hoy: string) {
  const out: Array<{ dia: string; sport: "Ride" | "Run"; dur: number; dist: number; mmp: Record<string, number> | null; ritmo: Record<string, number> | null; datos: Record<string, number> }> = [];
  const dias = 14 * 30;
  for (let k = 0, d = dias; d >= 1; k++, d -= 4) {
    const dia = shiftIso(hoy, -d);
    const forma = 0.92 + 0.08 * (1 - d / dias);
    const dia_bueno = 0.86 + ((k * 37) % 15) / 100; // 0,86-1,00
    if (k % 2 === 0) {
      const dur = 3600 + ((k * 53) % 6) * 1800; // 1-3,5 h
      const mmp: Record<string, number> = {};
      for (const t of VENTANAS_SEMILLA_S) {
        if (t > dur) continue;
        const p = (nivel.cp + nivel.wPrima / Math.max(t, 20)) * (t > 3600 ? 1 - 0.05 * Math.log2(t / 3600) : 1);
        mmp[String(t)] = Math.round(p * forma * dia_bueno);
      }
      const min = dur / 60;
      out.push({
        dia, sport: "Ride", dur, dist: Math.round((dur / 3600) * 29000 * forma), mmp, ritmo: null,
        datos: {
          HRZone1Minutes: Math.round(min * 0.25), HRZone2Minutes: Math.round(min * 0.5), HRZone3Minutes: Math.round(min * 0.15), HRZone4Minutes: Math.round(min * 0.08), HRZone5Minutes: Math.round(min * 0.02),
          PWRZone1Minutes: Math.round(min * 0.3), PWRZone2Minutes: Math.round(min * 0.4), PWRZone3Minutes: Math.round(min * 0.15), PWRZone4Minutes: Math.round(min * 0.1), PWRZone5Minutes: Math.round(min * 0.03), PWRZone6Minutes: Math.round(min * 0.015), PWRZone7Minutes: Math.round(min * 0.005),
        },
      });
    } else {
      const dist = k % 13 === 0 ? 21500 : 8000 + ((k * 29) % 8) * 1500; // 8-18,5 km, y alguna media
      const ritmo: Record<string, number> = {};
      for (const m of DISTANCIAS_SEMILLA_M) {
        if (m > dist) continue;
        ritmo[String(m)] = Math.round((nivel.t5k * (m / 5000) ** 1.06) / (forma * dia_bueno));
      }
      const dur = Math.round((nivel.t5k * (dist / 5000) ** 1.06 * 1.15) / forma);
      const min = dur / 60;
      out.push({
        dia, sport: "Run", dur, dist, mmp: null, ritmo,
        datos: { HRZone1Minutes: Math.round(min * 0.2), HRZone2Minutes: Math.round(min * 0.55), HRZone3Minutes: Math.round(min * 0.15), HRZone4Minutes: Math.round(min * 0.08), HRZone5Minutes: Math.round(min * 0.02) },
      });
    }
  }
  return out;
}

async function sembrarPicosDeTp(sb: Sb, uid: string, hoy: string): Promise<void> {
  for (const nombre of Object.keys(NIVEL_PICOS)) {
    const { data: a, error: aErr } = await sb.from("athletes").select("id").eq("coach_id", uid).eq("first_name", nombre).maybeSingle();
    if (aErr) throw new Error(`leer a ${nombre}: ${aErr.message}`);
    if (!a) {
      console.log(`   sin ${nombre} (prueba): no se siembran sus picos.`);
      continue;
    }
    const athleteId = (a as { id: string }).id;
    const { count, error: cErr } = await sb
      .from("trainingpeaks_activities")
      .select("id", { count: "exact", head: true })
      .eq("athlete_id", athleteId)
      .like("huella", `${HUELLA_PICOS}|%`);
    if (cErr) throw new Error(`leer los picos de ${nombre}: ${cErr.message}`);
    if ((count ?? 0) > 0) {
      console.log(`   picos «de TP» de ${nombre}: ya estaban (${count}; no se tocan).`);
      continue;
    }
    const { data: imp, error: iErr } = await sb
      .from("tp_importaciones")
      .insert({
        coach_id: uid,
        consentimiento_declarado_at: new Date().toISOString(),
        consentimiento_version: "prueba: datos inventados",
        resumen: { origen: "scripts/crear-entrenador-de-prueba.ts (picos)" },
      })
      .select("id")
      .single();
    if (iErr || !imp) throw new Error(`importación de picos de ${nombre}: ${iErr?.message}`);
    const importacionId = (imp as { id: string }).id;
    const sesiones = sesionesDePicos(NIVEL_PICOS[nombre]!, hoy);
    const filas = sesiones.map((s, k) => ({
      athlete_id: athleteId,
      importacion_id: importacionId,
      huella: `${HUELLA_PICOS}|${athleteId}|${s.dia}|${k}`,
      workout_day: s.dia,
      sport_type: s.sport,
      name: s.sport === "Ride" ? "Rodaje en bici (prueba)" : "Carrera continua (prueba)",
      moving_time_s: s.dur,
      distance_m: s.dist,
      average_heartrate: 138 + (k % 9),
      tss_tp: Math.round((s.dur / 3600) * 62),
      datos: s.datos,
    }));
    const { data: hechas, error: hErr } = await sb.from("trainingpeaks_activities").insert(filas).select("id, huella");
    if (hErr || !hechas) throw new Error(`sesiones de picos de ${nombre}: ${hErr?.message}`);
    const porHuella = new Map((hechas as Array<{ id: string; huella: string }>).map((h) => [h.huella, h.id]));
    const agregados = sesiones.map((s, k) => ({
      actividad_id: porHuella.get(filas[k]!.huella)!,
      importacion_id: importacionId,
      mmp: s.mmp,
      ritmo: s.ritmo,
    }));
    const { error: mErr } = await sb.from("trainingpeaks_mmp").insert(agregados as never);
    if (mErr) throw new Error(`MMP y ritmo de ${nombre}: ${mErr.message}`);
    console.log(`   picos «de TP» de ${nombre}: ${sesiones.length} sesiones inventadas (bici con MMP, carrera con ritmo, zonas en datos)`);
  }
}

// ─── Comprobación de la RLS (como el usuario) ───────────────────────────────

async function comprobarRls(sb: Sb, adm: Sb, uid: string): Promise<boolean> {
  let ok = true;
  const mal = (m: string) => {
    ok = false;
    console.log(`   ✗ ${m}`);
  };
  const bien = (m: string) => console.log(`   ✓ ${m}`);

  const { data: ats, error: e1 } = await sb.from("athletes").select("id, coach_id");
  if (e1) mal(`leer atletas: ${e1.message}`);
  else if ((ats ?? []).some((a) => a.coach_id !== uid)) mal(`ve ${(ats ?? []).filter((a) => a.coach_id !== uid).length} atleta(s) de otro entrenador`);
  else bien(`atletas: ve ${(ats ?? []).length}, todos suyos`);

  const { data: grs } = await sb.from("athlete_groups").select("id, coach_id");
  if ((grs ?? []).some((g) => g.coach_id !== uid)) mal("ve grupos de otro entrenador");
  else bien(`grupos: ve ${(grs ?? []).length}, todos suyos`);

  const [{ data: gReal }, { data: aReal }, { data: pReal }, { data: cReal }] = await Promise.all([
    sb.from("athlete_groups").select("id").eq("id", GRUPO_REAL),
    sb.from("athletes").select("id").eq("id", ATLETA_REAL),
    sb.from("periodizations").select("id").or(`group_id.eq.${GRUPO_REAL},athlete_id.eq.${ATLETA_REAL}`),
    sb.from("carreras").select("id").eq("coach_id", COACH_REAL),
  ]);
  if ((gReal ?? []).length + (aReal ?? []).length + (pReal ?? []).length + (cReal ?? []).length > 0) mal("ve algo del entrenador real (grupo, atleta, planes o carreras)");
  else bien("no ve el grupo, el atleta, los planes ni las carreras del entrenador real");

  const { data: perfiles } = await sb.from("profiles").select("id, role");
  if ((perfiles ?? []).some((p) => p.id !== uid)) mal("ve perfiles de otros");
  else bien(`perfil: solo el suyo (rol «${(perfiles ?? [])[0]?.role ?? "—"}»)`);

  // La biblioteca compartida: la LEE…
  const { data: w } = await sb.from("workouts").select("id, description").limit(1).maybeSingle();
  if (!w) mal("no lee la biblioteca (workouts)");
  else bien("lee la biblioteca compartida");
  // …y no la ESCRIBE. El UPDATE pone el MISMO valor: aunque pasara, no cambiaría nada.
  if (w) {
    const { data: upd, error: uErr } = await sb.from("workouts").update({ description: w.description }).eq("id", w.id).select("id");
    if (!uErr && (upd ?? []).length > 0) mal("PUEDE escribir en workouts (la biblioteca compartida)");
    else bien("no puede escribir en workouts");
  }
  const { data: fam, error: fErr } = await sb
    .from("workout_families")
    .insert({ name: "rls-prueba (borrar)", owner_user_id: uid } as never)
    .select("id");
  if (!fErr && (fam ?? []).length > 0) {
    mal("PUEDE crear familias en la biblioteca compartida (se borra la de la prueba)");
    await adm.from("workout_families").delete().in("id", (fam ?? []).map((f: { id: string }) => f.id));
  } else bien("no puede crear familias en la biblioteca");

  // …ni cambiarse el rol.
  const { data: rolUpd, error: rErr } = await sb.from("profiles").update({ role: "coach" } as never).eq("id", uid).select("id");
  if (!rErr && (rolUpd ?? []).length > 0) {
    mal("PUEDE cambiarse el rol a 'coach' (se le devuelve 'prueba')");
    await adm.from("profiles").update({ role: ROL }).eq("id", uid);
  } else bien("no puede cambiarse el rol");
  const { error: insErr } = await sb.from("profiles").insert({ id: randomUUID(), role: "coach" } as never);
  if (!insErr) mal("PUEDE insertar perfiles");
  else bien("no puede insertarse perfiles");

  return ok;
}

/** Los ids de los entrenos de un atleta (por la cadena semana → bloque → plan), leídos con la service role. */
async function asignacionesDe(adm: Sb, athleteId: string): Promise<string[]> {
  const { data: ps } = await adm.from("periodizations").select("id").eq("athlete_id", athleteId);
  const pIds = (ps ?? []).map((p) => p.id);
  if (!pIds.length) return [];
  const { data: ms } = await adm.from("mesocycles").select("id").in("periodization_id", pIds);
  const mIds = (ms ?? []).map((m) => m.id);
  if (!mIds.length) return [];
  const { data: mcs } = await adm.from("microcycles").select("id").in("mesocycle_id", mIds);
  const mcIds = (mcs ?? []).map((m) => m.id);
  if (!mcIds.length) return [];
  const { data: was } = await adm.from("workout_assignments").select("id").in("microcycle_id", mcIds);
  return (was ?? []).map((w) => w.id);
}

/**
 * La RLS COMO CADA ATLETA DE PRUEBA, por lo mismo que usa la app del atleta
 * (tablas con su RLS y las RPC `athlete_*`). Lo que escribe para probar que
 * PUEDE (un «¿esta mañana, como siempre?» y un mensaje) lo borra después con la
 * service role; el feedback se prueba con una llamada que no cambia nada.
 */
async function comprobarRlsAtletas(adm: Sb, coachUid: string, creds: Array<{ a: AtletaConUsuario; password: string }>): Promise<boolean> {
  let ok = true;
  const mal = (m: string) => {
    ok = false;
    console.log(`   ✗ ${m}`);
  };
  const bien = (m: string) => console.log(`   ✓ ${m}`);
  if (creds.length === 0) {
    mal(`sin credenciales de los atletas de prueba (${ATLETAS_CON_USUARIO.map((a) => a.envPassword).join(", ")}): créalos con --apply`);
    return ok;
  }

  const { data: fichas } = await adm.from("athletes").select("id, first_name, user_id").eq("coach_id", coachUid);
  const deLaCuenta = fichas ?? [];
  const asignaciones = new Map<string, string[]>();
  for (const f of deLaCuenta) asignaciones.set(f.id, await asignacionesDe(adm, f.id));

  for (const { a, password } of creds) {
    console.log(`  ${a.nombre} (${a.email}):`);
    const { sb, uid } = await clienteDeLaCuenta(a.email, password);
    // Lo de lesiones (`injury_reports`, `fn_mis_lesiones`) no está en los tipos de este repo: sin tipar.
    const suelto = sb as unknown as SupabaseClient;
    const admSuelto = adm as unknown as SupabaseClient;
    const propia = deLaCuenta.find((f) => f.user_id === uid);
    if (!propia) {
      mal("su usuario no está enlazado a ninguna ficha de la cuenta de prueba");
      continue;
    }
    // El «otro»: mejor otro atleta CON usuario (Carla ↔ Ana), si no cualquiera de la cuenta.
    const conEntrenos = deLaCuenta.filter((f) => f.id !== propia.id && (asignaciones.get(f.id) ?? []).length > 0);
    const otra = conEntrenos.find((f) => f.user_id) ?? conEntrenos[0];

    // Su ficha y nada más.
    const { data: ats, error: e1 } = await sb.from("athletes").select("id");
    if (e1) mal(`leer athletes: ${e1.message}`);
    else if ((ats ?? []).length !== 1 || ats![0]!.id !== propia.id) mal(`ve ${(ats ?? []).length} fichas (esperaba solo la suya)`);
    else bien("athletes: solo su ficha");

    // Perfiles: como mucho el de SU entrenador (el de prueba).
    const { data: perfiles } = await sb.from("profiles").select("id");
    if ((perfiles ?? []).some((p) => p.id !== coachUid)) mal("ve perfiles que no son el de su entrenador de prueba");
    else bien(`profiles: ${(perfiles ?? []).length ? "solo el de su entrenador de prueba" : "ninguno"}`);

    // Sus entrenos.
    const suyas = new Set(asignaciones.get(propia.id) ?? []);
    const { data: was, error: e2 } = await sb.from("workout_assignments").select("id, scheduled_date, athlete_feedback");
    if (e2) mal(`leer workout_assignments: ${e2.message}`);
    else if ((was ?? []).some((w) => !suyas.has(w.id))) mal(`ve ${(was ?? []).filter((w) => !suyas.has(w.id)).length} entreno(s) que no son suyos`);
    else if ((was ?? []).length !== suyas.size) mal(`ve ${(was ?? []).length} de sus ${suyas.size} entrenos`);
    else bien(`workout_assignments: ve sus ${suyas.size} entrenos y ninguno más`);
    if (otra) {
      const ajena = asignaciones.get(otra.id)![0]!;
      const { data: w2 } = await sb.from("workout_assignments").select("id").eq("id", ajena);
      if ((w2 ?? []).length) mal(`lee un entreno de ${otra.first_name}`);
      else bien(`no lee los entrenos de ${otra.first_name}`);
    }

    // Su lesión: por fn_mis_lesiones, sin las notas del entrenador; la tabla, cerrada.
    const { data: les, error: e3 } = await suelto.rpc("fn_mis_lesiones");
    if (e3) mal(`fn_mis_lesiones: ${e3.message}`);
    else {
      const filas = (les ?? []) as Array<Record<string, unknown>>;
      if (filas.some((l) => l["athlete_id"] !== propia.id)) mal("fn_mis_lesiones devuelve lesiones de otro atleta");
      else if (filas.some((l) => "notes" in l || "coach_notes" in l)) mal("fn_mis_lesiones devuelve las notas del entrenador");
      else bien(`fn_mis_lesiones: ${filas.length} lesión(es), suyas y sin notas`);
    }
    const { data: lesDirecta } = await sb.from("athlete_injuries").select("id");
    if ((lesDirecta ?? []).length) mal(`lee athlete_injuries directamente (${(lesDirecta ?? []).length} filas, con notes)`);
    else bien("athlete_injuries directa: nada (las notas no salen)");

    // Las notas privadas: ni en su tabla ni en la fila que sí lee.
    const { data: notas, error: eNotas } = await sb.from("athlete_coach_notes").select("athlete_id");
    if (eNotas) mal(`leer athlete_coach_notes: ${eNotas.message}`);
    else if ((notas ?? []).length) mal(`lee ${(notas ?? []).length} nota(s) privada(s) del entrenador`);
    else bien("athlete_coach_notes: nada");
    const { data: conNota } = await sb.from("athletes").select("id").not("coach_notes", "is", null);
    if ((conNota ?? []).length) mal("su fila de athletes lleva todavía la nota del entrenador (coach_notes)");
    else bien("athletes.coach_notes: vacía");

    // Feedback: la RPC sobre lo suyo (con todo null: no cambia nada) y sobre lo ajeno.
    const unaSuya = (was ?? [])[0];
    if (unaSuya) {
      const { error } = await sb.rpc("athlete_log_assignment", { p_assignment_id: unaSuya.id, p_status: null as never, p_feedback: null as never });
      if (error) mal(`no puede escribir el feedback de su entreno: ${error.message}`);
      else bien("escribe el feedback de su entreno (athlete_log_assignment)");
    } else mal("no tiene entrenos con los que probar el feedback");
    if (otra) {
      const { error } = await sb.rpc("athlete_log_assignment", { p_assignment_id: asignaciones.get(otra.id)![0]!, p_status: null as never, p_feedback: "rls-prueba" });
      if (!error) mal(`PUEDE escribir el feedback de un entreno de ${otra.first_name}`);
      else bien(`no escribe el feedback de ${otra.first_name}`);
    }

    // Dolor: su reporte sí (y se borra), el de otro no.
    const hoy = todayMadrid();
    const { data: rep, error: e4 } = await suelto
      .from("injury_reports")
      .insert({ athlete_id: propia.id, tipo: "manana_siguiente", como_siempre: true, fecha: hoy, nota: "rls-prueba (borrar)" })
      .select("id");
    if (e4 || !(rep ?? []).length) mal(`no puede escribir su «¿esta mañana, como siempre?»: ${e4?.message ?? "0 filas"}`);
    else {
      bien("escribe su reporte de dolor (injury_reports)");
      await admSuelto.from("injury_reports").delete().in("id", rep!.map((r: { id: string }) => r.id));
    }
    if (otra) {
      const { data: rep2, error: e5 } = await suelto
        .from("injury_reports")
        .insert({ athlete_id: otra.id, tipo: "sesion", dolor: 3, fecha: hoy, nota: "rls-prueba (borrar)" })
        .select("id");
      if (!e5 && (rep2 ?? []).length) {
        mal(`PUEDE escribir el dolor de ${otra.first_name} (se borra)`);
        await admSuelto.from("injury_reports").delete().in("id", rep2!.map((r: { id: string }) => r.id));
      } else bien(`no escribe el dolor de ${otra.first_name}`);
    }
    const { data: reps } = await suelto.from("injury_reports").select("athlete_id");
    if ((reps ?? []).some((r: { athlete_id: string }) => r.athlete_id !== propia.id)) mal("lee reportes de dolor de otro atleta");
    else bien("injury_reports: solo los suyos");

    // Mensajes: los suyos; escribe al entrenador (y se borra); no en el hilo de otro.
    const { data: msgs } = await sb.from("coach_athlete_messages").select("athlete_id");
    if ((msgs ?? []).some((m) => m.athlete_id !== propia.id)) mal("lee mensajes de otro atleta");
    else bien(`coach_athlete_messages: ${(msgs ?? []).length}, todos suyos`);
    const { data: msgId, error: e6 } = await sb.rpc("athlete_post_message", { p_athlete_id: propia.id, p_body: "rls-prueba (se borra)" });
    if (e6 || !msgId) mal(`no puede escribir a su entrenador: ${e6?.message ?? "sin id"}`);
    else {
      bien("escribe a su entrenador (athlete_post_message)");
      await adm.from("coach_athlete_messages").delete().eq("id", String(msgId));
    }
    if (otra) {
      const { data: m2, error: e7 } = await sb.rpc("athlete_post_message", { p_athlete_id: otra.id, p_body: "rls-prueba (se borra)" });
      if (!e7) {
        mal(`PUEDE escribir en el hilo de ${otra.first_name} (se borra)`);
        if (m2) await adm.from("coach_athlete_messages").delete().eq("id", String(m2));
      } else bien(`no escribe en el hilo de ${otra.first_name}`);
    }

    // Nada del entrenador real.
    const [{ data: aReal }, { data: gReal }, { data: pReal }] = await Promise.all([
      sb.from("athletes").select("id").eq("id", ATLETA_REAL),
      sb.from("athlete_groups").select("id").eq("id", GRUPO_REAL),
      sb.from("profiles").select("id").eq("id", COACH_REAL),
    ]);
    const entrenoReal = (await asignacionesDe(adm, ATLETA_REAL))[0];
    const { data: wReal } = entrenoReal ? await sb.from("workout_assignments").select("id").eq("id", entrenoReal) : { data: [] };
    if ((aReal ?? []).length + (gReal ?? []).length + (pReal ?? []).length + (wReal ?? []).length > 0) mal("ve algo del entrenador real (atleta, grupo, perfil o un entreno)");
    else bien(`no ve el atleta, el grupo, el perfil ni ${entrenoReal ? "un entreno" : "(sin entrenos que probar)"} del entrenador real`);
  }
  return ok;
}

// ─── Limpieza ───────────────────────────────────────────────────────────────

async function contar(adm: Sb, tabla: string, col: string, valor: string | string[]): Promise<number> {
  const q = (adm.from(tabla as "athletes") as unknown as ReturnType<Sb["from"]>).select("*", { count: "exact", head: true });
  const { count, error } = Array.isArray(valor) ? (valor.length === 0 ? { count: 0, error: null } : await q.in(col, valor)) : await q.eq(col, valor);
  if (error) throw new Error(`contar ${tabla}: ${error.message}`);
  return count ?? 0;
}

/**
 * Los usuarios de los atletas de prueba. Solo si son `.test`, llevan la marca
 * y su ficha (si la tienen) es `is_test` de la cuenta de prueba (`coachUid`).
 */
async function limpiarAtletas(adm: Sb, escribir: boolean, coachUid: string | null): Promise<void> {
  for (const a of ATLETAS_CON_USUARIO) {
    const u = await buscarUsuario(adm, a.email);
    if (!u) {
      console.log(`   usuario de ${a.nombre} (${a.email}): no existe`);
      continue;
    }
    const { data: fichas, error } = await adm.from("athletes").select("id, is_test, coach_id").eq("user_id", u.id);
    if (error) throw new Error(`leer la ficha de ${a.email}: ${error.message}`);
    const ajena = (fichas ?? []).some((f) => !f.is_test || (coachUid !== null && f.coach_id !== coachUid));
    if (!a.email.endsWith(".test") || u.app_metadata[MARCA_ATLETA] !== true || ajena || (await rolDe(adm, u.id))) {
      throw new Error(`No se borra ${a.email}: solo un usuario .test con la marca ${MARCA_ATLETA} y ficha de prueba.`);
    }
    console.log(`   usuario de ${a.nombre}: ${u.id}${escribir ? " — borrado" : ""}`);
    if (!escribir) continue;
    // Lo que firmó como autor (FK sin cascada a auth.users): si no, Auth no deja borrarlo.
    const { error: gErr } = await adm.from("athlete_goal_events").delete().eq("created_by", u.id);
    if (gErr) throw new Error(`borrar las carreras que creó ${a.nombre}: ${gErr.message}`);
    const { error: hErr } = await adm.from("athlete_field_history").delete().eq("updated_by", u.id);
    if (hErr) throw new Error(`borrar el historial que firmó ${a.nombre}: ${hErr.message}`);
    const { error: dErr } = await adm.auth.admin.deleteUser(u.id);
    if (dErr) throw new Error(`borrar el usuario de ${a.nombre}: ${dErr.message}`);
  }
}

async function limpiar(adm: Sb, escribir: boolean): Promise<void> {
  const u = await buscarUsuario(adm, EMAIL);
  console.log(`\n${escribir ? "LIMPIANDO" : "Lo que borraría --clean"}:`);
  if (!u) {
    await limpiarAtletas(adm, escribir, null);
    console.log(`   no existe ${EMAIL}: nada que borrar.`);
    return;
  }
  const rol = await rolDe(adm, u.id);
  if (!EMAIL.endsWith(".test") || u.id === COACH_REAL || (rol !== ROL && rol !== null)) {
    throw new Error(`No se borra ${EMAIL}: solo una cuenta .test con rol '${ROL}' (tiene «${rol}»).`);
  }
  const { data: ats } = await adm.from("athletes").select("id, first_name, last_name, is_test").eq("coach_id", u.id);
  const { data: grs } = await adm.from("athlete_groups").select("id, name").eq("coach_id", u.id);
  const atletaIds = (ats ?? []).map((a) => a.id);
  const grupoIds = (grs ?? []).map((g) => g.id);
  console.log(`   usuario ${u.id} (rol ${rol ?? "sin perfil"})`);
  console.log(`   atletas: ${atletaIds.length}${(ats ?? []).some((a) => !a.is_test) ? " (alguno SIN is_test: creado a mano en la cuenta de prueba; se borra igual)" : ""}`);
  console.log(`   grupos: ${grupoIds.length} · planes de grupo: ${await contar(adm, "periodizations", "group_id", grupoIds)} · planes de atleta: ${await contar(adm, "periodizations", "athlete_id", atletaIds)}`);
  console.log(`   actividades de TP: ${await contar(adm, "trainingpeaks_activities", "athlete_id", atletaIds)} · importaciones: ${await contar(adm, "tp_importaciones", "coach_id", u.id)} · carreras: ${await contar(adm, "carreras", "coach_id", u.id)}`);
  await limpiarAtletas(adm, false, u.id);
  if (!escribir) return;

  // Hijos primero donde la FK no cascada sola; el resto se va con el atleta, el grupo o el usuario.
  const pasos: Array<[string, () => PromiseLike<{ error: { message: string } | null }>]> = [
    ["carreras de atleta/grupo", () => adm.from("athlete_goal_events").delete().or(`athlete_id.in.(${atletaIds.join(",") || "00000000-0000-0000-0000-000000000000"}),group_id.in.(${grupoIds.join(",") || "00000000-0000-0000-0000-000000000000"})`)],
    ["planes de grupo", () => (grupoIds.length ? adm.from("periodizations").delete().in("group_id", grupoIds) : Promise.resolve({ error: null }))],
    ["planes de atleta", () => (atletaIds.length ? adm.from("periodizations").delete().in("athlete_id", atletaIds) : Promise.resolve({ error: null }))],
    ["atletas", () => adm.from("athletes").delete().eq("coach_id", u.id)],
  ];
  for (const [que, f] of pasos) {
    const { error } = await f();
    if (error) throw new Error(`borrar ${que}: ${error.message}`);
  }
  // Los usuarios de los atletas, ya sin ficha.
  await limpiarAtletas(adm, true, u.id);
  const { error } = await adm.auth.admin.deleteUser(u.id);
  if (error) throw new Error(`borrar el usuario: ${error.message}`);
  const quedan =
    (await contar(adm, "athletes", "coach_id", u.id)) +
    (await contar(adm, "athlete_groups", "coach_id", u.id)) +
    (await contar(adm, "profiles", "id", u.id)) +
    (await contar(adm, "tp_importaciones", "coach_id", u.id));
  console.log(quedan === 0 ? "   borrado todo: ni usuario, ni perfil, ni atletas, ni grupos, ni importaciones." : `   ✗ quedan ${quedan} filas de la cuenta de prueba`);
  console.log(`   (las variables ${ENV_EMAIL}/${ENV_PASSWORD} de .env.local y tests/.auth/coach-prueba.json quedan obsoletas: bórralas a mano si no vas a rehacerla)`);
  console.log(`   (igual las de los atletas, ${ATLETAS_CON_USUARIO.map((a) => a.envPassword).join(", ")}, aquí y en la app del atleta, y su tests/.auth/atleta-prueba.json)`);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  if (!esFechaReal(HOY)) throw new Error(`--hoy=${HOY} no es una fecha válida`);
  if (!EMAIL.endsWith(".test")) throw new Error(`El correo de la cuenta de prueba tiene que ser de un dominio .test (es «${EMAIL}»).`);
  const adm = clienteAdmin();
  const modo = CHECK ? "COMPROBAR LA RLS" : APPLY && CLEAN ? "REHACER (--clean --apply)" : APPLY ? "APLICAR (--apply)" : CLEAN ? "LIMPIAR (--clean)" : "ENSAYO EN SECO";
  console.log(`crear-entrenador-de-prueba · ${modo} · ${EMAIL} · hoy ${HOY}`);

  if (CHECK) {
    const password = process.env[ENV_PASSWORD];
    if (!password) throw new Error(`Falta ${ENV_PASSWORD} en .env.local (créala con --apply).`);
    const { sb, uid } = await clienteDeLaCuenta(EMAIL, password);
    console.log("\nRLS, como la cuenta de prueba:");
    const ok = await comprobarRls(sb, adm, uid);
    console.log("\nRLS, como los atletas de prueba:");
    const okAtletas = await comprobarRlsAtletas(adm, uid, atletasDelEntorno());
    if (!ok || !okAtletas) process.exitCode = 1;
    return;
  }

  if (CLEAN) await limpiar(adm, APPLY || CLEAN);
  if (CLEAN && !APPLY) return;

  if (!APPLY) {
    const u = await buscarUsuario(adm, EMAIL);
    console.log(`\nUsuario: ${u ? `YA EXISTE (${u.id}, rol ${(await rolDe(adm, u.id)) ?? "sin perfil"}): se reutiliza` : "se crearía, con contraseña aleatoria guardada solo en .env.local"}`);
    console.log(`Rol: '${ROL}' (necesita la migración ${MIGRACION})`);
    console.log(`Grupo: «${NOMBRE_GRUPO}» con ${ATLETAS_DE_LA_CUENTA.map((a) => `${a.first_name} ${a.apellido}${SUFIJO}`).join(", ")}`);
    const cat = await leerCatalogos(adm);
    const planes = ATLETAS_DE_LA_CUENTA.map((a) => planDeAtleta(a, u?.id ?? "00000000-0000-4000-8000-000000000000", cat, HOY));
    await comprobarRestricciones(adm, planes);
    for (const p of planes) {
      const l = p.lesion;
      console.log(
        `   - ${p.demo.first_name}: ${p.demo.casuistica}` +
          (l ? ` · lesión «${l.title}» desde ${l.started_on}: ${l.etapas.map((e, i) => `${i + 1 === l.actual ? "▶" : ""}${e.etapa}`).join(" → ")}` : "") +
          (p.errores.length ? ` · ✗ ${p.errores.join("; ")}` : " · validación OK"),
      );
    }
    const inicio = inicioDelPlan(HOY);
    console.log(`Plan: Base 6 sem (mini semana de ${MINI_SEMANA_BASE().length} sesiones) + Construcción 4 sem, desde ${inicio}; huecos en las 2 primeras semanas (${HUECOS_DE_LA_SEMANA.length}/semana) y «Aplicar»`);
    console.log(`Actividades con serie de Ana (intervals.icu, inventadas): ${Object.values(IDS_CON_SERIE).join(", ")}`);
    console.log(`Libres «de TP» con distancia: semanas del ${shiftIso(lunesDe(HOY), -14)}, ${shiftIso(lunesDe(HOY), -7)} y ${lunesDe(HOY)}; lo anterior a hoy, hecho con su actividad de TP`);
    for (const a of ATLETAS_CON_USUARIO) {
      const ua = await buscarUsuario(adm, a.email);
      console.log(`Usuario de ${a.nombre}: ${a.email} ${ua ? `YA EXISTE (${ua.id}): se reutiliza` : "se crearía ya confirmado"} · credenciales en ${a.envEmail} / ${a.envPassword}`);
    }
    console.log(`   (en .env.local y en ${ENV_LOCAL_ATLETA})`);
    if (u) {
      const ids: string[] = [];
      for (const a of ATLETAS_CON_USUARIO) {
        const f = await fichaDe(adm, u.id, a.nombre);
        if (f) ids.push(f.id);
      }
      await asegurarConsentimientosDePrueba(adm, u.id, ids, false).catch((e: unknown) =>
        console.log(`   ✗ consentimientos: ${e instanceof Error ? e.message : e}`),
      );
    } else {
      console.log("Consentimientos de Nexo (términos y salud, con la marca de prueba): se darían a Carla y Ana");
    }
    console.log("\nENSAYO: no se ha escrito nada. Para crear: npm run entrenador:prueba -- --apply");
    return;
  }

  console.log("\nAPLICANDO…");
  const u = await asegurarUsuario(adm);
  console.log(`   usuario ${u.creado ? "creado" : "reutilizado"}: ${u.id} (credenciales en .env.local: ${ENV_EMAIL} / ${ENV_PASSWORD})`);
  const { sb, uid } = await clienteDeLaCuenta(EMAIL, u.password);
  await sembrar(sb, uid, HOY);
  await sembrarActividadesConSerie(sb, uid, HOY);
  await sembrarPicosDeTp(sb, uid, HOY);
  console.log("\nAtletas con usuario (app del atleta):");
  const atletas = await asegurarAtletasConUsuario(adm, sb, uid);
  await asegurarConsentimientosDePrueba(adm, uid, atletas.map((h) => h.athleteId), true);
  console.log("\nRLS, como la cuenta de prueba:");
  const ok = await comprobarRls(sb, adm, uid);
  console.log("\nRLS, como los atletas de prueba:");
  const okAtletas = await comprobarRlsAtletas(adm, uid, atletas);
  if (!ok || !okAtletas) process.exitCode = 1;
  console.log("\nHecho. Graba su sesión (con el servidor en marcha): npx playwright test --project=setup");
  console.log("Y la del atleta de prueba, en la app del atleta: npx playwright test --project=setup (tests/.auth/atleta-prueba.json)");
}

main().catch((e) => {
  console.error("\nFATAL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
