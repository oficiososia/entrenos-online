/**
 * UNA BASE DE DATOS FALSA, EN MEMORIA — SOLO PARA LOS TESTS de
 * `lib/importacion-tp/`, `lib/corpus/`, `lib/athletes/alta.ts`, la curva de
 * potencia (`lib/carga/coach-queries.test.ts`) y la traída de intervals.icu
 * (`lib/intervals/traer-actividades.test.ts`).
 *
 * Imita lo mínimo de PostgREST que usan el alta del atleta, las escrituras de
 * grupos, el aplicar/deshacer/guardar de la importación y el corpus: `select`
 * (con `eq`, `neq`, `in`, `is`, `not(col, "is", v)`, `gt`, `gte`, `lt`, `lte`, `order`, `range`,
 * `limit`, `single`, `maybeSingle` y el recuento `{ count: "exact", head: true }`),
 * `insert`, `update`, `delete` y `upsert` (también con `ignoreDuplicates`, que
 * es `on conflict do nothing`; con `.select()` para devolver filas), un id
 * automático donde la tabla lo genera, borrado en cascada (en cadena, y el
 * trigger de olvido del corpus), restricciones únicas (un `insert` de varias
 * filas es ATÓMICO, como en Postgres: si una choca no entra ninguna) y fallos
 * inyectables por tabla y operación. No es un simulador de SQL: cada test dice
 * qué tablas existen y qué contienen.
 *
 * Del corpus (migración 20261015090000) imita además lo que el código tiene que
 * RESPETAR y que un descuido rompería en producción: las CHECK de
 * `corpus_sesiones` y `corpus_temporadas` (23514) y los permisos de tabla
 * (y de `trainingpeaks_mmp`, migración 20261015150000: una MMP por sesión, en
 * cascada con su sesión y con su sello, y sin UPDATE)
 * (42501: sin UPDATE en perfiles, identidad y sesiones; en temporadas, solo de
 * las columnas concedidas, y un `upsert` que actualice pediría UPDATE de
 * `perfil_id`). La RLS no: el aislamiento por entrenador lo prueba
 * `lib/corpus/migracion-corpus.test.ts` sobre Postgres de verdad.
 *
 * Ningún código de la app lo importa (lo vigila `git grep`): solo
 * `*.test.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

export type Fila = Record<string, unknown>;
type Operacion = "select" | "insert" | "update" | "delete" | "upsert";
type ErrorFalso = { code: string; message: string };

export interface Consulta {
  tabla: string;
  op: Operacion;
  valor?: unknown;
  filtros: Array<[string, string, unknown]>;
}

interface Fallo {
  tabla: string;
  op: Operacion;
  error: { code?: string; message: string };
  veces: number;
  /** Cuántas operaciones deja pasar antes de empezar a fallar. */
  despues: number;
}

const AHORA = "2026-10-14T10:00:00.000Z";

const ES_FECHA = /^\d{4}-\d{2}-\d{2}/;
const CON_ZONA = /(Z|[+-]\d{2}(:?\d{2})?)$/;

/**
 * Compara como Postgres: dos fechas/instantes por su instante (una hora sin zona
 * se lee como UTC), el resto por su texto. Sin esto `2026-03-01T00:00:00+00:00`
 * saldría MENOR que `2026-03-01T00:00:00Z` por ser `+` < `Z`.
 */
function comparar(a: unknown, b: unknown): number {
  const sa = String(a);
  const sb = String(b);
  if (ES_FECHA.test(sa) && ES_FECHA.test(sb)) {
    const t = (s: string) => Date.parse(s.length > 10 && !CON_ZONA.test(s) ? `${s}Z` : s.length === 10 ? `${s}T00:00:00Z` : s);
    const ta = t(sa);
    const tb = t(sb);
    if (Number.isFinite(ta) && Number.isFinite(tb)) return ta === tb ? 0 : ta < tb ? -1 : 1;
  }
  return sa === sb ? 0 : sa < sb ? -1 : 1;
}

