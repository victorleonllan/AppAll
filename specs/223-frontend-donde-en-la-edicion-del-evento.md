# Spec 223 — «Dónde»: el pin del local desde la edición del evento

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` limpio fuera de `supabase/functions`, export web bien, y en pantalla contra la base local: dueño, músico dueño, editor, admin y cambio de local. El mapa y mover el pin solo se ven en el teléfono, sin probar. No está en producción.
> Capa: FRONTEND. `src/screens/EditarEventoScreen.tsx`, `src/components/BandasYLocal.tsx`.
> Depende de: spec 200, spec 222.
> Hermano en la web: `app/(private)/eventos/[id]/editar/page.js` (W-340, W-352), sección «Dónde».
> Retoma lo que el spec 200 dejó fuera de alcance.

> **En una frase:** quien es dueño del local ve su dirección y mueve el pin desde la edición del evento.

## Por qué

Un músico que registró un local es su dueño hasta que el local lo reclama, pero no tiene «Editar local» en la
app: hoy no puede ubicarlo, aunque el aviso del spec 221 lo mande ahí. La web lo resuelve con la sección
«Dónde», que la app nunca tuvo.

## Decisión

Tarjeta «Dónde» entre «Bandas y local» y el formulario, solo si el evento tiene local:

- Nombre del local, dirección y comuna (o «Sin dirección escrita»).
- `UbicacionLocal` en `modo="editar"`, con `puedeMover` = `puedeEditarComoDueno` (dueño del local o admin).
  Guarda solo, con `guardarUbicacionLocal`. Quien no puede ve el aviso de solo lectura.
- Nota: «La dirección escrita se cambia en el perfil del local, no aquí.»

El aviso de `BandasYLocal` para un local propio sin ubicación vuelve al texto de la web: «márcala en «Dónde»».

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y export web bien.
2. El dueño del local ve cómo mover el pin; otro editor ve «La ubicación la confirma el local».
3. Al cambiar el local en el bloque de arriba, la tarjeta muestra el local nuevo.
4. Sin hex ni `Alert.alert` nuevos.

## Prohibido en este spec (Victor, 22-dic-2026: «no quiero que hagas deploy en producción»)

Nada en `supabase/`, ni `db push`, `functions deploy`, `vercel`, `eas` ni `gh pr merge`. Si hace falta base,
la **local**. Ningún correo ni WhatsApp real.
