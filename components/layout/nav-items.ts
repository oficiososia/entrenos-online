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
  celda: "Celda",
  blocks: "Bloques",
  families: "Familias",
  knowledge: "Base de Conocimiento",
  metodologias: "Metodologías",
  agentes: "Agentes",
  new: "Nuevo",
  edit: "Editar",
  analysis: "Análisis",
  comparar: "Comparar atletas",
};
