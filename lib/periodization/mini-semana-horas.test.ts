import { describe, it, expect } from "vitest";
import { repartirLasHoras } from "./mini-semana-horas";
import type { SesionTipo, TipoDeSesion, DisciplinaDeLaMiniSemana } from "./mini-semana";

const H = 3600;
const M = 60;
let n = 0;
function ses(
  disciplina: DisciplinaDeLaMiniSemana,
  tipo: TipoDeSesion,
  duracionS: number | null = null,
  dia = 1,
): SesionTipo {
  n += 1;
  return { id: `s${n}`, dia, orden: 0, disciplina, tipo, zonas: [], caracter: null, duracionS, nota: null };
}
const de = (r: ReturnType<typeof repartirLasHoras>, s: SesionTipo) => r.sesiones.find((x) => x.id === s.id)!;

describe("repartirLasHoras — reparto", () => {
  it("las sesiones con duración son fijas; las libres se reparten lo que queda del deporte", () => {
    const fija = ses("carrera", "series", 1 * H);
    const libre = ses("carrera", "suave");
    const r = repartirLasHoras({
      sesiones: [fija, libre],
      presupuestoPorDeporteS: { carrera: 3 * H },
      presupuestoTotalS: 3 * H,
    });
    expect(de(r, fija).duracionS).toBe(1 * H);
    expect(de(r, fija).origen).toBe("suya");
    expect(de(r, libre).duracionS).toBe(2 * H);
    expect(de(r, libre).origen).toBe("sistema");
    expect(r.excesoS).toBe(0);
    expect(r.seSaleDelMapa).toBe(false);
  });

  it("la larga sin duración entra primero con la de hoy y el resto se reparte entre las demás", () => {
    const larga = ses("ciclismo", "larga");
    const a = ses("ciclismo", "suave");
    const b = ses("ciclismo", "suave");
    const r = repartirLasHoras({
      sesiones: [larga, a, b],
      presupuestoPorDeporteS: { ciclismo: 6 * H },
      largaPorDeporteS: { ciclismo: 3 * H },
    });
    expect(de(r, larga).duracionS).toBe(3 * H);
    expect(de(r, a).duracionS).toBe(1.5 * H);
    expect(de(r, b).duracionS).toBe(1.5 * H);
  });

  it("la holgura se informa y no se estira nada", () => {
    const fija = ses("natacion", "series", 1 * H);
    const r = repartirLasHoras({ sesiones: [fija], presupuestoTotalS: 3 * H });
    expect(de(r, fija).duracionS).toBe(1 * H);
    expect(r.holguraS).toBe(2 * H);
  });
});

describe("repartirLasHoras — orden de cesión (decisión 5a)", () => {
  it("1.º acorta las suaves sin duración hasta su mínimo", () => {
    const series = ses("carrera", "series", 1.5 * H);
    const suave = ses("carrera", "suave");
    const r = repartirLasHoras({
      sesiones: [series, suave],
      presupuestoPorDeporteS: { carrera: 3 * H },
      presupuestoTotalS: 2 * H,
    });
    // Sin ceder la suave tendría 1,5 h; cabe en 30 min.
    expect(de(r, suave).duracionS).toBe(30 * M);
    expect(r.cedido.suavesLibresS).toBe(60 * M);
    expect(r.excesoS).toBe(0);
    expect(de(r, series).duracionS).toBe(1.5 * H);
  });

  it("2.º baja el gym sin duración a su mínimo cuando las suaves libres ya no dan más", () => {
    const series = ses("carrera", "series", 1 * H);
    const suave = ses("carrera", "suave");
    const gym = ses("gimnasio", "gym");
    const r = repartirLasHoras({
      sesiones: [series, suave, gym],
      presupuestoPorDeporteS: { carrera: 2 * H },
      presupuestoTotalS: 2 * H,
    });
    // Total 3 h, tope 2 h: la suave cede 30 min (a su mínimo) y el gym 20 (a 40 min).
    expect(de(r, suave).duracionS).toBe(30 * M);
    expect(de(r, gym).duracionS).toBe(40 * M);
    expect(r.cedido.suavesLibresS).toBe(30 * M);
    expect(r.cedido.gymS).toBe(20 * M);
    expect(r.excesoS).toBe(10 * M);
  });

  it("3.º recorta las suaves con duración hasta su tope, y nunca una serie ni una larga", () => {
    const suavePropia = ses("natacion", "suave", 1 * H);
    const series = ses("natacion", "series", 1 * H);
    const larga = ses("ciclismo", "larga", 3 * H);
    const r = repartirLasHoras({ sesiones: [suavePropia, series, larga], presupuestoTotalS: 4 * H });
    // Total 5 h, tope 4 h: la suave propia solo puede ceder el 20 % (12 min).
    expect(de(r, suavePropia).duracionS).toBe(48 * M);
    expect(de(r, series).duracionS).toBe(1 * H);
    expect(de(r, larga).duracionS).toBe(3 * H);
    expect(r.excesoS).toBe(1 * H - 12 * M);
    expect(r.seSaleDelMapa).toBe(true);
  });

  it("4.º nunca quita una sesión: si no cabe, informa el exceso", () => {
    const a = ses("carrera", "series", 2 * H);
    const b = ses("ciclismo", "larga", 4 * H);
    const r = repartirLasHoras({ sesiones: [a, b], presupuestoTotalS: 3 * H });
    expect(r.sesiones).toHaveLength(2);
    expect(r.totalS).toBe(6 * H);
    expect(r.excesoS).toBe(3 * H);
  });

  it("el gym con duración suya no se recorta (manda lo suyo)", () => {
    const gym = ses("gimnasio", "gym", 90 * M);
    const r = repartirLasHoras({ sesiones: [gym], presupuestoTotalS: 30 * M });
    expect(de(r, gym).duracionS).toBe(90 * M);
    expect(r.excesoS).toBe(60 * M);
  });
});

