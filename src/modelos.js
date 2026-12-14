import mongoose from "mongoose";
import { tenancyPlugin } from "core";

const { ObjectId } = mongoose.Schema.Types;

// Sujeto: lo que se atiende y pertenece a un cliente (una mascota, un vehículo, un equipo…). El código no sabe
// de rubros: «mascota», «especie», «raza» son texto libre y atributos que cada empresa decide usar.
export const sujetoSchema = new mongoose.Schema(
  {
    clienteId: { type: ObjectId, required: true },
    nombre: { type: String, required: true },
    tipo: { type: String, default: "" }, // «mascota», «vehículo»…: etiqueta libre
    atributos: { type: mongoose.Schema.Types.Mixed, default: {} }, // especie, raza, sexo, peso, placa… (claves y valores simples)
    nacimiento: { type: Date, default: null },
    nota: { type: String, default: "" },
    activo: { type: Boolean, default: true },
    creadoPor: { type: ObjectId, default: null },
  },
  { timestamps: true, minimize: false },
);
sujetoSchema.plugin(tenancyPlugin);
sujetoSchema.index({ empresaId: 1, clienteId: 1, activo: 1 });
sujetoSchema.index({ empresaId: 1, nombre: 1 });

// Fotos de un caso (solo la URL de Drive). Viven aparte del documento: agregar una foto no crea una versión del caso.
export const fotoSchema = new mongoose.Schema(
  {
    code: { type: String, required: true }, // CS-0000001
    url: { type: String, required: true },
    nota: { type: String, default: "" },
    porId: { type: ObjectId, default: null },
    ts: { type: Date, default: Date.now },
  },
  { timestamps: true },
);
fotoSchema.plugin(tenancyPlugin);
fotoSchema.index({ empresaId: 1, code: 1, url: 1 }, { unique: true });
