"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  CalendarRange,
  Dumbbell,
  LayoutDashboard,
  Library,
  LogOut,
  MessagesSquare,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
  User,
  UserPlus,
  Users,
} from "lucide-react";
import { useTheme } from "next-themes";

import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  GLOBAL_SEARCH_MIN_QUERY_LENGTH,
  type GlobalSearchItem,
  type GlobalSearchResults,
} from "@/lib/search/global-search";

/**
 * Custom event used by sibling components (e.g. the header search button) to
 * request opening the global command palette without prop-drilling state.
 */
export const COMMAND_PALETTE_OPEN_EVENT = "entrenos:command-palette:open";

// P2(command-palette-incomplete): la paleta solo incluye enlaces de navegación
// y acciones básicas. Pendiente: añadir acciones de atleta (crear, buscar),
// biblioteca (nueva sesión), y periodización (ir a semana actual).
// No bloquea funcionalidad; es una mejora de UX.

export function openCommandPalette() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_OPEN_EVENT));
}

/** Espera tras la última tecla antes de pedir resultados al servidor. */
const SEARCH_DEBOUNCE_MS = 250;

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

/** Comparación sin tildes ni mayúsculas ("periodizacion" ≈ "Periodización"). */
function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "");
}

function matchesQuery(label: string, query: string): boolean {
  return normalizeText(label).includes(normalizeText(query));
}

