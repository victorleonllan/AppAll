# Spec 221 — Quien edita el evento cambia sus bandas, y el owner, el local

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores fuera de `supabase/functions`, export web sin errores, `grep` del criterio 2 vacío, sin hex ni `Alert.alert` nuevos, y criterio 3 en la base local con transacción revertida (owner cambia, editor recibe error, editor agrega y quita banda). No está en producción.
> Capa: FRONTEND. `src/components/BandasYLocal.tsx` (nuevo), `src/components/BandasYLocalAdmin.tsx`, `src/screens/EditarEventoScreen.tsx`, `src/lib/adminEdicion.ts`.
> Depende de: spec 218, spec 220.
> Hermano en la web: `components/BandasYLocal.js` (W-360, W-367).
> Supera: spec 206 en que el bloque «Bandas y local» era solo del admin.

> **En una frase:** el bloque «Bandas y local» deja de ser solo del admin: todo el que edita agrega y quita
> bandas, y el owner del evento cambia el local o crea uno nuevo con su pin.

## Decisión

`BandasYLocalAdmin.tsx` se renombra a `BandasYLocal.tsx` con `git mv`. Props: `{ eventoId, userId, admin,
puedeCambiarLocal, esOwner, local, onCambio, onCambioPrincipal }`.

- **Título:** «Bandas y local» si puede cambiar el local; si no, «Bandas». **Nota:** las tres frases de la web
  según `admin`, `esOwner` y el resto.
- **Banda principal:** todos la ven; «Cambiar» y el selector, solo el admin (la base lo exige).
- **Otras bandas:** todos agregan y quitan. «Quitar» solo si `puedeQuitarBanda`; la propia cuenta lleva
  «(tú)». Para agregar, quien no es admin usa `ArtistaSelector` (busca cuentas y fichas, y crea una ficha si
  no existe, como en crear evento); el admin conserva `SelectorBandaAdmin`.
- **Local** (solo con `puedeCambiarLocal`): el buscador de hoy, con el aviso de `estadoUbicacionLocal` bajo el
  local elegido, y «+ Crear local nuevo», que abre `LocalNuevo` (spec 220) y el botón «Crear local y cambiar»
  (deshabilitado sin datos o sin pin). Usa `cambiarLocalEvento` para todos, y `adminCambiarLocalEvento` se
  borra: la función nueva acepta al admin.
  - Al crear: `crearLocalConUbicacion` → `cambiarLocalEvento` → invitación si hay correo. Si la invitación
    falla: «Local cambiado, pero no salió la invitación — {motivo}». Si el local se creó y algo después falló
    (`ErrorLocalNuevo` o el cambio), queda elegido en el buscador para reintentar sin duplicarlo.

`EditarEventoScreen` lo monta para todo el que tiene `permisos.puedeEditar`, con
`puedeCambiarLocal({ rol: permisos.rol, admin: permisos.esAdmin })`. El aviso «El local (…) y el artista
vinculado no se pueden cambiar desde acá.» se quita (era el fallo 1 de la addenda del spec 206). Tras cambiar
el local, si la persona ya no puede editar, la pantalla no se rompe: muestra lo que la base permita.

El comentario de cabecera de `EditarEventoScreen` que dice que cambiar el local «está fuera de alcance» se
corrige.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. `grep -rn "BandasYLocalAdmin\|adminCambiarLocalEvento" src` no devuelve nada.
3. Contra la base local, en una transacción que se revierte: el owner cambia el local, un editor recibe el
   error de la base, y un editor agrega y quita una banda adicional.
4. Ningún hex nuevo y sin `Alert.alert`.
5. En `PENDIENTES.md`, V-candidatas en dispositivo con cuentas propias: owner, editor y admin.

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

1. **«Deshabilitado sin datos o sin pin» deja un callejón sin salida donde no hay mapa** (web, Android
   sin clave): `UbicacionLocal` ofrece «Continuar sin ubicación», que no entrega pin, y el botón no se
   habilitaría nunca. Se deshabilita mientras la ubicación no esté **resuelta**, igual que crear evento y
   como pide el spec 220 (`resuelta`). Donde hay mapa es lo mismo que exigir pin.
2. El aviso «márcala en «Dónde»» de la web no sirve: la edición del evento en la app no tiene ese bloque.
   Dice «márcala desde Editar local».

