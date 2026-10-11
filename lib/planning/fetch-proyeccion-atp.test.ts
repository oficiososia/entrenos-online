import { describe, expect, it } from "vitest";

import {
  fetchProyeccionAtp as fetchProyeccionAtpConCtl,
  type SupabaseLike,
} from "@/lib/planning/fetch-proyeccion-atp";

type Fila = Record<string, unknown>;

/**
 * Mock estructural de dos tablas. `athletes` responde a `.maybeSingle()`,
 * `athlete_goal_events` a la propia cadena (thenable), igual que PostgREST.
 */
/**
 * El CTL de hoy ya no se lee de `athletes`: lo calcula al vuelo quien llama y
 * lo pasa resuelto. Aquí el fixture lo sigue declarando junto al atleta
 * (`atleta.current_ctl`, por comodidad de lectura) y este envoltorio lo pasa
 * como cuarto argumento.
 */
const CTL_DEL_MOCK = new WeakMap<SupabaseLike, number | null>();
function fetchProyeccionAtp(sb: SupabaseLike, id: string, hoy: string) {
  return fetchProyeccionAtpConCtl(sb, id, hoy, CTL_DEL_MOCK.get(sb) ?? null);
}

function mockSupabase(opts: {
  atleta?: Fila | null;
  errorAtleta?: string;
  eventos?: Fila[];
  errorEventos?: string;
}): SupabaseLike {
  const sb = mockSupabaseSinCtl(opts);
  const ctl = opts.atleta?.current_ctl;
  CTL_DEL_MOCK.set(sb, typeof ctl === "number" ? ctl : null);
  return sb;
}

function mockSupabaseSinCtl(opts: {
  atleta?: Fila | null;
  errorAtleta?: string;
  eventos?: Fila[];
  errorEventos?: string;
}): SupabaseLike {
  return {
    from(tabla: string) {
      if (tabla === "athletes") {
        const res = opts.errorAtleta
          ? { data: null, error: { message: opts.errorAtleta } }
          : { data: opts.atleta ?? null, error: null };
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => res,
        };
        return chain;
      }
      const res = opts.errorEventos
        ? { data: null, error: { message: opts.errorEventos } }
        : { data: opts.eventos ?? [], error: null };
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        then: (r: (v: unknown) => unknown) => Promise.resolve(res).then(r),
      };
      return chain;
    },
  };
}

const HOY = "2026-08-30";

const ATLETA = {
  current_ctl: 15.7858,
  birthdate: "2003-09-10",
  modality: "triathlon",
  recovery_cycle_weeks: null,
};

const EVENTO = {
  id: "e1",
  name: "Olímpico de septiembre",
  event_date: "2026-11-22",
  priority: "A",
  sport: "triathlon",
  distance: "olympic",
  target_ctl: null,
  tsb_target_race_day: 20,
};

describe("fetchProyeccionAtp — los huecos NO se disfrazan de datos", () => {
  it("un error de consulta es «error», nunca «no hay datos»", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({ errorAtleta: "permission denied for table athletes" }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("error");
    if (r.estado === "error") expect(r.mensaje).toMatch(/permission denied/);
  });

  it("un error leyendo los eventos también es «error»", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({ atleta: ATLETA, errorEventos: "boom" }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("error");
  });

  it("CTL nulo ⇒ «sin_ctl» (nadie ha calculado su PMC)", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({ atleta: { ...ATLETA, current_ctl: null } }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("sin_ctl");
  });

  it("CTL 0 ⇒ «sin_ctl»: un cero es indistinguible de «sin medir»", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({ atleta: { ...ATLETA, current_ctl: 0 } }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("sin_ctl");
  });

  it("con CTL pero sin eventos ⇒ «sin_evento», y el CTL viaja igualmente", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({ atleta: ATLETA, eventos: [] }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("sin_evento");
    if (r.estado === "sin_evento") expect(r.ctl_actual).toBeCloseTo(15.79, 2);
  });

  it("todos los eventos pasados ⇒ «evento_pasado» con el último", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({
        atleta: ATLETA,
        eventos: [{ ...EVENTO, event_date: "2026-05-10" }],
      }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("evento_pasado");
    if (r.estado === "evento_pasado") expect(r.evento.fecha).toBe("2026-05-10");
  });

  /**
   * EL DEGENERADO, que la tarjeta imprimía sin marcar.
   *
   * Con `current_ctl = 0,25` (el hilo que dejaba una sola corrección de TSS)
   * la tarjeta anunciaba «Tiene que entrenar 0 TSS por semana», «Llega a 0» y
   * «Rampa segura −0,03/sem», sin un solo aviso. Todo lo de esta tarjeta es
   * proporcional al ancla, así que con un ancla minúscula el redondeo se lo
   * come todo — y las frases quedan, con cara de medidas.
   */
  it("un CTL que desploma la cuenta ⇒ «ctl_no_sostiene», no cuatro ceros", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({
        atleta: { ...ATLETA, current_ctl: 0.254174 },
        eventos: [EVENTO],
      }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("ctl_no_sostiene");
    if (r.estado === "ctl_no_sostiene") {
      expect(r.ctl_actual).toBeCloseTo(0.25, 2);
      expect(r.evento.nombre).toBe(EVENTO.name);
    }
  });

  it("y el atleta real sigue proyectando («ok»): la red no atrapa a los sanos", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({ atleta: ATLETA, eventos: [EVENTO] }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("ok");
  });
});

