import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowRight, ArrowLeft, Sprout, Leaf, Heart, Flower2, ClipboardCheck, Clock3, Monitor, MapPin, Check, CheckCircle2, ShieldCheck, Download, Upload, AlertCircle, Plus, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PriceSummary } from "@/components/price-summary";
import nutritionImage from "@/assets/nutrition.jpg";
import { CATALOG_VERSION, PROGRAMS_CATALOG, OBJECTIVES, EMPTY_FORM, getErrors, updateForm, priceFor, euro, createDraft, confirmDraft, readStore, writeStore, seedStore, parseBackup, type FormValues, type RequestRecord, type ReviewDraft, type Store } from "@/lib/requests";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({ meta: [
    { title: "Raíz Hormonal — Nutrición Clínica & Fertilidad" },
    { name: "description", content: "Cuida tu salud hormonal y fertilidad con nutrición basada en evidencia. Elige tu programa y solicita un plan personalizado en Raíz Hormonal." },
    { property: "og:title", content: "Raíz Hormonal — Tu plan de nutrición clínica" },
    { property: "og:description", content: "Programas de nutrición para salud hormonal, preconcepción y fertilidad. Un acompañamiento a tu medida." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
});

const programIcons = [ClipboardCheck, Flower2, Heart, Leaf];
const programColors = ["bg-sage", "bg-clay", "bg-gold", "bg-mint"];
const fieldOrder: (keyof FormValues)[] = ["name", "email", "program", "modality", "objective", "comments"];
const storageWarning = "No se han podido guardar los datos en este navegador. Tu solicitud sigue disponible en pantalla; exporta una copia JSON para no perderla al cerrar.";

function Index() {
  const [values, setValues] = useState<FormValues>({ ...EMPTY_FORM });
  const [records, setRecords] = useState<RequestRecord[]>([]);
  const [touched, setTouched] = useState<Partial<Record<keyof FormValues, boolean>>>({});
  const [step, setStep] = useState<"draft" | "review" | "confirmed">("draft");
  const [review, setReview] = useState<ReviewDraft | null>(null);
  const [confirmed, setConfirmed] = useState<RequestRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [storageError, setStorageError] = useState("");
  const [backupMessage, setBackupMessage] = useState("");
  const [ready, setReady] = useState(false);
  const storeRef = useRef<Store>({ schemaVersion: 1, requests: [], draft: null });
  const canPersist = useRef(true);
  const confirming = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const formSection = useRef<HTMLElement>(null);
  const stageTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let store: Store;
    try {
      store = readStore(window.localStorage) ?? seedStore();
    } catch {
      canPersist.current = false;
      store = { schemaVersion: 1, requests: [], draft: null };
      setStorageError("No se pueden leer los datos locales o están dañados. No se sobrescribirán. Puedes continuar sin perder lo escrito y exportar una copia, o restaurar una copia válida.");
    }
    storeRef.current = store;
    setRecords(store.requests);
    if (store.draft) setValues(store.draft);
    if (canPersist.current) {
      try { writeStore(window.localStorage, store); } catch { setStorageError(storageWarning); }
    }
    setReady(true);
  }, []);

  const errors = getErrors(values);
  const pricing = priceFor(values);

  function persist(store: Store) {
    storeRef.current = store;
    if (!canPersist.current) return;
    try {
      writeStore(window.localStorage, store);
      setStorageError("");
    } catch { setStorageError(storageWarning); }
  }
  function change(patch: Partial<FormValues>) {
    const next = updateForm(values, patch);
    setValues(next);
    setTouched(current => ({ ...current, ...Object.fromEntries(Object.keys(patch).map(key => [key, true])) }));
    persist({ ...storeRef.current, draft: next });
  }
  function touch(key: keyof FormValues) { setTouched(current => ({ ...current, [key]: true })); }
  function scrollToForm() { formSection.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  function chooseProgram(program: FormValues["program"]) {
    if (step !== "draft") return;
    change({ program });
    scrollToForm();
  }
  function goToStage(nextStep: typeof step) {
    setStep(nextStep);
    requestAnimationFrame(() => { stageTitle.current?.focus({ preventScroll: true }); scrollToForm(); });
  }
  function reviewRequest(event: FormEvent) {
    event.preventDefault();
    setTouched(Object.fromEntries(fieldOrder.map(key => [key, true])));
    const invalid = fieldOrder.find(key => errors[key]);
    if (invalid) { document.getElementById(invalid === "modality" ? "modality-online" : invalid)?.focus(); return; }
    const draft = createDraft(values, review?.id ?? crypto.randomUUID());
    setReview(draft);
    persist({ ...storeRef.current, draft: draft.values });
    goToStage("review");
  }
  function confirmRequest() {
    if (!review || confirming.current) return;
    confirming.current = true;
    setSubmitting(true);
    let current = storeRef.current.requests;
    if (canPersist.current) {
      try {
        const saved = readStore(window.localStorage);
        if (saved) current = [...saved.requests, ...current.filter(record => !saved.requests.some(r => r.id === record.id || r.code === record.code))];
      } catch {
        canPersist.current = false;
        setStorageError(storageWarning);
      }
    }
    const record = confirmDraft(review, current, new Date().toISOString());
    const next = current.some(item => item.id === record.id) ? current : [...current, record];
    setRecords(next);
    persist({ schemaVersion: 1, requests: next, draft: null });
    setConfirmed(record);
    goToStage("confirmed");
  }
  function newRequest() {
    setValues({ ...EMPTY_FORM });
    setTouched({});
    setReview(null);
    setConfirmed(null);
    confirming.current = false;
    setSubmitting(false);
    persist({ ...storeRef.current, draft: null });
    goToStage("draft");
  }
  function exportBackup() {
    const blob = new Blob([JSON.stringify(storeRef.current, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "raiz-hormonal-copia.json";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBackupMessage("Copia JSON exportada con las solicitudes actuales.");
  }
  async function restoreBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    let restored: Store;
    try {
      if (!file.name.toLowerCase().endsWith(".json") || file.size > 5_000_000) throw new Error("Invalid file");
      restored = parseBackup(await file.text());
    } catch {
      setBackupMessage("La copia JSON no es válida o está dañada. Los datos actuales no se han modificado.");
      return;
    }
    try { writeStore(window.localStorage, restored); } catch {
      setBackupMessage("La copia es válida, pero no se ha podido guardar. Los datos actuales no se han modificado.");
      return;
    }
    canPersist.current = true;
    storeRef.current = restored;
    setRecords(restored.requests);
    setValues(restored.draft ?? { ...EMPTY_FORM });
    setTouched({}); setReview(null); setConfirmed(null); setSubmitting(false); confirming.current = false;
    setStep("draft"); setStorageError("");
    setBackupMessage(`Copia restaurada correctamente: ${restored.requests.length} solicitudes.`);
  }
  const fieldError = (key: keyof FormValues) => touched[key] && errors[key] ? <p id={`${key}-error`} className="field-error" role="alert">{errors[key]}</p> : null;
  const fieldProps = (key: keyof FormValues) => ({ "aria-invalid": Boolean(touched[key] && errors[key]), "aria-describedby": touched[key] && errors[key] ? `${key}-error` : undefined, onBlur: () => touch(key) });

  return (
    <>
      <header className="page-width flex h-[88px] items-center justify-between gap-3 max-sm:h-[76px]">
        <a href="#inicio" className="flex items-center gap-2.5 text-primary" aria-label="Raíz Hormonal, inicio"><Sprout size={29} strokeWidth={1.4} /><span className="brand">Raíz Hormonal<span className="mt-0.5 block font-sans text-[8px] font-medium text-muted-foreground max-sm:text-[7px]">NUTRICIÓN CLÍNICA & FERTILIDAD</span></span></a>
        <nav className="flex items-center gap-8" aria-label="Navegación principal"><a className="hidden text-xs text-muted-foreground hover:text-primary sm:block" href="#programas">Nuestros programas</a><Button onClick={scrollToForm} className="h-10 px-5 text-xs max-sm:px-3">Solicitar plan<ArrowRight /></Button></nav>
      </header>
      <main id="inicio">
        <section className="hero page-width" aria-label="Raíz Hormonal, nutrición clínica">
          <img src={nutritionImage} className="hero-image" alt="Plato de verduras, aguacate, legumbres y frutos secos sobre una mesa de lino" width={1536} height={768} fetchPriority="high" />
          <div className="hero-copy">
            <span className="eyebrow text-primary">Ciencia, cuidado y equilibrio</span>
            <h1>Raíz Hormonal</h1>
            <p>Nutrición clínica para cuidar tu salud hormonal y tu fertilidad, desde la raíz.</p>
            <p>Te acompañamos con una mirada cercana y basada en evidencia. Un plan personalizado que escucha tu cuerpo y se adapta a la etapa de vida en la que estás.</p>
            <div className="hero-footnote text-primary"><Sprout size={16} strokeWidth={1.5} />Cada cuerpo, una historia. Cada plan, una raíz.</div>
          </div>
        </section>

        <section id="programas" className="page-width py-11 max-sm:py-8">
          <div className="mb-6 flex items-end justify-between gap-3"><div><div className="eyebrow mb-2 text-primary">Acompañamiento personalizado</div><h2 className="section-heading">Un programa para cada etapa</h2><p className="section-intro mt-2">Elige el punto de partida que mejor se adapte a ti.</p></div><span className="hidden items-center gap-1.5 pb-1 text-[11px] text-muted-foreground sm:flex"><Monitor size={14} />Online y presencial</span></div>
          <div className="program-grid grid grid-cols-4 gap-4">
            {PROGRAMS_CATALOG.map((program, index) => {
              const Icon = programIcons[index] ?? Leaf;
              return <article key={program.id} className="program-card">
                <div className={`program-icon ${programColors[index] ?? "bg-sage"}`}><Icon size={21} strokeWidth={1.4} /></div>
                <div className="eyebrow mt-5 text-muted-foreground">{program.category}</div>
                <h3 className="mb-3 mt-2">{program.name}</h3>
                <p className="mb-5 flex-1">{program.description}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4"><strong className="font-display text-[25px] font-medium">{euro(program.price)}</strong><span className="flex items-center gap-1 text-[10px] text-muted-foreground"><Clock3 size={12} />{program.duration}</span></div>
                <Button variant="link" className="mt-3 h-auto justify-between p-0 text-[11px]" disabled={step !== "draft"} onClick={() => chooseProgram(program.id)} aria-label={`Elegir ${program.name}`}>Elegir programa<ArrowRight size={14} /></Button>
              </article>;
            })}
          </div>
        </section>

        <section id="solicitud" className="request-section" ref={formSection}>
          <div className="page-width">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2"><div><div className="eyebrow mb-2 text-primary">Tu bienestar empieza aquí</div><h2 ref={stageTitle} tabIndex={-1} className="section-heading outline-none">{step === "draft" ? "Solicita tu plan nutricional" : step === "review" ? "Revisa tu solicitud" : "Gracias por dar el primer paso"}</h2><p className="section-intro mt-2">{step === "draft" ? "Cuéntanos un poco sobre ti. Nosotras cuidamos del siguiente paso." : step === "review" ? "Comprueba tus datos antes de confirmar. Aún no has enviado tu solicitud." : "Tu solicitud está pendiente de valoración."}</p></div>
              <div className="steps" aria-label="Progreso de solicitud">{["Borrador", "Revisión", "Confirmado"].map((label, index) => <div key={label} className="contents">{index > 0 && <span className="step-line" />}<span className={`step ${["draft", "review", "confirmed"][index] === step ? "active" : ""}`} aria-current={["draft", "review", "confirmed"][index] === step ? "step" : undefined}><span className="step-number">{index + 1}</span>{label}</span></div>)}</div>
            </div>
            {storageError && <div role="alert" className="notice mt-6"><AlertCircle size={18} className="shrink-0 text-destructive" /><span>{storageError}</span></div>}

            {step === "draft" && <form noValidate onSubmit={reviewRequest} className="request-layout">
              <div className="min-w-0">
                <div className="grid grid-cols-2 gap-x-5 gap-y-5 max-sm:grid-cols-1">
                  <div><label className="field-label" htmlFor="name">Nombre completo <span className="text-primary">*</span></label><input className="form-control" id="name" name="name" autoComplete="name" placeholder="Tu nombre y apellidos" value={values.name} minLength={2} maxLength={60} onChange={e => change({ name: e.target.value })} {...fieldProps("name")} required />{fieldError("name")}</div>
                  <div><label className="field-label" htmlFor="email">Email <span className="text-primary">*</span></label><input className="form-control" id="email" name="email" autoComplete="email" type="email" placeholder="tu@email.com" value={values.email} maxLength={255} onChange={e => change({ email: e.target.value })} {...fieldProps("email")} required />{fieldError("email")}</div>
                  <div><label className="field-label" htmlFor="program">Programa nutricional <span className="text-primary">*</span></label><select className="form-control" id="program" value={values.program} onChange={e => change({ program: e.target.value as FormValues["program"] })} {...fieldProps("program")} required><option value="">Selecciona tu programa</option>{PROGRAMS_CATALOG.map(program => <option key={program.id} value={program.id}>{program.name} — {euro(program.price)}</option>)}</select>{fieldError("program")}</div>
                  <fieldset><legend className="field-label">Modalidad <span className="text-primary">*</span></legend><div className="flex gap-3">{(["Online", "Presencial"] as const).map(modality => <label className="modality-option" key={modality}><input type="radio" name="modality" id={`modality-${modality.toLowerCase()}`} value={modality} checked={values.modality === modality} onChange={() => change({ modality })} {...fieldProps("modality")} required />{modality === "Online" ? <Monitor size={14} /> : <MapPin size={14} />}{modality}</label>)}</div>{fieldError("modality")}</fieldset>
                </div>
                <div className="my-6 border-t border-border pt-6"><h3 className="field-label mb-4 flex items-center gap-2"><Plus size={15} className="text-primary" />Personaliza tu acompañamiento</h3>
                  <label className="option-row"><input type="checkbox" checked={values.hormonal} onChange={e => change({ hormonal: e.target.checked })} /><span>Incluir estudio de analítica hormonal y valoración de ciclo/fertilidad <strong className="ml-1 whitespace-nowrap font-medium text-primary">+35 €</strong></span></label>
                  {values.hormonal && <div className="mb-4 ml-7 mt-4"><label className="field-label" htmlFor="objective">Objetivo clínico específico <span className="text-primary">*</span></label><select className="form-control" id="objective" value={values.objective} onChange={e => change({ objective: e.target.value as FormValues["objective"] })} {...fieldProps("objective")} required><option value="">Selecciona un objetivo</option>{OBJECTIVES.map(objective => <option key={objective}>{objective}</option>)}</select>{fieldError("objective")}</div>}
                  <label className="option-row mt-4"><input type="checkbox" checked={values.extra} onChange={e => change({ extra: e.target.checked })} /><span>Añadir sesión extra de revisión de analítica <strong className="ml-1 whitespace-nowrap font-medium text-primary">+45 €</strong></span></label>
                </div>
                <div><label className="field-label" htmlFor="comments">Motivo de consulta o comentarios <span className="font-normal text-muted-foreground">(opcional)</span></label><textarea className="form-control" id="comments" placeholder="¿Qué te gustaría que supiéramos de ti?" maxLength={400} value={values.comments} onChange={e => change({ comments: e.target.value })} {...fieldProps("comments")} />{fieldError("comments")}<div className="mt-2 text-right text-[10px] text-muted-foreground" aria-live="polite">{values.comments.length} / 400</div></div>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-4"><p className="flex items-center gap-1.5 text-[10px] text-muted-foreground"><ShieldCheck size={14} />Datos guardados solo en este navegador.</p><Button type="submit" disabled={!ready} className="h-11 px-6 text-xs max-sm:w-full">Revisar solicitud<ArrowRight /></Button></div>
                <p className="mt-4 text-[10px] text-muted-foreground">* Campos obligatorios. Esta solicitud no implica ningún pago ni reserva confirmada.</p>
              </div>
              <PriceSummary values={values} pricing={pricing} />
            </form>}

            {step === "review" && review && <div className="request-layout"><div className="min-w-0"><h3 className="mb-6 font-display text-xl">Datos de tu solicitud</h3><dl className="review-data"><div><dt>Nombre completo</dt><dd>{review.values.name}</dd></div><div><dt>Email</dt><dd>{review.values.email}</dd></div><div className="col-span-2"><dt>Programa nutricional</dt><dd>{PROGRAMS_CATALOG.find(program => program.id === review.values.program)?.name}</dd></div><div><dt>Modalidad</dt><dd>{review.values.modality}</dd></div><div><dt>Estudio de analítica hormonal</dt><dd>{review.values.hormonal ? "Incluido" : "No incluido"}</dd></div>{review.values.hormonal && <div className="col-span-2"><dt>Objetivo clínico específico</dt><dd>{review.values.objective}</dd></div>}<div><dt>Sesión extra de revisión</dt><dd>{review.values.extra ? "Incluida" : "No incluida"}</dd></div>{review.values.comments && <div className="col-span-2"><dt>Motivo de consulta o comentarios</dt><dd className="whitespace-pre-wrap">{review.values.comments}</dd></div>}</dl><div className="mt-8 flex flex-wrap justify-between gap-3 border-t border-border pt-6"><Button variant="outline" className="h-11" onClick={() => goToStage("draft")}><ArrowLeft />Volver</Button><Button className="h-11" disabled={submitting} onClick={confirmRequest}>Confirmar solicitud<Check size={16} /></Button></div><p className="mt-4 text-[10px] text-muted-foreground">Catálogo {CATALOG_VERSION} · El importe se conserva al confirmar.</p></div><PriceSummary values={review.values} pricing={review.pricing} frozen /></div>}

            {step === "confirmed" && confirmed && <div className="confirmation"><div className="confirmation-icon"><CheckCircle2 size={31} strokeWidth={1.4} /></div><h3 className="font-display text-2xl">Solicitud registrada</h3><p className="section-intro mt-3">{confirmed.values.name}, este es el código de tu solicitud.</p><div className="confirmation-code">{confirmed.code}</div><span className="status-badge"><span className="status-dot" />{confirmed.status}</span><p className="section-intro mx-auto mt-5 max-w-[400px]">{PROGRAMS_CATALOG.find(program => program.id === confirmed.values.program)?.name}<br />{confirmed.values.modality} · {euro(confirmed.pricing.total)}</p><p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">Solicitud de demostración. No se ha enviado ningún email ni se ha realizado ningún cobro.</p><Button onClick={newRequest} className="mt-7 h-11 px-6">Iniciar nueva solicitud<ArrowRight /></Button></div>}
          </div>
        </section>

        <section className="page-width py-10" aria-labelledby="registered-heading"><div className="mb-6 flex flex-wrap items-start justify-between gap-3"><div><div className="eyebrow mb-2 text-primary">Tu espacio de seguimiento</div><h2 id="registered-heading" className="section-heading text-[25px] max-sm:text-[23px]">Solicitudes registradas en esta sesión demo</h2><p className="section-intro mt-2">{records.length} solicitudes · Guardadas en este navegador</p></div><span className="rounded border border-border px-2.5 py-1 text-[10px] text-muted-foreground">Sesión demo</span></div>
          {records.length > 0 ? <table className="request-table"><thead><tr><th>CÓDIGO</th><th>NOMBRE</th><th>PROGRAMA</th><th>ESTADO</th><th className="text-right">TOTAL</th></tr></thead><tbody>{[...records].reverse().map(record => <tr key={record.id}><td className="font-medium text-primary">{record.code}</td><td><span className="block">{record.values.name}</span><span className="mt-1 block max-w-[210px] break-all text-[10px] text-muted-foreground">{record.values.email}</span></td><td><span>{PROGRAMS_CATALOG.find(program => program.id === record.values.program)?.name}</span><span className="mt-1 block text-[10px] text-muted-foreground">{record.values.modality}</span></td><td><span className="status-badge"><span className="status-dot" />{record.status}</span></td><td className="text-right font-medium">{euro(record.pricing.total)}</td></tr>)}</tbody></table> : <p className="section-intro py-7">{ready ? "Aún no hay solicitudes registradas." : "Preparando tus solicitudes…"}</p>}
          <p className="mt-4 flex items-center gap-2 text-[10px] leading-relaxed text-muted-foreground"><ShieldCheck size={13} className="shrink-0" />Los tres registros iniciales son ejemplos ficticios. Tus datos no salen de este navegador.</p>
        </section>
      </main>

      <footer className="border-t border-border bg-surface py-7"><div className="page-width"><div className="flex flex-wrap items-center justify-between gap-5"><div className="flex items-center gap-2 text-primary"><Sprout size={21} strokeWidth={1.5} /><span className="font-display text-lg">Raíz Hormonal</span><span className="ml-3 hidden text-[10px] text-muted-foreground sm:inline">Nutrición que acompaña tu vida.</span></div><div className="flex flex-wrap gap-3"><Button variant="ghost" size="sm" className="text-[11px] text-muted-foreground" onClick={exportBackup} disabled={!ready}><Download size={13} />Exportar copia JSON</Button><Button variant="ghost" size="sm" className="text-[11px] text-muted-foreground" onClick={() => fileInput.current?.click()} disabled={!ready}><Upload size={13} />Restaurar copia JSON</Button><input ref={fileInput} type="file" accept=".json,application/json" className="hidden" aria-label="Archivo de copia JSON" onChange={restoreBackup} /></div></div>{backupMessage && <div className="notice mt-4" role="alert"><AlertCircle size={16} className="shrink-0" />{backupMessage}</div>}<div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-[9px] text-muted-foreground"><span>© 2026 Raíz Hormonal · Nutrición Clínica & Fertilidad</span><span className="flex items-center gap-1">Cuidado cercano. Nutrición basada en evidencia.<ChevronRight size={10} /></span></div></div></footer>
    </>
  );
}
