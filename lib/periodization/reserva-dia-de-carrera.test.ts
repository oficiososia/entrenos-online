import { describe, it, expect } from "vitest";

import {
  cargarReservasDeCarrera,
  computeReservasDeCarrera,
  type EventoParaReserva,
} from "./reserva-dia-de-carrera";
import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";

// Tres semanas consecutivas (lunes ISO): 05/01, 12/01 y 19/01 de 2026.
const MICROS = [
  { id: "m1", week_start: "2026-01-05" },
  { id: "m2", week_start: "2026-01-12" },
  { id: "m3", week_start: "2026-01-19" },
];
const PERIO = "perio-1";

const evento = (over: Partial<EventoParaReserva> & { event_date: string }): EventoParaReserva => ({
  id: "ev-1",
  name: "Carrera",
  priority: "A",
  distance: "10k",
  periodization_id: null,
  created_at: "2026-01-01T00:00:00Z",
  ...over,
});

describe("computeReservasDeCarrera — J1: el día de la carrera no es un hueco", () => {
  it("el evento OBJETIVO reserva su día y blinda su víspera (misma semana)", () => {
    // Domingo 11/01 (día 7 de m1) → víspera sábado 10/01 (día 6 de m1).
    const out = computeReservasDeCarrera(
      [evento({ event_date: "2026-01-11", periodization_id: PERIO })],
      PERIO,
      MICROS,
    );
    expect(out.get("m1")).toEqual({
      diasReservados: [7],
      diasBlindados: [6],
      visperasIntermedias: [],
      diasSoloSuaves: [],
    });
    expect(out.has("m2")).toBe(false);
  });

  it("carrera en LUNES: la víspera blindada cae en el DOMINGO de la semana anterior", () => {
    const out = computeReservasDeCarrera(
      [evento({ event_date: "2026-01-12", periodization_id: PERIO })], // lunes de m2
      PERIO,
      MICROS,
    );
    expect(out.get("m2")?.diasReservados).toEqual([1]);
    expect(out.get("m1")?.diasBlindados).toEqual([7]);
  });

  it("evento FUERA de la ventana: nada que reservar; pero si su víspera cae dentro, se blinda", () => {
    // Lunes 26/01 = primer día tras la última semana (m3 acaba el 25/01).
    const out = computeReservasDeCarrera(
      [evento({ event_date: "2026-01-26", periodization_id: PERIO })],
      PERIO,
      MICROS,
    );
    expect([...out.keys()]).toEqual(["m3"]);
    expect(out.get("m3")).toEqual({
      diasReservados: [],
      diasBlindados: [7], // domingo 25/01, la víspera
      visperasIntermedias: [],
      diasSoloSuaves: [],
    });
  });

  it("evento B/C intermedio: su día se reserva, su víspera NO se blinda — queda como aviso", () => {
    const out = computeReservasDeCarrera(
      [
        evento({ id: "a", event_date: "2026-01-25", periodization_id: PERIO }), // objetivo, domingo m3
        evento({ id: "b", name: "Popular B", priority: "B", event_date: "2026-01-11" }), // domingo m1
      ],
      PERIO,
      MICROS,
    );
    // El objetivo es el enlazado al plan (tier 1 de selectPlanTargetEvent).
    expect(out.get("m3")?.diasReservados).toEqual([7]);
    expect(out.get("m3")?.diasBlindados).toEqual([6]);
    // El B reserva su día pero NO blinda: víspera como material de aviso.
    expect(out.get("m1")).toEqual({
      diasReservados: [7],
      diasBlindados: [],
      visperasIntermedias: [
        { day: 6, eventName: "Popular B", eventDate: "2026-01-11", priority: "B" },
      ],
      diasSoloSuaves: [],
    });
  });

  it("la RESERVA gana al blindaje: un B el día antes del objetivo deja ese día reservado, no blindado", () => {
    const out = computeReservasDeCarrera(
      [
        evento({ id: "a", event_date: "2026-01-11", periodization_id: PERIO }), // objetivo, domingo m1
        evento({ id: "b", priority: "B", event_date: "2026-01-10" }), // sábado m1 = víspera del objetivo
      ],
      PERIO,
      MICROS,
    );
    expect(out.get("m1")).toEqual({
      // El sábado era la víspera blindada del objetivo, pero ese día HAY
      // carrera (el B): día reservado — la reserva es más fuerte.
      diasReservados: [6, 7],
      diasBlindados: [],
      // Y la víspera del B (viernes, día 5) queda como material de aviso.
      visperasIntermedias: [
        { day: 5, eventName: "Carrera", eventDate: "2026-01-10", priority: "B" },
      ],
      diasSoloSuaves: [],
    });
  });

  it("duplicados del objetivo (misma event_date) NO cuentan como intermedios", () => {
    const out = computeReservasDeCarrera(
      [
        evento({ id: "a", event_date: "2026-01-11", periodization_id: PERIO }),
        evento({ id: "dup1", event_date: "2026-01-11" }),
        evento({ id: "dup2", event_date: "2026-01-11" }),
      ],
      PERIO,
      MICROS,
    );
    expect(out.get("m1")).toEqual({
      diasReservados: [7],
      diasBlindados: [6],
      visperasIntermedias: [],
      diasSoloSuaves: [],
    });
  });

  it("transición «baja volumen e intensidad»: sus días quedan solo para lo suave (la objetivo, con su defecto)", () => {
    // Objetivo el domingo 11/01 (día 7 de m1), 7 días de transición por
    // defecto (A sprint): 12-18/01, la semana m2 entera.
    const out = computeReservasDeCarrera(
      [
        evento({
          event_date: "2026-01-11",
          periodization_id: PERIO,
          ventana: ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { tipo_transicion: "volumen_e_intensidad" } }),
        }),
      ],
      PERIO,
      MICROS,
    );
    expect(out.get("m2")?.diasSoloSuaves).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(out.get("m1")?.diasSoloSuaves).toEqual([]);
  });

  it("intermedia: solo con días FIJADOS; «solo volumen» no veta nada; el día de otra carrera gana", () => {
    const objetivo = evento({ id: "obj", event_date: "2026-01-25", periodization_id: PERIO });
    const conDias = evento({
      id: "liga",
      event_date: "2026-01-10", // sábado m1
      ventana: ventanaDeCarrera({
        priority: "A",
        distance: "sprint",
        carreras: { dias_transicion: 3, tipo_transicion: "volumen_e_intensidad" },
      }),
    });
    const otra = evento({ id: "otra", priority: "C", event_date: "2026-01-12" }); // lunes m2: su día está reservado
    const out = computeReservasDeCarrera([objetivo, conDias, otra], PERIO, MICROS);
    expect(out.get("m1")?.diasSoloSuaves).toEqual([7]); // domingo 11
    expect(out.get("m2")?.diasSoloSuaves).toEqual([2]); // martes 13 (el lunes es carrera)
    // Sin días fijados, una intermedia no tiene transición que cuente.
    const sinDias = evento({
      id: "liga",
      event_date: "2026-01-10",
      ventana: ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { tipo_transicion: "volumen_e_intensidad" } }),
    });
    expect(computeReservasDeCarrera([objetivo, sinDias], PERIO, MICROS).get("m1")?.diasSoloSuaves).toEqual([]);
    // «Solo volumen» (el defecto): ningún día suave.
    const soloVolumen = evento({
      id: "liga",
      event_date: "2026-01-10",
      ventana: ventanaDeCarrera({ priority: "A", distance: "sprint", carreras: { dias_transicion: 3 } }),
    });
    expect(computeReservasDeCarrera([objetivo, soloVolumen], PERIO, MICROS).get("m1")?.diasSoloSuaves).toEqual([]);
  });

  it("sin eventos (o sin fechas) → mapa vacío: el plan no cambia en nada", () => {
    expect(computeReservasDeCarrera([], PERIO, MICROS).size).toBe(0);
    expect(
      computeReservasDeCarrera([evento({ event_date: "" }), { ...evento({ event_date: "x" }), event_date: null }], PERIO, MICROS).size,
    ).toBe(0);
  });

  it("una fecha malformada no revienta el cálculo (se ignora ese evento)", () => {
    const out = computeReservasDeCarrera(
      [
        evento({ id: "malo", event_date: "no-es-fecha", periodization_id: PERIO }),
        evento({ id: "bueno", event_date: "2026-01-11" }),
      ],
      PERIO,
      MICROS,
    );
    // El malformado gana el tier 1 (enlazado) pero no localiza; el bueno
    // reserva como intermedio. Nada lanza.
    expect(out.get("m1")?.diasReservados).toEqual([7]);
  });

  it("es determinista: mismo input ⇒ mismo output, con arrays ordenados", () => {
    const events = [
      evento({ id: "b2", priority: "C", event_date: "2026-01-24" }),
      evento({ id: "a", event_date: "2026-01-25", periodization_id: PERIO }),
      evento({ id: "b1", priority: "B", event_date: "2026-01-18" }),
    ];
    const uno = computeReservasDeCarrera(events, PERIO, MICROS);
    const dos = computeReservasDeCarrera([...events].reverse(), PERIO, MICROS);
    expect(uno).toEqual(dos);
  });
});