export class BdFalsa {
  tablas: Record<string, Fila[]> = {};
  consultas: Consulta[] = [];
  /** Tablas que «no existen» (una avería simulada, no un estado normal): toda operación da PGRST205. */
  ausentes = new Set<string>();
  /** Simula `athletes_email_unico` (migración 20261014130000 aplicada). */
  emailUnico = true;
  /** El `now()` con que entran las filas del corpus (los tests lo adelantan para simular «después»). */
  ahora = AHORA;
  private fallos: Fallo[] = [];
  private contador = 0;

  private readonly idAutomatico = new Set([
    "athletes",
    "athlete_groups",
    "tp_importaciones",
    "trainingpeaks_activities",
    "corpus_perfiles",
    "corpus_sesiones",
    "corpus_temporadas",
    "carreras",
    "athlete_goal_events",
  ]);
  private readonly porDefecto: Record<string, (fila: Fila) => Fila> = {
    athletes: () => ({ user_id: null, photo_path: null, coach_notes: null }),
    athlete_groups: () => ({ created_at: AHORA, updated_at: AHORA }),
    tp_importaciones: () => ({
      deshecha_at: null,
      atletas_creados: [],
      grupos_creados: [],
      pertenencias_antes: [],
      resumen: {},
    }),
    // `start_date_local` es una columna GENERADA de la base: la medianoche UTC de `workout_day`.
    trainingpeaks_activities: (n) => ({
      tss: null,
      if_factor: null,
      created_at: AHORA,
      start_date_local: `${String(n.workout_day)}T00:00:00+00:00`,
    }),
    trainingpeaks_mmp: () => ({ created_at: this.ahora }),
    corpus_perfiles: () => ({ created_at: this.ahora }),
    corpus_identidad: () => ({ created_at: this.ahora }),
    corpus_sesiones: () => ({
      titulo: "",
      descripcion: "",
      duracion_planificada_h: null,
      distancia_planificada_m: null,
      created_at: this.ahora,
    }),
    corpus_temporadas: () => ({
      perfil_entonces: {},
      resumen: null,
      estado: "pendiente",
      modelo: null,
      coste_usd: null,
      error_mensaje: null,
      generado_at: null,
      veredicto: "pendiente",
      veredicto_texto: null,
      veredicto_at: null,
      created_at: this.ahora,
    }),
  };
  /** Padre → [tabla hija, columna]: lo que la FK `on delete cascade` borra (en cadena). */
  private readonly cascadas: Record<string, Array<[string, string]>> = {
    athletes: [
      ["athlete_discipline_levels", "athlete_id"],
      ["athlete_group_members", "athlete_id"],
      ["trainingpeaks_activities", "athlete_id"],
      ["corpus_identidad", "athlete_id"],
    ],
    athlete_groups: [["athlete_group_members", "group_id"]],
    tp_importaciones: [
      ["trainingpeaks_activities", "importacion_id"],
      ["trainingpeaks_mmp", "importacion_id"],
      ["corpus_sesiones", "importacion_id"],
    ],
    trainingpeaks_activities: [["trainingpeaks_mmp", "actividad_id"]],
    // La carrera se lleva a quien iba (`athlete_goal_events.carrera_id`, on delete cascade).
    carreras: [["athlete_goal_events", "carrera_id"]],
    corpus_perfiles: [
      ["corpus_identidad", "perfil_id"],
      ["corpus_sesiones", "perfil_id"],
      ["corpus_temporadas", "perfil_id"],
    ],
  };
  /** Lo que UPDATE puede tocar en las tablas del corpus (sus `grant`); un conjunto vacío = sin UPDATE. */
  private readonly updateConcedido: Record<string, ReadonlySet<string>> = {
    // Solo completar: la NP (`grant update (np_watts)`, 20261021100000), y el
    // ritmo y la MMP ampliada (`grant update (ritmo, mmp)`, 20261021110000).
    trainingpeaks_mmp: new Set(["np_watts", "ritmo", "mmp"]),
    corpus_perfiles: new Set(),
    corpus_identidad: new Set(),
    corpus_sesiones: new Set(),
    corpus_temporadas: new Set([
      "perfil_entonces",
      "resumen",
      "estado",
      "modelo",
      "coste_usd",
      "error_mensaje",
      "generado_at",
      "veredicto",
      "veredicto_texto",
      "veredicto_at",
    ]),
  };

