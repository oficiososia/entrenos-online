import { describe, expect, it } from "vitest";

import { abiertoEn, leerHorario } from "./horario-osm";

// 2027-02-20 es sábado; 2027-02-21, domingo (Maratón de Sevilla); 2027-02-22, lunes.
const SABADO = "2027-02-20";
const DOMINGO = "2027-02-21";
const LUNES = "2027-02-22";

describe("abiertoEn", () => {
  it("el típico supermercado español: abre el sábado, cierra el domingo", () => {
    const h = "Mo-Sa 09:00-21:30";
    expect(abiertoEn(h, SABADO, "10:00")).toEqual({ estado: "abierto", franjas: ["09:00–21:30"], salvoFestivo: false });
    expect(abiertoEn(h, SABADO, "21:30").estado).toBe("cerrado");
    expect(abiertoEn(h, DOMINGO, "10:00")).toEqual({ estado: "cerrado", franjas: [], salvoFestivo: false });
    expect(abiertoEn(h, DOMINGO).estado).toBe("cerrado");
    expect(abiertoEn(h, SABADO).estado).toBe("abierto");
  });

  it("varias reglas: la de después manda en sus días; partida y aditiva con coma", () => {
    const h = "Mo-Fr 09:00-14:00,17:00-20:30; Sa 10:00-14:00; Su off";
    expect(abiertoEn(h, LUNES, "15:00").estado).toBe("cerrado");
    expect(abiertoEn(h, LUNES, "18:00").estado).toBe("abierto");
    expect(abiertoEn(h, LUNES).franjas).toEqual(["09:00–14:00", "17:00–20:30"]);
    expect(abiertoEn(h, SABADO, "11:00").estado).toBe("abierto");
    expect(abiertoEn(h, DOMINGO).estado).toBe("cerrado");
    expect(abiertoEn("Mo-Fr 08:00-20:00, Sa 09:00-14:00", SABADO, "13:00").estado).toBe("abierto");
    expect(abiertoEn("Mo-Su 08:00-22:00; Su 10:00-14:00", DOMINGO, "15:00").estado).toBe("cerrado");
  });

  it("24/7, 24:00 y las franjas que pasan de medianoche", () => {
    expect(abiertoEn("24/7", DOMINGO, "04:00")).toEqual({ estado: "abierto", franjas: ["todo el día"], salvoFestivo: false });
    expect(abiertoEn("Mo-Su 00:00-24:00", DOMINGO, "04:00").franjas).toEqual(["todo el día"]);
    // El sábado abre hasta las 2 de la madrugada del domingo.
    expect(abiertoEn("Fr,Sa 22:00-02:00", DOMINGO, "01:30").estado).toBe("abierto");
    expect(abiertoEn("Fr,Sa 22:00-02:00", DOMINGO, "03:00").estado).toBe("cerrado");
    expect(abiertoEn("Fr,Sa 22:00-02:00", SABADO, "23:00").estado).toBe("abierto");
  });

  it("rangos que dan la vuelta (Fr-Mo) y listas de días", () => {
    expect(abiertoEn("Fr-Mo 10:00-18:00", DOMINGO, "12:00").estado).toBe("abierto");
    expect(abiertoEn("Fr-Mo 10:00-18:00", "2027-02-23", "12:00").estado).toBe("cerrado"); // martes
    expect(abiertoEn("Mo,We,Sa 09:00-13:00", SABADO, "12:00").estado).toBe("abierto");
  });

  it("los festivos: no sabemos cuáles son, así que se avisa si cambiarían algo", () => {
    expect(abiertoEn("Mo-Sa 09:00-21:00; PH off", SABADO, "10:00")).toEqual({ estado: "abierto", franjas: ["09:00–21:00"], salvoFestivo: true });
    // El domingo ya está cerrado: el festivo no cambia nada.
    expect(abiertoEn("Mo-Sa 09:00-21:00; PH off", DOMINGO, "10:00").salvoFestivo).toBe(false);
    expect(abiertoEn("Mo-Sa 09:00-21:00; Su,PH off", DOMINGO, "10:00").estado).toBe("cerrado");
    expect(abiertoEn("Mo-Sa 09:00-21:00; Su,PH off", LUNES, "10:00")).toMatchObject({ estado: "abierto", salvoFestivo: true });
  });

  it("lo que no se entiende con seguridad es «desconocido», nunca «abierto»", () => {
    for (const h of [
      "",
      null,
      undefined,
      "Mo-Fr 09:00+",
      "Jun-Sep Mo-Su 10:00-22:00",
      "Mo-Fr 09:00-14:00 \"cita previa\"",
      "Mo-Fr 08:00-20:00 || \"llamar\"",
      "sunrise-sunset",
      "Mo[1] 10:00-12:00",
      "SH off; Mo-Fr 09:00-14:00",
      "2027 Mo-Fr 09:00-14:00",
      "Mo-Fr",
      "lunes a viernes de 9 a 14",
      "Mo-Fr 9h-14h",
      "Mo-Fr 25:00-26:00",
    ]) {
      expect(abiertoEn(h, LUNES, "10:00").estado, String(h)).toBe("desconocido");
    }
    expect(abiertoEn("Mo-Su 08:00-22:00", "2027-02-30", "10:00").estado).toBe("desconocido");
    expect(abiertoEn("Mo-Su 08:00-22:00", LUNES, "8:00").estado).toBe("desconocido");
  });

  it("leerHorario devuelve null en lo dudoso y la regla en lo claro", () => {
    expect(leerHorario("24/7")).toBe("24/7");
    expect(leerHorario("Mo-Fr 09:00-14:00")).not.toBeNull();
    expect(leerHorario("week 1-53/2 Fr 09:00-12:00")).toBeNull();
  });
});

