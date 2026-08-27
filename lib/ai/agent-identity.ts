/**
 * REGISTRO DE AGENTES + su IDENTIDAD VISUAL.
 *
 * Este módulo es la FUENTE DE VERDAD de qué agentes existen, cómo se llaman,
 * qué hacen y con qué cara se presentan. Lo leen a la vez:
 *   - `lib/ai/agent-router.ts` (servidor) → enruta el turno y compone tools.
 *   - `app/api/chat/route.ts` (servidor)  → persiste la firma en `ai_messages`.
 *   - `app/(app)/agentes/page.tsx`        → se lo enseña al coach.
 *   - el chat (cliente)                   → pinta QUIÉN responde cada mensaje.
 *
 * POR QUÉ ESTÁ SEPARADO DE `agent-router.ts`: el router es `server-only`
 * (importa el SDK de IA para el clasificador). El hilo del chat es un
 * componente de cliente, así que sin esta separación el cliente NO PODÍA saber
 * nada de un agente más allá del `agent_name` congelado en la fila. Ese era el
 * motivo real de que todos los mensajes se pintasen iguales.
 *
 * REGLA DE DISEÑO: la identidad se DERIVA del agente, nunca se ramifica por su
 * id en la UI. Un agente nuevo añadido a `AGENT_META` sale con avatar, color e
 * iniciales sin tocar ni un componente ni una línea de CSS.
 */

/* -------------------------------------------------------------------------- */
/* Registro                                                                    */
/* -------------------------------------------------------------------------- */

export type AgentId = "biblioteca" | "natacion" | "planificacion";

/**
 * Alcance del conocimiento RAG del agente.
 * - `transversal`: consulta `search_knowledge(query, category?)` sin filtros —
 *   fisiología, material, escaleras (agnóstico de metodología y deporte).
 * - `scoped`: su prompt le OBLIGA a pasar `methodology` y `sport` para que el
 *   RAG no mezcle doctrina de otras metodologías ni de otros deportes.
 */
export type AgentKnowledgeScope = "transversal" | "scoped";

/**
 * Clave de icono. Es una CLAVE, no un componente: este módulo lo importa
 * también el servidor y debe quedarse libre de React. El mapeo clave → icono
 * de lucide vive en `components/domain/agent-avatar.tsx`.
 */
export type AgentIconKey = "libro" | "olas" | "calendario";

export interface AgentMeta {
  id: AgentId;
  /** Nombre completo (pantalla /agentes). */
  name: string;
  /** Nombre corto para chips y firmas de mensaje. Es el que ve el coach al vuelo. */
  shortName: string;
  /** Qué hace el agente, en una frase legible para el coach. */
  description: string;
  /** Una línea de "qué te va a dar" — estado vacío y conmutador de agente. */
  tagline: string;
  /**
   * CUÁNDO responde este agente. Describe la regla real de enrutado (ver
   * `routeLibraryAgent` en `agent-router.ts` y la selección de rama de
   * `app/api/chat/route.ts`), no una intención.
   */
  whenRouted: string;
  knowledgeScope: AgentKnowledgeScope;
  /** Icono del agente. Sin icono, el avatar cae a las iniciales del nombre. */
  icon?: AgentIconKey;
  /**
   * Ranura de color en `AGENT_ACCENTS`. Opcional a propósito: si no se declara
   * se deriva del id con un hash estable, así un agente nuevo no puede quedarse
   * sin color ni chocar en silencio con otro.
   */
  accentIndex?: number;
}

/**
 * Registro de agentes. `Record<AgentId, …>` a propósito: añadir un `AgentId`
 * sin describirlo aquí es un error de compilación, así la pantalla `/agentes`
 * y el chat nunca pueden quedarse callados sobre un agente nuevo.
 */
