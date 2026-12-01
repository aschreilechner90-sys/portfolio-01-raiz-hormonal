import { z } from "zod";

export const STORAGE_KEY = "raiz_hormonal_v1_requests";
export const CATALOG_VERSION = "v1.0";
export const PROGRAMS_CATALOG = [
  { id: "initial", name: "Consulta de Valoración Inicial", duration: "60 min", price: 75, description: "El primer paso para conocer tu historia clínica, tus hábitos y tus necesidades.", category: "Empezamos por ti" },
  { id: "balance", name: "Programa Equilibrio Hormonal", duration: "3 meses", price: 210, description: "Acompañamiento nutricional para cuidar tu ciclo y recuperar tu bienestar.", category: "Salud hormonal" },
  { id: "fertility", name: "Programa Preconcepción y Fertilidad", duration: "3 meses", price: 240, description: "Prepara tu cuerpo y cuida tu nutrición en el camino hacia el embarazo.", category: "Fertilidad" },
  { id: "followup", name: "Sesión de Seguimiento Clínico", duration: "45 min", price: 55, description: "Revisamos tu evolución y ajustamos tu plan a cada nueva etapa.", category: "Seguimos contigo" },
] as const;
export const OBJECTIVES = ["Ciclo irregular / SOP", "Búsqueda de embarazo", "Endometriosis / Dolor menstrual", "Perimenopausia"] as const;
const programSchema = z.enum(["initial", "balance", "fertility", "followup"]);
const objectiveSchema = z.enum(OBJECTIVES);
export const formSchema = z.object({
  name: z.string().trim().min(2, "Escribe al menos 2 caracteres.").max(60, "El nombre no puede superar los 60 caracteres."),
  email: z.string().trim().min(1, "Introduce tu email.").email("Introduce un email válido.").max(255, "El email es demasiado largo."),
  program: programSchema.or(z.literal("")).refine((value): boolean => value !== "", "Selecciona un programa."),
  modality: z.enum(["Online", "Presencial", ""]).refine((value): boolean => value !== "", "Selecciona una modalidad."),
  hormonal: z.boolean(),
  objective: objectiveSchema.or(z.literal("")),
  extra: z.boolean(),
  comments: z.string().max(400, "El comentario no puede superar los 400 caracteres."),
}).strict().superRefine((value, ctx) => {
  if (value.hormonal && !value.objective) ctx.addIssue({ code: "custom", path: ["objective"], message: "Selecciona un objetivo clínico." });
  if (!value.hormonal && value.objective) ctx.addIssue({ code: "custom", path: ["objective"], message: "El objetivo debe estar vacío sin estudio hormonal." });
});
export type FormValues = z.infer<typeof formSchema>;
export const EMPTY_FORM: FormValues = { name: "", email: "", program: "", modality: "", hormonal: false, objective: "", extra: false, comments: "" };
export function updateForm(values: FormValues, patch: Partial<FormValues>): FormValues {
  const next = { ...values, ...patch };
  return { ...next, objective: next.hormonal ? next.objective : "" };
}
export function getErrors(values: FormValues): Partial<Record<keyof FormValues, string>> {
  const result = formSchema.safeParse(values);
  if (result.success) return {};
  const errors: Partial<Record<keyof FormValues, string>> = {};
  for (const issue of result.error.issues) {
    const key = issue.path[0] as keyof FormValues;
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}
const moneySchema = z.number().finite().nonnegative().max(100000);
export const pricingSchema = z.object({ base: moneySchema, hormonal: moneySchema, extra: moneySchema, subtotal: moneySchema, discount: moneySchema, total: moneySchema }).strict();
export type Pricing = z.infer<typeof pricingSchema>;
export function priceFor(values: FormValues): Pricing {
  const base = PROGRAMS_CATALOG.find(program => program.id === values.program)?.price ?? 0;
  return calculatePricing(base, values.hormonal, values.extra);
}
export function calculatePricing(base: number, includeHormonal: boolean, includeExtra: boolean): Pricing {
  const hormonal = includeHormonal ? 35 : 0;
  const extra = includeExtra ? 45 : 0;
  const subtotal = base + hormonal + extra;
  const discount = subtotal > 200 ? Math.round(subtotal * 10) / 100 : 0;
  return { base, hormonal, extra, subtotal, discount, total: Math.round((subtotal - discount) * 100) / 100 };
}
export const euro = (value: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: Number.isInteger(value) ? 0 : 2 }).format(value);
const recordSchema = z.object({
  id: z.string().min(1).max(100), code: z.string().regex(/^NUT-\d{4,}$/), catalogVersion: z.literal(CATALOG_VERSION),
  values: formSchema, pricing: pricingSchema, status: z.literal("Pendiente de valoración"), createdAt: z.string().datetime(),
}).strict().superRefine((record, ctx) => {
  const p = record.pricing;
  const catalogPrice = PROGRAMS_CATALOG.find(program => program.id === record.values.program)?.price;
  const expectedDiscount = p.subtotal > 200 ? Math.round(p.subtotal * 10) / 100 : 0;
  if (p.base !== catalogPrice || p.hormonal !== (record.values.hormonal ? 35 : 0) || p.extra !== (record.values.extra ? 45 : 0) || p.subtotal !== p.base + p.hormonal + p.extra || p.discount !== expectedDiscount || p.total !== Math.round((p.subtotal - p.discount) * 100) / 100) {
    ctx.addIssue({ code: "custom", path: ["pricing"], message: "Desglose económico inválido." });
  }
});
export type RequestRecord = z.infer<typeof recordSchema>;
const draftValuesSchema = z.object({ name: z.string().max(60), email: z.string().max(255), program: programSchema.or(z.literal("")), modality: z.enum(["Online", "Presencial", ""]), hormonal: z.boolean(), objective: objectiveSchema.or(z.literal("")), extra: z.boolean(), comments: z.string().max(400) }).strict().refine(value => value.hormonal || value.objective === "", "Objetivo no aplicable.");
export const backupSchema = z.object({ schemaVersion: z.literal(1), requests: z.array(recordSchema).max(10000), draft: draftValuesSchema.nullable() }).strict().superRefine((value, ctx) => {
  if (new Set(value.requests.map(r => r.id)).size !== value.requests.length || new Set(value.requests.map(r => r.code)).size !== value.requests.length) ctx.addIssue({ code: "custom", message: "La copia contiene solicitudes duplicadas." });
});
export type Store = z.infer<typeof backupSchema>;
export type ReviewDraft = { id: string; catalogVersion: typeof CATALOG_VERSION; values: FormValues; pricing: Pricing };
export function createDraft(values: FormValues, id: string): ReviewDraft {
  const valid = formSchema.parse(values);
  return { id, catalogVersion: CATALOG_VERSION, values: valid, pricing: priceFor(valid) };
}
export function confirmDraft(draft: ReviewDraft, records: RequestRecord[], createdAt: string): RequestRecord {
  const existing = records.find(record => record.id === draft.id);
  if (existing) return existing;
  const number = Math.max(3, ...records.map(record => Number(record.code.slice(4)))) + 1;
  return recordSchema.parse({ ...draft, code: `NUT-${String(number).padStart(4, "0")}`, status: "Pendiente de valoración", createdAt });
}
export function parseBackup(text: string): Store { return backupSchema.parse(JSON.parse(text)); }
export function readStore(storage: Pick<Storage, "getItem">): Store | null {
  const raw = storage.getItem(STORAGE_KEY);
  return raw === null ? null : parseBackup(raw);
}
export function writeStore(storage: Pick<Storage, "setItem">, store: Store) {
  storage.setItem(STORAGE_KEY, JSON.stringify(backupSchema.parse(store)));
}
export function seedStore(): Store {
  const names = ["Lucía Martín", "Elena García", "Clara López"];
  const programs = ["initial", "balance", "fertility"] as const;
  const requests = names.map((name, index) => {
    const values: FormValues = { ...EMPTY_FORM, name, email: `demo${index + 1}@example.com`, program: programs[index] ?? "initial", modality: index === 1 ? "Presencial" : "Online" };
    return recordSchema.parse({ id: `demo-${index + 1}`, code: `NUT-000${index + 1}`, catalogVersion: CATALOG_VERSION, values, pricing: priceFor(values), status: "Pendiente de valoración", createdAt: "2026-11-30T09:00:00.000Z" });
  });
  return { schemaVersion: 1, requests, draft: null };
}
