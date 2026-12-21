import Link from "next/link";
import { ArrowRight, BookOpen, CalendarRange, MessagesSquare, TrendingUp } from "lucide-react";

import { LogoTritones, PieByNexo, SimboloTritones } from "@/components/brand/logo-tritones";
import { claseBotonClaro, claseBotonTextoDeCabecera } from "@/components/layout/cabecera-de-marca";
import { EnlacesLegales } from "@/components/legal/enlaces-legales";
import { cn } from "@/lib/utils";

/**
 * LA PORTADA (rediseño Tritones «by Nexo», 21-dic-2026). Una cabecera de
 * marca grande con las dos entradas de siempre («Entrar» → /login, «Mi panel»
 * → /dashboard) y, debajo, cuatro tarjetas que dicen qué hay dentro. Solo
 * texto blanco sobre el degradado (≥ 4,87:1); en las tarjetas, tinta y gris
 * de la app (≥ 8:1 sobre blanco).
 *
 * Con la sesión ya iniciada (`conSesion`, la lee `app/page.tsx`) no ofrece
 * «Iniciar sesión» ni «Empezar»: arriba «Mi panel» y, en grande, «Ir a mi
 * panel» (pulido 3, 21-dic-2026). Es solo vista: se pinta igual con datos de
 * prueba.
 */
const PIEZAS = [
  {
    icono: CalendarRange,
    titulo: "Temporada",
    texto: "Bloques, semanas y carreras de cada atleta, del primer día a la competición A.",
    ancho: "md:col-span-7",
    dibujo: "fases",
  },
  {
    icono: TrendingUp,
    titulo: "Carga",
    texto: "CTL, ATL y TSB recalculados con lo que cada atleta ha entrenado de verdad.",
    ancho: "md:col-span-5",
    dibujo: "curva",
  },
  {
    icono: BookOpen,
    titulo: "Biblioteca",
    texto: "Tus entrenos ordenados por zona, objetivo y nivel, listos para meter en el plan.",
    ancho: "md:col-span-5",
    dibujo: "zonas",
  },
  {
    icono: MessagesSquare,
    titulo: "Mensajes",
    texto: "Habla con tus atletas y ve en Inicio quién te ha escrito y qué tienes sin leer.",
    ancho: "md:col-span-7",
    dibujo: null,
  },
] as const;

