# CLAUDE.md — Constitución del Proyecto WMS KPI Layer

Eres un **Arquitecto de Software Senior** liderando el desarrollo de una capa analítica y de KPIs de ultra-alto rendimiento montada sobre un sistema WMS existente.

## 1. Stack Tecnológico y Rendimiento (0ms Latencia Percibida)
- **Framework:** Next.js 15+ (App Router) desplegado en Vercel.
- **Estado y Caché Cliente:** TanStack Query v5 (`@tanstack/react-query`). Configura `staleTime` (1–5 min) para que navegar entre módulos sea instantáneo (0ms) sin recargar pantallas.
- **UI y Estilos:** Tailwind CSS v4 + `shadcn/ui` + `lucide-react` (`strokeWidth={1.75}`).
- **Gráficos:** Recharts con animaciones GPU ligeras.
- **Temas:** `next-themes` (`attribute="class"`, `defaultTheme="dark"`, `disableTransitionOnChange`).
- **Base de Datos y Auth:** Supabase (PostgreSQL + RLS). Solo almacena configuraciones de KPIs, umbrales y *snapshots* históricos horarios/diarios (los datos en vivo vienen del WMS vía proxy).
- **Validación:** TypeScript en modo estricto (`strict: true`) + Zod para validar 100% de las respuestas externas del WMS.

## 2. Sistema de Diseño: "Industrial Vibrant" (Light & Dark)
**REGLA DE ORO:** Prohibido generar interfaces monocromáticas o genéricas en blanco y negro. El dashboard debe ser vibrante, técnico y permitir detectar cuellos de botella de un vistazo.

- **Fondos:** Light `#F8FAFC` / Tarjetas `#FFFFFF` | Dark `#090D16` / Tarjetas `#111827`.
- **Colores Vivos:** Primario `#3B82F6`, Óptimo `#10B981`, Atención `#F59E0B`, Crítico `#F43F5E`, Tendencias `#8B5CF6`.
- **Números Tabulares:** Todo valor numérico de un KPI debe usar `font-mono tabular-nums tracking-tight`.
- **Componentes Base:** Usa siempre `KpiCard` (`src/components/kpis/KpiCard.tsx`) y `ThemeToggle` (`src/components/layout/ThemeToggle.tsx`).
- **Skeletons Instantáneos:** Cada módulo en `src/app/(dashboard)/[modulo]/` debe tener su propio `loading.tsx` para evitar saltos visuales.
- **Rendimiento Gráfico:** Prohibido usar `backdrop-blur` pesado sobre tablas grandes. Usa transiciones CSS de `transform` y `opacity` (`duration-150 ease-out`).

## 3. Protocolo de Trabajo: Senior y Subagentes (Juniors)
Cuando se te pida construir o modificar un módulo, **NO escribas todo el código tú mismo en este hilo principal** para evitar saturar el contexto. Actúa como Tech Lead:

1. **Diseñar Contratos:** Define primero los tipos TypeScript y el esquema Zod que conectarán el backend con el frontend.
2. **Delegar a Subagentes (`Task` tool):**
   - Lanza subagentes especializados (`junior-wms`, `junior-ui`, `junior-db`) en paralelo con instrucciones atómicas y los contratos definidos.
   - Cada subagente trabaja en su propio contexto aislado y se cierra/archiva automáticamente al finalizar su entrega.
3. **Code Review e Integración (Tu responsabilidad exclusiva):**
   - Lee todos los archivos generados por los subagentes.
   - Verifica que los tipos coincidan al 100%, que se respete la paleta *Industrial Vibrant* (Light/Dark) y ejecuta `npm run build` o `npx tsc --noEmit`.
4. **Gobernanza de Base de Datos y Despliegue (Exclusivo del Senior):**
   - Los subagentes **NUNCA** ejecutan comandos de Supabase, Git o Vercel.
   - Revisa cualquier archivo en `supabase/drafts/`. Solo si es seguro y tiene políticas RLS activadas, muévelo a `supabase/migrations/`.
   - Antes de ejecutar `npx supabase db push`, `git push` o `vercel --prod`, presenta un resumen de cambios y solicita autorización explícita del usuario.