export const AGENT_META: Record<AgentId, AgentMeta> = {
  biblioteca: {
    id: "biblioteca",
    name: "Agente Biblioteca",
    shortName: "Biblioteca",
    description:
      "Ayuda al entrenador a diseñar contenido reutilizable: familias de 10 niveles, escaleras de peldaños, piezas y sesiones de biblioteca.",
    tagline: "Diseña y revisa contenido reutilizable del catálogo.",
    whenRouted:
      "Copiloto de Biblioteca (turnos con contexto de biblioteca). Es el agente por defecto: responde cuando el turno NO es de crear o variar natación — buscar, editar, dudas, otras disciplinas y contenido reutilizable. Y responde SIEMPRE cuando la disciplina que tienes delante es ciclismo o carrera, salvo que nombres la natación: en un catálogo de carrera no contesta Swim Pro aunque pidas palas o aletas.",
    knowledgeScope: "transversal",
    icon: "libro",
    accentIndex: 0,
  },
  planificacion: {
    id: "planificacion",
    name: "Agente Planificación",
    shortName: "Planificación",
    description:
      "Propone sesiones y microciclos para atletas concretos respetando su perfil, fase del mesociclo y metodología activa.",
    tagline: "Propone sesiones y semanas para un atleta concreto.",
    whenRouted:
      "Superficies de planificación y el chat general (/chat). No pasa por el router de biblioteca: responde en todo turno que NO trae contexto de biblioteca. Sin atleta fijado, el contexto se lo dice y pregunta a cuál se refiere.",
    knowledgeScope: "scoped",
    icon: "calendario",
    accentIndex: 2,
  },
  natacion: {
    // "Swim Pro" es como lo llama el entrenador y como lo llaman sus specs
    // (docs/specs/autoria-directa-entrenador/swim-pro-*.md). El nombre que se
    // pinta en el hilo se RESUELVE por `agent_id` contra este registro, no por
    // el `agent_name` congelado en la fila, así que este nombre también manda
    // sobre los mensajes ya guardados como "Agente Natación".
    id: "natacion",
    name: "Swim Pro",
    shortName: "Swim Pro",
    description:
      "Genera sesiones completas y variadas de natación (estilo OpenSwim): a partir de un objetivo + zona + nivel crea calentamiento, técnica, serie principal y vuelta a la calma, variando estilo, modo y material. También TRANSFORMA un entreno que el coach pegue (mismo volumen, misma zona objetivo y misma arquitectura, cambiando solo el material/estilo que pida) y propone CALENTAMIENTOS variados que se guardan asociados al bloque.",
    tagline: "Crea, varía y transforma entrenos de natación por partes.",
    whenRouted:
      "Copiloto de Biblioteca. El router lo elige cuando el turno pide CREAR o VARIAR natación (léxico de natación, una pieza suelta, o disciplina activa natación con intención de crear), cuando el coach PEGA un entreno de natación en el mensaje, o cuando pide TRANSFORMAR uno referenciado. NUNCA con ciclismo o carrera como disciplina activa, a menos que nombres el deporte («natación», «nadar», «piscina», «crol»…): el material —palas, aletas, snorkel— no basta para sacarte de la disciplina que tienes en pantalla.",
    knowledgeScope: "transversal",
    icon: "olas",
    accentIndex: 1,
  },
};

/**
 * Orden de presentación de los agentes. Derivado de `AGENT_META` (que es
 * exhaustivo por tipo) para que un agente nuevo aparezca solo, sin tocar
 * ninguna pantalla.
 */
export const AGENT_IDS = Object.keys(AGENT_META) as AgentId[];

/**
 * ¿Este string es un id de agente del registro? Filtro para datos de fuera
 * (el `forcedAgentId` que manda el cliente, un `agent_id` leído de BD).
 *
 * `Object.hasOwn` y NO `value in AGENT_META`: `in` recorre la cadena de
 * prototipos, así que `"__proto__"`, `"toString"` o `"constructor"` pasaban el
 * filtro y `AGENT_META["__proto__"]` devolvía `Object.prototype` — un "agente"
 * sin id ni nombre que se habría persistido en `ai_messages`. Lo cazó el test.
 */
export function isAgentId(value: unknown): value is AgentId {
  return typeof value === "string" && Object.hasOwn(AGENT_META, value);
}

/* -------------------------------------------------------------------------- */
/* Paleta                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Una ranura de color de agente, en CLASES LITERALES de Tailwind.
 *
 * Literales y no plantillas (`bg-agent-${n}`) porque Tailwind v4 escanea el
 * código fuente en busca de nombres de clase completos: una clase compuesta en
 * tiempo de ejecución no se genera y sale sin tinte. Mismo motivo por el que
 * `components/domain/discipline-badge.tsx` escribe sus clases enteras.
 *
 * Reparto de contraste (ver el comentario de `--agent-*` en `app/globals.css`):
 * - `ink` es tinta de ICONO sobre `tint` → objeto gráfico, 3:1 (WCAG 1.4.11).
 * - `tint`, `ring` y `bar` son decorativos.
 * - El NOMBRE del agente nunca usa `ink`: va en `text-foreground` (AA 4.5:1).
 *   El color es señal REDUNDANTE — el icono y el nombre lo dicen igual.
 */
export interface AgentAccent {
  /** Fondo del avatar / del chip activo. */
  tint: string;
  /** Tinta del icono dentro del avatar. */
  ink: string;
  /** Aro del avatar y del chip activo. */
  ring: string;
  /** Barra o punto sólido (relleno pleno). */
  bar: string;
}

