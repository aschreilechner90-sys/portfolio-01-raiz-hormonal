import { describe, expect, it } from "vitest";
import { EMPTY_FORM, STORAGE_KEY, calculatePricing, confirmDraft, createDraft, parseBackup, readStore, seedStore, writeStore, type FormValues, type RequestRecord } from "./requests";

const NOW = "2026-11-30T10:00:00.000Z";
const valid: FormValues = { ...EMPTY_FORM, name: "Ana García", email: "ana@example.com", program: "balance", modality: "Online" };

function memoryStorage(initial: string | null = null) {
  let data = initial;
  return {
    getItem: (key: string) => (key === STORAGE_KEY ? data : null),
    setItem: (key: string, value: string) => { if (key === STORAGE_KEY) data = value; },
    raw: () => data,
  };
}
function confirmed(id = "audit-1", values: FormValues = valid, records: RequestRecord[] = seedStore().requests): RequestRecord {
  return confirmDraft(createDraft(values, id), records, NOW);
}
function backupWith(...extra: RequestRecord[]) {
  const store = seedStore();
  return { ...store, requests: [...store.requests, ...extra] };
}

describe("Descuento del 10% (límites y congelación)", () => {
  it.each([
    [165, true, false, 200, 0, 200],
    [166, true, false, 201, 20.1, 180.9],
    [155, true, true, 235, 23.5, 211.5],
    [55, false, false, 55, 0, 55],
  ])("base %d, hormonal %s, extra %s -> subtotal %d, descuento %d, total %d", (base, hormonal, extra, subtotal, discount, total) => {
    expect(calculatePricing(base, hormonal, extra)).toMatchObject({ subtotal, discount, total });
  });
  it("el registro confirmado conserva exactamente el desglose congelado en Revisión", () => {
    const draft = createDraft(valid, "frozen-audit");
    const record = confirmDraft(draft, seedStore().requests, NOW);
    expect(record.pricing).toEqual(draft.pricing);
    expect(record.pricing).toMatchObject({ subtotal: 210, discount: 21, total: 189 });
  });
});

describe("Códigos correlativos e idempotencia", () => {
  it("continúa a partir del código más alto existente, no del número de registros", () => {
    const gap: RequestRecord = { ...confirmed("gap-1"), code: "NUT-0010" };
    const next = confirmDraft(createDraft(valid, "gap-2"), [...seedStore().requests, gap], NOW);
    expect(next.code).toBe("NUT-0011");
  });
  it("dos confirmaciones del mismo borrador con la misma lista devuelven el mismo ID y código", () => {
    const draft = createDraft(valid, "double-click");
    const records = seedStore().requests;
    const first = confirmDraft(draft, records, NOW);
    const second = confirmDraft(draft, records, NOW);
    expect(second.id).toBe(first.id);
    expect(second.code).toBe(first.code);
    expect(first.code).toBe("NUT-0004");
  });
});

describe("Validación estricta de la copia JSON", () => {
  it("acepta una copia íntegra con una solicitud confirmada", () => {
    const store = backupWith(confirmed());
    expect(parseBackup(JSON.stringify(store))).toEqual(store);
  });
  it("rechaza un precio base que no coincide con el catálogo del programa", () => {
    const tampered: RequestRecord = { ...confirmed(), pricing: calculatePricing(1, false, false) };
    expect(() => parseBackup(JSON.stringify(backupWith(tampered)))).toThrow();
  });
  it("rechaza un descuento o total manipulado", () => {
    const record = confirmed();
    const noDiscount: RequestRecord = { ...record, pricing: { ...record.pricing, discount: 0, total: 210 } };
    expect(() => parseBackup(JSON.stringify(backupWith(noDiscount)))).toThrow();
  });
  it("rechaza un desglose incoherente con las opciones elegidas", () => {
    const record = confirmed();
    const incoherent: RequestRecord = { ...record, values: { ...record.values, hormonal: true, objective: "Perimenopausia" } };
    expect(() => parseBackup(JSON.stringify(backupWith(incoherent)))).toThrow();
  });
  it("rechaza un objetivo clínico huérfano en el borrador o en una solicitud", () => {
    const orphanDraft = { ...seedStore(), draft: { ...EMPTY_FORM, objective: "Perimenopausia" } };
    expect(() => parseBackup(JSON.stringify(orphanDraft))).toThrow();
    const record = confirmed();
    const orphanRecord = { ...record, values: { ...record.values, objective: "Perimenopausia" } };
    expect(() => parseBackup(JSON.stringify(backupWith(orphanRecord as RequestRecord)))).toThrow();
  });
  it.each([
    ["versión de esquema desconocida", (s: object) => ({ ...s, schemaVersion: 2 })],
    ["claves adicionales", (s: object) => ({ ...s, injected: true })],
    ["falta el borrador", (s: { draft?: unknown }) => { const { draft: _draft, ...rest } = s; return rest; }],
    ["IDs duplicados", (s: { requests: RequestRecord[] }) => ({ ...s, requests: [...s.requests, { ...s.requests[0], code: "NUT-0099" }] })],
  ])("rechaza %s", (_label, mutate) => {
    expect(() => parseBackup(JSON.stringify(mutate(seedStore() as never)))).toThrow();
  });
  it.each(["", "null", "[]", "{corrupto"])("rechaza el contenido no válido %j", text => {
    expect(() => parseBackup(text)).toThrow();
  });
});

describe("Almacenamiento aislado", () => {
  it("devuelve null cuando la clave no existe, para que se precarguen los ejemplos", () => {
    expect(readStore(memoryStorage())).toBeNull();
  });
  it("lanza error con datos corruptos y no los sobrescribe al leer", () => {
    const storage = memoryStorage("{corrupto");
    expect(() => readStore(storage)).toThrow();
    expect(storage.raw()).toBe("{corrupto");
  });
  it("escribe y relee un almacén completo sin pérdidas", () => {
    const storage = memoryStorage();
    const store = backupWith(confirmed());
    writeStore(storage, store);
    expect(readStore(storage)).toEqual(store);
  });
  it("no persiste un almacén inválido", () => {
    const storage = memoryStorage();
    const invalid = { ...seedStore(), schemaVersion: 2 } as never;
    expect(() => writeStore(storage, invalid)).toThrow();
    expect(storage.raw()).toBeNull();
  });
});
