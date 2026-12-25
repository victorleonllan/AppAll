# Spec 209 — Cupo de correo y envíos en varios días

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` limpio fuera de `supabase/functions` y 32 comprobaciones de `mensajeCupo`, `resumenCupo` y `planDeEnvio` contra el código de la web. El criterio 3 se revisó leyendo el código, sin ejecutar el hook. No está en producción.
> Capa: LÓGICA. `src/hooks/useCorreoCrm.ts`, `src/lib/correoCupo.ts` (nuevo).
> Depende de: spec 208.
> Hermano en la web: `libs/correoCupo.js` (W-371), `components/RedactarCorreo.js` y `components/modulos/CupoCorreo.js` (W-375).

> **En una frase:** la app sabe cuántos correos quedan, qué pasa si la lista no cabe y qué correo sigue
> saliendo.

## Decisión

### `src/hooks/useCorreoCrm.ts`

- `EstadoCorreo` suma `cupo?: CupoCorreo | null` y `cola?: ColaCorreo | null`:
  `CupoCorreo = { plan: 'gratis' | 'mailing'; diario: number | null; mensual: number | null; usadosHoy: number; usadosMes: number; disponibles: number; renuevaAt: string | null }`,
  `ColaCorreo = { id: string; asunto: string; enviados: number; pendientes: number }`.
  Opcionales a propósito: la web en producción todavía no los manda, y sin ellos todo queda como hoy.
- `enviar` devuelve además `enCola?: number`. Después de mandar, **y también tras cualquier error**, se
  vuelve a pedir el `GET`: cambian el cupo y la cola. Si esa relectura falla se queda lo que había.
- La espera local de 24 h (`proximoEnvio`) solo se pone si `cupo?.plan !== 'mailing'`.
- Nuevos `cancelarCola(): Promise<{ ok: boolean; mensaje: string }>` y `cancelandoCola`. Llama al RPC
  `correo_cancelar_cola(p_correo_id)`: `true` → «Listo. Lo que faltaba ya no se manda.»; `false` → «Ese
  correo ya no se puede cancelar»; error → su mensaje. Siempre relee el estado.
- El comentario que dice que la ruta responde 402 sin Pro está viejo desde W-276: se corrige.

### `src/lib/correoCupo.ts` (puro; los tipos llegan con `import type`)

- `mensajeCupo({ motivo, plan, destinatarios, disponibles, mensual, usadosMes })`: port exacto de la web.
- `resumenCupo(cupo)` → `{ texto, porcentaje, poco } | null` (`null` sin tope): port de `Cupo` de
  `CupoCorreo.js`, con sus tres textos, el caso en que lo que frena es el total del día y el umbral de 20 %.
- `planDeEnvio({ cupo, cola, destinatarios })` → `{ mailing, bloqueo: string | null, partido: string | null }`:
  port de `noCabe`, `bloqueoCupo`, `partido`, `diasExtra` y `textoPartido` de `RedactarCorreo.js`. `bloqueo`
  es el texto de `mensajeCupo`. Sin `cupo`, todo en falso. Con `cola`, `bloqueo` y `partido` son `null` (el
  botón lo bloquea la cola). Si `cupo.diario` es `null` no se divide por él: el texto es «Hoy salen N y el
  resto en los próximos días».

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores.
2. Con `npx tsx`, los casos de `sonopolisWeb/tests/correoCupo.test.mjs` que tocan `mensajeCupo`, y además:
   gratis que cabe y que no cabe, freno por el día, mailing que cabe, que se parte en 1 y en 3 días,
   mailing en 0, con cola y sin `cupo`. Los resultados se comparan con los de la web, corriendo las dos
   funciones con las mismas entradas.
3. Con una respuesta de la web de producción (sin `cupo` ni `cola`) el hook se comporta como antes.

## Prohibido en este spec (Victor, 22-dic-2026: «no quiero que hagas deploy en producción»)

- No se toca nada en `supabase/` (migraciones, funciones ni tests).
- Nada de `supabase db push`, `supabase migration up --linked`, `supabase db query --linked`,
  `supabase/tests/correr.sh` (corre contra producción), `supabase functions deploy`,
  `supabase secrets set`, `vercel` ni `npm run deploy:web`, `eas`, `git push` ni `gh pr merge`.
- Nada de `supabase db reset` ni `supabase stop`. Si hace falta base, la **local**:
  `postgresql://postgres:postgres@127.0.0.1:54322/postgres`.
- No se manda ningún correo ni WhatsApp real.
- Los scripts de prueba van en `mktemp -d`, nunca en el repo.
- Al cerrar, la línea de estado queda así, sin las palabras «pendiente» ni «sin aplicar»:
  `> Estado: **aplicado en el repo** (AAAA-MM-DD) — <qué verificaste>. No está en producción.`
