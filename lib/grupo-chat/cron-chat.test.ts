import { describe, expect, it, vi } from "vitest";

import { cita } from "@/lib/grupo-chat/__fixtures__/cita";
import { ocurrenciasDelDia } from "@/lib/grupo-chat/agenda";
import { logrosAlChat, recordatoriosDeLaVispera } from "@/lib/grupo-chat/avisos-sistema";
import { horasDeLaCita, pasadaDeLaVispera, pasadaDelDia } from "@/lib/grupo-chat/cron-chat";
import type { CondicionMeteo } from "@/lib/meteo/tipos";

const seco: CondicionMeteo = {
  temperaturaC: 10,
  humedadPct: 60,
  puntoRocioC: 6,
  vientoKmh: 6,
  vientoDirGrados: 180,
  rachaKmh: 12,
  radiacionGlobalWm2: null,
  radiacionDirectaWm2: null,
  radiacionDifusaWm2: null,
  presionHpa: 1013,
  nubosidadPct: 50,
  precipitacionMm: 0,
  probPrecipitacionPct: 5,
  codigoTiempo: 2,
  capturadoEn: "x",
  modelo: "best_match",
};

/** Las filas de citas como las devuelve `grupo_chat_cron_citas`. */
const filaQuedada = {
  id: "q1",
  group_id: "g1",
  grupo_nombre: "Tritones",
  tipo: "quedada",
  titulo: "Tirada larga",
  deporte: "carrera",
  dias_semana: null,
  fecha: "2026-11-12",
  hora: "08:30:00",
  duracion_min: 120,
  lugar_nombre: "Valdelatas",
  lugar_lat: "40.54",
  lugar_lon: "-3.69",
  al_aire_libre: true,
  nota: "",
  recordar: "vispera",
  excepciones: [],
};
const filaPiscina = { ...filaQuedada, id: "h1", tipo: "horario", titulo: "Piscina", deporte: "natacion", dias_semana: [4], fecha: null, hora: "07:00:00", duracion_min: 60, lugar_nombre: "CN", al_aire_libre: false };

function supabase(citas: unknown[]) {
  const llamadas: { fn: string; args?: Record<string, unknown> }[] = [];
  return {
    llamadas,
    rpc: async (fn: string, args?: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      if (fn === "grupo_chat_cron_citas") return { data: citas, error: null };
      if (fn === "grupo_chat_sistema") {
        const m = (args!.p_mensajes as { clave: string; clave_unica: string }[]).map((x, i) => ({ id: `m${i}`, sistema_clave: x.clave, clave_unica: x.clave_unica }));
        return { data: m, error: null };
      }
      return { data: null, error: { message: "?" } };
    },
  };
}

describe("avisos del sistema", () => {
  it("el recordatorio dice cuándo, qué, a qué hora y dónde; sin las canceladas", () => {
    const h = cita({ nota: "Traed palas.", excepciones: [{ fecha: "2026-11-11", estado: "cancelada", nuevaHora: null, nuevoLugar: null, nota: "" }] });
    expect(recordatoriosDeLaVispera(ocurrenciasDelDia([h], "2026-11-11"), "2026-11-10")).toEqual([]);
    const [r] = recordatoriosDeLaVispera(ocurrenciasDelDia([h], "2026-11-13"), "2026-11-12");
    expect(r).toMatchObject({
      group_id: "g1",
      clave: "recordatorio",
      cuerpo: "Mañana: Piscina 7:00 en CN Alcobendas. Traed palas.",
      clave_unica: "recordatorio:c1:2026-11-13",
      cita_id: "c1",
    });
  });

  it("logros: solo las que se celebran, con {nombre}; las metas, una por grupo y sin nombres", () => {
    const l = logrosAlChat([
      { athlete_id: "a1", clave: "racha_8", periodo: "2026-W45" },
      { athlete_id: "a1", clave: "semana_cumplida", periodo: "2026-W45" },
      { athlete_id: "a1", clave: "vuelta", periodo: "2026-11" },
      { athlete_id: "a2", clave: "meta_mes_natacion", periodo: "2026-10" },
    ]);
    expect(l.map((x) => x.clave)).toEqual(["logro_insignia", "logro_meta"]);
    expect(l[0]!.cuerpo).toMatch(/^\{nombre\} ha ganado «.+»\.$/);
    expect(l[1]).toMatchObject({ cuerpo: "El grupo ha conseguido su meta de natación de octubre.", clave_unica: "logro_meta:{grupo}:meta_mes_natacion:2026-10" });
  });
});

