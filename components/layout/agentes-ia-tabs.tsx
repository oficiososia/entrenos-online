import Link from "next/link";

/**
 * Pestañas de la sección «Agentes IA»: lo que usa la IA del entrenador, en una
 * sola entrada del lateral. Cada pestaña es su propia ruta (no un estado del
 * cliente) para no romper los enlaces que ya existen — las citas del copiloto
 * abren `/knowledge/{id}#ancla` y las actions revalidan `/metodologias`.
 *
 * La pintan arriba las tres páginas: `/agentes`, `/metodologias` y
 * `/knowledge`. La entrada del lateral se marca en las tres por
 * `rutasHermanas` (`components/layout/nav-items.ts`).
 */
export type PestanaAgentesIa = "agentes" | "metodologias" | "conocimiento";

export const PESTANAS_AGENTES_IA: ReadonlyArray<{
  id: PestanaAgentesIa;
  href: string;
  label: string;
}> = [
  { id: "agentes", href: "/agentes", label: "Agentes" },
  { id: "metodologias", href: "/metodologias", label: "Metodologías" },
  { id: "conocimiento", href: "/knowledge", label: "Conocimiento" },
];

export function AgentesIaTabs({ activa }: { activa: PestanaAgentesIa }) {
  return (
    <nav aria-label="Secciones de Agentes IA" className="mb-6 shrink-0">
      <ul className="inline-flex flex-wrap gap-1 rounded-md border p-1 text-sm" role="list">
        {PESTANAS_AGENTES_IA.map((p) => {
          const esActiva = p.id === activa;
          return (
            <li key={p.id}>
              <Link
                href={p.href}
                aria-current={esActiva ? "page" : undefined}
                className={
                  esActiva
                    ? "touch-target inline-flex items-center rounded-sm bg-foreground px-3 py-1 font-medium text-background"
                    : "touch-target inline-flex items-center rounded-sm px-3 py-1 text-muted-foreground hover:text-foreground"
                }
              >
                {p.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
