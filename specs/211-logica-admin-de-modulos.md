# Spec 211 — Administrar los módulos de Pro (lógica)

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores fuera de `supabase/functions`; 18 comprobaciones con `tsx` de `estadoDelModulo` y `leerCupo`; `admin_dar_modulo`, `admin_modulo_precio` y `admin_cupo` probadas en la base local como admin y como no admin, en transacción revertida. Las lecturas y los hooks no se ejecutaron desde la app. No está en producción.
> Capa: LÓGICA. `src/lib/adminModulos.ts` (nuevo), `src/hooks/useAdminModulos.ts` (nuevo), `src/hooks/useModulosDelTenant.ts` (nuevo), `src/hooks/useTenantAdmin.ts`.
> Depende de: spec 208.
> Hermano en la web: `libs/data/adminModulos.js` y la parte de admin de `libs/data/modulosPro.js` (W-370, W-376).

> **En una frase:** el admin de la app lee y cambia precio, venta, cupos y módulos de cada tenant con las
> mismas funciones de la base que usa la web.

## Decisión

### `src/lib/adminModulos.ts`

- `type Bloque<T> = { datos: T } | { error: string }` y `bloque(nombre, leer)`: un bloque que no se puede
  leer no tumba la pantalla. Sin la migración (`faltaMigracion` del spec 208, más `42703` y `PGRST204`):
  «Falta aplicar la migración W-368».
- Lecturas con la sesión del admin, port de la web: `getPreciosDeModulos`, `getCuposDeModulos`,
  `getTenantsPorModulo`, `getUsoCorreoPlataforma`, `getModulosDelTenant`, `getSuscripcionesDeModulos`,
  `getUltimosCorreos`, y los países de `paises_cobro` (`pais, moneda, activo`; el nombre real de la columna
  se confirma en `sonopolisWeb/libs/data/paisesCobro.js`). Con la paginación de 1000 filas.
- Escrituras: `darModulo(tipo, id, modulo, dias)` (`admin_dar_modulo`), `guardarPrecioModulo(pais, modulo,
  precio, aLaVenta)` (`admin_modulo_precio`), `guardarCupo(clave, diario, mensual)` (`admin_cupo`). Lanzan
  siempre: el permiso lo decide Postgres.
- `CUPOS`: las cuatro claves con su título, explicación y campos, copiadas de `/admin/modulos`.
- Puro y probado con `tsx`: `estadoDelModulo({ hasta, proHasta })` → el texto y si está vigente («Sin
  módulo», «Activo hasta el …», «Abierto por el Pro anterior, …», «Venció el …»), y
  `leerCupo(texto)` → `null` (sin tope), entero ≥ 0 o `undefined` si no sirve. Van en un archivo sin imports
  de red si `tsx` no puede cargarlo; en ese caso se suma `src/lib/adminModulosPuro.ts` y se anota.

### Hooks

- `useAdminModulos()` → `{ cargando, precios, paises, tenants, cupos, usoCorreo, recargar }`, cada uno un
  `Bloque`.
- `useModulosDelTenant(tipo, id)` → `{ cargando, modulos, suscripciones, correos, avisos, recargar }`.
  `avisos` sale de la ruta `/api/whatsapp/programados?tenantType=&tenantId=` con `llamarApiWeb`, que trae
  también el cupo de WhatsApp; se llama directo aquí para no depender del spec 210, que corre en paralelo.
- `useTenantAdmin.ts`: la lista «Suscripción a Pro» deja solo las del Pro anterior: pide `modulo` y descarta
  las que lo traen. Si la columna no existe (`42703` o `PGRST204`), repite la lectura de hoy sin ella.

### Lo que la app no puede saber, y qué se hace

La web lee con `service_role` o con variables del servidor; la app solo tiene la sesión del admin:

| Dato de la web | En la app |
|---|---|
| Módulo encendido en el entorno y qué variable falta | No se sabe: el spec 216 no deja **poner** a la venta, solo quitar |
| Mensajes de WhatsApp de toda la plataforma | No se muestra |
| Avisos de WhatsApp enviados a mano y publicaciones de redes del tenant | No se muestran |

Cubrirlos pide una ruta nueva en la web: queda anotado en `specs/PENDIENTES.md`.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores.
2. Con `npx tsx`, `estadoDelModulo` (cinco casos, con Pro sin vencimiento) y `leerCupo` (vacío, 0, 100,
   negativo, decimal, texto).
3. Contra la base local, dentro de una transacción que se revierte y con `request.jwt.claims` de un admin y de
   un no admin: `admin_dar_modulo`, `admin_modulo_precio` y `admin_cupo` responden lo que el código espera.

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

## Notas al aplicar (2026-12-24)

- `tsx` no puede cargar nada que importe `supabase.ts` (arrastra `react-native`): `estadoDelModulo` y
  `leerCupo` quedaron en `src/lib/adminModulosPuro.ts`; `adminModulos.ts` las reexporta.
- `estadoDelModulo(...).vigente` habla solo del módulo (lo que se puede «Quitar»). El Pro anterior se
  pregunta con `esPro`.
- Antes de la primera lectura cada bloque de los dos hooks vale `{ error: 'Cargando…' }`: un `datos` vacío
  mostraría «0».
- Con un 404 de `/api/whatsapp/programados`, el bloque `avisos` dice que la web todavía no los tiene.
