import { describe, expect, it } from "vitest";

import {
  avisoDeImportacion,
  estadoDelAtleta,
  filaDeEstado,
  hayQueMirarSuCostumbre,
  huecoHabitual,
  listaDeNombres,
  ordenarEstados,
  rachaHabitualAMano,
  sinLoOculto,
  valorDeLoOculto,
  type AtletaConectado,
  type EstadoDelAtleta,
  type UltimaImportacion,
} from "./estado-de-la-traida";
import { shiftIso } from "@/lib/periodization/utils";

/** Cuándo se avisa y cuándo no. Nombres e ids INVENTADOS. */

const HOY = "2026-12-28";
const hace = (n: number) => shiftIso(HOY, -n);
const noche = (n: number) => `${hace(n)}T05:39:00Z`;
const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

const bien = (o: Partial<UltimaImportacion> = {}): UltimaImportacion => ({
  resultado: "nada_nuevo",
  comprobadoEn: noche(0),
  desde: noche(60),
  funcionaDesde: noche(60),
  ultimaOkEn: noche(0),
  ...o,
});
const atleta = (o: Partial<AtletaConectado> = {}): AtletaConectado => ({
  athleteId: uuid(1),
  nombre: "Ana García",
  tienePermiso: true,
  ultima: bien(),
  ultimaActividad: hace(1),
  ...o,
});
const situacion = (o: Partial<AtletaConectado>) => estadoDelAtleta(atleta(o), HOY).situacion;
/** Entrena un día sí y uno no hasta hace `hasta` días. */
const costumbre = (hasta: number, cada = 2) => Array.from({ length: 20 }, (_, i) => hace(hasta + i * cada));

describe("estadoDelAtleta: la conexión no puede funcionar", () => {
  it("sin permiso, lo diga o no el cron", () => {
    expect(situacion({ tienePermiso: false })).toBe("sin_permiso");
    expect(situacion({ tienePermiso: false, ultima: null })).toBe("sin_permiso");
  });
  it("permiso rechazado, desde el día en que empezó", () => {
    expect(estadoDelAtleta(atleta({ ultima: bien({ resultado: "permiso_rechazado", desde: noche(2), funcionaDesde: null }) }), HOY)).toMatchObject({
      situacion: "rechazado",
      desde: hace(2),
    });
  });
  it("un fallo de una o dos noches se reintenta en silencio; a los tres días se avisa", () => {
    const falla = (n: number) => ({ ultima: bien({ resultado: "error_proveedor", desde: noche(n), ultimaOkEn: noche(n) }) });
    expect(situacion(falla(1))).toBe("reintento");
    expect(situacion(falla(2))).toBe("reintento");
    expect(estadoDelAtleta(atleta(falla(3)), HOY)).toMatchObject({ situacion: "fallo", desde: hace(3) });
  });
  it("si el cron deja de correr, también se nota", () => {
    expect(situacion({ ultima: bien({ comprobadoEn: noche(4), ultimaOkEn: noche(4) }) })).toBe("fallo");
    expect(situacion({ ultima: bien({ resultado: "sin_permiso", comprobadoEn: noche(4), funcionaDesde: null }) })).toBe("fallo");
  });
  it("el primer fallo con un permiso NUEVO no arrastra el último éxito del anterior", () => {
    expect(situacion({ ultima: bien({ resultado: "error_proveedor", desde: noche(0), funcionaDesde: null, ultimaOkEn: noche(40) }) })).toBe("reintento");
  });
});

