/** Una cita de prueba (horario de piscina L X V 7:00) para los tests de la agenda y del cron. */
import type { Cita } from "@/lib/grupo-chat/contrato";

export function cita(c: Partial<Cita> = {}): Cita {
  return {
    id: "c1",
    groupId: "g1",
    tipo: "horario",
    titulo: "Piscina",
    deporte: "natacion",
    diasSemana: [1, 3, 5],
    fecha: null,
    hora: "07:00",
    duracionMin: 60,
    vigenteDesde: null,
    vigenteHasta: null,
    lugarNombre: "CN Alcobendas",
    lugarLat: 40.54,
    lugarLon: -3.64,
    alAireLibre: false,
    nota: "",
    recordar: "vispera",
    excepciones: [],
    ...c,
  };
}
