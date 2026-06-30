"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarRange,
  LayoutDashboard,
  Library,
  LogOut,
  MessagesSquare,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
  UserPlus,
  Users,
} from "lucide-react";
import { useTheme } from "next-themes";

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";

/**
 * Custom event used by sibling components (e.g. the header search button) to
 * request opening the global command palette without prop-drilling state.
 */
export const COMMAND_PALETTE_OPEN_EVENT = "entrenos:command-palette:open";

export function openCommandPalette() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_OPEN_EVENT));
}

const NAV_ITEMS: Array<{
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
}> = [
  { label: "Ir a Inicio", href: "/dashboard", icon: LayoutDashboard },
  { label: "Ir a Atletas", href: "/athletes", icon: Users },
  { label: "Ir a Biblioteca", href: "/library", icon: Library },
  { label: "Ir a Periodización", href: "/periodization", icon: CalendarRange },
  { label: "Ir a Chat IA", href: "/chat", icon: MessagesSquare },
  { label: "Ir a Ajustes", href: "/settings", icon: Settings },
];

export default function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const { setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);

  // Si el coach esta en la ficha de un atleta (/athletes/<id>), propagamos su
  // athlete_id al alta de periodizacion para no perder el contexto.
  const newPeriodizationHref = React.useMemo(() => {
    const match = pathname?.match(/^\/athletes\/([^/]+)/);
    return match ? `/periodization/nueva?athlete=${match[1]}` : "/periodization/nueva";
  }, [pathname]);

  // ⌘K / Ctrl+K global listener + external open trigger.
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        (event.key === "k" || event.key === "K") &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    function onOpenRequest() {
      setOpen(true);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpenRequest);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(COMMAND_PALETTE_OPEN_EVENT, onOpenRequest);
    };
  }, []);

  const runCommand = React.useCallback((fn: () => void) => {
    setOpen(false);
    // Defer so the dialog can close cleanly before navigation / theme change.
    setTimeout(fn, 0);
  }, []);

  const handleLogout = React.useCallback(() => {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/logout";
    document.body.appendChild(form);
    form.submit();
  }, []);

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Paleta de comandos"
      description="Navega y ejecuta acciones rápidas."
    >
      <CommandInput placeholder="Buscar comandos…" autoFocus />
      <CommandList>
        <CommandEmpty>Sin resultados.</CommandEmpty>

        <CommandGroup heading="Navegación">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.href}
                value={item.label}
                onSelect={() => runCommand(() => router.push(item.href))}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>

        <CommandSeparator />

        {/* TODO: cargar atletas dinámicamente cuando tengamos endpoint */}

        <CommandGroup heading="Acciones rápidas">
          <CommandItem
            value="Nuevo atleta"
            onSelect={() => runCommand(() => router.push("/athletes?new=1"))}
          >
            <UserPlus aria-hidden="true" />
            <span>Nuevo atleta</span>
          </CommandItem>
          <CommandItem
            value="Nuevo workout"
            onSelect={() => runCommand(() => router.push("/library?new=1"))}
          >
            <Plus aria-hidden="true" />
            <span>Nuevo workout</span>
          </CommandItem>
          <CommandItem
            value="Nueva periodización"
            onSelect={() =>
              runCommand(() => router.push(newPeriodizationHref))
            }
          >
            <CalendarRange aria-hidden="true" />
            <span>Nueva periodización</span>
          </CommandItem>
          <CommandItem
            value="Cerrar sesión"
            onSelect={() => runCommand(handleLogout)}
          >
            <LogOut aria-hidden="true" />
            <span>Cerrar sesión</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Cambiar tema">
          <CommandItem
            value="Tema claro"
            onSelect={() => runCommand(() => setTheme("light"))}
          >
            <Sun aria-hidden="true" />
            <span>Tema claro</span>
          </CommandItem>
          <CommandItem
            value="Tema oscuro"
            onSelect={() => runCommand(() => setTheme("dark"))}
          >
            <Moon aria-hidden="true" />
            <span>Tema oscuro</span>
          </CommandItem>
          <CommandItem
            value="Tema del sistema"
            onSelect={() => runCommand(() => setTheme("system"))}
          >
            <Monitor aria-hidden="true" />
            <span>Tema del sistema</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
