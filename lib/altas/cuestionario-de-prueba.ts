/** Un cuestionario válido y mínimo, SOLO para los tests de `lib/altas/`. */
import { cuestionarioVacio, type Cuestionario } from "./cuestionario";

export function cuestionarioDePrueba(cambios: Partial<Cuestionario> = {}): Cuestionario {
  return {
    ...cuestionarioVacio(),
    first_name: "Luis",
    last_name: "Gómez Ruiz",
    email: "luis@example.com",
    birthdate: "1990-03-12",
    gender: "male",
    available_days: [1, 3, 5],
    modality: "triathlon",
    body_weight_kg: 70,
    ...cambios,
  };
}
