import { describe, expect, it } from "vitest";
import { CATALOG_VERSION, EMPTY_FORM, PROGRAMS_CATALOG, STORAGE_KEY, calculatePricing, confirmDraft, createDraft, formSchema, getErrors, parseBackup, priceFor, readStore, seedStore, updateForm, writeStore, type FormValues } from "./requests";

const valid: FormValues = { ...EMPTY_FORM, name: "Ana García", email: "ana@example.com", program: "initial", modality: "Online" };

describe("Catálogo y cálculo económico", () => {
  it.each([
    ["initial", "Consulta de Valoración Inicial", "60 min", 75],
    ["balance", "Programa Equilibrio Hormonal", "3 meses", 210],
    ["fertility", "Programa Preconcepción y Fertilidad", "3 meses", 240],
    ["followup", "Sesión de Seguimiento Clínico", "45 min", 55],
  ])("mantiene la tarifa de %s", (id, name, duration, price) => {
    expect(PROGRAMS_CATALOG.find(program => program.id === id)).toMatchObject({ name, duration, price });
  });
  it("añade 35 € al incluir el estudio hormonal", () => {
    expect(priceFor({ ...valid, hormonal: true, objective: "Búsqueda de embarazo" })).toMatchObject({ hormonal: 35, subtotal: 110, total: 110 });
  });
  it("añade 45 € al incluir la sesión extra", () => {
    expect(priceFor({ ...valid, extra: true })).toMatchObject({ extra: 45, subtotal: 120, total: 120 });
  });
  it("aplica un 10% cuando el subtotal supera 200 €", () => {
    expect(priceFor({ ...valid, program: "balance" })).toMatchObject({ subtotal: 210, discount: 21, total: 189 });
    expect(priceFor({ ...valid, program: "fertility", hormonal: true, objective: "Búsqueda de embarazo", extra: true })).toMatchObject({ subtotal: 320, discount: 32, total: 288 });
  });
  it("no descuenta un subtotal inferior a 200 €", () => {
    expect(priceFor({ ...valid, extra: true, hormonal: true, objective: "Perimenopausia" })).toMatchObject({ subtotal: 155, discount: 0, total: 155 });
  });
  it("no aplica descuento a exactamente 200 € y sí lo aplica a 201 €", () => {
    expect(calculatePricing(200, false, false)).toMatchObject({ discount: 0, total: 200 });
    expect(calculatePricing(201, false, false)).toMatchObject({ discount: 20.1, total: 180.9 });
  });
});

describe("Validación del borrador", () => {
  it("exige un nombre entre 2 y 60 caracteres", () => {
    expect(formSchema.safeParse({ ...valid, name: "A" }).success).toBe(false);
    expect(formSchema.safeParse({ ...valid, name: "Aa" }).success).toBe(true);
    expect(formSchema.safeParse({ ...valid, name: "A".repeat(60) }).success).toBe(true);
    expect(formSchema.safeParse({ ...valid, name: "A".repeat(61) }).success).toBe(false);
  });
  it("exige un email válido", () => {
    expect(getErrors({ ...valid, email: "" }).email).toBeDefined();
    expect(getErrors({ ...valid, email: "incorrecto" }).email).toBeDefined();
    expect(getErrors(valid).email).toBeUndefined();
  });
  it("exige seleccionar uno de los cuatro programas", () => {
    expect(getErrors({ ...valid, program: "" }).program).toBeDefined();
    expect(formSchema.safeParse({ ...valid, program: "otro" }).success).toBe(false);
  });
  it("exige modalidad online o presencial", () => {
    expect(getErrors({ ...valid, modality: "" }).modality).toBeDefined();
    expect(formSchema.safeParse({ ...valid, modality: "Presencial" }).success).toBe(true);
    expect(formSchema.safeParse({ ...valid, modality: "otra" }).success).toBe(false);
  });
  it("requiere objetivo clínico solo con estudio hormonal", () => {
    expect(getErrors({ ...valid, hormonal: true }).objective).toBeDefined();
    expect(getErrors(valid).objective).toBeUndefined();
    expect(formSchema.safeParse({ ...valid, hormonal: true, objective: "otro" }).success).toBe(false);
  });
  it.each(["Ciclo irregular / SOP", "Búsqueda de embarazo", "Endometriosis / Dolor menstrual", "Perimenopausia"])("permite el objetivo %s", objective => {
    expect(formSchema.safeParse({ ...valid, hormonal: true, objective }).success).toBe(true);
  });
  it("limpia el objetivo al desmarcar tanto en estado como en borrador guardado", () => {
    const values = updateForm({ ...valid, hormonal: true, objective: "Búsqueda de embarazo" }, { hormonal: false });
    expect(values.objective).toBe("");
    const store = { ...seedStore(), draft: values };
    let stored = "";
    writeStore({ setItem: (_key, value) => { stored = value; } }, store);
    expect(parseBackup(stored).draft?.objective).toBe("");
    expect(formSchema.safeParse({ ...valid, objective: "Búsqueda de embarazo" }).success).toBe(false);
  });
  it("permite comentarios opcionales de hasta 400 caracteres", () => {
    expect(formSchema.safeParse({ ...valid, comments: "" }).success).toBe(true);
    expect(formSchema.safeParse({ ...valid, comments: "A".repeat(400) }).success).toBe(true);
    expect(formSchema.safeParse({ ...valid, comments: "A".repeat(401) }).success).toBe(false);
  });
});

