# Spec 220 — El formulario de local nuevo, en su propio componente

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` limpio fuera de `supabase/functions`, export web sin errores, textos iguales con `git show`, sin hex ni `Alert.alert` nuevos. No está en producción.
> Capa: FRONTEND. `src/components/LocalNuevo.tsx` (nuevo), `src/screens/CrearEventoScreen.tsx`.
> Depende de: spec 218.
> Hermano en la web: `components/LocalNuevo.js` (W-367).

> **En una frase:** el subformulario «local nuevo» de crear evento pasa a un componente, para usarlo también
> al editar.

## Decisión

`LocalNuevo` es controlado: `{ value: LocalNuevoDatos; onChange; ubicacion: Punto | null; onUbicacion: (p: Punto | null, resuelta: boolean) => void; onCancelar }`.
Contiene lo que hoy está en `CrearEventoScreen` (nombre, tipo, dirección, país con `PaisPicker`, comuna,
teléfono, Instagram, correo, `UbicacionLocal modo="crear"` y «Cancelar, elegir de la lista»), con los mismos
textos, orden, estilos y comportamiento: cambiar dirección, comuna o país borra el pin, y se busca al salir
del campo. `resuelta` conserva el «Continuar sin ubicación» de donde no hay mapa.

`CrearEventoScreen` lo usa y **no cambia nada de lo que ve o hace la persona**: ni la validación, ni el orden
de escritura, ni el reintento sin duplicar local o dirección (`localCreado`, `direccionCreada`), ni la
invitación. No se cambia a `crearLocalConUbicacion` en este spec: el reintento de esta pantalla tiene su
propio estado.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. Los textos del subformulario son los mismos antes y después (comparados con `git show`).
3. Ningún hex nuevo y sin `Alert.alert` nuevo. Los `TextInput` no pierden el foco al escribir.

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
