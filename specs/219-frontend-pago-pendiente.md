# Spec 219 — «Pago pendiente» con salida: reabrir y pedir ayuda

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores fuera de `supabase/functions`, export web sin errores, `#25D366` como único hex agregado y ningún `Alert` nuevo. Sin probar en navegador ni en dispositivo. No está en producción.
> Capa: FRONTEND. `src/screens/ConfirmacionCompraScreen.tsx`, `src/screens/DetalleEventoScreen.tsx`.
> Depende de: spec 217.
> Hermano en la web: `app/(marketing)/compra/confirmacion/Confirmacion.js` (W-357, W-358, W-359).

> **En una frase:** si el pago no se abrió, la pantalla deja reabrirlo, volver al evento o escribir a
> Sonópolis.

## Decisión

### `DetalleEventoScreen`

En `handleComprarLogueado`, después de crear el pago y **antes** de abrir la pasarela:
`await guardarCheckout(pago.ticketId, pago.checkoutUrl)` en nativo. En web no se espera: un `await` antes de
`window.open` puede hacer que el navegador lo bloquee; `sessionStorage` es síncrono y se escribe igual. Nada
más cambia en la compra.

### `ConfirmacionCompraScreen`

Los botones que no son de `success`, en este orden y con los textos de la web:

1. Solo en `pending`, según `destinoReabrirPago`:
   - `checkout`: «¿No se abrió {pasarela}?» y el botón «Reabrir {pasarela}». En nativo,
     `WebBrowser.openAuthSessionAsync(url, 'appall://compra')`; al volver, por la razón que sea, se consulta el
     ticket. En web, `window.open(url, '_blank')` y, si lo bloquea, `window.location.assign(url)`.
   - `evento`: «Volver a intentar la compra» → `DetalleEvento`. **No compra solo**: podría cobrar otra cosa
     (W-359).
2. `pending`, `timeout` y `failure`: «¿Problemas con el pago? Escríbenos», verde de WhatsApp, abre
   `urlAyudaCompra` con `Linking.openURL`. Si falla, el número en un `Text`.
3. `pending` y `timeout`: «Consultar ahora» («Consultando…»). En `pending`, consultar a mano sin respuesta **no**
   pasa la pantalla a `timeout`: el polling sigue y el botón de reabrir no puede desaparecer por tocarlo.
4. «Volver a cartelera», como enlace de texto si hay algún botón arriba.

- La pasarela se lee de `tickets.pasarela` junto con `status` (la columna que usa la web; su nombre se
  confirma en `sonopolisWeb/libs/data/tickets.js`). Sin dato, «Mercado Pago», como la web. El texto de
  `timeout` usa ese nombre en vez de decir siempre Mercado Pago.
- Reabrir **no** aparece en `timeout`: la reserva ya caducó (spec 088).
- Cuando el estado deja de ser `pending` por respuesta del ticket, `borrarCheckout`.
- El verde de WhatsApp (`#25D366`) es el único hex nuevo permitido: es la marca de WhatsApp, igual en los dos
  temas. Va en una constante con ese comentario.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. El único hex agregado es `#25D366`. Sin `Alert.alert` nuevo.
3. `success` se ve y se comporta igual que antes (talón, redirect y botones).
4. En `PENDIENTES.md`, V-candidatas en dispositivo: cerrar el navegador sin pagar, reabrir y pagar; ayuda por
   WhatsApp en iPhone y Android; compra con Flow.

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
