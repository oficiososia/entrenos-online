import {
  Bot,
  CalendarRange,
  LayoutDashboard,
  Library,
  LineChart,
  MessageCircle,
  MessagesSquare,
  Settings,
  Users,
  BookOpen,
  FlaskConical,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: string[];
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Inicio", icon: LayoutDashboard },
  { href: "/athletes", label: "Atletas", icon: Users },
  // Junto a Atletas y no al final: la bandeja es trabajo del día a día con las
  // MISMAS personas, no una herramienta suelta. Va antes que Biblioteca porque
  // responder a alguien es más urgente que diseñar un entreno.
  { href: "/mensajes", label: "Mensajes", icon: MessageCircle },
  { href: "/library", label: "Biblioteca", icon: Library },
  { href: "/periodization", label: "Periodización", icon: CalendarRange },
  { href: "/knowledge", label: "Base de Conocimiento", icon: BookOpen, roles: ["coach", "admin"] },
  { href: "/metodologias", label: "Metodologías", icon: FlaskConical, roles: ["coach", "admin"] },
  { href: "/agentes", label: "Agentes", icon: Bot, roles: ["coach", "admin"] },
  { href: "/chat", label: "Chat IA", icon: MessagesSquare },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  { href: "/usage", label: "Consumo IA", icon: LineChart },
  { href: "/settings", label: "Ajustes", icon: Settings },
];

export const ROUTE_LABELS: Record<string, string> = {
  dashboard: "Inicio",
  athletes: "Atletas",
  mensajes: "Mensajes",
  library: "Biblioteca",
  periodization: "Periodización",
  chat: "Chat IA",
  usage: "Consumo IA",
  settings: "Ajustes",
  admin: "Admin",
  "migrate-families": "Migrar familias",
  // `/library/piezas/[sessionId]` — ficha de una pieza (workout_sessions).
  // Sin esto la migaja pintaría el segmento crudo "piezas" en minúsculas.
  piezas: "Piezas",
  sessions: "Sesiones",
  /* `/library/celda/[disc]/[zone]/[obj]` — el tramo de URL se llama `celda`
     porque así se llama en el código, pero la migaja la lee ÉL, y «celda» es
     una palabra suya con otro significado: la suya es un cuadrito de la
     rejilla, no las diez filas de una zona × objetivo
     (`docs/biblioteca/VOCABULARIO.md`). Aquí se dice «Coordenada», que es la
     palabra que ya usa el contador de esa misma pantalla («15/40 coordenadas»)
     y que no le pisa ninguna de las suyas. No se dice «Bloque» —que SÍ es la
     suya para esto— porque la pestaña «Bloques» está en esa misma barra
     nombrando otra cosa (una fila de `workout_blocks`, un solo nivel). */
  celda: "Coordenada",
  blocks: "Bloques",
  families: "Familias",
  knowledge: "Base de Conocimiento",
  metodologias: "Metodologías",
  agentes: "Agentes",
  new: "Nuevo",
  edit: "Editar",
  analysis: "Análisis",
  comparar: "Comparar atletas",
  // Sin estas tres la migaja pintaba el segmento CRUDO y en minúscula
  // («Biblioteca › reparto», «perfil», «Biblioteca › Admin › regenerate»).
  perfil: "Tu perfil",
  reparto: "Repartir calentamientos",
  regenerate: "Regenerar estructuras",
};

/**
 * Tramos de URL que NO son una pantalla: existen como carpeta para colgar de
 * ellas una ruta más profunda, pero no tienen `page.tsx` propia. La migaja los
 * pinta como TEXTO, nunca como enlace — enlazarlos lleva a la pantalla
 * «Página no encontrada».
 *
 * `*` casa UN segmento cualquiera. Hace falta porque tres de estos tramos son
 * segmentos DINÁMICOS (`[disc]`, `[zone]`, `[familyId]`): en
 * `/library/celda/natacion/Z1` ni «natacion» ni «Z1» son una lista que se
 * pueda abrir, son las coordenadas de UNA celda concreta, y por tanto no se
 * pueden reconocer por su nombre.
 *
 * NO se mantiene a mano: `nav-items.test.ts` recorre `app/(app)` y falla si
 * esta lista y el árbol real de rutas dejan de coincidir, en los DOS sentidos
 * (un tramo nuevo sin página que falte aquí, y una entrada de aquí que ya
 * tenga página y deba volver a ser enlace).
 */
export const TRAMOS_SIN_PANTALLA: readonly string[] = [
  "/dev",
  "/library/admin",
  "/library/blocks",
  "/library/celda",
  "/library/celda/*",
  "/library/celda/*/*",
  "/library/families",
  "/library/families/*",
  "/library/piezas",
  "/sessions",
];

/**
 * True si `href` es uno de los tramos de arriba, es decir: si enlazarlo daría
 * «Página no encontrada».
 */
export function esTramoSinPantalla(href: string): boolean {
  const segmentos = href.split("/").filter(Boolean);
  return TRAMOS_SIN_PANTALLA.some((patron) => {
    const partes = patron.split("/").filter(Boolean);
    if (partes.length !== segmentos.length) return false;
    return partes.every((parte, i) => parte === "*" || parte === segmentos[i]);
  });
}
