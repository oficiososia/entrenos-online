import "server-only";

import { tool } from "ai";
import { z } from "zod";

import { searchKnowledge, DEFAULT_MATCH_THRESHOLD, DEFAULT_MATCH_COUNT } from "@/lib/knowledge/search";
import { buildCitations } from "@/lib/knowledge/citation";

const searchKnowledgeTool = tool({
  description:
    "Busca en la base de conocimiento metodológico del entrenador. " +
    "Úsalo cuando necesites información sobre: " +
    "efectos fisiológicos del material técnico en natación (palas, aletas, pullbuoy, banda elástica, snorkel); " +
    "taxonomía de material: qué materiales inflan o subestiman el sTSS; " +
    "teoría de zonas de intensidad y su aplicación en triatlón; " +
    "principios de periodización y diseño de escaleras de densidad; " +
    "filosofías metodológicas de entrenadores de élite. " +
    "Pasa el parámetro sport con el deporte activo del atleta cuando busques " +
    "conocimiento específico de un deporte para evitar mezclar doctrina de " +
    "deportes distintos. " +
    "Devuelve los fragmentos más relevantes con su sección de origen.",
  inputSchema: z.object({
    query: z.string().describe(
      "Pregunta o concepto a buscar en el conocimiento metodológico. Sé específico para mejores resultados."
    ),
    category: z
      .enum(["material_tecnico", "zonas", "periodizacion", "general"])
      .optional()
      .describe("Categoría opcional para filtrar la búsqueda"),
    methodology: z
      .string()
      .optional()
      .describe(
        "Código EXACTO de la metodología activa (el que devuelve get_active_methodology; p.ej. " +
        "'polarized_80_20', 'pyramidal', 'friel', 'cejuela'). NO lo traduzcas ni lo inventes: " +
        "el filtro de conocimiento exige el código literal o no encuentra nada. " +
        "Pásalo SIEMPRE que busques conocimiento de planificación, distribución de fases/zonas, " +
        "carga o taper — esto garantiza que NUNCA se mezcle doctrina de otras metodologías. " +
        "Déjalo vacío (sin pasar) solo para búsquedas de fisiología general (zonas, material " +
        "técnico, escaleras de peldaños) donde el conocimiento es agnóstico a la metodología."
      ),
    sport: z
      .string()
      .optional()
      .describe(
        "Código del DEPORTE activo del atleta (triathlon|running|cycling|swimming|duathlon). " +
        "Pásalo cuando busques conocimiento específico de un deporte para no mezclar deportes; " +
        "esto garantiza que NUNCA se mezcle doctrina de deportes distintos. " +
        "Déjalo vacío (sin pasar) solo para búsquedas de conocimiento transversal " +
        "que aplica a cualquier deporte (fisiología general, zonas, material técnico)."
      ),
  }),
  execute: async ({ query, category, methodology, sport }) => {
    try {
      const results = await searchKnowledge(query, {
        category,
        methodology,
        sport,
        matchCount: DEFAULT_MATCH_COUNT,
        matchThreshold: DEFAULT_MATCH_THRESHOLD,
      });

      if (results.length === 0) {
        return {
          summary:
            "No encontré información relevante en la base de conocimiento metodológico para esta consulta.",
          citations: [],
        };
      }

      // Cada fragmento lleva su IDENTIFICADOR legible (título del documento ·
      // heading) para que el copiloto pueda NOMBRAR la fuente al citarla
      // textualmente en su respuesta (cita inline en la prosa), además del
      // bloque estructurado "Fuentes".
      const formatted = results
        .map((r, i) => {
          const label = [r.documentTitle?.trim(), r.heading?.trim()]
            .filter(Boolean)
            .join(" · ");
          return `[${i + 1}] [${label || r.category}] (similitud: ${(r.similarity * 100).toFixed(0)}%)\n${r.content}`;
        })
        .join("\n\n---\n\n");

      // Citas verificables a partir de los mismos chunks (las mismas que el
      // chat pinta como "Fuentes"). searchKnowledge ya trae documentTitle.
      return { summary: formatted, citations: buildCitations(results) };
    } catch (error) {
      console.error("[search_knowledge] Error:", error);
      return {
        summary:
          "Error al buscar en la base de conocimiento. Continúa con tu mejor criterio metodológico.",
        citations: [],
      };
    }
  },
});

export const knowledgeTools = {
  search_knowledge: searchKnowledgeTool,
} as const;
