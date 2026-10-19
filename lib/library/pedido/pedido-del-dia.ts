/**
 * pedido-del-dia.ts — la sesión tipo de la MINI SEMANA de un día, dicha como la
 * lee «Pide un entreno» (`leerPedido`): es lo que arranca escrito en su campo
 * cuando se abre desde un hueco (H16, docs/specs/mini-semana-mesociclo/
 * propuesta.md §5.5). PURA. Lo llama `pedidosDeLaMiniSemanaDelDia`
 * (lib/periodization/sugeridor-de-huecos-datos.ts).
 *
 * ¿Por qué no `textoDeLaSesion` («Nado · larga · Z2 · 1h30»)? Es el texto de
 * LEER para el panel; `leerPedido` no entiende «larga», «suave», «técnica»,
 * «base» ni «específico» y los devolvía como «sin leer» (aviso ámbar sobre un
 * texto que él no ha escrito), y «suave» lo leería como Z1 contradiciendo la
 * zona. Aquí solo van las palabras que el lector entiende: el deporte, la
 * forma (`series` / `continuo` para la larga), la primera zona y la duración.
 */

import { textoDeDuracion, zonasEfectivas, type SesionTipo } from "@/lib/periodization/mini-semana";

const PALABRA_DEL_DEPORTE = { natacion: "natación", ciclismo: "bici", carrera: "carrera" } as const;

/** «bici series Z4 1h», «natación continuo Z2 1h30»; «gimnasio» en la sesión de gym (el lector lo reconoce como fuerza). */
export function pedidoDeLaSesionTipo(s: SesionTipo): string | null {
  if (s.disciplina === "gimnasio") return "gimnasio";
  return [
    PALABRA_DEL_DEPORTE[s.disciplina],
    s.tipo === "series" ? "series" : s.tipo === "larga" ? "continuo" : null,
    zonasEfectivas(s)[0] ?? null,
    s.duracionS != null ? textoDeDuracion(s.duracionS) : null,
  ]
    .filter(Boolean)
    .join(" ");
}
