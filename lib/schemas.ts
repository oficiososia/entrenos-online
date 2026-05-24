import { z } from "zod";

export const signInSchema = z.object({
  email: z
    .string()
    .min(1, "Introduce tu email")
    .email("Email no válido"),
  password: z.string().min(6, "La contraseña debe tener al menos 6 caracteres"),
});

export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  display_name: z
    .string()
    .trim()
    .min(2, "El nombre debe tener al menos 2 caracteres")
    .max(80, "El nombre es demasiado largo"),
  email: z
    .string()
    .min(1, "Introduce tu email")
    .email("Email no válido"),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres"),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
