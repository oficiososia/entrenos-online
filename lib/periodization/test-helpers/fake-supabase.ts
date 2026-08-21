/**
 * fake-supabase.ts — LOS fakes de Supabase de los tests de periodización,
 * extraídos aquí en la cirugía de duplicación 2026-08-21.
 *
 * Antes había ~10 copias del mismo builder fluent pegadas de test en test
 * (foto-fill-*, calendar-drift-ficha, materializacion-automatica…), cada una
 * con SU matiz (tablas ausentes, errores por tabla, upsert con clave lógica,
 * UPDATE…RETURNING) y ninguna atada a las demás: arreglar el fake en un test
 * no arreglaba a sus hermanos. Este módulo es la UNIÓN de capacidades; cada
 * test declara por opciones el subconjunto exacto que su copia tenía.
 *
 * SOLO para tests (`*.test.ts`). Ningún código de producción debe importar de
 * aquí — vitest incluye `lib/**\/*.test.ts` y este fichero no matchea, así que
 * no se ejecuta como suite.
 *
 * ── LA TRAMPA QUE OBLIGA A `withoutMethods` ─────────────────────────────────
 * Varios pasos del motor van envueltos en try/catch y DEGRADAN si el fake no
 * implementa un método (p. ej. el tipado de microciclos de fillFotoGridCore
 * llama a `.update()`: con un fake sin `update` revienta con TypeError, el
 * catch lo traga y el paso se salta). Los tests antiguos dependen de ESA
 * degradación sin saberlo: un fake-unión con todos los métodos "des-degradaría"
 * pasos y cambiaría lo que el test ejercita en silencio. Por eso cada test
 * migrado pasa en `withoutMethods` EXACTAMENTE los métodos que su copia
 * original no tenía — el TypeError se conserva bit a bit.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export type FakeRow = Record<string, unknown>;
export type FakeTables = Record<string, FakeRow[]>;
export type FakeError = { code?: string; message: string };
export type FakeAction = "select" | "update" | "delete" | "write";

/** Métodos del chain fluent que el fake puede servir (la unión de las copias). */
export type FakeChainMethod =
  | "select"
  | "order"
  | "limit"
  | "range"
  | "gte"
  | "eq"
  | "neq"
  | "in"
  | "is"
  | "not"
  | "delete"
  | "update"
  | "insert"
  | "upsert"
  | "maybeSingle"
  | "single";

export interface FakeSupabaseOptions {
  /**
   * Tablas que responden "todavía no existe" (42P01, pre-deploy) — el matiz de
   * foto-fill-ficha-warnings/calendar-drift-ficha.
   */
  missingTables?: ReadonlySet<string>;
  /**
   * Error ARBITRARIO por tabla, para CUALQUIER acción (57014, conexión…) — el
   * `customErrors` de ficha-warnings y el `errors` de foto-fill-regression.
   * Se evalúa después de `missingTables`.
   */
  tableErrors?: Readonly<Record<string, FakeError>>;
  /**
   * Gancho general de error, para los matices que no caben en lo anterior:
   * fallo SOLO en select (materializacion-automatica.selectFalla), fallo solo
   * cuando el select filtra por una columna concreta
   * (foto-fill-zone-override.overrideReadError)… Devuelve un error para
   * cortocircuitar, o null/undefined para seguir. Se evalúa el último.
   */
  errorFor?: (ctx: {
    table: string;
    action: FakeAction;
    filterCols: readonly string[];
  }) => FakeError | null | undefined;
  /**
   * Clave lógica de upsert POR TABLA: si la fila entrante coincide en estas
   * columnas con una existente, se fusiona (`{ ...vieja, ...nueva }`) en vez de
   * apilarse — el unique real de BD que algunos tests necesitan honrar
   * (microcycle_zone_distribution, plan_warnings). Sin entrada: append, como
   * el fake clásico.
   */
  upsertKeys?: Readonly<Record<string, readonly string[]>>;
  /**
   * Defaults de columna POR TABLA aplicados a toda fila escrita (insert y
   * upsert), POR DEBAJO de la fila (`{ ...defaults, ...fila }`) — emula un
   * `default false` de BD (is_manual_override en zone-override).
   */
  rowDefaults?: Readonly<Record<string, FakeRow>>;
  /**
   * true → UPDATE devuelve las filas afectadas (copias), la semántica
   * `UPDATE … WHERE … RETURNING` de la que depende el testigo de
   * materializacion-automatica. false (default) → `data: null`, como el
   * supabase-js real sin `.select()` detrás y como el resto de copias.
   */
  updateReturning?: boolean;
  /** Se ejecuta justo ANTES de aplicar un UPDATE (y de re-leer la tabla):
   * simula que otra pestaña ganó la carrera (materializacion-automatica). */
  beforeUpdate?: (table: string) => void;
  /** Ver el § de la trampa en la cabecera: métodos que este test NO quiere
   * servir porque su copia original no los tenía. */
  withoutMethods?: readonly FakeChainMethod[];
  /** Respuesta del `.rpc()`. Default: `{ data: null, error: null }`. */
  rpc?: (...args: unknown[]) => Promise<unknown>;
}

