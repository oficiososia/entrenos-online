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
 *          volúmenes y el resumen de la semana tienen «hecho».
 *   3. Comprueba la RLS COMO ESE USUARIO: solo ve lo suyo, no ve el grupo ni el
 *      atleta del entrenador real, no puede escribir la biblioteca compartida
 *      ni cambiarse el rol.
 *
 * Modos:
 *   (por defecto)    ENSAYO EN SECO: dice qué haría. No escribe nada.
 *   --apply          crea. Idempotente: el usuario no se duplica (si ya existe y
 *                    `.env.local` no tiene su contraseña, se le pone una nueva);
 *                    si su «Grupo de prueba» ya existe, los datos no se tocan.
 *   --clean          borra TODO lo de la cuenta de prueba y el usuario de Auth
 *                    (solo si el correo es `.test` y su rol es 'prueba').
 *   --clean --apply  lo rehace desde cero.
 *   --check          solo la comprobación de RLS (con el usuario ya creado).
 *   --hoy=AAAA-MM-DD ancla las fechas.  --email=<x@y.test> otro correo.
 *
 *   npm run entrenador:prueba                     # ensayo
 *   npm run entrenador:prueba -- --apply          # crear
 *   npm run entrenador:prueba -- --check          # solo la RLS
 *   npm run entrenador:prueba -- --clean          # borrarlo todo
 *
 * Después, con el servidor en marcha, se graba su sesión en
 * `tests/.auth/coach-prueba.json` (el arnés lee de .env.local SOLO sus dos variables):
 *   npx playwright test --project=setup
 */

import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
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

/** Escribe (o reemplaza) las dos variables en `.env.local`. Nunca las imprime. */
function guardarCredenciales(email: string, password: string): void {
  const texto = existsSync(ENV_LOCAL) ? readFileSync(ENV_LOCAL, "utf8") : "";
  const eol = texto.includes("\r\n") ? "\r\n" : "\n";
  const COMENTARIO = "# Cuenta de ENTRENADOR DE PRUEBA (rol 'prueba'): la escribe scripts/crear-entrenador-de-prueba.ts";
  const lineas = texto
    .split(/\r?\n/)
    .filter((l) => !l.startsWith(`${ENV_EMAIL}=`) && !l.startsWith(`${ENV_PASSWORD}=`) && l !== COMENTARIO);
  while (lineas.length > 0 && lineas[lineas.length - 1] === "") lineas.pop();
  // base64url + «aZ9!»: sin comillas ni $ que dotenv interprete.
  lineas.push("", COMENTARIO, `${ENV_EMAIL}=${email}`, `${ENV_PASSWORD}=${password}`, "");
  writeFileSync(ENV_LOCAL, lineas.join(eol), "utf8");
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

// ─── Limpieza ───────────────────────────────────────────────────────────────

async function contar(adm: Sb, tabla: string, col: string, valor: string | string[]): Promise<number> {
  const q = (adm.from(tabla as "athletes") as unknown as ReturnType<Sb["from"]>).select("*", { count: "exact", head: true });
  const { count, error } = Array.isArray(valor) ? (valor.length === 0 ? { count: 0, error: null } : await q.in(col, valor)) : await q.eq(col, valor);
  if (error) throw new Error(`contar ${tabla}: ${error.message}`);
  return count ?? 0;
}

async function limpiar(adm: Sb, escribir: boolean): Promise<void> {
  const u = await buscarUsuario(adm, EMAIL);
  console.log(`\n${escribir ? "LIMPIANDO" : "Lo que borraría --clean"}:`);
  if (!u) {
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
  const { error } = await adm.auth.admin.deleteUser(u.id);
  if (error) throw new Error(`borrar el usuario: ${error.message}`);
  const quedan =
    (await contar(adm, "athletes", "coach_id", u.id)) +
    (await contar(adm, "athlete_groups", "coach_id", u.id)) +
    (await contar(adm, "profiles", "id", u.id)) +
    (await contar(adm, "tp_importaciones", "coach_id", u.id));
  console.log(quedan === 0 ? "   borrado todo: ni usuario, ni perfil, ni atletas, ni grupos, ni importaciones." : `   ✗ quedan ${quedan} filas de la cuenta de prueba`);
  console.log(`   (las variables ${ENV_EMAIL}/${ENV_PASSWORD} de .env.local y tests/.auth/coach-prueba.json quedan obsoletas: bórralas a mano si no vas a rehacerla)`);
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
    if (!ok) process.exitCode = 1;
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
    console.log(`Libres «de TP» con distancia: semanas del ${shiftIso(lunesDe(HOY), -14)}, ${shiftIso(lunesDe(HOY), -7)} y ${lunesDe(HOY)}; lo anterior a hoy, hecho con su actividad de TP`);
    console.log("\nENSAYO: no se ha escrito nada. Para crear: npm run entrenador:prueba -- --apply");
    return;
  }

  console.log("\nAPLICANDO…");
  const u = await asegurarUsuario(adm);
  console.log(`   usuario ${u.creado ? "creado" : "reutilizado"}: ${u.id} (credenciales en .env.local: ${ENV_EMAIL} / ${ENV_PASSWORD})`);
  const { sb, uid } = await clienteDeLaCuenta(EMAIL, u.password);
  await sembrar(sb, uid, HOY);
  console.log("\nRLS, como la cuenta de prueba:");
  const ok = await comprobarRls(sb, adm, uid);
  if (!ok) process.exitCode = 1;
  console.log("\nHecho. Graba su sesión (con el servidor en marcha): npx playwright test --project=setup");
}

main().catch((e) => {
  console.error("\nFATAL:", e instanceof Error ? e.message : e);
  process.exit(1);
});