export default function CommandPalette() {
  const router = useRouter();
  const pathname = usePathname();
  const { setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);

  // Búsqueda global de contenido (GET /api/search): el texto tecleado, los
  // grupos remotos (atletas/periodizaciones/entrenos) y el estado de carga.
  // Resuelve la fricción #7 del diagnóstico de autoría directa: antes la
  // paleta solo navegaba a rutas fijas.
  const [query, setQuery] = React.useState("");
  const [remote, setRemote] = React.useState<GlobalSearchResults | null>(null);
  // Query a la que responde `remote`. Permite DERIVAR el estado "buscando…"
  // (remoteFor ≠ query actual) sin escribir un flag de loading síncronamente
  // dentro del effect (regla react-hooks/set-state-in-effect).
  const [remoteFor, setRemoteFor] = React.useState("");

  // Si el coach esta en la ficha de un atleta (/athletes/<id>), propagamos su
  // athlete_id al alta de periodizacion para no perder el contexto.
  const newPeriodizationHref = React.useMemo(() => {
    const match = pathname?.match(/^\/athletes\/([^/]+)/);
    return match ? `/periodization/nueva?athlete=${match[1]}` : "/periodization/nueva";
  }, [pathname]);

  // Cierra y devuelve la paleta a su estado inicial (sin texto ni
  // resultados). El reset vive en los event handlers, no en un effect que
  // observe `open` (react-hooks/set-state-in-effect).
  const closePalette = React.useCallback(() => {
    setOpen(false);
    setQuery("");
    setRemote(null);
    setRemoteFor("");
  }, []);

  // ⌘K / Ctrl+K global listener + external open trigger. Depende de `open`
  // para que el toggle cierre con reset incluido (re-suscribir el listener al
  // abrir/cerrar es barato).
  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        (event.key === "k" || event.key === "K") &&
        (event.metaKey || event.ctrlKey)
      ) {
        event.preventDefault();
        if (open) closePalette();
        else setOpen(true);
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
  }, [open, closePalette]);

  // Fetch con debounce + AbortController: cada tecla reinicia el temporizador
  // y aborta la petición en vuelo. Un error degrada en silencio (desaparecen
  // los grupos remotos, la paleta sigue navegando). El cuerpo del effect no
  // escribe estado: solo los callbacks asíncronos (debounce/respuesta).
  React.useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < GLOBAL_SEARCH_MIN_QUERY_LENGTH) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return (await res.json()) as GlobalSearchResults;
        })
        .then((data) => {
          setRemote(data);
          setRemoteFor(q);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          console.error("[command-palette] búsqueda global:", err);
          setRemote(null);
          setRemoteFor(q);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  const runCommand = React.useCallback(
    (fn: () => void) => {
      closePalette();
      // Defer so the dialog can close cleanly before navigation / theme change.
      setTimeout(fn, 0);
    },
    [closePalette],
  );

  // Cierre desde el propio Dialog (Esc, click fuera) con el mismo reset.
  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (next) setOpen(true);
      else closePalette();
    },
    [closePalette],
  );

  // TODO(logout-dedup): duplicado en user-menu.tsx, sidebar-user.tsx y
  // account-card.tsx. Extraer a `lib/auth/logout-form.ts` o un hook.
  const handleLogout = React.useCallback(() => {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "/logout";
    document.body.appendChild(form);
    form.submit();
  }, []);

  const trimmedQuery = query.trim();
  const hasQuery = trimmedQuery.length > 0;
  const searchActive = trimmedQuery.length >= GLOBAL_SEARCH_MIN_QUERY_LENGTH;
  // "Buscando…" derivado: hay búsqueda activa cuya respuesta aún no llegó.
  const pendingSearch = searchActive && remoteFor !== trimmedQuery;

  // Filtrado manual de los items estáticos: el Command lleva
  // `shouldFilter={false}` (ver abajo), así que aquí decidimos qué se ve.
  const visibleNav = hasQuery
    ? NAV_ITEMS.filter((item) => matchesQuery(item.label, trimmedQuery))
    : NAV_ITEMS;

  const quickActions: Array<{
    label: string;
    icon: typeof UserPlus;
    run: () => void;
  }> = [
    {
      label: "Nuevo atleta",
      icon: UserPlus,
      run: () => router.push("/athletes?new=1"),
    },
    {
      label: "Nuevo workout",
      icon: Plus,
      run: () => router.push("/library?new=1"),
    },
    {
      label: "Nueva periodización",
      icon: CalendarRange,
      run: () => router.push(newPeriodizationHref),
    },
    { label: "Cerrar sesión", icon: LogOut, run: handleLogout },
  ];
  const visibleActions = hasQuery
    ? quickActions.filter((item) => matchesQuery(item.label, trimmedQuery))
    : quickActions;

  const themeItems: Array<{
    label: string;
    icon: typeof Sun;
    theme: "light" | "dark" | "system";
  }> = [
    { label: "Tema claro", icon: Sun, theme: "light" },
    { label: "Tema oscuro", icon: Moon, theme: "dark" },
    { label: "Tema del sistema", icon: Monitor, theme: "system" },
  ];
  const visibleTheme = hasQuery
    ? themeItems.filter((item) => matchesQuery(item.label, trimmedQuery))
    : themeItems;

  // Grupos remotos: solo con texto suficiente y respuesta del servidor.
  const remoteGroups: Array<{
    key: string;
    heading: string;
    icon: typeof User;
    items: GlobalSearchItem[];
  }> =
    searchActive && remote
      ? [
          { key: "athletes", heading: "Atletas", icon: User, items: remote.athletes },
          {
            key: "periodizations",
            heading: "Periodizaciones",
            icon: CalendarRange,
            items: remote.periodizations,
          },
          { key: "workouts", heading: "Entrenos", icon: Dumbbell, items: remote.workouts },
        ].filter((group) => group.items.length > 0)
      : [];

  // Secciones visibles, para intercalar separadores solo entre las que existen.
  // El contenido real va PRIMERO: al teclear "ana", el primer Enter debe caer
  // en la atleta Ana, no en "Ir a Atletas".
  const sections: Array<{ key: string; node: React.ReactNode }> = [];

  if (remoteGroups.length > 0) {
    sections.push({
      key: "content",
      node: (
        <>
          {remoteGroups.map((group) => {
            const Icon = group.icon;
            return (
              <CommandGroup key={group.key} heading={group.heading}>
                {group.items.map((item) => (
                  <CommandItem
                    key={item.id}
                    value={`${group.key}:${item.id}`}
                    onSelect={() => runCommand(() => router.push(item.href))}
                  >
                    <Icon aria-hidden="true" />
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate">{item.label}</span>
                      {item.sublabel ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {item.sublabel}
                        </span>
                      ) : null}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
        </>
      ),
    });
  }

  if (visibleNav.length > 0) {
    sections.push({
      key: "nav",
      node: (
        <CommandGroup heading="Navegación">
          {visibleNav.map((item) => {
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
      ),
    });
  }

  if (visibleActions.length > 0) {
    sections.push({
      key: "actions",
      node: (
        <CommandGroup heading="Acciones rápidas">
          {visibleActions.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.label}
                value={item.label}
                onSelect={() => runCommand(item.run)}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      ),
    });
  }

  if (visibleTheme.length > 0) {
    sections.push({
      key: "theme",
      node: (
        <CommandGroup heading="Cambiar tema">
          {visibleTheme.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.label}
                value={item.label}
                onSelect={() => runCommand(() => setTheme(item.theme))}
              >
                <Icon aria-hidden="true" />
                <span>{item.label}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      ),
    });
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Paleta de comandos"
      description="Busca atletas, planes y entrenos, o ejecuta acciones rápidas."
    >
      {/*
        El root <Command> es obligatorio: CommandInput/CommandList son
        primitivos de cmdk y sin él no hay contexto (la paleta crasheaba al
        abrirse — CommandDialog de ui/command.tsx no lo incluye).

        shouldFilter={false}: los grupos remotos ya vienen filtrados por el
        servidor (p.ej. un atleta encontrado por email cuyo label no contiene
        el texto tecleado); si cmdk re-filtrara por label los borraría. El
        filtrado de los items estáticos se hace a mano arriba (sin tildes).
      */}
      <Command shouldFilter={false}>
        <CommandInput
          placeholder="Buscar atletas, planes, entrenos…"
          autoFocus
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>
            {pendingSearch ? "Buscando…" : "Sin resultados."}
          </CommandEmpty>
          {sections.map((section, index) => (
            <React.Fragment key={section.key}>
              {index > 0 ? <CommandSeparator /> : null}
              {section.node}
            </React.Fragment>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
