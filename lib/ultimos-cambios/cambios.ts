/**
 * «ÚLTIMOS CAMBIOS» — lo puro: qué es un cambio apuntado, cuánto se enseña y
 * qué arrastra deshacer uno que tiene otros encima. Genérico por ámbito
 * (biblioteca, periodización): cada ámbito trae su registro de tipos
 * (`registro.ts`). Lo leen `queries.ts`, las acciones de cada ámbito y la
 * lista (`components/ultimos-cambios/`).
 */

export const AMBITOS = ["biblioteca", "periodizacion"] as const;
export type Ambito = (typeof AMBITOS)[number];

/** La lista enseña una semana (su pantalla: «Últimos cambios · 7 días»). */
export const DIAS_A_LA_VISTA = 7;
/** Lo de más de un mes se purga al leer. */
export const DIAS_QUE_SE_GUARDAN = 30;

export interface CambioApuntado {
  id: string;
  ambito: Ambito;
  tipo: string;
  /** Lo que se le enseña: «Guardado en Z6 · Desarrollo · N10 como #4». */
  que: string;
  /** El sitio, para saber qué cambios van uno encima de otro. */
  donde: string | null;
  deshecho: boolean;
  /** ISO. */
  fecha: string;
  /** El token de su «Deshacer»; viaja al servidor, que lo valida. */
  deshacer: unknown;
}

/** Un cambio como lo pinta la lista: sin el token (se queda en el servidor). */
export interface CambioEnLaLista {
  id: string;
  que: string;
  fecha: string;
  deshecho: boolean;
  /** «Deshacer», «Recuperar»; `null` si ya no se puede. */
  boton: string | null;
  /** Si deshacerlo arrastra otros cambios encima: el aviso, antes de hacerlo. */
  aviso: string | null;
}

export type LecturaDeLaLista = { ok: true; data: CambioEnLaLista[]; sinTabla?: boolean } | { ok: false; error: string };

/** Lo que se apunta (el dueño lo pone la base). */
export interface CambioNuevo {
  ambito: Ambito;
  tipo: string;
  que: string;
  donde?: string | null;
  deshacer?: unknown;
}

/**
 * Los cambios que van ENCIMA de `id` en su mismo sitio y siguen vivos:
 * deshacerlo los arrastra, y se le avisa antes.
 */
export function loQueArrastra(cambios: readonly CambioApuntado[], id: string): CambioApuntado[] {
  const este = cambios.find((c) => c.id === id);
  if (!este || este.donde == null) return [];
  return cambios.filter((c) => c.id !== id && !c.deshecho && c.donde === este.donde && c.fecha > este.fecha);
}

/** El aviso antes de deshacer uno con otros encima; `null` si no arrastra nada. */
export function avisoDeArrastre(cambios: readonly CambioApuntado[], id: string): string | null {
  const encima = loQueArrastra(cambios, id);
  if (encima.length === 0) return null;
  const n = encima.length;
  return `Encima hay ${n} cambio${n === 1 ? "" : "s"} en el mismo sitio (${encima.map((c) => `«${c.que}»`).join(", ")}): deshacer este puede dejarlos sin sentido.`;
}
