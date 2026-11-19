/**
 * UNA BASE DE MENTIRA para los tests de `lib/segmentos/` que hablan con
 * Supabase (`al-llegar`, `historico`, las lecturas y las escrituras): unas tablas en
 * memoria con lo justo del cliente de PostgREST que esos módulos usan
 * (`select` con sus filtros, `order`, `limit`, `range`, `maybeSingle`,
 * `insert`, `update`, `delete` y `rpc`), y el registro de lo que se escribió.
 *
 * No comprueba la RLS ni los triggers: eso lo prueba, sobre Postgres de
 * verdad, `migracion-mis-segmentos.test.ts` (entrenos-online). SOLO LA USAN
 * LOS TESTS.
 */
type Fila = Record<string, unknown>;
type Respuesta = { data: unknown; error: { code?: string; message: string } | null };

export interface BaseDePrueba {
  /** El cliente, con la forma que esperan los módulos. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cliente: any;
  tablas: Record<string, Fila[]>;
  /** Cada `rpc` llamada, en orden. */
  rpcs: Array<{ nombre: string; args: Record<string, unknown> }>;
  /** Cada escritura en tabla, en orden. */
  escrituras: Array<{ tabla: string; op: "insert" | "update" | "delete"; valores?: Fila; filas: number }>;
  /** Las lecturas hechas, por tabla. */
  lecturas: string[];
}

export function baseDePrueba(
  tablas: Record<string, Fila[]>,
  opciones: { rpc?: (nombre: string, args: Record<string, unknown>) => Respuesta; errores?: Record<string, { code?: string; message: string }> } = {},
): BaseDePrueba {
  const base: BaseDePrueba = { cliente: null, tablas, rpcs: [], escrituras: [], lecturas: [] };

  function consulta(tabla: string) {
    let op: "select" | "insert" | "update" | "delete" = "select";
    let valores: Fila | undefined;
    const filtros: Array<(f: Fila) => boolean> = [];
    let orden: Array<[string, boolean]> = [];
    let tope: number | null = null;
    let desde = 0;
    let una = false;

    const resolver = (): Respuesta => {
      const error = opciones.errores?.[tabla];
      if (error) return { data: null, error };
      const todas = (base.tablas[tabla] ??= []);
      if (op === "insert") {
        const fila = { id: `nuevo-${todas.length + 1}`, ...valores };
        todas.push(fila);
        base.escrituras.push({ tabla, op, valores, filas: 1 });
        return { data: una ? fila : [fila], error: null };
      }
      let filas = todas.filter((f) => filtros.every((p) => p(f)));
      if (op === "update") {
        for (const f of filas) Object.assign(f, valores);
        base.escrituras.push({ tabla, op, valores, filas: filas.length });
        return { data: filas, error: null };
      }
      if (op === "delete") {
        base.tablas[tabla] = todas.filter((f) => !filas.includes(f));
        base.escrituras.push({ tabla, op, filas: filas.length });
        return { data: filas, error: null };
      }
      base.lecturas.push(tabla);
      for (const [columna, ascendente] of [...orden].reverse()) {
        filas = [...filas].sort((a, b) => (a[columna]! < b[columna]! ? -1 : a[columna]! > b[columna]! ? 1 : 0) * (ascendente ? 1 : -1));
      }
      filas = filas.slice(desde, tope == null ? undefined : desde + tope);
      return { data: una ? (filas[0] ?? null) : filas, error: null };
    };

    const q = {
      select: () => q,
      insert: (v: Fila) => ((op = "insert"), (valores = v), q),
      update: (v: Fila) => ((op = "update"), (valores = v), q),
      delete: () => ((op = "delete"), q),
      eq: (c: string, v: unknown) => (filtros.push((f) => f[c] === v), q),
      in: (c: string, v: unknown[]) => (filtros.push((f) => v.includes(f[c])), q),
      is: (c: string, v: unknown) => (filtros.push((f) => (f[c] ?? null) === v), q),
      gt: (c: string, v: string | number) => (filtros.push((f) => (f[c] as string | number) > v), q),
      gte: (c: string, v: string | number) => (filtros.push((f) => (f[c] as string | number) >= v), q),
      lte: (c: string, v: string | number) => (filtros.push((f) => (f[c] as string | number) <= v), q),
      // `or(athlete_id.eq.X,coach_id.not.is.null)` y `or(athlete_id.eq.X,coach_id.eq.Y)`: lo único que se usa.
      or: (texto: string) => {
        const atleta = /athlete_id\.eq\.([^,)]+)/.exec(texto)?.[1];
        const coach = /coach_id\.eq\.([^,)]+)/.exec(texto)?.[1];
        const deCualquiera = texto.includes("coach_id.not.is.null");
        filtros.push((f) => f.athlete_id === atleta || (deCualquiera ? f.coach_id != null : coach !== undefined && f.coach_id === coach));
        return q;
      },
      order: (c: string, o?: { ascending?: boolean }) => ((orden = [...orden, [c, o?.ascending !== false]]), q),
      limit: (n: number) => ((tope = n), q),
      range: (a: number, b: number) => ((desde = a), (tope = b - a + 1), q),
      maybeSingle: () => ((una = true), Promise.resolve(resolver())),
      single: () => ((una = true), Promise.resolve(resolver())),
      then: (alResolver: (r: Respuesta) => unknown, alFallar?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(alResolver, alFallar),
    };
    return q;
  }

  base.cliente = {
    from: (tabla: string) => consulta(tabla),
    rpc: (nombre: string, args: Record<string, unknown>) => {
      base.rpcs.push({ nombre, args });
      return Promise.resolve(opciones.rpc ? opciones.rpc(nombre, args) : { data: Array.isArray(args.p_pasos) ? args.p_pasos.length : 0, error: null });
    },
  };
  return base;
}