describe("estadoDelAtleta: funciona pero no llega nada (sin falsas alarmas)", () => {
  it("descansa: nunca es un aviso, por muchos días que pasen", () => {
    expect(situacion({ ultimaActividad: hace(5), diasConActividad: costumbre(5) })).toBe("al_dia");
    expect(situacion({ ultimaActividad: hace(12), diasConActividad: costumbre(12) })).toBe("callado");
    expect(situacion({ ultimaActividad: hace(60), diasConActividad: costumbre(60) })).toBe("callado");
    expect(avisoDeImportacion([estadoDelAtleta(atleta({ ultimaActividad: hace(60) }), HOY)], true)).toBeNull();
  });
  it("quien suele parar diez días no sale como callado a los nueve", () => {
    expect(situacion({ ultimaActividad: hace(9), diasConActividad: costumbre(9, 10) })).toBe("al_dia");
    expect(situacion({ ultimaActividad: hace(11), diasConActividad: costumbre(11, 10) })).toBe("callado");
  });
  it("sin plan (no hay nada marcado): línea callada, sin aviso", () => {
    expect(situacion({ ultimaActividad: hace(20), diasConActividad: costumbre(20), diasEntrenadosAMano: [] })).toBe("callado");
  });
  it("conexión nueva: ni recién conectado ni sin haber recibido nada se avisa", () => {
    expect(situacion({ ultima: null })).toBe("sin_comprobar");
    // Conectó hoy: lo apuntado anoche es de cuando no tenía permiso.
    expect(situacion({ ultima: bien({ resultado: "sin_permiso", funcionaDesde: null, ultimaOkEn: null }) })).toBe("sin_comprobar");
    // Lo que entrenó ANTES de conectar no prueba nada.
    const antes = { ultima: bien({ desde: noche(1), funcionaDesde: noche(1) }), ultimaActividad: null, diasEntrenadosAMano: [hace(3), hace(5), hace(7)] };
    expect(situacion(antes)).toBe("esperando");
  });
  it("ha entrenado (lo marcó él) y no llega: se avisa, desde la última que llegó", () => {
    const e = estadoDelAtleta(atleta({ ultimaActividad: hace(8), diasConActividad: costumbre(8), diasEntrenadosAMano: [hace(6), hace(4)] }), HOY);
    expect(e).toMatchObject({ situacion: "no_llega", desde: hace(8) });
  });
  it("un solo día, o lo de ayer y hoy, no basta: el reloj puede no haber sincronizado", () => {
    const con = { ultimaActividad: hace(4), diasConActividad: costumbre(4) };
    expect(situacion({ ...con, diasEntrenadosAMano: [hace(3)] })).toBe("al_dia");
    expect(situacion({ ...con, diasEntrenadosAMano: [hace(1), HOY] })).toBe("al_dia");
    expect(situacion({ ...con, diasEntrenadosAMano: [hace(3), hace(3)] })).toBe("al_dia");
  });
  it("quien suele entrenar sin reloj entre dos actividades (gimnasio) tiene el listón más alto", () => {
    const con = [hace(20), hace(16), hace(12), hace(8)];
    const suele = [hace(19), hace(18), hace(17)];
    expect(rachaHabitualAMano(con, suele)).toBe(3);
    const a = { ultimaActividad: hace(8), diasConActividad: con };
    expect(situacion({ ...a, diasEntrenadosAMano: [...suele, hace(7), hace(5), hace(4)] })).toBe("callado");
    expect(situacion({ ...a, diasEntrenadosAMano: [...suele, hace(7), hace(6), hace(5), hace(4)] })).toBe("no_llega");
  });
  it("huecoHabitual: el más largo; con pocos días no hay costumbre", () => {
    expect(huecoHabitual([hace(1), hace(3), hace(9), hace(10)])).toBe(6);
    expect(huecoHabitual([hace(1), hace(30)])).toBeNull();
  });
  it("la costumbre solo se lee de quien lleva días callado y puede recibir", () => {
    expect(hayQueMirarSuCostumbre(atleta({ ultimaActividad: hace(2) }), HOY)).toBe(false);
    expect(hayQueMirarSuCostumbre(atleta({ ultimaActividad: hace(3) }), HOY)).toBe(true);
    expect(hayQueMirarSuCostumbre(atleta({ ultimaActividad: null }), HOY)).toBe(true);
    expect(hayQueMirarSuCostumbre(atleta({ tienePermiso: false }), HOY)).toBe(false);
    expect(hayQueMirarSuCostumbre(atleta({ ultima: null, ultimaActividad: null }), HOY)).toBe(false);
  });
});

const e = (n: number, nombre: string, s: EstadoDelAtleta["situacion"], desde: string | null = null): EstadoDelAtleta => ({
  athleteId: uuid(n),
  nombre,
  situacion: s,
  desde,
  ultimaActividad: hace(8),
});

describe("avisoDeImportacion: uno para todos", () => {
  it("sin nada que decir, ninguno", () => {
    const callados = (["al_dia", "callado", "esperando", "reintento", "sin_comprobar"] as const).map((s, i) => e(i, "X", s));
    expect(avisoDeImportacion(callados, true)).toBeNull();
    expect(avisoDeImportacion([], true)).toBeNull();
  });

  const cuatro = [e(1, "Ana", "sin_permiso"), e(2, "Luis", "sin_permiso"), e(3, "Marta", "sin_permiso"), e(4, "Pedro", "sin_permiso")];

  it("cuatro sin permiso: UN aviso con los cuatro nombres y qué hacer", () => {
    const a = avisoDeImportacion(cuatro, true)!;
    expect(a.titulo).toBe("No entran las actividades de 4 atletas");
    expect(a.lineas).toEqual([
      { clave: "sin_permiso", nombres: "Ana, Luis, Marta y Pedro", texto: "tienen que dar permiso. En su app: Integraciones → «Conectar intervals.icu»." },
    ]);
  });

  it("sin el registro de Nexo no se le pide a nadie que conecte: se ofrece el .FIT", () => {
    const [linea] = avisoDeImportacion(cuatro, false)!.lineas;
    expect(linea!.clave).toBe("registro");
    expect(linea!.texto).toBe(
      "aún no pueden conectar intervals.icu. Mientras tanto, pueden subir sus .FIT desde su app: Actividades → Subir actividad.",
    );
    expect(linea!.texto).not.toContain("«Conectar");
  });

  it("que falta registrar Nexo solo se le dice a quien la administra", () => {
    const texto = (administra: boolean) => avisoDeImportacion([cuatro[0]!], false, administra)!.lineas[0]!.texto;
    expect(texto(true)).toMatch(/^aún no puede conectar intervals\.icu, falta registrar Nexo allí\. Mientras tanto, puede subir su \.FIT/);
    expect(texto(false)).not.toContain("registrar");
    // Con el registro hecho, los dos leen lo mismo.
    expect(avisoDeImportacion(cuatro, true, true)).toEqual(avisoDeImportacion(cuatro, true, false));
  });

  it("varios motivos: una línea por motivo, en singular o plural", () => {
    const a = avisoDeImportacion([e(1, "Ana", "sin_permiso"), e(2, "Luis", "rechazado", hace(1)), e(3, "Marta", "no_llega", hace(8)), e(4, "Pedro", "fallo", hace(3))], true)!;
    expect(a.lineas.map((l) => `${l.nombres}: ${l.texto}`)).toEqual([
      "Ana: tiene que dar permiso. En su app: Integraciones → «Conectar intervals.icu».",
      "Luis: intervals.icu ya no acepta su permiso. En su app: Integraciones → «⋯» → Desconectar, y luego «Conectar intervals.icu».",
      "Marta: ha hecho entrenos y no llega ninguna actividad desde el 20 dic. Que mire en intervals.icu si su reloj sigue conectado.",
      "Pedro: no se ha podido importar desde el 25 dic. Se reintenta cada noche; si mañana sigue igual, avisa a quien administra Nexo.",
    ]);
    expect(avisoDeImportacion([e(1, "Ana García", "sin_permiso")], true)!.titulo).toBe("No entran las actividades de Ana García");
  });

  it("listaDeNombres: a partir de siete, seis y «N más»", () => {
    expect(listaDeNombres(["A", "B"])).toBe("A y B");
    expect(listaDeNombres(["A", "B", "C", "D", "E", "F", "G", "H"])).toBe("A, B, C, D, E, F y 2 más");
  });
});

