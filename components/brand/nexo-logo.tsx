/**
 * El LOGOTIPO de Nexo: el wordmark (símbolo + «exo») y el símbolo solo.
 *
 * Geometría EXACTA de `docs/marca/HANDOFF.md` (28-oct-2026), no a ojo: el
 * símbolo es la N — dos trazos verticales (atleta y entrenador) atados por una
 * diagonal de latón que pasa POR ENCIMA, con un corte a cada lado. El corte es
 * una máscara que resta a los verticales la misma diagonal con un trazo más
 * grueso (15 frente a 9). La máscara lleva un id único por instancia
 * (`useId`): con un id fijo, dos logos en la misma página compartirían la
 * máscara del primero y, si ese se desmonta, el segundo perdería el corte.
 *
 * Reglas de la marca que este componente hace cumplir:
 *  · El wordmark no baja de 20px de cuerpo: por debajo se pinta el símbolo
 *    solo (que no baja de 16px).
 *  · Símbolo y «exo» nunca se separan: van en el mismo elemento.
 *  · «Nexo» nunca se escribe en texto como logo: quien lo necesite, usa esto.
 *
 * Copia de `entrenos-atleta/components/brand/nexo-logo.tsx`: las dos apps
 * llevan la misma marca. Quién lo usa aquí: la cabecera del lateral
 * (`components/layout/sidebar-content.tsx`) y la barrita móvil
 * (`components/layout/mobile-sidebar.tsx`).
 */
import { useId, type CSSProperties } from "react";

/**
 * Tonos del handoff (prop `tone`). `auto` no está en la tabla: es `dark` en tema claro y
 * `light` en oscuro, para las superficies que siguen el tema de la app.
 */
export type NexoTone = "auto" | "dark" | "light" | "brass" | "monoDark" | "monoLight";

const NOCHE = "#121A26";
const PAPEL = "#F7F5F0";

const TONOS: Record<NexoTone, { tinta: string; diagonal: string }> = {
  // `light-dark()` resuelve por el `color-scheme` de la app (ver globals.css);
  // el latón sale del token, que ya tiene sus dos valores (#B08A4A / #C9A468).
  auto: { tinta: `light-dark(${NOCHE}, ${PAPEL})`, diagonal: "var(--color-laton)" },
  dark: { tinta: NOCHE, diagonal: "#B08A4A" },
  light: { tinta: PAPEL, diagonal: "#C9A468" },
  brass: { tinta: NOCHE, diagonal: PAPEL },
  monoDark: { tinta: NOCHE, diagonal: NOCHE },
  monoLight: { tinta: PAPEL, diagonal: PAPEL },
};

/** Cuerpo mínimo del wordmark; por debajo, solo el símbolo. */
export const NEXO_WORDMARK_MIN = 20;
/** Lado mínimo del símbolo solo. */
export const NEXO_SIMBOLO_MIN = 16;

const VERTICALES = "M17 50V14M47 50V14";
const DIAGONAL = "M17 14L47 50";

/** Un id válido dentro de `url(#…)`: `useId` puede traer `:` o `«»`. */
function idDeMascara(crudo: string): string {
  return `nexo-corte-${crudo.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

/** Los trazos del símbolo, en el sistema de coordenadas 0 0 64 64. */
function Trazos({
  tono,
  trazo,
  mascara,
}: {
  tono: NexoTone;
  trazo: number;
  mascara: string;
}) {
  const { tinta, diagonal } = TONOS[tono];
  return (
    <>
      <defs>
        <mask id={mascara} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
          <rect x="0" y="0" width="64" height="64" fill="#fff" />
          <path d={DIAGONAL} stroke="#000" strokeWidth={15} strokeLinecap="round" fill="none" />
        </mask>
      </defs>
      <path
        d={VERTICALES}
        mask={`url(#${mascara})`}
        style={{ stroke: tinta }}
        strokeWidth={trazo}
        strokeLinecap="round"
        fill="none"
      />
      <path d={DIAGONAL} style={{ stroke: diagonal }} strokeWidth={trazo} strokeLinecap="round" fill="none" />
    </>
  );
}

type SimboloProps = {
  /** Lado en px (mínimo 16). */
  size?: number;
  tone?: NexoTone;
  /** Texto accesible. Vacío = decorativo (`aria-hidden`). */
  etiqueta?: string;
  className?: string;
};

/** El símbolo solo (la N), en su caja cuadrada de 64. */
export function NexoSimbolo({ size = 24, tone = "auto", etiqueta = "Nexo", className }: SimboloProps) {
  const mascara = idDeMascara(useId());
  const lado = Math.max(size, NEXO_SIMBOLO_MIN);
  return (
    <svg
      viewBox="0 0 64 64"
      width={lado}
      height={lado}
      className={className}
      {...(etiqueta ? { role: "img", "aria-label": etiqueta } : { "aria-hidden": true })}
    >
      <Trazos tono={tone} trazo={9} mascara={mascara} />
    </svg>
  );
}

type LogoProps = {
  /** Cuerpo de letra en px (el `font-size` del wordmark). Mínimo 20. */
  size?: number;
  tone?: NexoTone;
  className?: string;
};

/**
 * El wordmark: símbolo + «exo» en Schibsted Grotesk 700. Por debajo de 20px
 * de cuerpo pinta el símbolo solo, a la altura de una mayúscula de ese cuerpo.
 */
export function NexoLogo({ size = 22, tone = "auto", className }: LogoProps) {
  const mascara = idDeMascara(useId());

  if (size < NEXO_WORDMARK_MIN) {
    return <NexoSimbolo size={size} tone={tone} className={className} />;
  }

  const estilo: CSSProperties = {
    display: "inline-block",
    fontFamily: "var(--font-nexo), system-ui, sans-serif",
    fontSize: size,
    fontWeight: 700,
    letterSpacing: "-0.04em",
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: TONOS[tone].tinta,
  };

  return (
    <span role="img" aria-label="Nexo" className={className} style={estilo}>
      <svg
        viewBox="12 9.5 40 45"
        aria-hidden
        // `display: inline` explícito: el preflight de Tailwind pone los
        // `<svg>` en bloque y partiría el wordmark en dos líneas.
        style={{ display: "inline", height: "0.71em", width: "0.63em", verticalAlign: "baseline", marginRight: "0.03em" }}
      >
        <Trazos tono={tone} trazo={9} mascara={mascara} />
      </svg>
      <span aria-hidden>exo</span>
    </span>
  );
}