describe("fetchProyeccionAtp — elección del evento", () => {
  it("manda la A futura más cercana, aunque haya una B antes", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({
        atleta: ATLETA,
        eventos: [
          { ...EVENTO, id: "b", priority: "B", event_date: "2026-09-27" },
          { ...EVENTO, id: "a", priority: "A", event_date: "2026-11-22" },
        ],
      }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("ok");
    if (r.estado === "ok") expect(r.evento.id).toBe("a");
  });

  it("sin ninguna A, el futuro más cercano de cualquier prioridad", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({
        atleta: ATLETA,
        eventos: [
          { ...EVENTO, id: "c2", priority: "C", event_date: "2026-12-06" },
          { ...EVENTO, id: "b1", priority: "B", event_date: "2026-10-04" },
        ],
      }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("ok");
    if (r.estado === "ok") expect(r.evento.id).toBe("b1");
  });

  it("una distancia que la doctrina no conoce cae a «custom» sin romper", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({
        atleta: ATLETA,
        eventos: [{ ...EVENTO, distance: "media montaña" }],
      }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("ok");
    if (r.estado === "ok") {
      expect(r.evento.distancia).toBe("custom");
      // El texto crudo del coach se conserva para poder enseñárselo.
      expect(r.evento.distancia_cruda).toBe("media montaña");
    }
  });
});

describe("fetchProyeccionAtp — el atleta REAL (medido 2026-08-30)", () => {
  it("CTL 15,79 · A olímpico a 12 semanas · sin target_ctl", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({ atleta: ATLETA, eventos: [EVENTO] }),
      "f9c80290-70b2-4c30-8bfd-158a38746fd5",
      HOY,
    );

    expect(r.estado).toBe("ok");
    if (r.estado !== "ok") return;

    expect(r.semanas).toBe(12); // 84 días
    expect(r.disciplina).toBe("triathlon");
    expect(r.proyeccion.objetivo_procedencia).toBe("defecto");
    expect(r.proyeccion.ctl_objetivo).toBe(17);
    expect(r.proyeccion.cap).toBeCloseTo(4.74, 2);
    expect(r.proyeccion.dentro_del_cap).toBe(true);
    expect(r.proyeccion.semanas_descarga).toBe(1);
    expect(r.proyeccion.semanas_carga).toBe(11);
    expect(r.proyeccion.ventana_insuficiente).toBe(false);
    expect(r.evento.tsb_objetivo_dia_a).toBe(20);
  });

  it("la disciplina del cap sale de la FICHA, no del deporte del evento", async () => {
    // Corredor puro preparando… lo que sea: el sub-cap 5 de D-B lo decide su
    // modalidad de ficha, que es la que describe la carga de impacto que
    // acumula entrenando.
    const r = await fetchProyeccionAtp(
      mockSupabase({
        atleta: { ...ATLETA, current_ctl: 40, modality: "running_only" },
        eventos: [{ ...EVENTO, sport: "triathlon", target_ctl: 90 }],
      }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("ok");
    if (r.estado === "ok") {
      expect(r.disciplina).toBe("running");
      expect(r.proyeccion.cap).toBeCloseTo(5, 2); // min(0,30×40, 5)
    }
  });

  it("con target_ctl del coach la procedencia cambia y se proyecta lo pedido", async () => {
    const r = await fetchProyeccionAtp(
      mockSupabase({
        atleta: { ...ATLETA, current_ctl: 15.7858 },
        eventos: [{ ...EVENTO, target_ctl: 40 }],
      }),
      "a1",
      HOY,
    );
    expect(r.estado).toBe("ok");
    if (r.estado !== "ok") return;
    expect(r.proyeccion.objetivo_procedencia).toBe("coach");
    // (40 − 15,79)/12 = 2,02 CTL/sem, por debajo del techo 4,74.
    expect(r.proyeccion.rampa_pedida).toBeCloseTo(2.02, 2);
    expect(r.proyeccion.dentro_del_cap).toBe(true);
    expect(r.proyeccion.ctl_objetivo).toBe(40);
  });
});
