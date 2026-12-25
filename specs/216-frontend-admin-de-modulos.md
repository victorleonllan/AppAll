# Spec 216 — Administrar los módulos desde el admin de la app

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores fuera de `supabase/functions`; `expo export --platform web` termina bien; sin hex ni `Alert.alert` nuevos; `guardarPrecioModulo` solo manda `true` si el módulo ya estaba a la venta. Las pantallas no se abrieron en la app ni se probó una escritura desde ellas. No está en producción.
> Capa: FRONTEND. `src/screens/AdminModulosScreen.tsx` (nuevo), `src/components/modulos/ModulosDelTenant.tsx` (nuevo), `src/screens/AdminScreen.tsx`, `src/navigation/pantallasAdmin.tsx`, `src/screens/AdminTenantScreen.tsx`.
> Depende de: spec 208, spec 211.
> Hermano en la web: `/admin/modulos` y `ModulosDelTenant` (W-376).

> **En una frase:** el admin ve y cambia precio, venta y cupos de cada módulo, y en la ficha de cada local o
> banda qué módulos tiene.

Estas pantallas solo las ve el admin de Sonópolis: aquí sí van precios (como ya hace `BotonesPro`).

## Decisión

### Entrada

`AdminScreen`: destino `AdminModulos`, título «Módulos Pro», bajada «Precio, venta y cupos de cada módulo.»,
después de «CRM». `pantallasAdmin`: ruta `AdminModulos: undefined`, título «Módulos Pro».

### `AdminModulosScreen`

Con `useAdminModulos`; tirar hacia abajo recarga. Cada bloque con error lo dice en su lugar.

- **Módulos:** por cada uno, nombre y cuántos lo tienen activo («{n} con el módulo activo ({m} por el Pro
  anterior)»). Por país: moneda, precio (`TextInput` numérico), y venta.
  - Guardar con `confirmar`: «¿Guardar {módulo} en {país}? {monto} al mes, a la venta / fuera de venta.».
  - **Venta:** si está a la venta, un `Switch` permite **quitarla**. Si no lo está, el `Switch` va deshabilitado
    y dice «Se pone a la venta desde la web: la app no sabe si el módulo está encendido en el servidor.».
    Vender un módulo apagado cobraría algo que no funciona.
  - País con cobro apagado: «El cobro en {país} está apagado: no se vende aunque esté a la venta.».
- **Cupos:** los de `CUPOS`, con sus campos; vacío = «Sin tope». Guardar con `confirmar`: «¿Cambiar «{título}»?
  Queda {resumen}. Vale para toda la plataforma al instante.».
- **Uso de correo:** gratis y mailing, hoy y este mes, con «Los días y los meses se cuentan en UTC, igual que
  los cupos.». Debajo: «Los mensajes de WhatsApp de toda la plataforma se ven en la web.».

### `ModulosDelTenant` (en `AdminTenantScreen`, antes de «Suscripción a Pro con Mercado Pago»)

- **«Módulos Pro»:** por módulo, `estadoDelModulo`, su suscripción (estado, monto y código, o «Sin
  suscripción.») y su uso cuando se sabe: correo desde `t.correo?.cupo`, WhatsApp desde el cupo de `avisos`.
  Botones «+1 mes», «+3 meses» y, si está vigente, «Quitar», con los `confirmar` de la web (incluidos los
  avisos de que la suscripción sigue cobrando y de que lo abre el Pro anterior).
- **«Últimos correos»** y **«Avisos de WhatsApp programados»**, solo lectura. Al final: «Los avisos enviados a
  mano y las publicaciones de redes se ven en la web.».
- El admin no envía ni publica en nombre de nadie.

### El resto de `AdminTenantScreen`

`BotonesPro` lleva encima «Pro anterior (abre los tres módulos)». El párrafo que dice qué ve el tenant «con
Pro» y «sin Pro» pasa a decirlo por módulo, con las frases de `/admin/crm/[tipo]/[id]/page.js`. La sección
«Correo» muestra la cola si la hay, sin botones. Tirar hacia abajo recarga también los módulos.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. Quien no es admin no llega a `AdminModulos`: la misma guarda de las otras pantallas de admin, y la base
   rechaza la escritura.
3. No hay ningún camino en la app para **poner** un módulo a la venta: `guardarPrecioModulo` con `true` solo
   se llama si ya lo estaba.
4. Ningún hex nuevo y sin `Alert.alert`.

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

- Antes de guardar un precio «a la venta», la pantalla relee `pro_modulos_precios`: si en la web ya lo sacaron
  de la venta, no guarda nada. Sin esa lectura, una pantalla vieja podía volver a ponerlo (criterio 3).
- El precio se acepta solo entero: `formatearMonto` redondea y se confirmaría un monto distinto del guardado.