describe("las horas de la previsión dentro de la cita", () => {
  it("de la hora de inicio a la que cierra la cita", () => {
    const desde = new Date("2026-11-11T18:20:00Z");
    const conds = Array.from({ length: 30 }, (_, i) => ({ ...seco, temperaturaC: i }));
    // 12-nov 8:30 Madrid = 07:30Z → horas 08:00Z, 09:00Z y 10:00Z (fin 09:30Z + la que lo cierra)
    const h = horasDeLaCita(conds, desde, { fecha: "2026-11-12", hora: "08:30", duracionMin: 120 });
    expect(h.map((x) => x.instante)).toEqual(["2026-11-12T08:00:00.000Z", "2026-11-12T09:00:00.000Z", "2026-11-12T10:00:00.000Z"]);
  });
});

describe("pasadaDeLaVispera", () => {
  it("recuerda lo de mañana, avisa del tiempo si es al aire libre y manda el push de lo nuevo", async () => {
    const s = supabase([filaQuedada, filaPiscina]);
    const avisar = vi.fn(async () => null);
    const prevision = vi.fn(async () => ({ ok: true as const, condiciones: Array.from({ length: 54 }, () => ({ ...seco, probPrecipitacionPct: 70 })) }));
    const r = await pasadaDeLaVispera({ supabase: s, secreto: "x", ahora: new Date("2026-11-11T18:00:00Z"), prevision, avisar });
    expect(r).toMatchObject({ ok: true, citas: 2, publicados: 3, avisados: 3, sinTiempo: 0 });
    const enviados = s.llamadas.find((l) => l.fn === "grupo_chat_sistema")!.args!.p_mensajes as { clave: string; cuerpo: string }[];
    expect(enviados.map((e) => e.cuerpo)).toEqual([
      "Mañana: Piscina 7:00 en CN.",
      "Mañana: Tirada larga 8:30 en Valdelatas.",
      "Tiempo para Tirada larga (mañana 8:30): lluvia 70 %.",
    ]);
    expect(prevision).toHaveBeenCalledTimes(1); // una vez por lugar
  });

  it("si la previsión falla, el recordatorio sale igual", async () => {
    const s = supabase([filaQuedada]);
    const r = await pasadaDeLaVispera({
      supabase: s,
      secreto: "x",
      ahora: new Date("2026-11-11T18:00:00Z"),
      prevision: async () => ({ ok: false, error: "caída" }),
    });
    expect(r).toMatchObject({ ok: true, publicados: 1, avisados: 0, sinTiempo: 1 });
  });
});

describe("pasadaDelDia", () => {
  it("solo lo que queda hoy, y los logros", async () => {
    const s = supabase([{ ...filaQuedada, fecha: "2026-11-11", hora: "06:00:00" }, { ...filaQuedada, id: "q2", fecha: "2026-11-11", hora: "18:00:00" }]);
    const prevision = vi.fn(async () => ({ ok: true as const, condiciones: Array.from({ length: 54 }, () => ({ ...seco, rachaKmh: 45 })) }));
    const r = await pasadaDelDia({ supabase: s, secreto: "x", ahora: new Date("2026-11-11T06:00:00Z"), prevision }, [
      { athlete_id: "a1", clave: "racha_12", periodo: "2026-W45" },
    ]);
    expect(r).toMatchObject({ ok: true, publicados: 2 });
    const enviados = s.llamadas.find((l) => l.fn === "grupo_chat_sistema")!.args!.p_mensajes as { clave_unica: string }[];
    expect(enviados.map((e) => e.clave_unica)).toEqual(["tiempo:q2:2026-11-11", "logro:a1:racha_12:2026-W45"]);
  });
});
