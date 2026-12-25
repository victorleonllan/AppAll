# Spec 213 — Programar el aviso de WhatsApp desde la app

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` limpio fuera de `supabase/functions`, `expo export` web en verde y criterios 2 y 3 revisados en el código; sin probar en pantalla. No está en producción.
> Capa: FRONTEND. `src/components/modulos/ProgramarWhatsApp.tsx` (nuevo), `src/screens/ModuloProScreen.tsx`.
> Depende de: spec 210, spec 212.
> Hermano en la web: `components/modulos/ProgramarWhatsApp.js` (W-375).

> **En una frase:** con Pro WhatsApp activo, la pantalla del módulo trae el formulario para dejar programado
> el aviso de cada evento y la lista de los que hay.

## Decisión

`ModuloProScreen`, con `whatsapp` activo, monta `<ProgramarWhatsApp tenant={tenant} />`, que usa
`useProgramarWhatsApp` (spec 210). Mismos textos que la web.

### «Programar un aviso»

- **Evento:** lista de una sola elección con «{artista} — {cuándo}»; con más de 5, las primeras 5 y «Ver
  todos». Vacío: «No tienes eventos próximos sin aviso». Elegido por defecto el primero.
- **A quién:** `SEGMENTOS_BROADCAST` con su número; en 0, deshabilitado. Sin conteos: «—» y «No pudimos contar
  tus contactos. Vuelve a intentarlo.».
- **Cuándo:** `opcionesDeFecha` con su fecha, y «Elegir fecha y hora» con `CampoFecha` y `CampoHora`. Debajo,
  «Las horas son las del evento (hora de {ciudad}).». Si `validarProgramacion` rechaza, su mensaje en
  `c.danger`. Al cambiar de evento se borra la fecha escrita.
- **Así va a llegar:** `mensajeDelAviso` en un recuadro y «El texto no se edita: es una plantilla aprobada por
  Meta.».
- **Cupo** (solo con tope): «Este aviso usa {n} de los {m} mensajes que te quedan este mes»; si no alcanza,
  en `c.danger`, «Tu aviso llega a {n} personas y te quedan {m} mensajes este mes» y no deja. Con los
  singulares de la web.
- **«Programar aviso»** → `confirmar`: «El aviso de {artista} le llega a {n} personas el {cuándo}. Una vez que
  sale no se puede deshacer.» → resultado en una línea: éxito `c.success` («Aviso programado»), `no_conectado`
  en gris con el mensaje del servidor, error en `c.danger`. Lo que se confirma queda fijo: es lo que se manda.
- **`disponible === false`** (la web no tiene la ruta): en vez del formulario, «Programar avisos todavía no
  está disponible.».
- La app no sabe si Kapso está encendido (en la web es una variable del servidor): el botón se ofrece y, con
  Kapso apagado, el 503 se muestra en gris. No se manda ni se guarda nada en ese caso.

### «Tus avisos»

Grupos «Programados», «Enviados» y «Fallidos», con el orden y el detalle de `detalleDe`. «Cancelar» solo en
`programado`, **con** `confirmar` («¿Cancelar este aviso?»): en el teléfono es más fácil tocarlo sin querer.
Vacío: «Todavía no tienes avisos.».

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. Ningún hex nuevo, sin `Alert.alert`, y cada opción con `accessibilityRole="radio"` y su estado.
3. `grep -n "useProgramarWhatsApp" src/components/modulos/ProgramarWhatsApp.tsx` devuelve su uso, y
   `ModuloProScreen` solo monta el componente con el módulo activo.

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
