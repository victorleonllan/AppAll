# Spec 217 — Reabrir el pago y pedir ayuda (lógica)

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores fuera de `supabase/functions`; 5 pruebas con `npx tsx` (misma URL que la web, destino, `https://` y almacenamiento simulado en web y nativo, también cuando lanza). Sin probar en navegador ni en dispositivo. No está en producción.
> Capa: LÓGICA. `src/lib/pagoPendiente.ts` (nuevo), `src/lib/checkoutGuardado.ts` (nuevo), `src/constants/soporte.ts` (nuevo).
> Depende de: spec 151.
> Hermano en la web: `libs/pagoPendiente.js` (W-357, W-358, W-359).

> **En una frase:** la app guarda el enlace del pago que acaba de crear y arma el mensaje de ayuda por
> WhatsApp con el evento y el código de la compra.

## Motivo

Si la pasarela no se abre, o la persona cierra el navegador sin querer, la app muestra «Pago pendiente» y no
ofrece ninguna salida. La web lo resolvió en W-357 a W-359. Los números 208 a 216 están en la rama
`feat/modulos-pro`: por eso esta rama empieza en 217.

## Decisión

- `src/constants/soporte.ts`: `SOPORTE_WHATSAPP_NUMERO = '12044000407'` y `MENSAJE_SOPORTE_COMPRA`, copias de
  `SOPORTE_WHATSAPP_NUMERO` y `SOPORTE_WHATSAPP_MENSAJES.compra` de `sonopolisWeb/libs/constants.js`.
- `src/lib/pagoPendiente.ts` (puro): `urlAyudaCompra({ artista, ticketId })`, port exacto; `claveCheckout(ticketId)`
  = `sonopolis:checkout:<id>`; `esCheckoutValido(url)` (texto que empieza con `https://`);
  `destinoReabrirPago({ checkoutUrl, eventoId })` → `{ tipo: 'checkout'; url } | { tipo: 'evento'; eventoId } | null`.
- `src/lib/checkoutGuardado.ts`: `guardarCheckout(ticketId, url)` y `leerCheckout(ticketId)`, asíncronas. En
  el build web usa `sessionStorage`; en nativo, `AsyncStorage`. Nunca lanzan: sin almacenamiento no hay botón
  y queda el WhatsApp. `borrarCheckout(ticketId)`: en nativo no hay cierre de pestaña que lo limpie, así que
  la pantalla lo borra cuando el pago deja de estar pendiente.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores.
2. Con `npx tsx`, los casos de `sonopolisWeb/tests/pagoPendiente.test.mjs` sobre `urlAyudaCompra` y
   `destinoReabrirPago`, y la misma URL que la web con las mismas entradas. `esCheckoutValido` rechaza
   `http://`, `javascript:` y vacío.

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
