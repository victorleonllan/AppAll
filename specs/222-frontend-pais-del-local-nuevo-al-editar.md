# Spec 222 — Al cambiar el local, el formulario toma su país

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` limpio fuera de `supabase/functions`; criterio 2 comprobado en pantalla contra la base local. No está en producción.
> Capa: FRONTEND. `src/screens/EditarEventoScreen.tsx`.
> Depende de: spec 221.
> Hermano en la web: `app/(private)/eventos/[id]/editar/page.js` (W-355: la `key` de `FormEvento`).

> **En una frase:** al pasar un evento a un local de otro país, «Guardar cambios» ya no lo devuelve al país
> anterior.

## Causa

`cambiar_local_evento` (W-365) cambia también `events.pais`. `EditarEventoScreen` lee el país una sola vez,
al montarse, y lo manda en cada guardado. Reproducido en la base local: un evento pasado a un local de México
quedó otra vez en `CL`, con precio en CLP, al tocar «Guardar cambios». La web no falla porque su formulario se
vuelve a montar cuando cambia `venueId`.

## Decisión

Cuando cambia `evento.venueId`, el estado `pais` del formulario toma `evento.pais`. El resto de lo escrito se
conserva: no se vuelve a montar el formulario, que en la app perdería cambios sin guardar.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y export web bien.
2. En la base local: pasar un evento sin entradas a un local de México y tocar «Guardar cambios» deja
   `pais = 'MX'` y `moneda = 'MXN'`.
3. Elegir otro país a mano, sin cambiar el local, se sigue guardando.

## Prohibido en este spec (Victor, 22-dic-2026: «no quiero que hagas deploy en producción»)

Nada en `supabase/`, ni `db push`, `functions deploy`, `vercel`, `eas` ni `gh pr merge`. Si hace falta base,
la **local**. Ningún correo ni WhatsApp real.
