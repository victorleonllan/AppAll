# Spec 212 — Los tres módulos en el panel, con candado y su pantalla

> Estado: **aplicado en el repo** (2026-12-24) — `tsc --noEmit` sin errores, `expo export --platform web` termina bien, sin hex nuevos ni `Alert.alert`, y el grep de venta solo da comentarios. El criterio 4 se revisó leyendo el código, sin abrir la app. No está en producción.
> Capa: FRONTEND. `src/screens/ModuloProScreen.tsx` (nuevo), `src/components/modulos/FilaModulo.tsx` (nuevo), `src/components/modulos/BotonCancelarModulo.tsx` (nuevo), `src/components/TarjetaPro.tsx`, `src/screens/DashboardLocalScreen.tsx`, `src/screens/PerfilMusicoScreen.tsx`, `src/navigation/MiLocalStack.tsx`, `src/navigation/MusicoStack.tsx`.
> Depende de: spec 208.
> Hermano en la web: `components/SidebarNav.js`, `components/modulos/PaginaModulo.js` (W-373), `components/CardSonopolisPro.js` (W-374).
> Supera: spec 184 en lo que dice la tarjeta sin Pro, y spec 157 en el botón «Redes» del panel.

> **En una frase:** en el panel del local y de la banda se ven los tres módulos con candado amarillo, y al
> tocarlos se abre una pantalla que explica qué traen y, si están activos, lleva a la herramienta.

## Regla que manda

**Pro no se vende en la app** (specs 154 y 169, reglas de las tiendas). La pantalla de la web tiene precio y
«Suscribirme»; la de la app **no**: ni precio, ni botón, ni enlace para contratar, ni el nombre del medio
de pago, ni «contrátalo en la web». Cancelar sí se puede, como hoy.

## Decisión

### Ruta

`ModuloPro: { modulo: ClaveModulo; tipo: TipoTenant }` en `MiLocalStack` y `MusicoStack`, con
`moduloPorClave(modulo).corto` de título.

### `FilaModulo`

Fila de 44 px o más: ícono, `corto`, `resumen` y a la derecha «Activo» (fondo `c.successBg`, texto
`c.success`) o un candado (`lock-closed`). Fondo `c.warningBg` con borde `c.warning` cuando está cerrado:
es el amarillo que pidió Victor para los módulos. `accessibilityLabel` dice nombre y si está activo o
cerrado.

### `TarjetaPro`

- **Con el Pro anterior vigente:** igual que hoy, incluida la cancelación.
- **Sin él:** título «Sonópolis Pro», texto «Cada herramienta es un módulo aparte.» y las tres `FilaModulo`.
  Props nuevas y opcionales: `modulosActivos?: ModulosActivos` y `onVerModulo?: (clave) => void`. Sin
  `onVerModulo` las filas se ven y no se tocan: así `ContactosScreen` (spec 214) sigue compilando.

### Paneles

- `DashboardLocalScreen` y `PerfilMusicoScreen` leen `useModulosPro` y pasan esas dos props.
- El botón «📣 Redes» se quita: lo reemplaza el módulo 3. **Con el Pro anterior vigente** la tarjeta no
  muestra las filas, así que debajo de ella van igual las tres `FilaModulo` (todas «Activo»): nadie pierde el
  camino a Redes. «✉️ Correo» queda.
- Al volver a la pantalla (`useFocusEffect`) se recargan los módulos.
- Un perfil de muestra (`esMock`) no los muestra. Sin local, tampoco: no hay a quién asociarlos.

### `ModuloProScreen`

Lee `useTenantPropio(tipo)` y `useModulosPro`. Encabezado: insignia (`checkmark-circle` o `lock-closed`),
`nombre`, `resumen`.

- **Cargando / error / sin tenant:** los mismos patrones de `ContactosScreen`; sin tenant, «Primero crea tu
  local.» o «Primero crea tu perfil.».
- **Cerrado:** la lista de `funciones` con un `checkmark` cada una y, debajo, en `c.muted`: «Tu cuenta no
  tiene este módulo activo.» Si hay un cobro vivo (`cobroVivo`) sin acceso, en su lugar: «No se pudo cobrar
  la renovación.» y `BotonCancelarModulo` (el caso de W-373: sin esto no hay salida).
- **Activo:** el texto de `TextoActivo` de la web **sin monto ni medio de pago**: «Se renueva el {fecha}.»;
  «Incluido en tu Sonópolis Pro.» con `cubiertoPorPro`; «Activo hasta el {fecha}.», y con un cobro pausado
  además «No se pudo cobrar la renovación.». Con Pro sin vencimiento, «Incluido en tu Sonópolis Pro.».
  Luego el acceso: `mailing` → «Ir a tu correo» (`Contactos`), `redes` → «Ir a tus redes» (`Redes`).
  `whatsapp` no tiene acceso: su formulario lo suma el spec 213 en esta pantalla. Y `BotonCancelarModulo` si
  hay cobro vivo.
- Las fechas, con `fechaLargaPro`.

### `BotonCancelarModulo`

Hermano de `BotonCancelarSuscripcionPro`: mismo estilo, estados y `confirmar`, con `cancelarModulo`. Título
«¿Cancelar {corto}?», mensaje «No se te va a cobrar más. {finTexto}», botones «Sí, cancelar» y «Seguir con
{corto}». `finTexto` es el de `finSiCancela` de la web, con `fechaFinSiCancelaModulo`. Al terminar, recarga.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores y `npx expo export --platform web
   --output-dir "$(mktemp -d)"` termina bien.
2. `grep -rniE "mercado ?pago|suscribirme|precio|al mes|contrat" src/screens/ModuloProScreen.tsx src/components/modulos src/components/TarjetaPro.tsx`
   solo devuelve comentarios o la frase de función «100 mensajes al mes incluidos», que está en el catálogo.
3. Ningún hex nuevo: `git diff` sin `#[0-9a-fA-F]{3,6}` agregado. Sin `Alert.alert`.
4. Sin la migración en la base, el panel carga y los tres módulos se ven cerrados.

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
