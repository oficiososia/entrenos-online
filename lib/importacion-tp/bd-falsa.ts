/**
 * UNA BASE DE DATOS FALSA, EN MEMORIA — SOLO PARA LOS TESTS de
 * `lib/importacion-tp/` y `lib/athletes/alta.ts`.
 *
 * Imita lo mínimo de PostgREST que usan el alta del atleta, las escrituras de
 * grupos y el aplicar/deshacer/guardar de la importación: `select` (con `eq`,
 * `in`, `is`, `gte`, `order`, `range`, `limit`, `single`, `maybeSingle` y el
 * recuento `{ count: "exact", head: true }`), `insert`, `update`, `delete` y
 * `upsert` (con `.select()` para devolver filas), un id automático donde la
 * tabla lo genera, borrado en cascada, restricciones únicas (un `insert` de
 * varias filas es ATÓMICO, como en Postgres: si una choca no entra ninguna) y
 * fallos inyectables por tabla y operación. No es un simulador de SQL: cada
 * test dice qué tablas existen y qué contienen.
 *
 * Ningún código de la app lo importa (lo vigila `git grep`): solo
 * `*.test.ts`.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";

export type Fila = Record<string, unknown>;
type Operacion = "select" | "insert" | "update" | "delete" | "upsert";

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
  private fallos: Fallo[] = [];
  private contador = 0;

  private readonly idAutomatico = new Set(["athletes", "athlete_groups", "tp_importaciones", "trainingpeaks_activities"]);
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
  };
  /** Padre → [tabla hija, columna]: lo que la FK `on delete cascade` borra. */
  private readonly cascadas: Record<string, Array<[string, string]>> = {
    athletes: [
      ["athlete_discipline_levels", "athlete_id"],
      ["athlete_group_members", "athlete_id"],
      ["trainingpeaks_activities", "athlete_id"],
    ],
    athlete_groups: [["athlete_group_members", "group_id"]],
    tp_importaciones: [["trainingpeaks_activities", "importacion_id"]],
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
    let orden: { col: string; asc: boolean } | null = null;
    let onConflict: string[] = [];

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
          case "gte":
            return comparar(x, v) >= 0;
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
        if (orden) {
          const { col, asc } = orden;
          resultado.sort((a, c) => (String(a[col]) < String(c[col]) ? -1 : 1) * (asc ? 1 : -1));
        }
        if (desdeHasta) resultado = resultado.slice(desdeHasta[0], desdeHasta[1] + 1);
        if (limite != null) resultado = resultado.slice(0, limite);
      } else if (q.op === "insert" || q.op === "upsert") {
        const nuevas = (Array.isArray(q.valor) ? q.valor : [q.valor]) as Fila[];
        // Atómico: las filas se aceptan en una lista aparte y solo entran si TODAS caben.
        const aceptadas: Fila[] = [];
        for (const n of nuevas) {
          const base: Fila = { ...(this.porDefecto[tabla]?.(n) ?? {}), ...n };
          if (this.idAutomatico.has(tabla) && base.id == null) base.id = this.idNuevo(tabla);
          if (q.op === "upsert") {
            const i = filas.findIndex((f) => onConflict.every((c) => f[c] === base[c]));
            if (i >= 0) {
              filas[i] = { ...filas[i], ...base };
              resultado.push({ ...filas[i] });
              continue;
            }
          }
          const choque = this.choqueUnico(tabla, base, [...filas, ...aceptadas]);
          if (choque) return { data: null, error: choque };
          aceptadas.push(base);
          resultado.push({ ...base });
        }
        filas.push(...aceptadas);
      } else if (q.op === "update") {
        for (const f of filas.filter(coincide)) {
          Object.assign(f, q.valor as Fila);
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
      upsert: (v: unknown, o?: { onConflict?: string }) => (
        (q.op = "upsert"), (q.valor = v), (onConflict = (o?.onConflict ?? "id").split(",").map((s) => s.trim())), b
      ),
      eq: filtro("eq"),
      neq: filtro("neq"),
      in: filtro("in"),
      is: filtro("is"),
      gte: filtro("gte"),
      lte: filtro("lte"),
      order: (col: string, o?: { ascending?: boolean }) => ((orden = { col, asc: o?.ascending !== false }), b),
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

  private cascada(tabla: string, borrada: Fila): void {
    for (const [hija, col] of this.cascadas[tabla] ?? []) {
      this.tablas[hija] = (this.tablas[hija] ?? []).filter((f) => f[col] !== borrada.id);
    }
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
    if (tabla === "athlete_groups") {
      const n = String(nueva.name ?? "").trim().toLowerCase();
      if (existentes.some((f) => f.coach_id === nueva.coach_id && String(f.name).trim().toLowerCase() === n)) {
        return { code: "23505", message: 'duplicate key value violates unique constraint "athlete_groups_nombre_unico"' };
      }
    }
    return null;
  }
}
