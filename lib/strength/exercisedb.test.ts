import { describe, expect, it } from "vitest";
import { STRENGTH_CATALOG } from "@/lib/strength/catalog";
import {
  ID_EXERCISEDB_RE,
  MUSCULOS_POR_ID,
  MUSCULO_ES,
  enlaceExerciseDb,
  idsEnlazados,
  urlDeLaFicha,
  urlDelGif,
} from "@/lib/strength/exercisedb";

// El emparejamiento decidido (verificado contra la API el 2026-10-19).
const DECIDIDO: Record<string, string> = {
  sentadilla_trasera: "qXTaZnJ",
  prensa_piernas: "2Qh2J1e",
  sentadilla_goblet: "yn8yg1r",
  sentadilla_frontal: "zG0zs85",
  sentadilla_bulgara: "qx4fgX7",
  zancada_caminando: "IZVHb27",
  sentadilla_sin_carga: "6YUfHPL",
  step_up_cajon: "aXtJhlg",
  peso_muerto: "ila4NZS",
  peso_muerto_rumano: "o6LqKKP",
  hip_thrust: "qg2PGl6",
  cargada: "SiWCcTN",
  peso_muerto_una_pierna: "gKozT8X",
  puente_gluteo: "u0cNiij",
  elevacion_talones_pie: "8ozhUIZ",
  elevacion_talones_sentado: "bOOdeyc",
  elevacion_talones_una_pierna: "1kB3Wmk",
  salto_comba: "e1e76I2",
  saltos_longitud_max: "uZKq7lo",
  press_banca: "EIeI8Vf",
  press_militar: "kTbSH9h",
  press_banca_velocidad: "EIeI8Vf",
  flexiones: "I4hDWkc",
  dominada: "Qqi7bko",
  remo_barra: "eZyBC3j",
  dominada_asistida: "5ipN0iE",
  remo_mancuerna: "C0MA9bC",
  remo_valla: "1YUWDNZ",
  jalon_pecho: "eYnzaCm",
  plancha_lateral: "RKjH6Lt",
  pallof_press: "9pa4H5m",
  dead_bug: "iny3m5y",
  rueda_abdominal: "NAgVB3t",
  pull_over_mancuerna: "9XjtHvS",
  rotacion_externa_hombro: "FWdVhcW",
};

describe("exercisedb", () => {
  const enlazados = STRENGTH_CATALOG.filter((e) => e.externalRef);

  it("estan enlazados exactamente los 35 decididos, cada uno con su id", () => {
    expect(Object.keys(DECIDIDO)).toHaveLength(35);
    expect(Object.fromEntries(enlazados.map((e) => [e.code, e.externalRef]))).toEqual(DECIDIDO);
  });

  it("todos los ids tienen formato valido", () => {
    for (const e of enlazados) expect(e.externalRef, e.code).toMatch(ID_EXERCISEDB_RE);
  });

  it("ningun ejercicio sin equivalente fiel lleva enlace (p. ej. press_mancuernas)", () => {
    const sin = STRENGTH_CATALOG.filter((e) => !e.externalRef);
    expect(sin.length).toBe(STRENGTH_CATALOG.length - 35);
    expect(sin.map((e) => e.code)).toContain("press_mancuernas");
  });

  it("cada id enlazado tiene sus musculos copiados y no sobra ninguno", () => {
    expect(Object.keys(MUSCULOS_POR_ID).sort()).toEqual(idsEnlazados().sort());
    for (const m of Object.values(MUSCULOS_POR_ID)) {
      expect(m.principales.length).toBeGreaterThan(0);
      for (const x of [...m.principales, ...m.secundarios]) expect(MUSCULO_ES[x]).toBeTruthy();
    }
  });

  it("las URLs salen del id", () => {
    expect(urlDelGif("qXTaZnJ")).toBe("https://static.exercisedb.dev/media/qXTaZnJ.gif");
    expect(urlDeLaFicha("qXTaZnJ")).toBe("https://oss.exercisedb.dev/api/v1/exercises/qXTaZnJ");
  });

  it("enlaceExerciseDb traduce los musculos y devuelve null si no hay enlace", () => {
    expect(enlaceExerciseDb("press_banca")).toMatchObject({
      id: "EIeI8Vf",
      principales: ["Pectorales"],
      secundarios: ["Tríceps", "Deltoides"],
    });
    expect(enlaceExerciseDb("press_mancuernas")).toBeNull();
    expect(enlaceExerciseDb("no_existe")).toBeNull();
  });
});