describe("cargarReservasDeCarrera — fail-soft: leer eventos JAMÁS rompe el plan", () => {
  it("sin athleteId → mapa vacío sin tocar la BD", async () => {
    const supabase = {
      from: (): never => {
        throw new Error("no debería consultarse");
      },
    };
    expect((await cargarReservasDeCarrera(supabase, null, PERIO, MICROS)).size).toBe(0);
  });

  it("la tabla lanza (fake/despliegue viejo) → mapa vacío, no excepción", async () => {
    const supabase = {
      from: (): never => {
        throw new Error("tabla no esperada");
      },
    };
    expect((await cargarReservasDeCarrera(supabase, "ath-1", PERIO, MICROS)).size).toBe(0);
  });

  it("error de PostgREST → mapa vacío, no excepción", async () => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () => Promise.resolve({ data: null, error: { message: "boom" } }),
        }),
      }),
    };
    expect((await cargarReservasDeCarrera(supabase, "ath-1", PERIO, MICROS)).size).toBe(0);
  });

  it("camino sano: delega en computeReservasDeCarrera con las filas leídas", async () => {
    const supabase = {
      from: () => ({
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [evento({ event_date: "2026-01-11", periodization_id: PERIO })],
              error: null,
            }),
        }),
      }),
    };
    const out = await cargarReservasDeCarrera(supabase, "ath-1", PERIO, MICROS);
    expect(out.get("m1")?.diasReservados).toEqual([7]);
  });
});
