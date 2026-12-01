import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_FORM, STORAGE_KEY, calculatePricing, confirmDraft, createDraft, parseBackup, seedStore, type RequestRecord } from "@/lib/requests";
import { Route } from "@/routes/index";

const Index = (Route as unknown as { options: { component: ComponentType } }).options.component;

let uuidCounter = 0;

beforeEach(() => {
  window.localStorage.clear();
  uuidCounter = 0;
  vi.stubGlobal("crypto", { randomUUID: () => `test-id-${++uuidCounter}` });
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const stored = () => parseBackup(window.localStorage.getItem(STORAGE_KEY) as string);

function fillValid(program = "initial") {
  fireEvent.change(screen.getByLabelText(/Nombre completo/), { target: { value: "Ana García" } });
  fireEvent.change(screen.getByLabelText(/^Email/), { target: { value: "ana@example.com" } });
  fireEvent.change(screen.getByLabelText(/Programa nutricional/), { target: { value: program } });
  fireEvent.click(screen.getByLabelText("Online"));
}
const goToReview = () => fireEvent.click(screen.getByRole("button", { name: /Revisar solicitud/ }));
const confirmButton = () => screen.getByRole("button", { name: /Confirmar solicitud/ });
const confirmationCode = () => document.querySelector(".confirmation-code")?.textContent;
const currentStep = () => document.querySelector('[aria-current="step"]');
const tableRows = () => document.querySelectorAll("tbody tr");

function submitNewRequest(program = "initial") {
  fillValid(program);
  goToReview();
  fireEvent.click(confirmButton());
}

describe("Descuento automático del 10% (> 200 €)", () => {
  it("se aplica solo cuando el subtotal supera 200 €", () => {
    render(<Index />);
    fillValid("initial");
    expect(screen.queryByText(/Hemos aplicado un 10% de descuento/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Programa nutricional/), { target: { value: "balance" } });
    expect(screen.getByText(/Hemos aplicado un 10% de descuento/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Programa nutricional/), { target: { value: "followup" } });
    expect(screen.queryByText(/Hemos aplicado un 10% de descuento/)).toBeNull();
  });

  it("queda congelado en Revisión y se guarda tal cual al confirmar", () => {
    render(<Index />);
    fillValid("balance");
    goToReview();
    const summary = screen.getByRole("complementary", { name: "Resumen económico" });
    expect(within(summary).getByText("Tarifa fijada al revisar tu solicitud.")).toBeInTheDocument();
    expect(within(summary).getByText("Descuento de acompañamiento (10%)")).toBeInTheDocument();
    expect(within(summary).getByText(/189/)).toBeInTheDocument();
    fireEvent.click(confirmButton());
    const record = stored().requests.at(-1);
    expect(record?.pricing).toMatchObject({ subtotal: 210, discount: 21, total: 189 });
  });
});

describe("Campo condicional de objetivo clínico", () => {
  const hormonalCheckbox = () => screen.getByLabelText(/Incluir estudio de analítica hormonal/);
  const objectiveSelect = () => screen.getByLabelText(/Objetivo clínico específico/) as HTMLSelectElement;

  it("se purga del estado y del borrador de localStorage al desmarcar la analítica", () => {
    render(<Index />);
    fireEvent.click(hormonalCheckbox());
    fireEvent.change(objectiveSelect(), { target: { value: "Perimenopausia" } });
    expect(stored().draft).toMatchObject({ hormonal: true, objective: "Perimenopausia" });

    fireEvent.click(hormonalCheckbox());
    expect(screen.queryByLabelText(/Objetivo clínico específico/)).toBeNull();
    expect(stored().draft).toMatchObject({ hormonal: false, objective: "" });

    fireEvent.click(hormonalCheckbox());
    expect(objectiveSelect().value).toBe("");
  });

  it("no aparece en Revisión ni en el registro confirmado tras desmarcar", () => {
    render(<Index />);
    fillValid();
    fireEvent.click(hormonalCheckbox());
    fireEvent.change(objectiveSelect(), { target: { value: "Búsqueda de embarazo" } });
    fireEvent.click(hormonalCheckbox());
    goToReview();
    expect(screen.queryByText("Objetivo clínico específico")).toBeNull();
    fireEvent.click(confirmButton());
    expect(stored().requests.at(-1)?.values).toMatchObject({ hormonal: false, objective: "" });
  });
});

describe("Flujo Borrador → Revisión → Confirmado", () => {
  it("recorre los tres estados y asigna NUT-0004 a la primera solicitud", () => {
    render(<Index />);
    expect(currentStep()).toHaveTextContent(/Borrador/);
    fillValid();
    goToReview();
    expect(currentStep()).toHaveTextContent(/Revisión/);
    fireEvent.click(confirmButton());
    expect(currentStep()).toHaveTextContent(/Confirmado/);
    expect(confirmationCode()).toBe("NUT-0004");
    expect(tableRows()).toHaveLength(4);
    expect(stored().requests.map(r => r.code)).toEqual(["NUT-0001", "NUT-0002", "NUT-0003", "NUT-0004"]);
  });

  it("no confirma un borrador incompleto", () => {
    render(<Index />);
    goToReview();
    expect(currentStep()).toHaveTextContent(/Borrador/);
    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    expect(stored().requests).toHaveLength(3);
  });

  it("volver desde Revisión no consume código", () => {
    render(<Index />);
    fillValid();
    goToReview();
    fireEvent.click(screen.getByRole("button", { name: /Volver/ }));
    expect(currentStep()).toHaveTextContent(/Borrador/);
    expect(stored().requests).toHaveLength(3);
    goToReview();
    fireEvent.click(confirmButton());
    expect(confirmationCode()).toBe("NUT-0004");
  });

  it("un doble clic en Confirmar registra una sola solicitud", () => {
    render(<Index />);
    fillValid();
    goToReview();
    const button = confirmButton();
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(confirmationCode()).toBe("NUT-0004");
    expect(tableRows()).toHaveLength(4);
    expect(stored().requests.filter(r => r.code === "NUT-0004")).toHaveLength(1);
    expect(stored().requests).toHaveLength(4);
  });

  it("las solicitudes siguientes reciben códigos correlativos", () => {
    render(<Index />);
    submitNewRequest();
    expect(confirmationCode()).toBe("NUT-0004");
    fireEvent.click(screen.getByRole("button", { name: /Iniciar nueva solicitud/ }));
    expect(currentStep()).toHaveTextContent(/Borrador/);
    submitNewRequest("followup");
    expect(confirmationCode()).toBe("NUT-0005");
    expect(stored().requests.map(r => r.code).slice(-2)).toEqual(["NUT-0004", "NUT-0005"]);
  });
});

describe("Persistencia local y resiliencia", () => {
  it("precarga NUT-0001 a NUT-0003 si la clave está vacía y usa solo la clave aislada", () => {
    render(<Index />);
    expect(stored().requests.map(r => r.code)).toEqual(["NUT-0001", "NUT-0002", "NUT-0003"]);
    expect(window.localStorage.length).toBe(1);
    expect(window.localStorage.key(0)).toBe("raiz_hormonal_v1_requests");
  });

  it("restaura el borrador guardado al recargar", () => {
    const first = render(<Index />);
    fireEvent.change(screen.getByLabelText(/Nombre completo/), { target: { value: "Ana García" } });
    first.unmount();
    render(<Index />);
    expect((screen.getByLabelText(/Nombre completo/) as HTMLInputElement).value).toBe("Ana García");
  });

  it("si falla la escritura, avisa y conserva el formulario y el flujo en pantalla", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("cuota excedida"); });
    render(<Index />);
    expect(screen.getByText(/No se han podido guardar los datos/)).toBeInTheDocument();
    fillValid();
    expect((screen.getByLabelText(/Nombre completo/) as HTMLInputElement).value).toBe("Ana García");
    goToReview();
    fireEvent.click(confirmButton());
    expect(confirmationCode()).toBe("NUT-0004");
  });

  it("con datos locales dañados avisa, no los sobrescribe y no borra lo escrito", () => {
    window.localStorage.setItem(STORAGE_KEY, "{corrupto");
    render(<Index />);
    expect(screen.getByText(/están dañados/)).toBeInTheDocument();
    fillValid();
    expect((screen.getByLabelText(/Nombre completo/) as HTMLInputElement).value).toBe("Ana García");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("{corrupto");
  });
});