describe("repartirLasHoras — descarga y avisos", () => {
  it("en descarga baja también sus duraciones (parámetro a calibrar) y lo dice", () => {
    const fija = ses("carrera", "series", 1 * H);
    const r = repartirLasHoras({ sesiones: [fija], descarga: { factor: 0.7 } });
    expect(de(r, fija).duracionS).toBe(Math.round(0.7 * H));
    expect(r.descargaAplicada).toBe(true);
  });

  it("si el parámetro dice que no, sus duraciones se quedan", () => {
    const fija = ses("carrera", "series", 1 * H);
    const r = repartirLasHoras({
      sesiones: [fija],
      descarga: { factor: 0.7 },
      parametros: { descargaBajaLasDuracionesSuyas: false },
    });
    expect(de(r, fija).duracionS).toBe(1 * H);
    expect(r.descargaAplicada).toBe(false);
  });

  it("mismas sesiones en descarga: no quita ninguna", () => {
    const sesiones = [ses("carrera", "suave"), ses("carrera", "series", 1 * H), ses("gimnasio", "gym")];
    const normal = repartirLasHoras({ sesiones, presupuestoPorDeporteS: { carrera: 3 * H } });
    const descarga = repartirLasHoras({ sesiones, presupuestoPorDeporteS: { carrera: 2 * H }, descarga: { factor: 0.7 } });
    expect(descarga.sesiones.map((s) => s.id)).toEqual(normal.sesiones.map((s) => s.id));
  });

  it("avisa de los gym por encima del mínimo de la doctrina", () => {
    const r = repartirLasHoras({
      sesiones: [ses("gimnasio", "gym"), ses("gimnasio", "gym"), ses("gimnasio", "gym")],
      minimoDeGymSesiones: 1,
    });
    expect(r.gymSobreElMinimo).toBe(2);
  });
});

describe("repartirLasHoras — la suave NO crece con la semana (decisión 3, 22-oct-2026)", () => {
  const referencia = { presupuestoPorDeporteS: { carrera: 4 * H } };

  it("con la semana de referencia, la suave dura lo de esa semana aunque esta tenga más horas; lo demás se lo lleva la serie libre", () => {
    const suave = ses("carrera", "suave");
    const tecnica = ses("carrera", "tecnica");
    const enReferencia = repartirLasHoras({ sesiones: [suave, tecnica], presupuestoPorDeporteS: { carrera: 4 * H } });
    const r = repartirLasHoras({ sesiones: [suave, tecnica], presupuestoPorDeporteS: { carrera: 5 * H }, referencia });
    expect(de(r, suave).duracionS).toBe(de(enReferencia, suave).duracionS);
    expect(de(r, tecnica).duracionS).toBeGreaterThan(de(enReferencia, tecnica).duracionS);
    expect(de(r, suave).origen).toBe("sistema");
  });

  it("sin referencia, como antes: la suave se lleva su parte de lo que sobra", () => {
    const suave = ses("carrera", "suave");
    const r4 = repartirLasHoras({ sesiones: [suave], presupuestoPorDeporteS: { carrera: 4 * H } });
    const r5 = repartirLasHoras({ sesiones: [suave], presupuestoPorDeporteS: { carrera: 5 * H } });
    expect(de(r5, suave).duracionS).toBeGreaterThan(de(r4, suave).duracionS);
  });

  it("si él la deja crecer (`crecenConLaSemana.suave`), vuelve a llevarse lo que sobra", () => {
    const suave = ses("carrera", "suave");
    const r = repartirLasHoras({
      sesiones: [suave],
      presupuestoPorDeporteS: { carrera: 5 * H },
      referencia,
      parametros: { crecenConLaSemana: { suave: true, larga: true, series: true, tecnica: true, gym: false } },
    });
    expect(de(r, suave).duracionS).toBe(5 * H);
  });

  it("en descarga baja como sus duraciones fijas (decisión 6)", () => {
    const suave = ses("carrera", "suave");
    const r = repartirLasHoras({ sesiones: [suave], presupuestoPorDeporteS: { carrera: 2.8 * H }, referencia, descarga: { factor: 0.7 } });
    expect(de(r, suave).duracionS).toBe(Math.round((4 * H * 0.7) / (5 * M)) * 5 * M);
  });

  it("la larga sí crece: con la referencia, la de esta semana", () => {
    const larga = ses("ciclismo", "larga");
    const r = repartirLasHoras({
      sesiones: [larga],
      presupuestoPorDeporteS: { ciclismo: 6 * H },
      largaPorDeporteS: { ciclismo: 3.25 * H },
      referencia: { presupuestoPorDeporteS: { ciclismo: 5.8 * H }, largaPorDeporteS: { ciclismo: 3 * H } },
    });
    expect(de(r, larga).duracionS).toBe(3.25 * H);
  });
});
