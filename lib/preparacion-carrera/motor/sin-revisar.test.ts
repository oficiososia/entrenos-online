/**
 * (52) Lo entregado por el SISTEMA al recibir la petición pública, sin revisar:
 * la fase «Entregado automáticamente · sin revisar» (en «Por revisar», cuenta
 * como pendiente), el historial («sistema», «entrega automática») y el
 * interruptor que lee la app del entrenador.
 */
import { describe, expect, it } from "vitest";

import { filasDelHistorial } from "@/components/competiciones/historial";
import { FASE } from "@/components/competiciones/etiquetas";

import { entregaAlRecibirDe, formularioDeFila } from "../formulario-del-entrenador";
import { esPendiente, GRUPO_DE_LA_FASE } from "./bandeja";
import { entregadaSinRevisar, faseDeLaBandeja, generadaAlRecibir } from "./ciclo";
import type { Entrega, VersionLigera } from "./queries";

const EXP = { estado: "listo" as const, version_borrador: null, solicitado_at: "2026-12-02T10:00:00Z", entregado_at: "2026-12-02T10:02:00Z", aprobado_at: "2026-12-02T10:02:00Z", rechazado_at: null };
const v = (o: Partial<VersionLigera> = {}): VersionLigera => ({
  informe_id: "i",
  n: 1,
  basada_en: null,
  motivo: "solicitud",
  estado: "entregada",
  clima_origen: "tipico",
  modelo: "m",
  coste_usd: 0.02,
  creada_por: null,
  creada_at: "2026-12-02T10:00:05Z",
  tomada_por: null,
  tomada_at: null,
  aprobada_por: null,
  aprobada_at: "2026-12-02T10:02:00Z",
  aprobacion: "previa",
  descartada_por: null,
  descartada_at: null,
  ...o,
});

describe("la fase: entregada sin revisar", () => {
  it("la del sistema (previa y no D-7) es «sin revisar», va a «Por revisar» y cuenta como pendiente", () => {
    expect(entregadaSinRevisar(v())).toBe(true);
    expect(generadaAlRecibir(v())).toBe(true);
    expect(faseDeLaBandeja(EXP, [v()])).toBe("sin_revisar");
    expect(GRUPO_DE_LA_FASE.sin_revisar).toBe("por_revisar");
    expect(esPendiente("sin_revisar")).toBe(true);
    expect(FASE.sin_revisar).toBe("Entregado automáticamente · sin revisar");
  });

  it("la D-7 que salió sola sigue siendo «Salió sola»; la del entrenador, «Entregado»", () => {
    expect(faseDeLaBandeja(EXP, [v({ motivo: "d7" })])).toBe("salio_sola");
    expect(faseDeLaBandeja(EXP, [v({ creada_por: "c", aprobada_por: "c", aprobacion: "manual" })])).toBe("entregado");
    expect(generadaAlRecibir(v({ motivo: "d7" }))).toBe(false);
    expect(generadaAlRecibir(v({ creada_por: "c" }))).toBe(false);
  });

  it("si el entrenador abre una versión nueva encima, manda lo abierto", () => {
    expect(faseDeLaBandeja({ ...EXP, version_borrador: 2 }, [v({ estado: "entregada" }), v({ n: 2, estado: "borrador", creada_por: "c", aprobacion: null, aprobada_at: null })])).toBe("borrador");
  });
});

describe("el historial: lo hizo el sistema", () => {
  it("«sistema», «Aprobada sin revisar» y la entrega con «entrega automática · sin revisar»", () => {
    const entrega: Entrega = { id: "x", informe_id: "i", version_n: 1, canal: "nexo", por: null, resultado: "sin_proveedor", at: "2026-12-02T10:02:01Z" };
    const filas = filasDelHistorial(
      {
        expediente: { solicitado_at: EXP.solicitado_at, solicitado_por: null, origen: "publica", rechazado_at: null, rechazo_motivo: null, athlete_id: null, peticion_id: "p" },
        versiones: [v()],
        enmiendas: [],
        entregas: [entrega],
        nombres: {},
        titulos: {},
      },
      "yo",
    );
    expect(filas.find((f) => f.clave === "v1")).toMatchObject({ quien: "sistema", que: expect.stringContaining("al recibir") });
    expect(filas.find((f) => f.clave === "a1")).toMatchObject({ quien: "sistema", que: "Aprobada sin revisar" });
    expect(filas.find((f) => f.clave === "xx")).toMatchObject({ quien: "sistema", detalle: "entrega automática · sin revisar" });
  });
});

describe("el interruptor en la app del entrenador", () => {
  it("con la 52: activo, hoy y tope; sin ella, no viene (la pantalla no lo enseña)", () => {
    expect(formularioDeFila({ slug: "borja", encendido: true, entregar_al_recibir: true, automaticas_hoy: 3, tope_automaticas: 10 })?.alRecibir).toEqual({ activo: true, hoy: 3, tope: 10 });
    expect(formularioDeFila({ slug: "borja", encendido: true })?.alRecibir).toBeUndefined();
    expect(entregaAlRecibirDe({ entregar_al_recibir: "si", automaticas_hoy: 0, tope_automaticas: 10 })).toBeNull();
    expect(entregaAlRecibirDe({ entregar_al_recibir: false, hoy: 1, tope: 10 }, { activo: "entregar_al_recibir", hoy: "hoy", tope: "tope" })).toEqual({ activo: false, hoy: 1, tope: 10 });
  });
});
