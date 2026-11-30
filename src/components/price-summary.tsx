import { LockKeyhole, Leaf } from "lucide-react";
import { euro, PROGRAMS_CATALOG, type FormValues, type Pricing } from "@/lib/requests";

export function PriceSummary({ values, pricing, frozen = false }: { values: FormValues; pricing: Pricing; frozen?: boolean }) {
  const program = PROGRAMS_CATALOG.find(item => item.id === values.program);
  return (
    <aside className="price-summary" aria-label="Resumen económico" aria-live="polite">
      <div className="flex items-center gap-2 text-primary"><Leaf size={17} /><h3 className="font-display text-lg">Tu plan, en detalle</h3></div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{frozen ? "Tarifa fijada al revisar tu solicitud." : "Un acompañamiento a tu medida."}</p>
      <div className="mt-5 border-t border-border pt-1">
        <div className="price-line"><span>{program?.name ?? "Programa por seleccionar"}</span><span>{euro(pricing.base)}</span></div>
        {values.hormonal && <div className="price-line"><span>Estudio de analítica hormonal</span><span>{euro(pricing.hormonal)}</span></div>}
        {values.extra && <div className="price-line"><span>Sesión extra de revisión</span><span>{euro(pricing.extra)}</span></div>}
        <div className="price-line border-t border-border pt-4"><span>Subtotal</span><span>{euro(pricing.subtotal)}</span></div>
        {pricing.discount > 0 && <div className="price-line text-primary"><span>Descuento de acompañamiento (10%)</span><span>−{euro(pricing.discount)}</span></div>}
      </div>
      <div className="price-total"><span>Total final</span><strong>{euro(pricing.total)}</strong></div>
      {pricing.discount > 0 ? <p className="mt-4 rounded bg-secondary p-3 text-[11px] leading-relaxed text-secondary-foreground">Tu plan supera los 200 €. Hemos aplicado un 10% de descuento.</p> : <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">10% de descuento automático en solicitudes superiores a 200 €.</p>}
      <div className="mt-5 flex items-center gap-2 border-t border-border pt-4 text-[10px] text-muted-foreground"><LockKeyhole size={13} />Sin pago en este momento</div>
    </aside>
  );
}