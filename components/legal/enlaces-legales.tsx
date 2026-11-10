/**
 * LOS TRES TEXTOS LEGALES en la app del entrenador (auditoría 10-nov-2026,
 * R-08: «ni Nexo ni la app del entrenador enlazan la política o los
 * términos»). Los textos viven SOLO en Nexo; estas rutas (`app/(legal)/*`)
 * redirigen allí, así que aquí van como enlaces normales (`<a>`, no
 * `<Link>`: el destino final es otro dominio).
 *
 * Los pintan el pie del acceso (`app/(auth)/layout.tsx`) y el menú de la
 * cuenta del lateral (`components/auth/account-menu-content.tsx`).
 */
export const TEXTOS_LEGALES = [
  { href: "/privacy", texto: "Privacidad" },
  { href: "/terms", texto: "Términos" },
  { href: "/aviso-legal", texto: "Aviso legal" },
] as const;

export function EnlacesLegales({ className }: { className?: string }) {
  return (
    <nav aria-label="Textos legales" className={className}>
      <ul className="flex flex-wrap items-center justify-center gap-x-1">
        {TEXTOS_LEGALES.map((t, i) => (
          <li key={t.href} className="flex items-center">
            {i > 0 ? (
              <span aria-hidden className="px-0.5">
                ·
              </span>
            ) : null}
            <a
              href={t.href}
              className="inline-flex min-h-11 items-center px-2 underline-offset-2 hover:underline"
            >
              {t.texto}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
