# Spec 218 — Cambiar el local y las bandas al editar (lógica)

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores; 9/9 casos con `tsx` (reglas, `puedeQuitarBanda` y `crearLocalConUbicacion` con funciones simuladas). La parte pura de `localNuevo` quedó en `src/lib/localNuevoDatos.ts` porque `tsx` no carga los imports de red. No está en producción.
> Capa: LÓGICA. `src/lib/localDelEvento.ts` (nuevo), `src/lib/localNuevo.ts` (nuevo), `src/lib/adminEdicion.ts`, `src/lib/bandas.ts`.
> Depende de: spec 191, spec 197.
> Hermano en la web: `libs/localDelEvento.js`, `libs/lineup.js`, `libs/data/events.js` (W-360, W-366). La base es W-365, ya en producción.

> **En una frase:** las reglas de quién cambia el local y qué banda se puede quitar, y la función que lo
> guarda.

## Decisión

- `src/lib/localDelEvento.ts` (puro): `estadoUbicacionLocal(venue, userId)` y
  `puedeCambiarLocal({ rol, admin })`, port exacto.
- `src/lib/bandas.ts`: `puedeQuitarBanda({ banda, userId, admin })`, port exacto de W-360.
- `src/lib/adminEdicion.ts`: `cambiarLocalEvento(eventId, venueId)` → RPC `cambiar_local_evento`
  (`p_event`, `p_venue`), que acepta al owner del evento y al admin de Sonópolis. `adminCambiarLocalEvento`
  se quita cuando su único uso pase a esta (spec 221); en este spec quedan las dos.
- `src/lib/localNuevo.ts`:
  - Puro: `interface LocalNuevoDatos { nombre; tipo: VenueType | ''; direccion; comuna; telefono; instagram; pais; correo }`,
    `localNuevoVacio(pais)`, `faltanDatosLocalNuevo(l)`.
  - `crearLocalConUbicacion({ datos, ubicacion, ownerId, createVenue, guardarUbicacionLocal })`: crea el
    local, su dirección con `crearDireccion` (con el pin) y vuelve a guardar el pin. Las dos funciones del
    contexto entran por parámetro, para no llamar hooks desde una función.
  - Si falla **después** de crear el local, lanza `ErrorLocalNuevo` con `venue`: quien llama lo deja elegido y
    no se crea dos veces.
  - Si `tsx` no puede cargar la parte pura por los imports de red, va en `src/lib/localNuevoDatos.ts` y se
    anota.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores.
2. Con `npx tsx`: los casos de `localDelEvento` y `puedeQuitarBanda` de los tests de la web, y
   `crearLocalConUbicacion` con funciones simuladas: todo bien, falla al crear, falla en la dirección (el error
   trae el `venue`).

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
