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
  LineChart,
  MessageCircle,
  Settings,
  Trophy,
  Users,
  BookOpen,
  FlaskConical,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Rótulo bajo el icono en el carril plegado, si el entero no cabe. */
  labelCorto?: string;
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
  // Las carreras ordenan la temporada, y quién va a cada una (grupo y
  // subgrupos) es lo que el plan del grupo usa. No hay entrada «Periodización»
  // (15-oct-2026): la temporada de cada atleta, de cada grupo y del equipo
  // vive dentro de Atletas, y `/periodization` redirige allí.
  { href: "/carreras", label: "Carreras", icon: Trophy },
  { href: "/knowledge", label: "Base de Conocimiento", labelCorto: "Conocimiento", icon: BookOpen, roles: ["coach", "admin"] },
  { href: "/metodologias", label: "Metodologías", icon: FlaskConical, roles: ["coach", "admin"] },
  { href: "/agentes", label: "Agentes", icon: Bot, roles: ["coach", "admin"] },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  { href: "/usage", label: "Consumo IA", icon: LineChart },
  { href: "/settings", label: "Ajustes", icon: Settings },
];