export const AGENT_ACCENTS: readonly AgentAccent[] = [
  { tint: "bg-agent-1/15", ink: "text-agent-1", ring: "ring-agent-1/40", bar: "bg-agent-1" },
  { tint: "bg-agent-2/15", ink: "text-agent-2", ring: "ring-agent-2/40", bar: "bg-agent-2" },
  { tint: "bg-agent-3/15", ink: "text-agent-3", ring: "ring-agent-3/40", bar: "bg-agent-3" },
  { tint: "bg-agent-4/15", ink: "text-agent-4", ring: "ring-agent-4/40", bar: "bg-agent-4" },
  { tint: "bg-agent-5/15", ink: "text-agent-5", ring: "ring-agent-5/40", bar: "bg-agent-5" },
  { tint: "bg-agent-6/15", ink: "text-agent-6", ring: "ring-agent-6/40", bar: "bg-agent-6" },
] as const;

/**
 * Ranura de color estable para un id cualquiera. Hash djb2 sobre el id → índice.
 *
 * Existe para los ids que NO están en el registro: mensajes viejos de un agente
 * retirado, o un agente nuevo cuyo `accentIndex` no se declaró. Sin esto habría
 * que elegir entre "todos grises" (que es el bug que arreglamos) o tocar la
 * paleta cada vez que aparece un agente.
 */
export function accentIndexFor(agentId: string): number {
  let hash = 5381;
  for (let i = 0; i < agentId.length; i++) {
    hash = ((hash << 5) + hash + agentId.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % AGENT_ACCENTS.length;
}

/* -------------------------------------------------------------------------- */
/* Identidad resuelta                                                          */
/* -------------------------------------------------------------------------- */

/** Palabras que no aportan identidad al derivar iniciales ("Agente Natación" → "N"). */
const INITIAL_STOPWORDS = new Set(["agente", "de", "del", "la", "el", "los", "las", "y"]);

/**
 * Iniciales de un nombre de agente, para el avatar sin icono. Salta las
 * palabras vacías, coge hasta 2 letras y siempre devuelve algo (nunca "").
 */
export function agentInitials(name: string): string {
  const words = (name ?? "")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !INITIAL_STOPWORDS.has(w.toLowerCase())) as string[];
  const source = words.length > 0 ? words : (name ?? "").trim().split(/\s+/).filter(Boolean);
  const letters = source.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "");
  const out = letters.join("");
  return out.length > 0 ? out : "?";
}

export interface AgentIdentity {
  id: string;
  name: string;
  shortName: string;
  description: string | null;
  tagline: string | null;
  icon: AgentIconKey | null;
  accent: AgentAccent;
  initials: string;
  /** `false` si el id no está en el registro (agente retirado o desconocido). */
  known: boolean;
}

/**
 * Identidad visual de un agente a partir de lo que se sabe de él.
 *
 * PREFIERE EL REGISTRO al nombre persistido: `ai_messages.agent_name` es una
 * copia congelada en el momento de escribir la fila, así que un cambio de
 * nombre dejaba los mensajes viejos mintiendo para siempre. Resolviendo por
 * `agent_id` el renombre se aplica hacia atrás. El `fallbackName` solo entra
 * cuando el id no está en el registro (o no hay id, y entonces es lo único
 * que tenemos).
 */
export function resolveAgentIdentity(
  agentId: string | null | undefined,
  fallbackName?: string | null,
): AgentIdentity | null {
  const id = (agentId ?? "").trim();
  const fallback = (fallbackName ?? "").trim();

  if (isAgentId(id)) {
    const meta = AGENT_META[id];
    const accent = AGENT_ACCENTS[meta.accentIndex ?? accentIndexFor(id)] ?? AGENT_ACCENTS[0]!;
    return {
      id,
      name: meta.name,
      shortName: meta.shortName,
      description: meta.description,
      tagline: meta.tagline,
      icon: meta.icon ?? null,
      accent,
      initials: agentInitials(meta.shortName),
      known: true,
    };
  }

  // Ni id conocido ni nombre → no hay nada que firmar (mensajes anteriores a la
  // migración 20260626190000, que no llevan agente).
  if (id.length === 0 && fallback.length === 0) return null;

  const name = fallback.length > 0 ? fallback : id;
  return {
    id: id.length > 0 ? id : name,
    name,
    shortName: name,
    description: null,
    tagline: null,
    icon: null,
    accent: AGENT_ACCENTS[accentIndexFor(id.length > 0 ? id : name)] ?? AGENT_ACCENTS[0]!,
    initials: agentInitials(name),
    known: false,
  };
}

/** Identidades de todos los agentes del registro, en orden de presentación. */
export function allAgentIdentities(): AgentIdentity[] {
  return AGENT_IDS.map((id) => resolveAgentIdentity(id)).filter(
    (a): a is AgentIdentity => a !== null,
  );
}