describe("QA 29-nov: las franjas que se enseñan, con horarios reales de OSM", () => {
  it("una franja que pasa de medianoche se enseña entera, no partida («07:00–01:00»)", () => {
    // Supercor de Valencia: abre a las 7 y cierra a la 1 de la madrugada siguiente.
    expect(abiertoEn("Mo-Su 07:00-01:00", SABADO)).toEqual({ estado: "abierto", franjas: ["07:00–01:00"], salvoFestivo: false });
    expect(abiertoEn("Mo-Sa 07:00-01:00; Su 09:00-15:00", DOMINGO).franjas).toEqual(["09:00–15:00"]);
    // La cola de la noche anterior sigue contando para «¿está abierto a esa hora?».
    expect(abiertoEn("Mo-Su 07:00-01:00", DOMINGO, "00:30").estado).toBe("abierto");
    expect(abiertoEn("Mo-Su 07:00-01:00", DOMINGO, "03:00").estado).toBe("cerrado");
  });

  it("si ese día no abre, la cola de la noche anterior sí se enseña (abierto solo de madrugada)", () => {
    expect(abiertoEn("Fr,Sa 22:00-02:00", DOMINGO)).toEqual({ estado: "abierto", franjas: ["00:00–02:00"], salvoFestivo: false });
  });

  it("«24/7», «Mo-Sa 09:00-21:30; Su off» y los festivos", () => {
    expect(abiertoEn("24/7", SABADO).franjas).toEqual(["todo el día"]);
    expect(abiertoEn("Mo-Sa 09:00-21:30; Su off", SABADO).franjas).toEqual(["09:00–21:30"]);
    expect(abiertoEn("Mo-Sa 09:00-21:30; Su off", DOMINGO)).toEqual({ estado: "cerrado", franjas: [], salvoFestivo: false });
    expect(abiertoEn("Mo-Sa 09:00-21:30; Su,PH off", SABADO)).toEqual({ estado: "abierto", franjas: ["09:00–21:30"], salvoFestivo: true });
    expect(abiertoEn("Mo-Fr 08:00-22:00; Sa 08:00-15:00; PH 10:00-14:00", SABADO)).toMatchObject({ franjas: ["08:00–15:00"], salvoFestivo: false });
  });
});
