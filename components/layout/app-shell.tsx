"use client";

import * as React from "react";

import { Transicion } from "@/components/ui/transicion";

import {
  SidebarCollapseProvider,
  useSidebarCollapse,
} from "@/components/layout/sidebar-collapse-provider";
import { CollapsibleSidebar } from "@/components/layout/sidebar";
import { MobileSidebar } from "@/components/layout/mobile-sidebar";
import type { EstadoLateral } from "@/components/layout/lateral-estado";
import { ProveedorDeAyuda } from "@/components/ayuda/proveedor-de-ayuda";
import { ProveedorDeContadores, type ContadoresDelMenu } from "@/components/layout/contadores-del-menu";

interface AppShellProps {
  displayName: string;
  email: string;
  role?: string | null;
  /** Estado del lateral leído de la cookie por el layout de servidor. */
  estadoLateral: EstadoLateral;
  /** Los números junto a las entradas del lateral, por `href`. */
  contadores?: ContadoresDelMenu;
  children: React.ReactNode;
}

/**
 * Armazón de cliente de la app del entrenador: el lateral (desplegado o
 * plegado a carril de iconos) a la izquierda y el contenido a la derecha.
 *
 * NO hay barra superior. Todo lo que tenía vive en el lateral: buscador
 * (Ctrl K), plegar/desplegar, tema y menú de cuenta. Las migas de pan se
 * fueron con ella: repetían lo que ya dicen la entrada activa del lateral y
 * el título de cada página, y las pantallas de detalle llevan su propio
 * «← Volver a …». En móvil (< 1024 px) queda solo una barrita con el botón
 * que abre el lateral como cajón (`mobile-sidebar.tsx`): sin ella no habría
 * forma de navegar.
 *
 * Lo llama `app/(app)/layout.tsx` (Server Component, que no puede tener
 * estado): este componente monta el proveedor del lateral y pinta
 * `data-lateral`, del que cuelga la variante CSS `riel:` (`app/globals.css`).
 */
export function AppShell({ estadoLateral, contadores = {}, ...props }: AppShellProps) {
  return (
    <SidebarCollapseProvider estadoInicial={estadoLateral}>
      {/* La ayuda («¿Qué quieres hacer?» y su paso a paso), en toda la app. */}
      <ProveedorDeAyuda>
        <ProveedorDeContadores contadores={contadores}>
          <AppShellInner {...props} />
        </ProveedorDeContadores>
      </ProveedorDeAyuda>
    </SidebarCollapseProvider>
  );
}

function AppShellInner({
  displayName,
  email,
  role,
  children,
}: Omit<AppShellProps, "estadoLateral" | "contadores">) {
  const { estado } = useSidebarCollapse();

  return (
    // `contents`: el envoltorio solo existe para colgar `data-lateral` (que
    // leen los descendientes con `riel:`); no crea caja y el lateral y el
    // contenido siguen siendo hijos flex del contenedor raíz del layout.
    <div data-lateral={estado} className="contents">
      <CollapsibleSidebar displayName={displayName} email={email} role={role} />
      <div
        className={[
          // min-w-0: este div es flex item del contenedor raíz en fila
          // (`flex min-h-svh`); sin él, min-width:auto le impide encoger por
          // debajo del contenido más ancho (p. ej. la tabla del catálogo,
          // >4300px) y el html entero se desborda — ningún overflow-auto
          // interior puede activarse porque nadie encoge.
          "flex min-w-0 flex-1 flex-col transition-[padding] duration-300 ease-in-out",
          "lg:pl-[var(--sidebar-width)] lg:riel:pl-[var(--sidebar-rail-width)]",
        ].join(" ")}
      >
        <MobileSidebar displayName={displayName} email={email} role={role} />
        <main id="main" className="flex flex-1 flex-col">
          <FundidoDeRuta>{children}</FundidoDeRuta>
        </main>
      </div>
    </div>
  );
}

/**
 * Cambiar de SEGMENTO funde el contenido (200 ms, clase `fundido`): los
 * enlaces de `ConmutadorDeEnlaces` navegan con el tipo de transición
 * `segmento` y solo ese tipo anima aquí. Sin `key` a propósito: volver a
 * montar el contenido tiraría el estado de los layouts de dentro (el
 * copiloto de Biblioteca). Un `router.refresh()` o un guardado no fundan
 * nada: las cifras que cambian no parpadean.
 */
function FundidoDeRuta({ children }: { children: React.ReactNode }) {
  return (
    <Transicion update={{ segmento: "fundido", default: "none" }} default="none">
      <div className="flex min-w-0 flex-1 flex-col">{children}</div>
    </Transicion>
  );
}
