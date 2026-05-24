import {
  CalendarRange,
  LayoutDashboard,
  Library,
  MessagesSquare,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Inicio", icon: LayoutDashboard },
  { href: "/athletes", label: "Atletas", icon: Users },
  { href: "/library", label: "Biblioteca", icon: Library },
  { href: "/periodization", label: "Periodización", icon: CalendarRange },
  { href: "/chat", label: "Chat IA", icon: MessagesSquare },
];

export const SECONDARY_NAV_ITEMS: NavItem[] = [
  { href: "/settings", label: "Ajustes", icon: Settings },
];

export const ROUTE_LABELS: Record<string, string> = {
  dashboard: "Inicio",
  athletes: "Atletas",
  library: "Biblioteca",
  periodization: "Periodización",
  chat: "Chat IA",
  settings: "Ajustes",
};
