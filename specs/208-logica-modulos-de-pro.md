# Spec 208 — Los tres módulos de Sonópolis Pro: catálogo, permiso y lectura

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores fuera de `supabase/functions`; 34 comprobaciones con `tsx` de la regla y de los textos contra la web. Sin probar contra una base ni en dispositivo. No está en producción.
> Capa: LÓGICA. `src/lib/modulosPro.ts` (nuevo), `src/lib/modulosProDatos.ts` (nuevo), `src/hooks/useModulosPro.ts` (nuevo), `src/hooks/useTenantCrm.ts`, `src/hooks/useTenantRedes.ts`, `src/hooks/useAvisoWhatsApp.ts`.
> Depende de: spec 148, spec 168.
> Hermano en la web: `libs/modulosPro.js`, `libs/data/modulosPro.js` (W-370).

> **En una frase:** la app deja de preguntar «¿tiene Pro?» y pregunta «¿tiene este módulo?»,
> con la misma regla que la web.

## Motivo

La web parte Sonópolis Pro en tres módulos (W-368 a W-376): Mailing, WhatsApp y Redes sociales. La app
solo conoce el Pro único (`sonopolis_pro_hasta`): quien contrate un módulo en la web se vería sin acceso
en la app. Victor (24-dic-2026): «que quede empatado incluso con lo que está en localhost sin aplicar en
producción (especialmente eso)».

## Decisión

### `src/lib/modulosPro.ts` (puro; solo importa de `./pro`)

- `type ClaveModulo = 'mailing' | 'whatsapp' | 'redes'`, `type ModulosActivos = Partial<Record<ClaveModulo, string>>`.
- `MODULOS_PRO`: `{ clave, nombre, corto, icono, resumen, funciones }` en este orden, textos **idénticos**
  a `sonopolisWeb/libs/modulosPro.js`. `icono` es un nombre de Ionicons: `mail-outline`, `logo-whatsapp`,
  `megaphone-outline`.
- `moduloPorClave(clave)`, `hastaDelModulo(tenant, clave)`, `tieneModulo(tenant, clave)`: port exacto. El
  Pro anterior vigente abre los tres. `tenant` es
  `{ sonopolisProHasta?: string | null; modulosPro?: ModulosActivos } | null | undefined`.
- `cubiertoPorPro(tenant, clave)`: `esPro(tenant)` y la fecha mayor es la del Pro anterior.
- `interface MiModulo { hasta, suscripcionId, estado, monto, moneda, ultimoPagoAt, proximoCobroAt, canceladaAt }`
  (todo puede ser `null`) y `type MisModulos = Partial<Record<ClaveModulo, MiModulo>>`.
- `cobroVivo(m)`: `m` si su estado es `activa` o `pausada`; si no, `null`.
- `fechaFinSiCancelaModulo(m, ahora)`: activa con `proximoCobroAt` → esa fecha; si no, `hasta` menos
  `GRACIA_MS` (de `./pro`); `null` si ya pasó.

### `src/lib/modulosProDatos.ts` (la red)

- `getModulosActivos(tipo, id)` → `ModulosActivos` desde `pro_modulos_activos` (`modulo, hasta`).
- `getMisModulos(tipo, id)` → RPC `pro_mis_modulos(p_tenant_type, p_tenant_id)`, en camelCase por clave.
- `cancelarModulo(tipo, id, modulo)` → Edge Function `cancelar-suscripcion-pro` con
  `{ tenant_type, tenant_id, modulo }`; errores con `errorLegible` (`./adminPro`). Devuelve `{ hasta }`
  (viene en `data.pro_hasta`).
- **La app tiene que funcionar antes de que la migración W-368 esté en la base.** Con código `42P01`,
  `42883`, `PGRST205` o `PGRST202`, las **lecturas** devuelven vacío y lo registran con `console.error`;
  cualquier otro error se lanza. Exportar `faltaMigracion(error): boolean` (la reusa el spec 211, que suma
  `42703` y `PGRST204` por su lado).
- **No hay función para contratar.** Pro no se vende en la app (specs 154 y 169).

### `src/hooks/useModulosPro.ts`

`useModulosPro(tipo, id: string | null)` → `{ activos, mios, cargando, error, recargar }`. Mismo patrón que
`useMiSuscripcionPro` (respuesta tardía descartada, `id` nulo no consulta). `activos` y `mios` se leen por
separado: si falla `mios`, `activos` igual llega.

### Dónde se usa el permiso

- `useTenantCrm.ts`: `TenantCrm` suma `modulosPro: ModulosActivos`. `useTenantPropio` y
  `useTenantDelEvento` lo leen junto con el tenant; `cargando` lo incluye, para que una pantalla no se vea
  cerrada un instante. Si esa lectura falla, `{}` y `console.error`: nunca tumba la pantalla. Se
  **exporta** `resolverTenantDelEvento` (la usa el spec 210).
- `useTenantRedes.ts`: suma `tieneRedes: boolean` = `tieneModulo(tenant, 'redes')`. `esPro` queda con **el
  mismo valor** hasta que el spec 215 mueva las pantallas y lo quite.
- `useAvisoWhatsApp.ts`: `tienePro` = `activo && tieneModulo(tenant, 'whatsapp')`.

**Límite conocido:** la RLS de `pro_modulos_activos` solo deja leer a la cuenta del tenant y al admin. El
owner de un evento que no es esa cuenta ve el aviso de WhatsApp cerrado aunque el tenant tenga el módulo.
No cambia nada útil: la difusión lee los teléfonos con su sesión y le llegaría una lista vacía. La web lo
lee con `service_role`, que la app no tiene.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores.
2. Con `npx tsx` sobre `src/lib/modulosPro.ts`: sin nada, módulo vigente, vencido, otro módulo, Pro anterior
   vigente (abre los tres) y vencido; `hastaDelModulo` con las dos fechas; `fechaFinSiCancelaModulo` activa,
   pausada y ya vencida.
3. Los textos del catálogo son iguales a los de la web (comparados con un script, no a ojo).
4. `grep -n "esPro(" src/hooks/useAvisoWhatsApp.ts src/hooks/useTenantRedes.ts` no devuelve nada.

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

- El criterio 4 choca con la decisión sobre `useTenantRedes.ts`: ese `esPro` debe conservar **el mismo
  valor** hasta el spec 215, y para eso el archivo tiene que seguir llamando a `esPro()`. Se mantuvo la
  decisión. Hoy el `grep` sale vacío en `useAvisoWhatsApp.ts`; en `useTenantRedes.ts` devuelve las dos
  líneas del campo `esPro` y quedará vacío cuando el spec 215 lo quite.
