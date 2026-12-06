/**
 * UN DATO DE LA PORTADA («42,195 km», «08:30 salida», «8 puestos de agua»):
 * su icono, su valor y su etiqueta. Solo el tipo, aparte de la guía para que
 * el pintor del informe personal (`components/preparacion-carrera/
 * informe-carrera.tsx` y `piezas-del-informe.tsx`, que se copian a la app del
 * atleta) no arrastre `guia-carrera.ts` ni, por él, el motor. Lo arman la guía
 * (`guia-carrera.ts`) y el informe (`datosDeLaPortada`), cada uno los suyos.
 */
export interface DatoDePortada {
  icono: "distancia" | "reloj" | "avituallamiento" | "corredores" | "vueltas" | "desnivel" | "geles";
  valor: string;
  etiqueta: string;
}