describe("no se repite: «Ocultar 7 días»", () => {
  const YO = uuid(99);
  const dos = [e(1, "Ana", "sin_permiso"), e(2, "Luis", "rechazado", hace(1))];
  const cookie = valorDeLoOculto(YO, avisoDeImportacion(dos, true)!.claves);
  const sigue = (es: EstadoDelAtleta[], registro = true, quien = YO, c: string | undefined = cookie) =>
    sinLoOculto(avisoDeImportacion(es, registro), c, quien) !== null;

  it("oculto mientras siga igual, y también si uno se arregla", () => {
    expect(sigue(dos)).toBe(false);
    expect(sigue([dos[0]!])).toBe(false);
  });
  it("vuelve con otro atleta, con otro motivo, si vuelve a pasar otro día o si ya se puede conectar", () => {
    expect(sigue([...dos, e(3, "Marta", "sin_permiso")])).toBe(true);
    expect(sigue([dos[0]!, e(2, "Luis", "fallo", hace(1))])).toBe(true);
    expect(sigue([dos[0]!, e(2, "Luis", "rechazado", HOY)])).toBe(true);
    const sinRegistro = valorDeLoOculto(YO, avisoDeImportacion([dos[0]!], false)!.claves);
    expect(sigue([dos[0]!], false, YO, sinRegistro)).toBe(false);
    expect(sigue([dos[0]!], true, YO, sinRegistro)).toBe(true);
  });
  it("sin cookie (caducada) o con la de otra cuenta, sale", () => {
    expect(sinLoOculto(avisoDeImportacion(dos, true), undefined, YO)).not.toBeNull();
    expect(sigue(dos, true, uuid(98))).toBe(true);
  });
  it("cuando vuelven a entrar se va solo, sin tocar nada", () => {
    expect(avisoDeImportacion([e(1, "Ana", "al_dia"), e(2, "Luis", "al_dia")], true)).toBeNull();
  });
  it("la cookie: solo claves bien formadas y sin pasar de 4 KB", () => {
    expect(valorDeLoOculto(YO, ["p00000001", "malo;x", "zz"])).toBe("00000099.p00000001");
    expect(valorDeLoOculto(YO, Array.from({ length: 500 }, (_, i) => `r${String(i).padStart(8, "0")}20261228`)).length).toBeLessThan(4000);
  });
});

describe("la lista de Ajustes", () => {
  it("lo que pide algo, arriba", () => {
    const o = ordenarEstados([e(1, "Bea", "al_dia"), e(2, "Zoe", "sin_permiso"), e(3, "Ana", "al_dia"), e(4, "Leo", "callado")]);
    expect(o.map((x) => x.nombre)).toEqual(["Zoe", "Leo", "Ana", "Bea"]);
  });
  it("cada situación con su última actividad", () => {
    expect(filaDeEstado(e(1, "A", "callado"), true, HOY)).toEqual({
      etiqueta: "Sin novedades",
      tono: "neutro",
      detalle: "Última actividad: 20 dic, hace 8 días. Puede estar descansando.",
    });
    expect(filaDeEstado(e(1, "A", "sin_permiso"), false, HOY).detalle).toBe("Última actividad: 20 dic. Aún no se puede conectar.");
    expect(filaDeEstado({ ...e(1, "A", "esperando"), ultimaActividad: null }, true, HOY).detalle).toBe("Sin actividades todavía.");
  });
});