export interface FakeSupabaseHandle {
  /** El cliente a castear al `SupabaseLike` del módulo bajo test. */
  client: { from: (table: string) => any; rpc: (...args: unknown[]) => Promise<any> };
  /** Tablas tocadas por `from()`, en orden (las `llamadas` de materializacion). */
  calls: string[];
  /** Filas escritas (insert/upsert, ya con defaults) por tabla, en orden — el
   * `upserted`/`insertedRows` de las copias que auditaban escrituras. */
  writes: Record<string, FakeRow[]>;
}

/**
 * Fake fluent respaldado por tablas en memoria (el patrón "de siempre" de los
 * tests de foto-fill): `from(tabla)` abre un chain con filtros acumulables;
 * al await (o `.maybeSingle()`/`.single()`) ejecuta la acción sobre
 * `tables[tabla]`, MUTÁNDOLA — los asserts pueden leer las tablas después.
 *
 * Matices heredados y preservados de las copias:
 *  · `not(col, op, val)` solo filtra con `op === "is"` (→ `(r[col] ?? null)
 *    !== val`), que es el único uso del motor (`.not("is_manual_override",
 *    "is", true)`, `.not(col, "is", null)`).
 *  · `gte`/`range`/`order`/`limit`/`select` son pass-through sin efecto: el
 *    fake sirve todo de golpe y el motor corta solo (paginación del catálogo).
 *  · `single`/`maybeSingle` devuelven `data[0] ?? null` SIN error con 0 filas
 *    (el supabase real erroraría en single; ninguna copia lo modelaba).
 *  · una tabla no sembrada se auto-crea vacía (`tables[t] = []`).
 */
