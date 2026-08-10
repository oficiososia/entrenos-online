// @vitest-environment jsdom

/**
 * Tests para `BreadcrumbLabelProvider` — conteo de referencias por `href`.
 *
 * Bug en vivo (2026-08-10, reproducido por el coach): en una ruta con
 * `loading.tsx` y varias queries pesadas (`/periodization/[id]`), una carga
 * DIRECTA por URL (no navegación cliente) dejaba la migaja en el fallback
 * "—" PARA SIEMPRE — pese a que el RSC payload enviado por el servidor
 * contenía el `<SetBreadcrumbLabel>` correcto (verificado leyendo el flight
 * payload byte a byte: un único registro, con el `href`/`label` correctos).
 * `/periodization/[id]/objetivos` (misma migaja de layout, page mucho más
 * ligera) nunca lo sufría, y una vez roto no se autocorregía ni esperando
 * con la página ya hidratada e interactiva.
 *
 * Causa confirmada en vivo: `useSetBreadcrumbLabel` limpia (`clearLabel`) al
 * desmontar. Forzando una carrera real (Fast Refresh de Turbopack
 * remontando el árbol MIENTRAS una navegación estaba en curso — instrumenté
 * `setLabel`/`clearLabel` con logs temporales y miré la consola) se observó
 * más de una instancia del `<SetBreadcrumbLabel>` del layout viva a la vez
 * para el MISMO `href`. Con la limpieza ANTERIOR (borrado incondicional por
 * clave), si el cleanup de la instancia OBSOLETA corría DESPUÉS del
 * `setLabel` de la instancia VIGENTE, borraba el registro bueno — y nadie lo
 * reponía, porque el efecto de la instancia vigente ya se había disparado
 * una vez y sus deps no vuelven a cambiar solas.
 *
 * Comparar solo el VALOR antes de borrar no basta: las dos instancias casi
 * siempre registran el MISMO label (es el mismo plan/atleta/bloque), así que
 * un cleanup obsoleto "parece" seguro por valor y aun así se cargaría el
 * registro vigente. El arreglo real es contar referencias por `href` — la
 * clave solo se borra cuando la ÚLTIMA instancia viva la suelta.
 *
 * Estos tests manejan `setLabel`/`clearLabel` indirectamente, montando y
 * desmontando instancias de `useSetBreadcrumbLabel` con `key` explícita para
 * controlar sin ambigüedad cuál instancia se desmonta en cada paso (sin
 * `key`, React reconciliaría por posición y no simularía la carrera).
 */

import * as React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";

import {
  BreadcrumbLabelProvider,
  useSetBreadcrumbLabel,
  useBreadcrumbLabelOverrides,
} from "@/components/layout/breadcrumb-label-provider";

const HREF = "/periodization/71b033ed-1d44-48a5-8974-63aadc3b326d";
const LABEL = "Ironman Vitoria 2027";

function Registrar({ href, label }: { href: string; label: string }) {
  useSetBreadcrumbLabel(href, label);
  return null;
}

function LabelReader({ href }: { href: string }) {
  const overrides = useBreadcrumbLabelOverrides();
  return <span data-testid="label">{overrides[href] ?? "(sin registrar)"}</span>;
}

describe("BreadcrumbLabelProvider — conteo de referencias por href", () => {
  it("la limpieza de una instancia OBSOLETA no borra el registro de la VIGENTE (mismo href, mismo label)", () => {
    // Paso 1: solo la instancia "obsoleta" (A) está montada.
    const { rerender } = render(
      <BreadcrumbLabelProvider>
        <Registrar key="A" href={HREF} label={LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe(LABEL);

    // Paso 2: la instancia "vigente" (B) monta TAMBIÉN, sin que A se haya
    // desmontado todavía — las dos viven a la vez, igual que en la carrera
    // real (streaming/Fast Refresh remontando mientras la anterior no ha
    // limpiado).
    rerender(
      <BreadcrumbLabelProvider>
        <Registrar key="A" href={HREF} label={LABEL} />
        <Registrar key="B" href={HREF} label={LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe(LABEL);

    // Paso 3: SOLO A se desmonta (su `key` desaparece) — simula el cleanup
    // obsoleto disparándose tarde. B sigue vivo.
    rerender(
      <BreadcrumbLabelProvider>
        <Registrar key="B" href={HREF} label={LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );

    // Antes del fix esto fallaba: `clearLabel` borraba incondicionalmente y
    // la migaja se quedaba sin registro pese a que B sigue montado.
    expect(screen.getByTestId("label").textContent).toBe(LABEL);

    // Paso 4: ahora se desmonta B, la ÚLTIMA instancia viva — el registro sí
    // debe limpiarse (sin esto habría fuga: el fallback "—" nunca volvería a
    // pisar un label persistente de una ruta ya abandonada).
    rerender(
      <BreadcrumbLabelProvider>
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe("(sin registrar)");
  });

  it("la limpieza obsoleta no borra la VIGENTE aunque el label haya cambiado entre instancias", () => {
    const OLD_LABEL = "Cargando…";
    const NEW_LABEL = "Ironman Vitoria 2027";

    const { rerender } = render(
      <BreadcrumbLabelProvider>
        <Registrar key="A" href={HREF} label={OLD_LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe(OLD_LABEL);

    // B monta con un label MÁS FRESCO antes de que A se desmonte.
    rerender(
      <BreadcrumbLabelProvider>
        <Registrar key="A" href={HREF} label={OLD_LABEL} />
        <Registrar key="B" href={HREF} label={NEW_LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe(NEW_LABEL);

    // A (con el valor viejo en su closure) se desmonta tarde — su cleanup no
    // debe pisar el valor fresco que dejó B.
    rerender(
      <BreadcrumbLabelProvider>
        <Registrar key="B" href={HREF} label={NEW_LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe(NEW_LABEL);
  });

  it("al desmontar la única instancia, el registro se limpia (sin fuga)", () => {
    const { rerender } = render(
      <BreadcrumbLabelProvider>
        <Registrar href={HREF} label={LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe(LABEL);

    rerender(
      <BreadcrumbLabelProvider>
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe("(sin registrar)");
  });

  it("cambiar de href (navegar de un plan a otro) no deja el label del anterior", () => {
    const HREF_B = "/periodization/9c6b6c9e-2222-4444-8888-000000000000";
    const LABEL_B = "Otro plan";

    const { rerender } = render(
      <BreadcrumbLabelProvider>
        <Registrar href={HREF} label={LABEL} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );
    expect(screen.getByTestId("label").textContent).toBe(LABEL);

    // Navega a OTRO plan: la instancia del href viejo se desmonta y una
    // nueva, con un href distinto, monta en su lugar.
    rerender(
      <BreadcrumbLabelProvider>
        <Registrar href={HREF_B} label={LABEL_B} />
        <LabelReader href={HREF} />
      </BreadcrumbLabelProvider>,
    );

    // Leyendo el href VIEJO: ya no debe quedar nadie registrado ahí.
    expect(screen.getByTestId("label").textContent).toBe("(sin registrar)");
  });
});
