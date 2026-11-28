/**
 * Entradas del lateral de la app del entrenador: las secciones principales y,
 * al pie, Consumo IA y Ajustes. Las pinta `sidebar-nav.tsx` (desplegado, en el
 * carril de iconos y en el cajón móvil). El rótulo de cada entrada es el
 * nombre de la sección en toda la app: el título de cada página lo repite a
 * propósito una sola vez, y no hay migas de pan que lo digan una tercera.
 */
import {
  Bot,
  LayoutDashboard,
  Library,
  Lightbulb,
  LineChart,
  MessageCircle,
  Settings,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Rótulo bajo el icono en el carril plegado, si el entero no cabe. */
  labelCorto?: string;
  roles?: string[];
  /**
   * Otras rutas que son pestañas de esta misma sección: estando en ellas, la
   * entrada sigue marcada como activa.
   */
  rutasHermanas?: string[];
  /** Su `data-ayuda`, si algún paso a paso la señala (`lib/ayuda/`). */
  ayuda?: string;
}

/** ¿Está el entrenador en esta sección? La ruta, sus subrutas o una hermana. */
export function esEntradaActiva(item: NavItem, pathname: string): boolean {
  return [item.href, ...(item.rutasHermanas ?? [])].some(
    (ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`),
  );
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Inicio", icon: LayoutDashboard },
  { href: "/athletes", label: "Atletas", icon: Users, ayuda: "nav-atletas" },
  // Junto a Atletas y no al final: la bandeja es trabajo del día a día con las
  // MISMAS personas, no una herramienta suelta. Va antes que Biblioteca porque
  // responder a alguien es más urgente que diseñar un entreno.
  { href: "/mensajes", label: "Mensajes", icon: MessageCircle },
  { href: "/library", label: "Biblioteca", icon: Library, ayuda: "nav-biblioteca" },
  // «Competiciones» (28-nov-2026, MOTOR-UNICO.md §10): la bandeja de «Preparar
  // carrera» (con el contador de lo que espera al entrenador, D10), el
  // calendario de carreras (antes `/carreras`, que redirige) y el catálogo. Las
  // carreras ordenan la temporada, y quién va a cada una (grupo y subgrupos) es
  // lo que el plan del grupo usa. No hay entrada «Periodización» (15-oct-2026):
  // la temporada vive dentro de Atletas, y `/periodization` redirige allí.
  { href: "/competiciones", label: "Competiciones", labelCorto: "Compet.", icon: Trophy, ayuda: "nav-carreras" },
  // Una sola entrada para lo que la IA usa (18-oct-2026): los agentes, las
  // reglas fijas de cada metodología y la base de conocimiento RAG eran tres
  // entradas sueltas. Ahora son pestañas de una sección (`AgentesIaTabs`); las
  // URLs no cambian porque las citas del copiloto enlazan a `/knowledge/{id}`.
  {
    href: "/agentes",
    label: "Agentes IA",
    labelCorto: "Agentes",
    icon: Bot,
    roles: ["coach", "admin"],
    rutasHermanas: ["/metodologias", "/knowledge"],
  },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  { href: "/usage", label: "Consumo IA", icon: LineChart },
  // TEMPORAL («Mandar una mejora» de Nexo): se quita con QUITAR-SUGERENCIAS.md.
  { href: "/sugerencias", label: "Mejoras", icon: Lightbulb },
  { href: "/settings", label: "Ajustes", icon: Settings },
];
