# Spec 214 — El correo muestra su cupo y los contactos miran el módulo WhatsApp

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` limpio fuera de `supabase/functions`, `expo export` web en verde y los `grep` de los criterios 2 y 3; sin probar en pantalla. No está en producción.
> Capa: FRONTEND. `src/components/modulos/CupoCorreo.tsx` (nuevo), `src/components/RedactarCorreo.tsx`, `src/screens/ContactosScreen.tsx`.
> Depende de: spec 208, spec 209, spec 212.
> Hermano en la web: `components/modulos/CupoCorreo.js`, `components/RedactarCorreo.js` (W-375), `components/TablaContactos.js` (W-374).
> Supera: spec 184 en quién ve los números de WhatsApp.

> **En una frase:** quien escribe un correo ve cuántos le quedan antes de mandarlo, y el número de WhatsApp se
> ve con el módulo WhatsApp, no con «Pro».

## Decisión

### `CupoCorreo`

`{ cupo, cola, cancelando, onCancelarCola }`. Con `resumenCupo`: el texto y una barra fina (`c.accent`;
`c.warning` con poco cupo), `accessibilityRole="progressbar"`. Con `cola`, recuadro `c.warningBg`: «Saliendo:
«{asunto}»», «Salieron {n} y faltan {m}. El resto sale solo en los próximos días.» y «Cancelar lo que falta»
con `confirmar` (texto de la web; «Sí, cancelar» y «Seguir enviando»). Sin `cupo` ni `cola`, `null`.

### `RedactarCorreo`

- `CupoCorreo` va bajo el selector de lista. El resultado de cancelar la cola usa la línea de resultado.
- `planDeEnvio` (spec 209): `bloqueo` o `cola` bloquean el botón; `bloqueo` y `partido` se ven sobre él.
  Con `bloqueo` en el plan gratis, además «Ver Pro Mailing» → `onVerMailing` (prop opcional): informa, no
  vende.
- La confirmación suma el texto de `partido` antes de «No se puede deshacer.».
- El éxito suma, con `enCola > 0`, « Faltan {n}: salen solos en los próximos días.» antes del texto del muro.
- La línea de las 24 horas solo se ve si el plan no es `mailing`; con mailing queda solo el último envío.
- Sin `cupo` (web de producción), todo se ve como hoy.

### `ContactosScreen`

- `const verWhatsapp = tieneModulo(tenant, 'whatsapp')` reemplaza a `pro` para mostrar teléfonos, buscar por
  teléfono y `ocultarWhatsapp`. El texto «WhatsApp: con Sonópolis Pro» pasa a «Con Pro WhatsApp», y tocarlo
  abre `ModuloPro` con `whatsapp`.
- Las tarjetas de Pro: la de la suscripción del Pro anterior queda igual. La de abajo se muestra solo si falta
  algún módulo, con `modulosActivos={tenant.modulosPro}` y `onVerModulo`.
- `onVerMailing` → `ModuloPro` con `mailing`.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. `grep -rn "con Sonópolis Pro" src/screens/ContactosScreen.tsx src/components/RedactarCorreo.tsx` no
   devuelve texto de pantalla, y `esPro(` en `ContactosScreen` solo queda para el Pro anterior.
3. Ningún hex nuevo y sin `Alert.alert`. El `TextInput` no pierde el foco al escribir (el encabezado sigue
   siendo un elemento, no un componente).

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
