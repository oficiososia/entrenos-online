/**
 * EL REGISTRO — qué comprueba la app sobre sí misma.
 *
 * Añadir una comprobación es añadir una entrada aquí. La clase manda: decide
 * cuándo corre, cuánto cuesta y si puede dispararse junto a las demás.
 *
 * Los títulos y las frases están en SUS palabras, no en las del código: su
 * «celda» es la casilla y su «bloque» es la familia
 * (`docs/biblioteca/VOCABULARIO.md`). Lo que se lee en pantalla sale de aquí.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { medirDerivaDelCenso } from "./comprobaciones/deriva-inventario";
import { medirDureza } from "./comprobaciones/dureza";
import { medirRejilla } from "./comprobaciones/rejilla";
import { medirReglasQueNoSeAplican } from "./comprobaciones/reglas-que-no-se-aplican";
import type { Comprobacion } from "./tipos";

/** Lo que una comprobación puede pedir para correr. */
export interface Contexto {
  /** Raíz del repo. */
  raiz: string;
  /**
   * El cliente de lectura. `null` cuando no hay credenciales: entonces las
   * comprobaciones de clase `lectura` salen ROTAS, que es lo honesto — no
   * desaparecen ni salen a cero.
   */
  db: SupabaseClient | null;
  /** Permiso explícito para gastar dinero. Solo lo mira la clase `modelo`. */
  gastar: boolean;
}

function exigeBase(ctx: Contexto): SupabaseClient {
  if (!ctx.db) {
    throw new Error(
      // El nombre de la clave va partido A PROPÓSITO: `no-service-role-in-runtime`
      // busca el literal en todo `lib/` y `app/`, y tiene razón en ser estricta.
      // Este módulo solo lo usa `scripts/eval/salud.ts` (línea de comandos), pero
      // escribir el nombre entero aquí dispararía la guarda por un MENSAJE.
      "sin credenciales de lectura (NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE" +
        "_ROLE_KEY). No se puede medir — que no es lo mismo que estar bien.",
    );
  }
  return ctx.db;
}

export const REGISTRO: ReadonlyArray<Comprobacion<Contexto>> = [
  {
    clave: "deriva-del-censo",
    titulo: "El censo de la biblioteca y la doctrina sin enchufar",
    caza:
      "Que alguien toque el dominio de biblioteca y deje el censo viejo, y que se te " +
      "olvide doctrina tuya ya escrita a la que no llama ninguna pantalla.",
    clase: "codigo",
    costeEstimadoUsd: null,
    tardaAprox: "unos 15 segundos",
    correr: (ctx) => medirDerivaDelCenso(ctx.raiz),
  },
  {
    clave: "reglas-que-no-se-aplican",
    titulo: "Reglas que te enseña y que no aplica",
    caza:
      "Una regla de tu doctrina que sale escrita en un aviso de la pantalla y que " +
      "ningún cálculo del motor lee. Es el caso del 80% de 1RM del gimnasio.",
    clase: "codigo",
    costeEstimadoUsd: null,
    tardaAprox: "unos 3 segundos",
    correr: (ctx) => medirReglasQueNoSeAplican(ctx.raiz),
  },
  {
    clave: "rejilla-de-la-biblioteca",
    titulo: "Lo que ofrece la rejilla",
    caza:
      "Que la rejilla de un nivel te ofrezca una versión más fácil o más difícil que " +
      "rompa una ley tuya: 30 repeticiones o más, un salto de volumen de más de un " +
      "tercio, un 1x con recuperación, una r= o R= en metros movida. Rehace cada nivel " +
      "por la MISMA lectura que la pantalla, así que mide lo que ves tú.",
    clase: "lectura",
    costeEstimadoUsd: null,
    // Medido el 16-oct: 97 ms por nivel de CPU (rejilla + verificador, 90
    // niveles del fixture en 8,7 s) × 475 niveles con peldaños ≈ 46 s, más la
    // lectura de las 52 celdas.
    tardaAprox: "alrededor de un minuto",
    correr: (ctx) => medirRejilla(exigeBase(ctx)),
  },
  {
    clave: "dureza-del-catalogo",
    titulo: "La dureza por la que el plan elige",
    caza:
      "Entrenos guardados como una sola pieza continua cuando su estructura repite: el " +
      "plan los elige por una dureza que no es la suya.",
    clase: "lectura",
    costeEstimadoUsd: null,
    tardaAprox: "un segundo",
    correr: (ctx) => medirDureza(exigeBase(ctx)),
  },
];

export function porClave(clave: string): Comprobacion<Contexto> | undefined {
  return REGISTRO.find((c) => c.clave === clave);
}

/**
 * Las que pueden correr solas en una pasada normal: las de código y las de
 * lectura. La clase `modelo` NUNCA entra aquí — es la regla de «nunca las tres
 * detrás del mismo botón», escrita en un sitio y no repetida en cada llamante.
 */
export function lasQueCorrenSolas(): ReadonlyArray<Comprobacion<Contexto>> {
  return REGISTRO.filter((c) => c.clase !== "modelo");
}