  constructor(tablas: Record<string, Fila[]> = {}) {
    for (const [t, filas] of Object.entries(tablas)) this.tablas[t] = filas.map((f) => ({ ...f }));
  }

  filas(tabla: string): Fila[] {
    return this.tablas[tabla] ?? [];
  }

  /**
   * Hace fallar `op` sobre `tabla`: siempre, o `veces` veces, empezando tras
   * dejar pasar `despues` operaciones (para fallar «en la tercera»).
   */
  fallar(
    tabla: string,
    op: Operacion,
    error: { code?: string; message: string },
    opciones: { veces?: number; despues?: number } = {},
  ): void {
    this.fallos.push({ tabla, op, error, veces: opciones.veces ?? Infinity, despues: opciones.despues ?? 0 });
  }

  /** Las consultas hechas de un tipo sobre una tabla. */
  hechas(op: Operacion, tabla: string): Consulta[] {
    return this.consultas.filter((c) => c.op === op && c.tabla === tabla);
  }

  /** El cliente, con la forma que piden las funciones de la app. */
  cliente(): SupabaseClient<Database> {
    return { from: (tabla: string) => this.consulta(tabla) } as unknown as SupabaseClient<Database>;
  }

  /* ------------------------------------------------------------------ */

  private consulta(tabla: string) {
    const q: Consulta = { tabla, op: "select", filtros: [] };
    let conRetorno = false;
    let soloContar = false;
    let contar = false;
    let modo: "single" | "maybe" | null = null;
    let desdeHasta: [number, number] | null = null;
    let limite: number | null = null;
    // Como PostgREST: cada `.order()` AÑADE una clave (la segunda desempata a la primera).
    const orden: Array<{ col: string; asc: boolean }> = [];
    let onConflict: string[] = [];
    let ignorarDuplicados = false;

    const filtro = (op: string) => (col: string, v: unknown) => {
      q.filtros.push([op, col, v]);
      return b;
    };

    const coincide = (f: Fila): boolean =>
      q.filtros.every(([op, col, v]) => {
        const x = f[col];
        switch (op) {
          case "eq":
            return x === v;
          case "neq":
            return x !== v;
          case "in":
            return (v as unknown[]).includes(x);
          case "is":
            return v === null ? x == null : x === v;
          case "not_is":
            return v === null ? x != null : x !== v;
          case "gt":
            return x != null && comparar(x, v) > 0;
          case "gte":
            return comparar(x, v) >= 0;
          case "lt":
            return x != null && comparar(x, v) < 0;
          case "lte":
            return comparar(x, v) <= 0;
          default:
            return true;
        }
      });

    const ejecutar = (): { data: unknown; count?: number; error: { code?: string; message: string } | null } => {
      this.consultas.push(q);

      if (this.ausentes.has(tabla)) {
        return {
          data: null,
          error: { code: "PGRST205", message: `Could not find the table 'public.${tabla}' in the schema cache` },
        };
      }
      const fallo = this.fallos.find((x) => x.tabla === tabla && x.op === q.op && x.veces > 0);
      if (fallo && fallo.despues > 0) fallo.despues--;
      else if (fallo) {
        fallo.veces--;
        return { data: null, error: fallo.error };
      }

      const filas = (this.tablas[tabla] ??= []);
      let resultado: Fila[] = [];

      let total: number | undefined;
      if (q.op === "select") {
        resultado = filas.filter(coincide).map((f) => ({ ...f }));
        if (contar) total = resultado.length;
        if (orden.length > 0) {
          resultado.sort((a, c) => {
            for (const { col, asc } of orden) {
              const x = String(a[col]);
              const y = String(c[col]);
              if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
            }
            return 0;
          });
        }
        if (desdeHasta) resultado = resultado.slice(desdeHasta[0], desdeHasta[1] + 1);
        if (limite != null) resultado = resultado.slice(0, limite);
      } else if (q.op === "insert" || q.op === "upsert") {
        // `on conflict do update` pide UPDATE de lo que escribe; `do nothing`, solo INSERT.
        if (q.op === "upsert" && !ignorarDuplicados && tabla in this.updateConcedido) {
          return { data: null, error: sinPermiso(tabla) };
        }
        const nuevas = (Array.isArray(q.valor) ? q.valor : [q.valor]) as Fila[];
        // Atómico: las filas se aceptan en una lista aparte y solo entran si TODAS caben.
        const aceptadas: Fila[] = [];
        for (const n of nuevas) {
          const base: Fila = { ...(this.porDefecto[tabla]?.(n) ?? {}), ...n };
          if (this.idAutomatico.has(tabla) && base.id == null) base.id = this.idNuevo(tabla);
          if (q.op === "upsert") {
            const enConflicto = (f: Fila) => onConflict.every((c) => f[c] === base[c]);
            // `do nothing`: la que ya está (o la que ya entra en esta misma sentencia) no se toca ni se devuelve.
            if (ignorarDuplicados && (filas.some(enConflicto) || aceptadas.some(enConflicto))) continue;
            const i = filas.findIndex(enConflicto);
            if (i >= 0) {
              filas[i] = { ...filas[i], ...base };
              resultado.push({ ...filas[i] });
              continue;
            }
          }
          const choque = this.choqueUnico(tabla, base, [...filas, ...aceptadas]) ?? this.violaCheck(tabla, base);
          if (choque) return { data: null, error: choque };
          aceptadas.push(base);
          resultado.push({ ...base });
        }
        filas.push(...aceptadas);
      } else if (q.op === "update") {
        const concedido = this.updateConcedido[tabla];
        if (concedido && Object.keys(q.valor as Fila).some((k) => !concedido.has(k))) {
          return { data: null, error: sinPermiso(tabla) };
        }
        // Atómico: se comprueban TODAS antes de cambiar ninguna.
        const cambios = filas.filter(coincide).map((f) => [f, { ...f, ...(q.valor as Fila) }] as const);
        for (const [, nueva] of cambios) {
          const viola = this.violaCheck(tabla, nueva);
          if (viola) return { data: null, error: viola };
        }
        for (const [f, nueva] of cambios) {
          Object.assign(f, nueva);
          resultado.push({ ...f });
        }
      } else if (q.op === "delete") {
        const borradas = filas.filter(coincide);
        this.tablas[tabla] = filas.filter((f) => !borradas.includes(f));
        for (const f of borradas) this.cascada(tabla, f);
        resultado = borradas.map((f) => ({ ...f }));
      }

      const devuelve = q.op === "select" || conRetorno;
      if (!devuelve) return { data: null, error: null };
      if (soloContar) return { data: null, count: total, error: null };
      if (modo === "single") {
        return resultado.length === 1
          ? { data: resultado[0], error: null }
          : { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
      }
      if (modo === "maybe") return { data: resultado[0] ?? null, error: null };
      return { data: resultado, count: total, error: null };
    };

    const b: Record<string, unknown> = {
      select: (_columnas?: string, opciones?: { count?: string; head?: boolean }) => {
        if (q.op !== "select") conRetorno = true;
        if (opciones?.count) contar = true;
        if (opciones?.head) soloContar = true;
        return b;
      },
      insert: (v: unknown) => ((q.op = "insert"), (q.valor = v), b),
      update: (v: unknown) => ((q.op = "update"), (q.valor = v), b),
      delete: () => ((q.op = "delete"), b),
      upsert: (v: unknown, o?: { onConflict?: string; ignoreDuplicates?: boolean }) => (
        (q.op = "upsert"),
        (q.valor = v),
        (onConflict = (o?.onConflict ?? "id").split(",").map((s) => s.trim())),
        (ignorarDuplicados = o?.ignoreDuplicates === true),
        b
      ),
      eq: filtro("eq"),
      neq: filtro("neq"),
      in: filtro("in"),
      is: filtro("is"),
      // Solo `not(col, "is", v)`: lo único que usa la app (`.not("x", "is", null)`).
      not: (col: string, op: string, v: unknown) => {
        if (op !== "is") throw new Error(`BdFalsa: not(…, "${op}") no está imitado`);
        return filtro("not_is")(col, v);
      },
      gt: filtro("gt"),
      gte: filtro("gte"),
      lt: filtro("lt"),
      lte: filtro("lte"),
      order: (col: string, o?: { ascending?: boolean }) => (orden.push({ col, asc: o?.ascending !== false }), b),
      limit: (n: number) => ((limite = n), b),
      range: (d: number, h: number) => ((desdeHasta = [d, h]), b),
      single: () => ((modo = "single"), b),
      maybeSingle: () => ((modo = "maybe"), b),
      then(ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) {
        return Promise.resolve(ejecutar()).then(ok, ko);
      },
    };
    return b;
  }

  /** Un id con la forma real de cada tabla (`tp-<uuid>` en la de TrainingPeaks). */
  private idNuevo(tabla: string): string {
    const n = ++this.contador;
    if (tabla === "trainingpeaks_activities") return `tp-00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    return `${tabla}-${n}`;
  }

  /** Lo que se lleva por delante borrar `borrada`: las FK en cascada, en cadena, y el trigger de olvido. */
  private cascada(tabla: string, borrada: Fila): void {
    for (const [hija, col] of this.cascadas[tabla] ?? []) {
      this.borrarDonde(hija, (f) => f[col] === borrada.id);
    }
    // `corpus_identidad_olvido`: al irse la identidad, se va el perfil (y con él, todo lo suyo).
    if (tabla === "corpus_identidad") this.borrarDonde("corpus_perfiles", (f) => f.id === borrada.perfil_id);
  }

  private borrarDonde(tabla: string, cumple: (f: Fila) => boolean): void {
    const todas = this.tablas[tabla] ?? [];
    const van = todas.filter(cumple);
    if (van.length === 0) return;
    this.tablas[tabla] = todas.filter((f) => !van.includes(f));
    for (const f of van) this.cascada(tabla, f);
  }

  /** Las CHECK del corpus (migración 20261015090000) que el código tiene que respetar. */
  private violaCheck(tabla: string, f: Fila): ErrorFalso | null {
    const viola = (nombre: string): ErrorFalso => ({
      code: "23514",
      message: `new row for relation "${tabla}" violates check constraint "${nombre}"`,
    });
    // `[^[:space:]]` de Postgres: algo que no sea espacio, \t, \n, \v, \f ni \r.
    const conAlgo = (v: unknown) => /[^ \t\n\v\f\r]/.test(String(v ?? ""));
    if (tabla === "corpus_sesiones") {
      if (!String(f.huella ?? "").startsWith(`${String(f.perfil_id)}|`)) return viola("corpus_sesiones_huella_del_perfil");
      const dur = f.duracion_planificada_h as number | null;
      const dist = f.distancia_planificada_m as number | null;
      if (dur != null && !(dur > 0)) return viola("corpus_sesiones_duracion_positiva");
      if (dist != null && !(dist > 0)) return viola("corpus_sesiones_distancia_positiva");
      if (dur == null && dist == null && !conAlgo(f.descripcion)) return viola("corpus_sesiones_es_planificada");
    }
    if (tabla === "corpus_temporadas") {
      const esObjeto = (v: unknown) => v !== null && typeof v === "object" && !Array.isArray(v);
      const dias = (Date.parse(`${String(f.hasta)}T00:00:00Z`) - Date.parse(`${String(f.desde)}T00:00:00Z`)) / 86_400_000;
      if (!(dias >= 0 && dias <= 365)) return viola("corpus_temporadas_rango");
      if (!esObjeto(f.perfil_entonces)) return viola("corpus_temporadas_perfil_es_objeto");
      if (f.resumen != null && !esObjeto(f.resumen)) return viola("corpus_temporadas_resumen_es_objeto");
      if (!["pendiente", "generado", "error"].includes(String(f.estado))) return viola("corpus_temporadas_estado");
      const resumenLleno = esObjeto(f.resumen) && Object.keys(f.resumen as object).length > 0;
      if (f.estado === "generado" && !(resumenLleno && f.modelo != null && f.generado_at != null)) {
        return viola("corpus_temporadas_generado_completo");
      }
      if (!["pendiente", "confirmado", "corregido"].includes(String(f.veredicto))) return viola("corpus_temporadas_veredicto");
      if (f.veredicto !== "pendiente" && f.estado !== "generado") return viola("corpus_temporadas_veredicto_sobre_resumen");
      if ((f.veredicto === "pendiente") !== (f.veredicto_at == null)) return viola("corpus_temporadas_veredicto_fechado");
      if (f.veredicto === "corregido" && !conAlgo(f.veredicto_texto)) return viola("corpus_temporadas_correccion_con_texto");
    }
    return null;
  }

  private choqueUnico(tabla: string, nueva: Fila, existentes: Fila[]): { code: string; message: string } | null {
    if (tabla === "athletes" && this.emailUnico) {
      const e = typeof nueva.email === "string" ? nueva.email.trim().toLowerCase() : "";
      if (e && existentes.some((f) => typeof f.email === "string" && f.email.trim().toLowerCase() === e)) {
        return { code: "23505", message: 'duplicate key value violates unique constraint "athletes_email_unico"' };
      }
    }
    if (tabla === "trainingpeaks_activities") {
      if (existentes.some((f) => f.athlete_id === nueva.athlete_id && f.huella === nueva.huella)) {
        return {
          code: "23505",
          message: 'duplicate key value violates unique constraint "trainingpeaks_activities_huella_unica"',
        };
      }
    }
    if (tabla === "trainingpeaks_mmp" && existentes.some((f) => f.actividad_id === nueva.actividad_id)) {
      return { code: "23505", message: 'duplicate key value violates unique constraint "trainingpeaks_mmp_pkey"' };
    }
    if (tabla === "corpus_identidad") {
      if (existentes.some((f) => f.perfil_id === nueva.perfil_id)) {
        return { code: "23505", message: 'duplicate key value violates unique constraint "corpus_identidad_pkey"' };
      }
      if (existentes.some((f) => f.athlete_id === nueva.athlete_id)) {
        return { code: "23505", message: 'duplicate key value violates unique constraint "corpus_identidad_un_perfil_por_atleta"' };
      }
    }
    if (tabla === "corpus_sesiones" && existentes.some((f) => f.perfil_id === nueva.perfil_id && f.huella === nueva.huella)) {
      return { code: "23505", message: 'duplicate key value violates unique constraint "corpus_sesiones_huella_unica"' };
    }
    if (tabla === "corpus_temporadas" && existentes.some((f) => f.perfil_id === nueva.perfil_id && f.desde === nueva.desde)) {
      return { code: "23505", message: 'duplicate key value violates unique constraint "corpus_temporadas_una_por_inicio"' };
    }
    if (tabla === "athlete_groups") {
      const n = String(nueva.name ?? "").trim().toLowerCase();
      if (existentes.some((f) => f.coach_id === nueva.coach_id && String(f.name).trim().toLowerCase() === n)) {
        return { code: "23505", message: 'duplicate key value violates unique constraint "athlete_groups_nombre_unico"' };
      }
    }
    return null;
  }
}

function sinPermiso(tabla: string): ErrorFalso {
  return { code: "42501", message: `permission denied for table ${tabla}` };
}
