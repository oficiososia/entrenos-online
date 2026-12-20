/**
 * transicion.tsx — `<Transicion>` = `<ViewTransition>` de React, con red.
 *
 * El App Router sirve el React canary de Next (`next/dist/compiled/react`),
 * que trae `ViewTransition`; los tests (vitest) cargan el React estable, que
 * no lo trae. Aquí se coge si existe y, si no, se pintan los hijos tal cual:
 * sin la API (o en un navegador sin View Transitions) la app funciona igual,
 * solo que sin animar. Las clases (`fundido`, `viaje`) viven en globals.css.
 */
import * as React from "react";

type Props = React.ViewTransitionProps;

const Nativa = (React as unknown as { ViewTransition?: React.ComponentType<Props> }).ViewTransition;

export function Transicion(props: Props) {
  if (!Nativa) return <>{props.children}</>;
  return <Nativa {...props} />;
}