export function Portada({ conSesion }: { conSesion: boolean }) {
  return (
    <div className="flex min-h-svh flex-1 flex-col bg-background">
      <main className="flex flex-1 flex-col">
        {/* ── Cabecera de marca ─────────────────────────────────────── */}
        <section
          aria-labelledby="portada-titulo"
          className="relative isolate overflow-hidden text-white shadow-cabecera [background:var(--cabecera-marca)] sm:mx-3 sm:mt-3 sm:rounded-[36px] max-sm:rounded-b-[32px]"
        >
          {/* Textura: la salamandra enorme, casi transparente, y un brillo abajo. */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
            <SimboloTritones
              size={620}
              etiqueta=""
              className="absolute -right-24 -bottom-40 opacity-[0.07] max-md:size-[380px] max-md:-right-20 max-md:-bottom-24"
            />
            <div className="absolute inset-0 [background:radial-gradient(55%_70%_at_0%_100%,rgb(127_224_214/0.16),transparent_70%)]" />
          </div>

          <div className="mx-auto flex w-full max-w-6xl flex-col px-5 pt-5 pb-14 sm:px-10 sm:pt-8 sm:pb-20 lg:pb-24">
            <header className="flex items-center justify-between gap-4">
              <LogoTritones alto={44} tono="sobre-oscuro" />
              <Link
                href={conSesion ? "/dashboard" : "/login"}
                className="inline-flex h-11 items-center rounded-full px-4 text-[15px] font-semibold text-white shadow-[inset_0_0_0_1px_var(--cabecera-filete)] transition-colors hover:bg-[var(--cabecera-boton)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {conSesion ? "Mi panel" : "Iniciar sesión"}
              </Link>
            </header>

            <div className="flex max-w-3xl flex-col gap-6 pt-16 sm:pt-24 lg:pt-28">
              <span
                className="aparece inline-flex w-fit items-center rounded-full bg-[var(--cabecera-boton)] px-3 py-1 text-[13px] font-semibold text-white shadow-[inset_0_0_0_1px_var(--cabecera-filete)]"
              >
                Para entrenadores de triatlón
              </span>
              <h1
                id="portada-titulo"
                className="aparece m-0 font-titulo text-[clamp(44px,7.4vw,88px)] leading-[0.95] font-bold tracking-[-0.02em] text-balance text-white"
                style={{ "--retraso": "70ms" } as React.CSSProperties}
              >
                La temporada de tu grupo, en un solo sitio.
              </h1>
              <p
                className="aparece m-0 max-w-[52ch] text-[17px] leading-relaxed text-pretty text-white sm:text-lg"
                style={{ "--retraso": "140ms" } as React.CSSProperties}
              >
                Planifica los entrenamientos de cada atleta, sigue su carga y su
                progreso, y habla con ellos sin salir de la app.
              </p>
              <div
                className="aparece flex flex-wrap items-center gap-3 pt-2"
                style={{ "--retraso": "210ms" } as React.CSSProperties}
              >
                <Link
                  href={conSesion ? "/dashboard" : "/login"}
                  className={cn(claseBotonClaro, "boton-lupa h-12 gap-2 pr-1.5 pl-6")}
                >
                  {conSesion ? "Ir a mi panel" : "Empezar"}
                  <span className="boton-lupa-icono inline-flex size-9 items-center justify-center rounded-full bg-[#0b6b64] text-white">
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </Link>
                {conSesion ? null : (
                  <Link href="/dashboard" className={cn(claseBotonTextoDeCabecera, "boton-lupa h-12 px-6")}>
                    Mi panel
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ── Qué hay dentro ─────────────────────────────────────────── */}
        <section aria-labelledby="portada-piezas" className="mx-auto w-full max-w-6xl px-4 py-14 sm:px-8 sm:py-20">
          <h2 id="portada-piezas" className="m-0 mb-6 font-titulo text-[28px] leading-tight font-bold tracking-[-0.3px] text-balance text-foreground sm:mb-8 sm:text-[34px]">
            Qué tienes dentro
          </h2>
          <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 md:grid-cols-12">
            {PIEZAS.map((p, i) => {
              const Icono = p.icono;
              return (
                <li
                  key={p.titulo}
                  className={cn("aparece rounded-[28px] bg-black/[0.03] p-1.5 ring-1 ring-black/[0.04] dark:bg-white/[0.04] dark:ring-white/[0.06]", p.ancho)}
                  style={{ "--retraso": `${280 + i * 70}ms` } as React.CSSProperties}
                >
                  <div className="flex h-full flex-col gap-5 rounded-[22px] bg-card px-6 py-6 shadow-tarjeta sm:px-7 sm:py-7">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex size-10 items-center justify-center rounded-[12px] bg-acento-tinte text-acento">
                        <Icono className="size-5" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <h3 className="m-0 font-titulo text-[22px] font-bold tracking-[-0.2px] text-foreground">{p.titulo}</h3>
                    </div>
                    <p className="m-0 max-w-[46ch] text-[15px] leading-relaxed text-muted-foreground">{p.texto}</p>
                    {p.dibujo ? <Dibujo tipo={p.dibujo} /> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      <footer className="flex flex-col items-center gap-0.5 px-6 pb-6 text-center text-[13px] text-muted-foreground">
        <EnlacesLegales />
        <span>&copy; 2026 Entrenos Online</span>
        <PieByNexo className="px-0 pt-2 pb-0 text-[13px] text-muted-foreground" />
      </footer>
    </div>
  );
}

/** Dibujos de adorno de las tarjetas (sin datos: `aria-hidden`). */
function Dibujo({ tipo }: { tipo: "fases" | "curva" | "zonas" }) {
  if (tipo === "fases") {
    const fases = [
      { ancho: "34%", color: "var(--zone-z2)" },
      { ancho: "28%", color: "var(--zone-z4)" },
      { ancho: "22%", color: "var(--zone-z6)" },
      { ancho: "10%", color: "var(--zone-z7)" },
    ];
    return (
      <div aria-hidden="true" className="mt-auto flex h-3 gap-1">
        {fases.map((f, i) => (
          <span key={i} className="h-full rounded-full" style={{ width: f.ancho, background: f.color, opacity: 0.85 }} />
        ))}
        <span className="ml-auto size-3 rounded-full bg-meta" />
      </div>
    );
  }
  if (tipo === "curva") {
    return (
      <svg aria-hidden="true" viewBox="0 0 240 48" className="mt-auto h-12 w-full" preserveAspectRatio="none">
        <path d="M0 40 C40 38 60 30 90 26 S150 14 180 16 S220 10 240 6" fill="none" stroke="var(--carga-ctl, #0b6b64)" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M0 44 C30 30 50 42 80 30 S130 34 160 20 S210 26 240 14" fill="none" stroke="var(--carga-atl, #b35f00)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      </svg>
    );
  }
  return (
    <div aria-hidden="true" className="mt-auto flex gap-1.5">
      {[1, 2, 3, 4, 5, 6, 7, 8].map((z) => (
        <span key={z} className="h-6 flex-1 rounded-[7px]" style={{ background: `var(--zone-z${z})`, opacity: 0.2 + z * 0.08 }} />
      ))}
    </div>
  );
}
