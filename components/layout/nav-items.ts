import {
  Bot,
  CalendarRange,
  LayoutDashboard,
  Library,
  LineChart,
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
  library: "Biblioteca",
  periodization: "Periodización",
  chat: "Chat IA",
  usage: "Consumo IA",
  settings: "Ajustes",
  admin: "Admin",
  knowledge: "Base de Conocimiento",
  metodologias: "Metodologías",
  agentes: "Agentes",
  new: "Nuevo",
  edit: "Editar",
  analysis: "Análisis",
};
