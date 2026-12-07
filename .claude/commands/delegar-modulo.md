Actúa como Arquitecto Senior. Vamos a construir el módulo: $ARGUMENTS.

Sigue este flujo de trabajo estrictamente:
1. **Planificación:** Divide el módulo en 3 tareas independientes (Contrato de datos WMS con Zod, Borrador de tabla histórica en `supabase/drafts/`, e Interfaz UI con KPIs vivos).
2. **Delegación (Subagentes):** Usa la herramienta `Task` para lanzar en paralelo a `junior-wms`, `junior-ui` y `junior-db` con especificaciones exactas de los tipos compartidos. Cada subagente trabajará en su propio contexto limpio y se cerrará al terminar.
3. **Code Review e Integración:** Cuando los subagentes terminen, lee todos los archivos que crearon. Verifica que:
   - Los tipos entre el endpoint WMS y la UI coincidan al 100%.
   - Se respeten los colores vivos y el soporte Light/Dark.
   - No haya errores de TypeScript (`npx tsc --noEmit`).
4. **Pase a Producción (Solo tú):**
   - Mueve los borradores SQL aprobados de `supabase/drafts/` a `supabase/migrations/`.
   - Pídeme confirmación explícita para ejecutar la actualización en Supabase, hacer commit en GitHub y desplegar en Vercel.