export function makeFakeSupabase(
  tables: FakeTables,
  opts: FakeSupabaseOptions = {},
): FakeSupabaseHandle {
  const calls: string[] = [];
  const writes: Record<string, FakeRow[]> = {};

  const from = (table: string): any => {
    calls.push(table);
    const filters: Array<(r: FakeRow) => boolean> = [];
    const filterCols: string[] = [];
    let action: FakeAction = "select";
    let patch: FakeRow = {};
    let payload: FakeRow[] = [];

    const run = (): { data: FakeRow[] | null; error: unknown } => {
      if (opts.missingTables?.has(table)) {
        return {
          data: null,
          error: { code: "42P01", message: `relation "${table}" does not exist` },
        };
      }
      const tableError = opts.tableErrors?.[table];
      if (tableError) return { data: null, error: tableError };
      const hookError = opts.errorFor?.({ table, action, filterCols });
      if (hookError) return { data: null, error: hookError };

      if (action === "update") {
        opts.beforeUpdate?.(table);
        // Re-lee DESPUÉS del gancho: beforeUpdate puede haber mutado la tabla
        // (la carrera entre lectura y reclamo del testigo de materialización).
        const vivas = tables[table] ?? (tables[table] = []);
        const matched = vivas.filter((r) => filters.every((f) => f(r)));
        for (const r of matched) Object.assign(r, patch);
        return opts.updateReturning
          ? { data: matched.map((r) => ({ ...r })), error: null }
          : { data: null, error: null };
      }

      const src = tables[table] ?? (tables[table] = []);
      if (action === "delete") {
        const matched = src.filter((r) => filters.every((f) => f(r)));
        tables[table] = src.filter((r) => !matched.includes(r));
        return { data: null, error: null };
      }
      if (action === "write") {
        const defaults = opts.rowDefaults?.[table];
        const keys = opts.upsertKeys?.[table];
        const next = [...src];
        for (const p of payload) {
          const row = defaults ? { ...defaults, ...p } : p;
          const i = keys
            ? next.findIndex((r) => keys.every((k) => r[k] === row[k]))
            : -1;
          if (i >= 0) next[i] = { ...next[i], ...row };
          else next.push(row);
          (writes[table] ??= []).push(row);
        }
        tables[table] = next;
        return { data: null, error: null };
      }
      return { data: src.filter((r) => filters.every((f) => f(r))), error: null };
    };

    const asRows = (p: unknown): FakeRow[] => (Array.isArray(p) ? (p as FakeRow[]) : [p as FakeRow]);
    const addFilter = (col: string, f: (r: FakeRow) => boolean) => {
      filterCols.push(col);
      filters.push(f);
    };

    const chain: any = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      gte: () => chain,
      eq: (col: string, val: unknown) => {
        addFilter(col, (r) => r[col] === val);
        return chain;
      },
      neq: (col: string, val: unknown) => {
        addFilter(col, (r) => r[col] !== val);
        return chain;
      },
      in: (col: string, vals: unknown[]) => {
        addFilter(col, (r) => vals.includes(r[col]));
        return chain;
      },
      is: (col: string, val: unknown) => {
        addFilter(col, (r) => (r[col] ?? null) === val);
        return chain;
      },
      not: (col: string, op: string, val: unknown) => {
        if (op === "is") addFilter(col, (r) => (r[col] ?? null) !== val);
        return chain;
      },
      delete: () => {
        action = "delete";
        return chain;
      },
      update: (p: FakeRow) => {
        action = "update";
        patch = p;
        return chain;
      },
      insert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      upsert: (p: unknown) => {
        action = "write";
        payload = asRows(p);
        return chain;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      single: async () => {
        const r = run();
        return { data: r.data?.[0] ?? null, error: r.error };
      },
      then: (onOk: (v: unknown) => unknown, onErr?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(onOk, onErr),
    };
    for (const m of opts.withoutMethods ?? []) delete chain[m];
    return chain;
  };

  const rpc = opts.rpc ?? (async () => ({ data: null, error: null }));
  return { client: { from, rpc }, calls, writes };
}

/* -------------------------------------------------------------------------- */
/* Chains ENLATADOS (la otra familia: fakes por switch(tabla) con respuesta   */
/* fija — assign-catalog-workouts, assign-strength-sessions, path-b-cableado, */
/* seed-plan-volume-core)                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Chain fluent mínima: cualquier método de `passthrough` devuelve la misma
 * chain; al hacer `await` (o `.single()`/`.maybeSingle()`) resuelve SIEMPRE al
 * mismo `result` — válido cuando cada tabla del fake devuelve un único dataset
 * fijo sin importar qué se encadenó antes.
 *
 * `passthrough` es EXPLÍCITO a propósito (cada test pasa la lista exacta de su
 * copia original): un método fuera de la lista sigue reventando con TypeError,
 * igual que antes — ver el § de la trampa en la cabecera del módulo.
 */
export function makeCannedChain(result: unknown, passthrough: readonly string[]) {
  const chain: Record<string, unknown> = {};
  const pass = () => chain;
  for (const m of passthrough) chain[m] = pass;
  chain.single = () => Promise.resolve(result);
  chain.maybeSingle = () => Promise.resolve(result);
  chain.then = (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
    Promise.resolve(result).then(resolve, reject);
  return chain;
}

/**
 * Chain que SÍ honra `.in()`/`.eq()`/`.neq()`/`.not(col,"is",null)`. Hace falta
 * para los tests de ALCANCE: el motor acota su lectura y su borrado por
 * `microcycle_id`, así que un fake que ignore el filtro haría pasar un test que
 * en producción no se cumple. (Era la copia idéntica de
 * assign-catalog-workouts.test.ts y path-b-cableado.test.ts.)
 */
export function makeFilteredChain<T extends Record<string, unknown>>(rows: readonly T[]) {
  let current = [...rows];
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "order", "range", "limit"]) chain[m] = () => chain;
  chain.eq = (column: string, value: unknown) => {
    current = current.filter((r) => r[column] === value);
    return chain;
  };
  chain.in = (column: string, values: readonly unknown[]) => {
    const allowed = new Set(values);
    current = current.filter((r) => allowed.has(r[column]));
    return chain;
  };
  chain.neq = (column: string, value: unknown) => {
    current = current.filter((r) => r[column] !== value);
    return chain;
  };
  // Solo el caso que usa el motor: `.not(col, "is", null)` → col NO nula.
  chain.not = (column: string, op: string, value: unknown) => {
    if (op === "is" && value === null) current = current.filter((r) => r[column] != null);
    return chain;
  };
  chain.single = () => Promise.resolve({ data: current[0] ?? null, error: null });
  chain.maybeSingle = () => Promise.resolve({ data: current[0] ?? null, error: null });
  chain.then = (resolve: (v: unknown) => void, reject?: (e: unknown) => void) =>
    Promise.resolve({ data: current, error: null }).then(resolve, reject);
  return chain;
}