describe("Revisión y confirmación", () => {
  it("crea borrador temporal v1.0 sin consumir código definitivo", () => {
    const draft = createDraft(valid, "temporal-1");
    expect(draft).toMatchObject({ id: "temporal-1", catalogVersion: "v1.0" });
    expect(draft).not.toHaveProperty("code");
  });
  it("congela los datos y la tarifa al revisar", () => {
    const values = { ...valid };
    const draft = createDraft(values, "frozen");
    values.program = "fertility";
    expect(confirmDraft(draft, seedStore().requests, "2026-11-30T10:00:00.000Z").pricing.total).toBe(75);
    expect(draft.values.program).toBe("initial");
  });
  it("empieza en NUT-0004 con estado pendiente y continúa correlativamente", () => {
    const store = seedStore();
    const first = confirmDraft(createDraft(valid, "new-1"), store.requests, "2026-11-30T10:00:00.000Z");
    expect(first).toMatchObject({ code: "NUT-0004", status: "Pendiente de valoración", catalogVersion: CATALOG_VERSION });
    const second = confirmDraft(createDraft(valid, "new-2"), [...store.requests, first], "2026-11-30T10:01:00.000Z");
    expect(second.code).toBe("NUT-0005");
  });
  it("es idempotente por ID de solicitud", () => {
    const draft = createDraft(valid, "same-id");
    const record = confirmDraft(draft, seedStore().requests, "2026-11-30T10:00:00.000Z");
    expect(confirmDraft(draft, [...seedStore().requests, record], "2026-11-30T10:02:00.000Z")).toEqual(record);
  });
});

describe("Persistencia y respaldos", () => {
  it("precarga exactamente tres ejemplos NUT-0001 a NUT-0003 con emails sintéticos", () => {
    const store = seedStore();
    expect(store.requests.map(record => record.code)).toEqual(["NUT-0001", "NUT-0002", "NUT-0003"]);
    expect(store.requests.every(record => record.values.email.endsWith("@example.com"))).toBe(true);
  });
  it("solo utiliza la clave aislada raiz_hormonal_v1_requests", () => {
    const calls: string[] = [];
    const storage = { getItem: (key: string) => { calls.push(key); return null; }, setItem: (key: string) => { calls.push(key); } };
    expect(readStore(storage)).toBeNull();
    writeStore(storage, seedStore());
    expect(calls).toEqual(["raiz_hormonal_v1_requests", STORAGE_KEY]);
  });
  it("no altera el borrador si falla la escritura", () => {
    const store = { ...seedStore(), draft: { ...valid } };
    expect(() => writeStore({ setItem: () => { throw new Error("blocked"); } }, store)).toThrow();
    expect(store.draft).toEqual(valid);
  });
  it("exporta y valida una copia íntegra", () => {
    const store = { ...seedStore(), draft: { ...valid } };
    expect(parseBackup(JSON.stringify(store))).toEqual(store);
  });
  it.each(["{corrupto", "{}", JSON.stringify({ schemaVersion: 1, requests: [], draft: { name: "Ana" } })])("rechaza JSON inválido sin mutar los registros actuales", text => {
    const store = seedStore();
    const previous = JSON.stringify(store);
    expect(() => parseBackup(text)).toThrow();
    expect(JSON.stringify(store)).toBe(previous);
  });
  it("rechaza una copia parcialmente válida y códigos duplicados", () => {
    const store = seedStore();
    expect(() => parseBackup(JSON.stringify({ ...store, requests: [...store.requests, { id: "bad" }] }))).toThrow();
    expect(() => parseBackup(JSON.stringify({ ...store, requests: [...store.requests, store.requests[0]] }))).toThrow();
  });
});