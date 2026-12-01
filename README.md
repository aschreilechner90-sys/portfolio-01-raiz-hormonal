# Raíz Hormonal — Solicitud de plan de nutrición clínica

Caso de estudio de portfolio técnico: una aplicación de página única para una consulta de nutrición clínica especializada en salud hormonal y fertilidad. La persona elige un programa, personaliza su acompañamiento, revisa un resumen económico congelado y confirma una solicitud con código correlativo. Todo se ejecuta en el navegador, sin backend.

> Proyecto de demostración. No envía correos, no cobra y no transmite datos fuera del navegador. Los tres registros iniciales (`NUT-0001` a `NUT-0003`) son ficticios.

## Caso de uso clínico

Una clínica de nutrición recibe solicitudes de pacientes que quieren empezar un acompañamiento. El flujo cubre:

1. **Selección de programa** entre cuatro tarifas del catálogo `v1.0`.
2. **Personalización**: estudio de analítica hormonal (+35 €) con un objetivo clínico obligatorio, y sesión extra de revisión de analítica (+45 €).
3. **Revisión** del resumen con la tarifa ya fijada, antes de comprometer nada.
4. **Confirmación** con un código `NUT-XXXX` y estado `Pendiente de valoración`.

### Catálogo `v1.0`

| Programa | Duración | Precio |
| --- | --- | --- |
| Consulta de Valoración Inicial | 60 min | 75 € |
| Programa Equilibrio Hormonal | 3 meses | 210 € |
| Programa Preconcepción y Fertilidad | 3 meses | 240 € |
| Sesión de Seguimiento Clínico | 45 min | 55 € |

## Arquitectura y stack

- **React 19** y **TypeScript** para la interfaz.
- **Tailwind CSS 4** y componentes de **shadcn/ui** (Radix) para el estilo.
- **TanStack Start / Router** sobre **Vite** como shell de la aplicación (generado por Lovable).
- **Zod** para validar formulario, registros y copias de seguridad.
- **localStorage** como única persistencia.
- **Vitest**, **Testing Library** y **jsdom** para las pruebas.

La lógica de negocio vive separada de la interfaz para poder probarla sin renderizar nada:

```text
src/
├── lib/
│   ├── requests.ts              # catálogo, esquemas Zod, precios, borrador/confirmación, copia JSON, semilla
│   ├── requests.test.ts         # pruebas unitarias de reglas de negocio
│   └── requests.audit.test.ts   # límites del descuento, códigos, validación estricta de copias, almacenamiento
├── routes/index.tsx             # experiencia de página única (estado de pantalla, efectos de localStorage)
├── components/price-summary.tsx # resumen económico (modo congelado en Revisión)
└── test/
    ├── request-flow.test.tsx    # pruebas de integración del flujo completo sobre la interfaz
    └── app-routing.test.tsx     # comprobación de enrutado
```

Decisiones de diseño:

- `localStorage` solo se toca en efectos y manejadores de eventos, por lo que la aplicación es segura con renderizado en servidor.
- Las escrituras y lecturas se validan contra un sobre versionado (`schemaVersion: 1`). Una copia parcialmente válida se rechaza entera.
- Si el almacenamiento falla (cuota, bloqueo, datos dañados) la aplicación avisa, conserva lo escrito en pantalla y no sobrescribe datos que no ha podido leer.

## Reglas de negocio

| Regla | Comportamiento | Dónde se aplica |
| --- | --- | --- |
| Descuento automático | 10 % cuando el subtotal es **estrictamente superior** a 200 €. A 200 € exactos no se aplica. | `calculatePricing` |
| Suplementos | Analítica hormonal +35 €; sesión extra +45 €. | `calculatePricing` |
| Tarifa congelada | El desglose se calcula al entrar en Revisión y se guarda tal cual al confirmar. | `createDraft`, `confirmDraft` |
| Objetivo clínico condicional | Obligatorio con analítica hormonal. Al desmarcarla se vacía en el estado y en el borrador guardado. | `updateForm`, `formSchema` |
| Código correlativo | Se asigna solo al confirmar, a partir de `NUT-0004`, sobre el código más alto existente. | `confirmDraft` |
| Idempotencia | Confirmar dos veces el mismo borrador (por ID de solicitud) no crea un segundo registro ni consume otro código. | `confirmDraft`, guarda de doble clic |
| Clave aislada | Solo se usa `raiz_hormonal_v1_requests`. | `STORAGE_KEY` |
| Datos de ejemplo | Si la clave no existe se precargan `NUT-0001` a `NUT-0003`. | `seedStore` |
| Copia JSON | Se valida el sobre completo, incluida la coherencia del desglose con el catálogo, las opciones elegidas y la regla del descuento, y la unicidad de IDs y códigos. | `backupSchema` |

## Estructura de estados

Estado de la pantalla:

```mermaid
stateDiagram-v2
    [*] --> Borrador
    Borrador --> Revision: Revisar solicitud (formulario válido)
    Revision --> Borrador: Volver
    Revision --> Confirmado: Confirmar solicitud
    Confirmado --> Borrador: Iniciar nueva solicitud
```

| Estado | Qué ocurre |
| --- | --- |
| Borrador | Se edita el formulario; cada cambio se guarda como borrador en `localStorage`. |
| Revisión | Se crea un borrador de revisión con ID temporal y tarifa congelada. No consume código. |
| Confirmado | Se asigna el código `NUT-XXXX`, se guarda el registro con estado `Pendiente de valoración` y se elimina el borrador. |

El estado persistido tiene esta forma:

```ts
type Store = {
  schemaVersion: 1;
  requests: RequestRecord[]; // id, code, catalogVersion, values, pricing, status, createdAt
  draft: FormValues | null;
};
```

## Instalación y ejecución

Requisitos: Node.js 20 o superior (o Bun, el repositorio incluye `bun.lock`).

```sh
git clone https://github.com/aschreilechner90-sys/portfolio-01-raiz-hormonal.git
cd portfolio-01-raiz-hormonal
npm install      # o: bun install
npm run dev      # servidor de desarrollo
```

Otros scripts:

```sh
npm run build    # compilación de producción
npm run lint     # ESLint
npm run format   # Prettier
```

## Pruebas

```sh
npm test         # ejecuta toda la suite una vez (vitest run)
npm run test:watch
```

Cobertura funcional de la suite:

- **Precios y descuento**: tarifas del catálogo, suplementos, límites en 200 € y 201 €, y conservación del desglose al confirmar.
- **Campo condicional**: purga del objetivo clínico en el estado, en el borrador de `localStorage`, en Revisión y en el registro confirmado.
- **Transición de estados**: Borrador → Revisión → Confirmado, códigos correlativos desde `NUT-0004`, volver sin consumir código e idempotencia ante doble clic.
- **Persistencia**: precarga de ejemplos, clave aislada, fallo de escritura y datos dañados sin pérdida del formulario.
- **Copia JSON**: exportación íntegra, restauración válida y rechazo de JSON corrupto, extensión incorrecta, estructura inválida y precios manipulados, sin modificar los datos actuales.

## Estado del proyecto

Ver [`roadmap.md`](./roadmap.md). Creado con [Lovable](https://lovable.dev); los cambios en este repositorio se sincronizan con el editor.
