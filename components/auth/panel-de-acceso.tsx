/**
 * LA TARJETA DEL ACCESO (entrar, registro, recuperar contraseña; 21-dic-2026).
 *
 * Es solo aspecto: el formulario y sus acciones los pone cada página, igual
 * que antes. Dos capas, como una placa de cristal en su bandeja:
 *
 *   marco    `.panel-bisel`, translúcido con filete claro y la sombra de hoja.
 *   tarjeta  `.material`: blanca al 90 % con desenfoque (se ve el degradado
 *            de marca por detrás). Sin `backdrop-filter`, blanca opaca. Con el
 *            peor fondo detrás, la tinta y el gris siguen dando AA.
 *
 * Entre una página y otra (entrar ⇄ registro ⇄ recuperar) funde: la tarjeta
 * va en un `<Transicion>` con `enter`/`exit` de clase `fundido`, que se apaga
 * con `prefers-reduced-motion` (globals.css).
 */
import * as React from "react";

import { cn } from "@/lib/utils";
import { Transicion } from "@/components/ui/transicion";

export function PanelDeAcceso({
  antetitulo,
  titulo,
  descripcion,
  icono,
  children,
  className,
}: {
  /** Una palabra encima del título («Entrenadores»). */
  antetitulo?: React.ReactNode;
  titulo: React.ReactNode;
  descripcion?: React.ReactNode;
  icono?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Transicion enter="fundido" exit="fundido" default="none">
      <div className={cn("aparece w-full max-w-[420px]", className)}>
        <div className="panel-bisel rounded-[30px] p-1.5">
          <div className="material rounded-[24px] px-6 pt-7 pb-6 text-card-foreground shadow-[inset_0_1px_0_rgb(255_255_255/0.7)] sm:px-8 sm:pt-9 sm:pb-8 dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]">
            <div className="flex flex-col gap-2">
              {antetitulo ? (
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-acento-tinte px-2.5 py-1 text-[12px] font-semibold text-acento">
                  {icono}
                  {antetitulo}
                </span>
              ) : null}
              <h1 className="m-0 font-titulo text-[30px] leading-[1.05] font-bold tracking-[-0.4px] text-balance text-foreground sm:text-[34px]">
                {titulo}
              </h1>
              {descripcion ? (
                <p className="m-0 max-w-[36ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
                  {descripcion}
                </p>
              ) : null}
            </div>
            <div className="mt-7">{children}</div>
          </div>
        </div>
      </div>
    </Transicion>
  );
}

/** El botón principal del acceso: píldora Profundo de 48 px con lupa. */
export const claseBotonDeAcceso =
  "boton-lupa h-12 w-full rounded-full text-[15px] font-semibold shadow-[0_1px_2px_rgb(11_107_100/0.2),0_8px_20px_rgb(11_107_100/0.22)]";

/** Los campos del acceso: 48 px y radio de 14 (el dedo, en el iPad). */
export const claseCampoDeAcceso = "h-12 rounded-[14px] bg-card px-4 text-base";