describe("Exportación y restauración JSON", () => {
  const jsonFile = (content: string, name = "copia.json") => {
    const file = new File([content], name, { type: "application/json" });
    Object.defineProperty(file, "text", { value: () => Promise.resolve(content) });
    return file;
  };
  const restore = (file: File) => fireEvent.change(screen.getByLabelText("Archivo de copia JSON"), { target: { files: [file] } });
  const readBlob = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });

  it("exporta una copia JSON idéntica al estado guardado", async () => {
    let exported: Blob | undefined;
    URL.createObjectURL = vi.fn((blob: Blob) => { exported = blob; return "blob:test"; }) as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<Index />);
    fireEvent.click(screen.getByRole("button", { name: /Exportar copia JSON/ }));
    expect(exported).toBeDefined();
    expect(parseBackup(await readBlob(exported as Blob))).toEqual(stored());
    expect(screen.getByText(/Copia JSON exportada/)).toBeInTheDocument();
  });

  it("restaura una copia válida", async () => {
    render(<Index />);
    const base = seedStore();
    const record = confirmDraft(createDraft({ ...EMPTY_FORM, name: "Marta Ruiz", email: "marta@example.com", program: "fertility", modality: "Presencial" }, "restored-1"), base.requests, "2026-11-30T11:00:00.000Z");
    restore(jsonFile(JSON.stringify({ ...base, requests: [...base.requests, record] })));
    expect(await screen.findByText(/Copia restaurada correctamente: 4 solicitudes/)).toBeInTheDocument();
    expect(stored().requests).toHaveLength(4);
    expect(screen.getByText("Marta Ruiz")).toBeInTheDocument();
  });

  it.each([
    ["JSON corrupto", () => jsonFile("{corrupto")],
    ["extensión que no es .json", () => jsonFile(JSON.stringify(seedStore()), "copia.txt")],
    ["estructura inválida", () => jsonFile(JSON.stringify({ schemaVersion: 1, requests: [{ id: "x" }], draft: null }))],
    ["precio base manipulado", () => {
      const base = seedStore();
      const record = confirmDraft(createDraft({ ...EMPTY_FORM, name: "Marta Ruiz", email: "marta@example.com", program: "fertility", modality: "Online" }, "tampered"), base.requests, "2026-11-30T11:00:00.000Z");
      const tampered: RequestRecord = { ...record, pricing: calculatePricing(1, false, false) };
      return jsonFile(JSON.stringify({ ...base, requests: [...base.requests, tampered] }));
    }],
  ])("rechaza %s sin modificar los datos actuales", async (_label, makeFile) => {
    render(<Index />);
    const before = window.localStorage.getItem(STORAGE_KEY);
    restore(makeFile());
    expect(await screen.findByText(/no es válida o está dañada/)).toBeInTheDocument();
    await waitFor(() => expect(window.localStorage.getItem(STORAGE_KEY)).toBe(before));
    expect(tableRows()).toHaveLength(3);
  });
});
