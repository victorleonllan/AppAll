# Spec 215 — Redes y la ficha del evento miran su módulo

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` limpio fuera de `supabase/functions`, `expo export` web en verde y los greps de los criterios 2, 3 y 4 sin resultados. Sin probar en pantalla. No está en producción.
> Capa: FRONTEND. `src/components/redes/ComunRedes.tsx`, `src/screens/RedesScreen.tsx`, `src/screens/PublicarRedesScreen.tsx`, `src/screens/DetalleEventoScreen.tsx`, `src/components/AvisarWhatsApp.tsx`, `src/hooks/useTenantRedes.ts`.
> Depende de: spec 208, spec 212.
> Hermano en la web: `/…/redes`, `/…/redes/publicar` y `/cartelera/[id]` (W-374).

> **En una frase:** publicar en redes y avisar por WhatsApp se abren con su propio módulo, y donde falta, la
> app dice cuál es.

## Decisión

- `RedesScreen`, `PublicarRedesScreen`, `DetalleEventoScreen` y `ComunRedes` pasan de `tenant.esPro` a
  `tenant.tieneRedes`. Con eso `useTenantRedes` **quita** `esPro` (quedó de paso en el spec 208).
- `AvisoRedes` sin el módulo: la explicación de hoy, y la nota final pasa a «Publicar en redes es parte de
  Sonópolis Pro Redes sociales.». Las redes que nombra el texto son las del catálogo del módulo (Instagram,
  Facebook y Threads), y los íconos los mismos tres: X y TikTok no están en lo que el módulo promete. La
  prop `sinPro` conserva su nombre: es el 402 de la API.
- `AvisarWhatsApp` sin el módulo: «Avisar por WhatsApp a tu público es parte de Sonópolis Pro WhatsApp.» y,
  solo si la sesión es la cuenta del tenant, «Ver Pro WhatsApp», que abre `ModuloPro` en la tercera pestaña:
  `getParent()?.navigate(tab, { screen: 'ModuloPro', params: { modulo: 'whatsapp', tipo }, initial: false })`,
  con `tab` «Mi Local» para `venue` y «Mi Perfil» para `musician`. Es la cuenta si `role` es `local` o
  `musician` según el tipo y el tenant es el suyo (`tenant.id === user.id` en músico; `ownerId` del local en
  `useVenues()`). Sin eso, la pestaña no existe y el enlace no llevaría a nada.
- `AvisarWhatsApp` con el módulo suma, junto al botón, «Programar», con el mismo destino.
- Comentarios de estos archivos que digan «Pro» por el permiso se corrigen al módulo.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. `grep -rn "\.esPro" src/screens/RedesScreen.tsx src/screens/PublicarRedesScreen.tsx src/screens/DetalleEventoScreen.tsx src/components/redes src/hooks/useTenantRedes.ts`
   no devuelve nada.
3. `grep -rnE "parte de Sonópolis Pro\." src` no devuelve nada.
4. Ningún hex nuevo y sin `Alert.alert` nuevo.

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

## Bugs encontrados al aplicar (2026-12-24)

- **El owner del evento que no es la cuenta del tenant no puede leer el módulo.** La RLS de
  `pro_modulos_activos` (W-368) solo deja leer a la cuenta del tenant y al admin. A esa sesión,
  `AvisarWhatsApp` le muestra «es parte de Sonópolis Pro WhatsApp» aunque el tenant tenga el módulo
  (el Pro anterior sí se ve). La web lo resuelve leyendo con service role (W-374); la app no puede
  sin una lectura nueva en la base o en la API. No se cambió: queda fuera de la capa FRONTEND.

