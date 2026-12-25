# Pendientes — specs propuestos

## Detectado al escribir los specs 089-093 (16-sep-2026) — dos candidatos sin escribir

Los cuatro specs de endurecimiento que salieron del Security Advisor cierran lo que estaba a
la vista. Al escribirlos aparecieron dos agujeros de fondo que **ninguno de los cuatro
arregla**, porque cruzan de capa y la regla es una capa por spec:

1. **Nadie comprueba que quien deja un teléfono sea su dueño.** El spec 091 cierra el
   `INSERT` directo a `whatsapp_opt_ins`, pero `crear_optin_whatsapp()` sigue —a propósito—
   ejecutable por `anon`: el opt-in del perfil público (W-053) funciona sin cuenta. Quien
   llame al RPC puede dar de alta un teléfono ajeno. Falta una verificación por código, o un
   rate limit, y el lugar natural es el RPC porque el 091 lo dejó como punto único de alta.
   Capas: DATOS + LÓGICA, y probablemente FRONTEND si hay código de verificación.

2. **`pendientes/<user_id>/` debería vivir en un bucket privado.** El spec 092 quita la
   enumeración del bucket `media`, pero `media` es `public = true`: un flyer de un evento sin
   anunciar cuya URL se filtre se sigue descargando sin sesión. El arreglo es un bucket
   privado con URLs firmadas de vida corta, y toca la subida (`sonopolisWeb/libs/storage.js`)
   y el render. Capas: DATOS + LÓGICA + FRONTEND.

3. ~~Faltan 32 warnings por identificar.~~ **Resuelto el 16-sep-2026** con el entorno local del
   spec 089: son las dos reglas de `SECURITY DEFINER` ejecutable, que splinter cuenta por rol
   (21 `anon` + 26 `authenticated`). El desglose completo está en el addendum del spec 089.
   ~~Queda 1 warning de diferencia entre local (56) y producción (57).~~ **Cerrado el
   17-sep-2026: no hay drift.** Splinter corrido contra producción vía Management API —que usa
   el access token del llavero, no la contraseña de Postgres— da **56**, igual que local, y
   coinciden los nombres función por función. Los 57 del panel del 16-sep eran caché del propio
   dashboard. Detalle en el addendum 3 del spec 089.

4. **⏳ Antes del 30-oct-2026 — los `GRANT` de tabla tienen que entrar al repo.** El permiso que
   hace funcionar la app en producción **no está en ninguna migración**: lo pone un
   `ALTER DEFAULT PRIVILEGES` que Supabase configuró cuando se creó el proyecto, y que expone
   toda tabla nueva de `public` a `anon`/`authenticated`. Los proyectos nuevos ya no lo hacen.
   El entorno local lo reproduce hoy con `auto_expose_new_tables = true` en `config.toml`
   (spec 089, addendum 2), **pero ese campo se elimina el 2026-10-30**. A partir de ahí, la
   única forma de que local iguale a producción —y de que el permiso quede versionado en vez de
   depender de cómo estaba la plataforma en 2026— es escribir los `GRANT` explícitos en una
   migración. Capa: DATOS. Conviene hacerlo antes de que el campo desaparezca, no después.

5. **Spec 094 — los oráculos de permiso.** Sale del addendum del spec 093, que **no se puede
   aplicar sin resolver esto primero**. Cuatro funciones `SECURITY DEFINER` reciben el usuario
   como argumento, con `auth.uid()` apenas como default:
   `event_role_of(p_event, p_user)`, `is_booking_party(p_request, p_user)`,
   `is_booking_recipient(p_request, p_user)` y `es_admin_sonopolis(p_user)`.
   Como saltan RLS, cualquiera que pueda ejecutarlas pregunta por el permiso **de otro**: un
   `anon` lee el rol de cualquier persona en cualquier evento, o descubre quién es admin de la
   plataforma. Ya pasa hoy por el `EXECUTE` implícito de `PUBLIC`; el problema es que el 093,
   tal como está, lo firmaría como decisión.
   Tres caminos en el addendum del 093 (otorgar igual / `to authenticated` en las policies /
   wrapper de un argumento), **recomendado el wrapper**. La elección es de Victor: la segunda
   opción cambia qué ve el público. Capa: DATOS.

## ⚠️ Bloqueante en producción (8-sep-2026) — crear evento y local está roto

El spec 080 se aplicó a producción con el `pais char(2) NOT NULL` sin default y **sin
frontend que lo mande**, por decisión explícita de Victor. Desde entonces, cualquier
`INSERT` en `events` o `venues` falla con `23502 null value in column "pais"`, en los dos
clientes. Lo que **no** está afectado: leer la cartelera, comprar, canjear entradas y editar
lo ya creado — nada de eso escribe la columna.

Para cerrarlo hacen falta dos specs de FRONTEND, uno por cliente, y ninguno depende del otro:

1. **`sonopolisWeb` W-114** — escrito, sin implementar. Depende a su vez del W-111 (los
   mappers escriben `pais`) y del W-109 (`getPaisActivo`), también sin implementar.
2. **AppAll — spec sin escribir.** `mapVenueToDB` (`src/context/VenuesContext.tsx:116`) y
   `mapEventoToDB` (`src/context/EventosContext.tsx:159`) tienen que estampar `pais`. Hoy
   `grep -rn "pais" src/` devuelve cero: la app móvil no conoce la columna. Simétrico al
   W-114, y con un costo extra: la app se distribuye por build, así que la ventana dura lo
   que tarde esa build en llegar al dispositivo, no lo que tarda un deploy.


> Inventario de todo lo detectado y **no** corregido, al 2026-08-08.
> Cada sección es un spec candidato. Se trabajan de a uno; el orden importa.
>
> Los specs 018, 019 y 020 ya están aplicados y desplegados.
> El **021** tiene el código completo y verificado contra el repo (2026-08-11); solo falta
> la prueba end-to-end, que depende del 028.
> El **028** está aplicado (2026-08-11) — falta solo confirmar en la bandeja que el correo llegó bien.
> El **042** (login con Google) tiene el código listo, bloqueado por el Client ID/Secret de Google.
> El **048** (rol fan, guest checkout real, seguir) está bloqueado en el aire: **046 y 047 ya
> están aplicados en producción (2026-08-15)**, pero nada en el código de esta app los usa
> todavía — ver la entrada destacada arriba de todo, justo debajo de este bloque.
> El **049** (eventos externos para `sonopolisWeb`) es al revés del 048: el **código está
> completo en `sonopolisWeb`** (specs W-023/W-024, `yarn build` verde) y lo que falta es
> correr la migración acá — ver la entrada destacada, primera de todas.

## Orden sugerido

```
028 (Resend) ──▶ 021 (compra) ──▶ 022 (webhook + cupo) ──▶ 026 (tests)
     │                │                     ▲                   ▲
     │                └──▶ 029 (correo)     │                   │
     │                                      │                   │
     └──▶ DOMINIO PROPIO ──▶ terceros       │                   │
                                            │                   │
023 (borrado) ──▶ 024 (entorno local) ──────┼───────────────────┘
       ▲                                    │
       └── 025 (respaldo, escrito 10-sep)   │  ← flecha invertida: el respaldo va ANTES
                                            │
030 (dashboard banda)   ─┐                  │
031 (dashboard local)   ─┴── aforo ─────────┘

── flujo de entradas con QR (2026-08-10) ──────────────────────────
036 (ticket_items) ──┬──▶ 037 (emisión en webhook) ──┐
                     └──▶ 040 (canje atómico) ───────┤
038 (RLS ventas) ────────────────────────────────────┴──▶ 039 (dashboard) ──▶ 041 (escáner)
```

**028 pasó a ser el primero.** El magic link es el único camino de compra, y el mailer de
Supabase tope en **2 correos por hora** ya bloqueó una sesión de pruebas real
(`429 over_email_send_rate_limit`, 8-ago). Con ese techo no se puede verificar el 021:
cada intento de compra desde cero gasta un correo. Arreglar el correo no es una mejora
paralela, es el prerequisito para poder probar cualquier otra cosa.

**021 sigue siendo el corazón del producto**, y su código ya está completo y desplegado — le
falta solo la prueba de punta a punta, que depende del 028.

**023 antes de vender**, porque hoy borrar un local destruye ventas en silencio.

### El bloqueo que no es un spec: el dominio

Resend sin dominio propio solo entrega correo **a la dirección dueña de la cuenta**. Eso
desbloquea el desarrollo, pero deja intacto el bloqueo de negocio: **ningún tercero puede
recibir un magic link, y por lo tanto nadie más que Victor puede comprar una entrada.**

Comprar y verificar un dominio (SPF, DKIM, DMARC en Resend) es **requisito duro del Demo
Day del 23-sep-2026**. No tiene número de spec porque es una compra, no código — pero es
la dependencia de mayor plazo de todo este inventario y la única que no se puede resolver
en una sesión de trabajo. **Es lo que conviene arrancar primero en el calendario.**

---

## 🚨 Spec 050 — Aplicar la migración de `pais` (bloquea W-026 de `sonopolisWeb`)

**El código ya está escrito y verificado (`yarn build` verde) en `sonopolisWeb`.** Lo único
que falta es correr una migración acá — misma situación que tuvo el spec 049.

Archivo: `supabase/migrations/20260819144528_spec_050_pais_fuentes.sql`. Agrega
`event_sources.pais` y `external_events.pais` (`char(2)`, `NOT NULL`, sin `DEFAULT` tras el
backfill a `'CL'`), más el índice `(pais, comienza_at)`. Ver `specs/050-pais-fuentes-scraping.md`
para el diseño completo.

**Por qué bloquea:** el pipeline de scraping (`sonopolisWeb/libs/scraping/pipeline.js`) ya
arma cada fila con un campo `pais` — hasta que esta migración corra, cualquier ejecución del
cron (`GET /api/cron/scrape`) va a fallar con "columna pais no existe".

Pasos para una sesión nueva:
1. `supabase link --project-ref xluinfihjjtxkglihxqz` (si no está linkeado)
2. `supabase db push` para correr la migración pendiente
3. Verificar: `event_sources.pais = 'CL'` en la fila `portaltickets`, y las 33 filas de
   `external_events` ya insertadas quedaron en `'CL'` tras el backfill
4. Avisar en `sonopolisWeb` para correr el pipeline una vez y confirmar que las filas nuevas
   traen `pais` poblado

## ✅ Spec 049 — Migración de eventos externos aplicada (2026-08-19)

`event_sources` + `external_events` ya existen en producción (`xluinfihjjtxkglihxqz`),
corridas con `supabase db push`. Los 5 criterios de aceptación de
`specs/049-eventos-externos-scraping.md` están verificados contra producción (RLS
habilitado en las dos tablas, índice único `(source_slug, source_uid)`, fila
`portaltickets` seedeada, `select` anónimo de filas `'nuevo'` devuelve 0, sin columnas de
dinero/tickets/MP).

**Del otro lado, en `sonopolisWeb`, no hay nada que tocar.** El pipeline de scraping
(spec W-023) y la Cartelera (spec W-024) ya están escritos, con `yarn build` verde,
esperando solo que `external_events` exista — ya existe. Siguiente paso ahí, no acá:
probar `GET /api/cron/scrape` en local (necesita `SUPABASE_SERVICE_ROLE_KEY` y
opcionalmente `CRON_SECRET` en `.env.local` de ese repo) y mirar la Cartelera con eventos
reales.

## 🚨 Spec 048 — Lógica y frontend para rol fan, guest checkout y seguir 🔴 datos aplicados, código sin empezar

**La base de datos ya cambió, el código de esta app todavía no.** Los specs 046 (rol
`fan`, rename `cafe`→`local`, guest checkout, claim por email) y 047 (seguir músicos y
locales) están **aplicados en `xluinfihjjtxkglihxqz`** desde el 2026-08-15 — `profiles.role`
ya es `{fan, musician, local}`, `reservar_ticket_pending_guest`, `set_my_role` y las tablas
`follows_musicians`/`follows_venues` ya existen y fueron verificados contra producción.

**Nada en `src/` los usa todavía.** Cuatro archivos siguen comparando contra los roles
viejos (`'cafe'`, `'public'`) — funcionan hoy solo porque `handle_new_user()` acepta
`'cafe'` como alias, pero es deuda que ya no tiene excusa (spec 032 la dejó abierta *porque*
la base seguía diciendo `'cafe'`; ya no es el caso). El spec completo, con líneas exactas y
los tres cambios (rename de roles, guest checkout real en `create-preference` +
`DetalleEventoScreen`, seguir + dashboard del fan en `PerfilScreen`), está en
`specs/048-logica-fan-guest-checkout-frontend.md`.

**Retomar acá cuando se vuelva a esta app** — quedó pausado a propósito el 2026-08-15
porque Victor pasó a trabajar en `sonopolisWeb` (que ya no necesita nada de este spec: su
frontend ya decía `'fan'`/`'local'` antes de que la base migrara).

---

## Spec 028 — Correo transaccional por Resend 🟢 aplicado (2026-08-11)

**Estado:** aplicado vía Management API (`PATCH /v1/projects/xluinfihjjtxkglihxqz/config/auth`,
3 llamadas: SMTP, límites, plantilla). Verificado por `GET` posterior — los 6 campos SMTP,
`rate_limit_email_sent: 30`, `smtp_max_frequency: 20` y el asunto/contenido en español quedaron
guardados. Un `POST /auth/v1/otp` de prueba devolvió `200 {}`, sin `429`.

**Actualización — el primero cayó en spam, ya resuelto.** El correo con
`onboarding@resend.dev` llegó a la carpeta de spam de Gmail: síntoma esperado de mandar
desde el dominio compartido de Resend sin DMARC/SPF alineados a la marca. `sonopolis.org`
ya estaba comprado y **verificado** en Resend (Victor lo dio de alta aparte), así que se
adelantó la *Ruta a producción* del spec: `smtp_admin_email` ahora es
`no-reply@sonopolis.org`. **Victor confirmó (2026-08-11) que con el dominio propio ya no
cae en spam.**

⚠️ **Hallazgo de la API, no del dominio:** el primer intento de cambiar solo
`smtp_admin_email` (un PATCH con ese único campo) **borró todo el grupo SMTP** —
`smtp_host`/`port`/`user`/`sender_name` volvieron a `null`, y de paso `rate_limit_email_sent`
volvió a 2 y la plantilla al default en inglés. El endpoint no hace merge parcial de este
grupo de campos: **hay que mandar los 6 juntos siempre**, igual que la config inicial.
Se corrigió reenviando el set completo. Detalle en `028-smtp-resend.md`.

⚠️ `smtp_max_frequency` quedó en 20s (era 60s) — recordatorio del propio spec: volver a 60
antes del Demo Day, es un freno anti-abuso.

**Por qué va primero:** el mailer integrado de Supabase tope en 2 correos/hora y no se puede
subir sin SMTP propio. Ese límite ya rompió una sesión de pruebas
(`429 over_email_send_rate_limit`, 8-ago 05:00 UTC). Las plantillas están detrás del mismo
gate, así que los correos además salen en inglés con el texto por defecto.

Resend es parte del stack recomendado de All In Mexico. Plan gratis: 3.000/mes, 100/día.
Se configura por SMTP plano vía Management API — **no toca código de la app** y no lleva
migración, porque la config de Auth no vive en `supabase/migrations/`.

| Lo que desbloquea | Lo que **no** desbloquea |
|---|---|
| Probar el 021 sin racionar correos | Que un tercero reciba el magic link |
| Correo en español y con la marca | La venta real de entradas |

La segunda columna necesita dominio propio — ver la nota del encabezado.

---

## Spec 042 — Login con Google (OAuth) 🔴 código listo, bloqueado

**Estado:** spec completo en `042-google-oauth-login.md`. `AuthContext.signInWithGoogle`
y el botón en `LoginScreen` ya están en el repo, `tsc` limpio. **Bloqueado por el Client
ID/Secret de Google Cloud Console** — sin eso el provider no está habilitado en
Supabase Auth y el botón devuelve error.

**No depende del 028 ni lo reemplaza.** Resend es el SMTP de los correos de Auth;
Google es un provider de login aparte, sin relación con el envío de correo.

**Hueco a propósito, fuera de este spec:** un usuario nuevo que entra por Google no
pasa por el selector "¿músico o local?" de `RegisterScreen`, así que llega sin `role`
en `user_metadata`. Necesita spec propio de UX (perfil incompleto / selector post-login)
antes de que un músico o local reales puedan onboardearse por esta vía.

---

## Spec 029 — Correo de confirmación de compra 🟡

**Por qué:** hoy quien compra una entrada **no recibe ningún comprobante**. La única señal
de que el pago salió bien es la pantalla de confirmación, que se cierra al recargar. No hay
nada que mostrar en la puerta del local.

Es el spec que el 028 aparta explícitamente de su alcance: aquél arregla el correo *de
Auth*, éste agrega el correo *de negocio*.

- Disparo desde `webhook-mp`, cuando el ticket pasa a `completed` — es el único punto que
  sabe con certeza que Mercado Pago confirmó el pago
- Envío por **API de Resend**, no por SMTP: el SMTP del 028 es para Auth, que lo gestiona
  Supabase. Acá el que envía es código nuestro y necesita el error de vuelta
- La plantilla se versiona en `supabase/email-templates/`, igual que el magic link
- Contenido mínimo: artista, local, fecha, hora, cantidad, monto e id del ticket
- Un identificador visible que sirva para validar en la puerta. **Un QR es un spec aparte**:
  exige decidir cómo se valida (¿quién escanea?, ¿con qué?), y eso es producto, no correo
- Idempotencia: el webhook puede recibir la misma notificación más de una vez. Sin guarda,
  el comprador recibe el correo repetido. Se resuelve junto con la idempotencia del **022**

**Depende del 028** (necesita la cuenta de Resend) y del **021** (sin compra que confirmar,
no hay nada que enviar).

---

## Spec 021 — Cerrar el flujo de compra en web 🟢 código completo, falta la puerta

**Estado (revisado 2026-08-11):** los 9 problemas del spec —los 6 originales de la tabla de
abajo más los 3 encontrados al implementar (anon key en vez de access_token, sin CORS,
`monto` NULL)— están **todos verificados contra el repo actual**: 12 de los 13 checkboxes
de *Criterios de aceptación* quedaron tildados, cada uno con el archivo y la línea donde se
confirmó. El checklist nunca se había actualizado desde que se escribió, tres días y quince
specs atrás, aunque el código ya lo cumplía.

**Lo único que sigue abierto es real:** la compra end-to-end con tarjeta de prueba. Producción
tiene 6 tickets, todos en `pending` — el flujo llega hasta abrir el Checkout Pro de MP pero
nunca se completó un pago, ni antes ni después de estos fixes. Ya no depende del 028 (Resend
está aplicado desde el 2026-08-11) — el bloqueo actual es el checkout de MP en sí, ver el
intento del 2026-08-13 abajo.

### Intento end-to-end 2026-08-13 — no cerrado

Evento de prueba: **QuintalClandesta** (`b3f2760c-d28f-4994-b23a-e6fa54aaa238`), $5.000 CLP.
Comprador: `victor.leon.llanten@gmail.com` (login por magic link vía Resend, funcionó).

Encontrado en el camino:

1. **Pagar con la cuenta real de MP logueada en el navegador** → MP rechaza con "una de las
   partes con la que intentas hacer el pago es de prueba". Confirma que el collector
   (`create-preference`) usa credenciales de prueba, como dice este documento más abajo.
   Arreglo: incógnito, para no ir logueado con la cuenta real.
2. **Pagar como invitado** (sin loguearse en MP), con la tarjeta de prueba Chile (Mastercard
   `5416 7526 0258 2580`, CVV 123, venc. 11/30, titular `APRO`, documento Otro `123456789` —
   tabla oficial MLC) → rechazo genérico "No pudimos procesar tu pago", repetido incluso con
   los datos verificados carácter por carácter contra la tabla de MP. Checkout Pro como
   invitado no está simulando el escenario por nombre del titular de forma confiable.
3. **Loguearse como comprador de prueba** (recomendado por la doc de MP): la app ya tenía un
   test buyer autogenerado desde que se creó, credenciales en
   `https://www.mercadopago.cl/developers/panel/app/7224677760508968` → *Credenciales de
   prueba* (⚠️ el dominio es `mercadopago.cl`, **no** `mercadopago.com.cl` — ese no resuelve).
   Usuario: `TESTUSER5133118553056665163` (contraseña visible solo en ese panel — no
   guardarla en texto plano acá). Logueado como ese test buyer, el checkout ya trae una
   tarjeta guardada "Coopeuch débito" recomendada por defecto — **no es la nuestra**, hay que
   elegir a mano la Mastercard terminada en 2580 (la de titular APRO).
4. Con la tarjeta correcta seleccionada y CVV cargado, el botón **Pagar quedó sin dejar
   avanzar** — sin mensaje de error visible. Quedó sin diagnosticar, sesión cortada acá.

**Para retomar:** repetir el intento 3-4 con la tarjeta 2580 ya seleccionada; si el botón
Pagar sigue bloqueado, mirar si falta algún campo (CVV no cargó bien, cupón, etc.) o si hay un
error que no se ve en pantalla completa — probar con DevTools abierto en la pestaña Network
para ver la respuesta real del POST de pago.

⚠️ Al implementarlo aparecieron **tres causas raíz que este inventario no tenía**, cualquiera
de ellas suficiente para romper todo: el cliente se autenticaba con la anon key (401 antes de
llamar a MP), `create-preference` no respondía CORS (el navegador bloqueaba la llamada), y
`monto` quedaba NULL en todo evento creado desde la app (*"Sin precio"*). Detalle en el spec.

Tabla de los seis problemas originales, con la ubicación **donde se encontraron** (el código
ya cambió de línea al arreglarlos — ver el spec para dónde quedó cada fix):

| # | Problema | Dónde se encontró |
|---|---|---|
| 1 | `back_urls` apuntan a `appall://`, un scheme nativo. En web el navegador no lo resuelve: el usuario paga y queda varado. Además es la marca vieja. | `create-preference/index.ts:44-48` |
| 2 | `auto_return: 'approved'` con una back_url no-HTTP puede hacer que MP **rechace la preferencia al crearla**. | `create-preference/index.ts:49` |
| 3 | El webhook solo escucha `topic=merchant_order`. MP también notifica con `payment`, y en webhooks v2 suele ser el principal. Si llega solo ése, el ticket **nunca** pasa a `completed`. | `webhook-mp/index.ts:15` |
| 4 | El `catch` devuelve **200 incluso cuando falla**. MP lo lee como entregado y **no reintenta**: pago cobrado, ticket en `pending` para siempre. | `webhook-mp/index.ts:47-50` |
| 5 | No hay manejo de pagos rechazados. Solo se actúa si `order_status === 'paid'`; un rechazo deja el ticket colgado sin feedback. | `webhook-mp/index.ts:38` |
| 6 | El polling se rinde a los 30s sin avisar nada. El usuario queda mirando "Verificando pago…". | `ConfirmacionCompraScreen.tsx:62` |

**Criterio de cierre:** una compra completa con tarjeta de prueba, ticket en `completed`,
verificado en la base. Sigue siendo el único punto abierto.

**Lo que falta por escribir, no por arreglar** — spec 022, todavía sin archivo propio: validar
la firma `x-signature` de MP, validar `cantidad` y limitar aforo por evento. Ver su sección
más abajo.

---

## Spec 022 — Endurecer webhook y creación de preferencias 🟢 aplicado y verificado (2026-08-13)

**Estado:** migración `20260813054051_spec_022_endurecer_compra.sql` en producción,
`create-preference` (v6) y `webhook-mp` (v7) desplegados. Los 12 criterios de cierre
verificados — 3-8 y 10-12 contra producción real (RPC directa y HTTP con firma calculada a
mano), 1-2 y 9 por código + `tsc`. Detalle completo en `022-endurecer-webhook-preferencias.md`.
Los tres puntos originales (idempotencia pasó al spec 037 el 10-ago, con el
`SELECT ... FOR UPDATE` de `issue_ticket_items`, y no se tocó desde acá):

| # | Problema | Vive en |
|---|---|---|
| 1 | El webhook no valida la firma `x-signature` de MP. Mitigante existente: no confía en el payload, vuelve a consultar la orden a la API de MP. | `webhook-mp/index.ts` |
| 3 | `cantidad` llega del body **sin validar**. Un `cantidad: 500` crea una preferencia real por 500 entradas en un local de 40 lugares. | `create-preference/index.ts` |
| 4 | No hay límite de aforo por evento, y ni siquiera alcanzaría con validarlo solo en la Edge Function: la policy `tickets_insert` de hoy deja insertar un ticket directo por PostgREST, saltándose cualquier chequeo del lado servidor. | `create-preference/index.ts` + una función `reservar_ticket_pending()` + `DROP POLICY tickets_insert` |

La solución del punto 4 sigue el mismo patrón que folios (036) y canje (040): la condición
vive dentro de una función `SECURITY DEFINER` que bloquea la fila del evento antes de
contar, no en un `CHECK` declarativo ni en una carrera de "contar y después insertar". El
aforo que faltaba es además lo que le falta al dashboard de entradas (spec 039) para poder
mostrar "disponibles" en vez de solo "emitidas" — ese dato queda listo acá, mostrarlo es
tarea del 039 (ya aplicado, sin este dato todavía).

**Punto 1 verificado (2026-08-13)** firmando notificaciones a mano contra el `webhook-mp`
desplegado: firma válida aceptada, alterada y ausente ambas rechazadas con 401 (confirmado en
logs). **Sigue abierta la pregunta que necesita tráfico real:** si el tópico `merchant_order`
manda `x-signature` con el mismo formato que `order`/`payment`, o directamente no la manda —
ver la nota en el spec.

---

## Spec 023 — Ciclo de vida de datos: borrado, soft delete y rol admin 🔴

**Por qué:** hoy no se pueden borrar usuarios, y borrar un local destruye ventas sin avisar.

### El bloqueo

Cuatro FKs contra `auth.users` con `NO ACTION`. Todas las tablas propias de Supabase usan `CASCADE`; estas cuatro no siguieron la convención:

```
profiles.id       → auth.users.id    NO ACTION   ← el que bloquea primero
venues.owner_id   → auth.users.id    NO ACTION
events.created_by → auth.users.id    NO ACTION
tickets.user_id   → auth.users.id    NO ACTION
```

Error real reproducido: `violates foreign key constraint "profiles_id_fkey"`.

**No es una limitación de Supabase.** Es diseño del esquema.

### El peligro silencioso

```
venues ──CASCADE──▶ events ──CASCADE──▶ tickets
```

**Borrar un local elimina sus eventos y todas las entradas vendidas.** Sin advertencia. Hoy no duele (0 tickets), pero es la operación que se pidió como caso de uso.

### La decisión de fondo

Un `DELETE` es irreversible: el plan es **Free**, sin PITR ni restore self-service. Y aunque se restaurara, **la identidad del usuario es su UUID**: si se vuelve a registrar recibe uno nuevo, y el histórico no se reconecta solo.

Por eso, para lo que va a producción: **soft delete + anonimizado**, no borrado físico.

### Lo que falta para el rol admin

- `profiles.role` tiene `CHECK ('public','musician','cafe')` — `'admin'` no es válido todavía
- **No existe ninguna policy `DELETE`** para `venues`, `profiles` ni `tickets`. Hoy nadie puede borrar un local ni una banda vía API, ni siquiera su dueño
- La policy que borramos en el spec 020 se creó con el comentario *"for admin operations"*: la intención era ésta, pero se escribió como acceso universal

### Limpieza asociada

- `musico@prueba.appall` (spec 013) sigue vivo en producción
- Los 3 venues tienen `owner_id = NULL`: nadie puede editarlos, porque `venues_update` exige `auth.uid() = owner_id`

---

## Spec 024 — Entorno local y reproducibilidad 🟡

**Por qué:** hoy todo cambio de esquema va directo a producción sin poder probarse.

- Instalar Docker (Desktop con backend WSL2 si es en `victorwin`)
- `supabase start` y validar la cadena con `supabase db reset`
- ⚠️ **La cadena de migraciones nunca se probó de punta a punta.** El baseline es una reconstrucción razonada, no verificada
- `supabase migration repair --status applied 20260608000000` antes del primer `db push`
- Crear `supabase/seed.sql` (no existe): venues y usuarios de prueba, para que `db reset` deje el entorno usable

Documentación completa en el vault: `Hermes/Agentes/Base de Datos/supabase-local-windows.md`

---

## ✅ Resueltos el 10-sep-2026 — los dos hallazgos de la prueba de restauración

- **La cadena de migraciones no reconstruía desde cero.** El spec 050 tenía timestamp anterior al
  049 del que depende. Arreglado en el **spec 086**: archivo renombrado a `20260819164644` y
  remoto realineado con `migration repair`. Validado reconstruyendo desde cero antes de tocar
  producción — 56 migraciones, 0 fallas. Queda un paso: el clon de WSL de Hermes se realinea solo
  en su próximo `git reset --hard origin/main`.
- **`profiles.avatar` y `venues.avatar` sin migración.** Arreglado en el **spec 085**, aplicado en
  producción como no-op. La comparación de columnas contra producción pasó de 242/244 a **244/244**.

## Spec 025 — Respaldo y recuperación 🟡 script listo y probado, falta el cron en victorwin

**El spec ya existe:** `specs/025-respaldo-y-recuperacion.md` (10-sep-2026), con addenda de la
primera ejecución. Ya hay una primera copia de datos (`scripts/backup-api.py`, 6 MB en
`~/backups/sonopolis/`) y la restauración se probó entera: 23 tablas idénticas a producción.
`scripts/backup-sonopolis.sh` ya está escrito y probado de punta a punta contra una base local
(dump, restauración, verificación de conteos y retención incluidas). **Falta lo que necesita la
máquina Windows:** Postgres 17 desde PGDG en WSL, la credencial de producción apuntando al pooler,
la entrada del cron, el aviso de Hermes ante `ULTIMO_ERROR.txt` y el cifrado de la copia que sale
de la PC. Diseño completo y
medición del estado actual en el vault:
`02-PROJECTS/Sonópolis/Producto/Datos/plan-respaldo-diversificado-20260908.md`.

Confirmado contra producción el 8-sep-2026: `pitr_enabled: false` y lista de backups **vacía**
— no hay ninguna copia de datos, solo del esquema. La base son 14 MB.

**Dependencia invertida respecto del mapa original.** Estaba anotado como `023 (borrado) ──▶
025 (respaldo)`, o sea el respaldo después de habilitar borrados. Va al revés: el 023 introduce
`CASCADE` sobre `auth.users`, y borrar un usuario pasará a arrastrar sus ventas. Habilitar eso
sin respaldo es exactamente el escenario contra el que este spec protege.

Sigue pendiente y no lo cubre el 025, porque no es respaldo sino un toggle del dashboard:
activar `auth_leaked_password_protection` (hoy deshabilitado).

Ojo aparte: el plan Free **pausa el proyecto tras ~1 semana de inactividad**. Riesgo concreto
de cara al Demo Day del 23-sep-2026 — no lo resuelve un respaldo.

---

## Spec 026 — Tests 🟡

**Por qué:** cero tests en todo el repo. Los specs 016 y 017 fueron bugs encontrados leyendo código, no ejecutándolo — hay más latentes.

Arquitectura ya diseñada por Hermes en el vault: `Hermes/Agentes/Arquitectura Testing/V-Model-Testing.md`

Orden propuesto ahí: unitarios (Jest) → componentes (RNTL) → integración de Edge Functions → E2E (Playwright web / Detox nativo).

**Hacer después del 021**, no antes: escribir tests sobre un flujo roto congela el comportamiento equivocado.

---

## Spec 027 — Verificación en runtime 🟡

**Por qué:** nada de esto se probó ejecutando la app de verdad.

- La app **nunca se abrió en un navegador**. Solo se compiló el bundle, lo cual descarta errores de build pero no de runtime
- **Nativo nunca se probó** — el spec 017 quedó explícitamente con "falta probar en nativo", y la race de doble compra que arregló solo existe ahí
- ~~Hay **0 eventos** en la base~~ → resuelto el 8-ago: se sembró un evento de prueba
  (`b3f2760c`, QuintalClandesta en Quintal Clandesta, $5.000 / monto 5000) para poder
  ejercitar la compra. Sembrarlos de forma reproducible sigue pendiente en el **024**

---

## Spec 030 — Dashboard de banda 🟢 implementado y desplegado, falta verificar en runtime

**Estado:** código aplicado el 2026-08-09. Migración `20260809034408_spec_030_perfil_banda.sql`
**aplicada a producción**. Falta el cierre de punta a punta: los 5 puntos del Criterio de
cierre en `030-dashboard-banda.md` necesitan probar la app con un músico real.

Al aplicar la migración se destapó la brecha que el **024** ya tenía anotada: el baseline
(`20260608000000`) no figuraba como aplicado en el historial remoto de migraciones y
bloqueaba `db push`. Se reparó con `migration repair` (solo metadata, sin tocar DDL) — el
024 sigue abierto como tarea de fondo, esto fue un parche puntual para poder avanzar.

**Por qué:** el perfil del músico son seis campos y no alcanza para que un local decida
contratar. Faltan integrantes, ciudad, duración del show, rider técnico y contacto directo.

Hallazgo de la auditoría: **`tipo_proyecto` es NULL en las 4 filas de `profiles`**. El
formulario nunca se guardó con éxito ni una vez — y no se notó porque las dos ramas del
`try/catch` muestran el mismo `Alert.alert('Guardado', …)`.

Aditivo y de riesgo bajo: no toca el flujo de compra.

### Revisión de código (9-ago-2026), antes de commitear

Corregido:

- **`EditarPerfilBandaScreen`: pérdida de datos si la carga fallaba por causa distinta a
  "sin fila todavía".** El `catch` era único: red caída, RLS o falta de fila caían al mismo
  lugar y dejaban el formulario en blanco, listo para guardar. Guardar sobre eso mandaba un
  upsert con todo en `null` y pisaba el perfil real. Ahora se distingue `PGRST116` (sin fila,
  formulario en blanco es correcto) de cualquier otro error (bloquea el guardado y pide
  reintentar).
- **`integrantes`/`duracionShow` podían mandar `NaN` en silencio.** `parseInt` de un texto no
  numérico da `NaN`, que `?? null` no atrapa (`NaN` no es nullish) y que
  `JSON.stringify` serializa como `null` sin avisar — el dato se perdía sin que nadie lo
  notara. Ahora se valida antes de guardar (rango 1-50 para integrantes, ≥0 para duración) y
  se avisa con `Alert` en vez de guardar en silencio.
- **`VerMusicoScreen` renderizaba un "0" suelto.** `campo && <Text>` deja pasar el 0 (React
  sí lo renderiza); un músico con 0 integrantes o 0 minutos de show mostraría un "0" flotando
  en la tarjeta. Cambiado a `!!campo &&`.
- **`PerfilMusicoScreen`: el efecto de ventas dependía de `misEventos.length`, no del
  contenido.** Borrar un evento y crear otro en la misma sesión deja el mismo largo con IDs
  distintos; el efecto no volvía a correr y la consulta de tickets quedaba pegada a eventos
  viejos. Ahora depende de los IDs concatenados, no del tamaño.

Revisado y dejado para después (no bloquea este commit, cada uno es su propio spec):

- **`VerMusicoScreen` nunca lee `profiles` de Supabase**, solo `musicosMock`. Todo lo que un
  músico guarda en `EditarPerfilBandaScreen` es invisible para el local que lo está viendo —
  la mitad de escritura del spec 030 quedó cableada, la mitad de lectura que importa (con qué
  decide un local) no.
- **Tercera implementación del patrón mock-fallback.** `VenuesContext` y `EventosContext` ya
  centralizan "Supabase o cae a mock"; `PerfilMusicoScreen.cargarPerfil` es una tercera copia
  suelta en un componente. El próximo fix a ese patrón hay que aplicarlo tres veces.
  `EditarPerfilBandaScreen` es camino aparte: hoy correcto (no debe caer a mock nunca, mock no
  tiene sentido en un formulario de edición), pero vale la pena migrarlo al mismo patrón el
  día que exista `ProfileContext`.
- **`TIPOS_PROYECTO` (TS, en `src/lib/profiles.ts`) y el `CHECK` de la migración** son dos
  listas mantenidas a mano por separado — agregar un tipo de proyecto nuevo exige tocar los
  dos sin que nada avise si uno queda atrás.
- **`duracion_show` no tiene `CHECK` en la migración** (a diferencia de `integrantes`,
  1-50). Ya está aplicada a producción; ampliarla es una migración nueva, no un cambio de
  código — se valida solo en cliente por ahora (agregado en esta revisión).
- **`AuthContext` dispara `setSession`/`setUser`/`setRole` en cada `TOKEN_REFRESHED`** (cada
  ~hora), con una referencia nueva de `user` aunque el id no cambie. Como
  `PerfilMusicoScreen` engancha su `useFocusEffect` a `cargarPerfil`, que depende de `user`
  por referencia, cada refresh de token dispara un refetch completo y un flash de spinner de
  pantalla completa aunque la sesión no cambió. Se soluciona comparando `user?.id` antes de
  actualizar estado, o memoizando por id en vez de por objeto — cambio a `AuthContext`, que
  usan todas las pantallas, así que va con su propio spec y pruebas.

---

## Spec 031 — Dashboard de local 🟡 aplicado, sin verificar en runtime

**Estado:** migración en producción y código en `main` (`78af993`) desde el 2026-08-10.
Typecheck en 0. Lo que sigue abierto es la verificación: los 6 puntos del criterio de cierre
piden un usuario `role = 'cafe'` que todavía no existe, así que **ninguna de las pantallas
nuevas la ha abierto nadie**. Los tres hechos de abajo siguen siendo ciertos en la base; el
código que los corrige ya está desplegado, pero sin ejercitar.

Además hereda un hueco del 033: `tickets_select_event_owner` filtra por `events.created_by`,
que el 033 degradó a dato histórico. Un local que entró como `owner` sin crear el evento ve
sus ventas en cero. Anotado en `MiLocalStack.tsx` y `DashboardLocalScreen.tsx`. Pide spec propio.

**Por qué:** no existe ninguna pantalla donde el dueño de un local pueda escribir los datos de
su local. El dashboard es de solo lectura y la lista de músicos sale de `musicosMock`.

Tres hechos verificados que se encadenan:

1. **Ningún usuario tiene `role = 'cafe'`** → `CafeStack` nunca se montó. El dashboard no está
   poco avanzado: no lo ha abierto nadie
2. **Los 3 venues tienen `owner_id = NULL`** → `find(v => v.ownerId === user.id)` nunca
   encuentra nada, y `venues_update` los deja inmodificables por API
3. **`createVenue` manda `owner_id: null`** → todo local nuevo nace huérfano y el `catch {}` lo
   reporta como éxito

Se solapa con el **023** por el lado de `owner_id`: si el 023 va primero, el punto 1 del 031 se
reduce. Y aporta `venues.aforo`, que es **el dato que le falta al 022** para el control de cupo.

---

## Spec 032 — Renombrar "café" a "local" en archivos, símbolos y contrato de contexto 🟢

**Estado:** implementado el 2026-08-09 (`032-renombrar-cafe-a-local.md`). `tsc` limpio.
Falta verificar en runtime (abrir la app en web y probar las pestañas "Locales"/"Mi Local").

**Por qué:** el spec 018 cambió el lenguaje visible de la UI ("cafés" → "locales") pero dejó
fuera a propósito el renombrado de archivos y símbolos. Victor notó que persiste "café" en
títulos de archivo y pidió revisar si además hay código obsoleto.

No hay archivos obsoletos — `CafeStack`/`CafesStack` son dos stacks activos, no duplicados —
pero sí apareció código muerto puntual: `VenuesContext` calcula `cafes`/`otherVenues` sin que
ningún componente los consuma.

Puramente de nomenclatura frontend: sin migración, sin dependencias del resto del roadmap.
Puede implementarse en cualquier momento.

---

## Spec 033 — Propiedad y colaboradores de evento 🟢 desplegado, falta verificar en runtime

**Estado:** código completo, mergeado a `main` y migración aplicada a producción el
2026-08-10 (migración + tipos + `EventosContext` + `useEventoPermisos` +
`EquipoEventoScreen` + botones de gestión en `DetalleEventoScreen` + selector de artista
en `CrearEventoScreen`). `tsc --noEmit` limpio salvo las Edge Functions Deno (preexistente,
no tocado). Verificado contra producción: backfill limpio (1 evento, 1 owner), 0 eventos
huérfanos. **Falta ejercitar la app con un músico y un local reales** (los otros 8 puntos
del criterio de cierre).

Al desplegar apareció una brecha no anotada: la migración del **spec 031** estaba aplicada
en producción sin estar mergeada a `main` (la rama `spec-031-dashboard-local` la desplegó
sin fusionarse). Se sincronizó el archivo de esa migración a `main` en un commit aparte
(`15a3523`). El código del 031 se mergeó después, ya cerrado el 033, en `78af993`.

**Por qué:** hoy `events.created_by` es la única noción de dueño, y es dueño para siempre.
Un músico y el local donde toca no pueden coordinar el mismo evento dentro de la app, y
borrar un evento con entradas vendidas las destruye en silencio (`tickets` cuelga de
`events` con `ON DELETE CASCADE`).

**Por qué no se aplicó ya:** es un cambio de esquema grande — tabla nueva
(`event_collaborators`), 6 funciones `SECURITY DEFINER`, 3 triggers, políticas RLS de
`events` reemplazadas — y hoy no hay entorno local para probarlo antes (spec 024 sigue
abierto). Aplicar contra la única base que existe sin poder ensayarlo antes es la clase de
acción que pide confirmación explícita en el momento, no autorización heredada de una
sesión anterior.

**Se degrada solo mientras tanto:** el código nuevo no rompe nada si la migración no está
— `EventosContext` cae a "sin colaboradores" y `useEventoPermisos` cae al modelo viejo
(`created_by`), con el mismo patrón que `useMock` ya usa para `events` y `venues`.

**Se solapa con el 031** por el lado del co-admin automático del dueño del local: la rama
que lo agrega (`events_claim_owner_trg`) es código correcto pero no se puede verificar
hasta que `venues.owner_id` esté poblado — hoy los 3 venues lo tienen `NULL`.

**Se solapa con el 023** en diagnóstico (borrado destructivo, ventas en riesgo) pero no en
alcance: el 023 gobierna usuarios y locales, este gobierna eventos.

**Deuda que queda a propósito fuera de este spec:** reembolso al cancelar (depende de la
API de refunds de MP), avisar por correo a compradores de un evento cancelado (depende del
028/029), invitar por correo a alguien sin cuenta (depende del 028), y editar un evento ya
creado — es el **spec 034**, separado a propósito para no ensanchar el diff de este.

**Antes de cerrar:** ejercitar los 9 puntos del criterio de cierre contra producción con
un músico y un local reales — hoy solo el punto 8 (sin eventos huérfanos) está verificado.

---

## Spec 034 — Editar evento 🟡 propuesto

**Estado:** spec completo en `034-editar-evento.md`. Sin implementar.

**Por qué:** `CrearEventoScreen` es la única pantalla que toca un evento, y solo sabe
crear. El spec 033 dejó el equipo, el borrado y la cancelación resueltos, pero ni el
owner puede corregir una hora o un precio equivocados desde la app — solo por API.

Se separó del 033 a pedido de Victor, aislado a propósito: reusa `can_edit_event()` y
las policies que el 033 ya dejó (`events_update` con `WITH CHECK` explícito), así que no
toca la migración ni el modelo de permisos, solo agrega la pantalla y el flujo de UI.

⚠️ Escribe `MusicoStack.tsx`, `MiLocalStack.tsx` y `CarteleraStack.tsx` — los mismos tres
archivos que los specs 039 y 041. No correr dos de los tres a la vez.

---

## Specs 036-041 — Flujo de entradas con QR 🟢 los seis implementados al 2026-08-11

**El pedido:** dashboard de entradas ligado al evento, entradas numeradas, un QR por entrada,
accesible por los organizadores (creador + segundo admin), y lectura de QR en el dashboard de
banda y en el de local.

**Los tres hallazgos que definieron el corte:**

1. **`tickets` es una fila por compra, no por entrada** (columna `cantidad`). Un QR por compra
   se escanea una vez y deja entrar a tres personas. Hace falta una tabla de entradas
   individuales — es el spec 036 y es la razón de que esto no sea un spec de frontend.
2. **Los permisos ya existen.** El spec 033 dejó `event_collaborators`: el creador entra como
   `owner` y el invitado como `admin`, los dos con `can_edit_event()`. Lo único que faltaba es
   que la policy de `tickets` los mirara — el hueco que 031 y 033 ya dejaron anotado. Es el
   spec 038 y es una policy.
3. **Que dos porteros no se pisen no se arregla en el frontend.** Se arregla con un
   `UPDATE ... WHERE status='valid'` atómico en la base — spec 040, verificable sin cámara.

| Spec | Capa | Archivos |
|---|---|---|
| 036 — `ticket_items`, folio y token QR | Datos | `supabase/migrations/` |
| 037 — emisión al confirmar el pago | Comportamiento | `supabase/functions/webhook-mp/` |
| 038 — RLS de ventas por colaborador | Datos | `supabase/migrations/` |
| 039 — dashboard de entradas del evento | Frontend | `src/screens/`, `src/hooks/`, `src/navigation/` |
| 040 — canje atómico | Comportamiento | `supabase/migrations/` |
| 041 — escáner QR en los dos dashboards | Frontend | `src/screens/`, `src/hooks/`, `src/navigation/` |

**Orden:** 038 primero (es una policy y cierra solo el requisito de permisos); 036 en paralelo —
**los dos aplicados a producción el 2026-08-10**, ver sus secciones abajo; siguen 037 y 040 en
paralelo; 039 y 041 al final y **en serie**, porque comparten los archivos de navegación.
**Los seis quedaron escritos y aplicados entre el 10 y el 11 de agosto**, cada uno con su
sección abajo.

**Dependencias externas a la serie:** el 021 y el 028 siguen siendo el camino crítico —sin una
compra que llegue a `completed` no hay entrada que emitir ni que escanear—, pero **ninguno
bloquea implementar**: 036, 038 y 040 se verifican por RPC directa sin pasar por Mercado Pago.

⚠️ **Y ahora que los seis están implementados, ese camino crítico es lo único que queda.** Las
seis secciones de abajo terminan en la misma frase —"falta verificar en runtime"— y todas por
la misma causa: **producción tiene 0 tickets**. No es seis deudas, es una: una compra real de
punta a punta cierra los criterios pendientes de 036, 037, 038, 039 y 041 a la vez. El
prerequisito sigue siendo el 028 (Resend), y detrás de él el dominio propio.

---

## Spec 038 — RLS de ventas por colaborador 🟢 aplicado, falta criterio de cierre

**Estado:** migración `20260810233000_spec_038_rls_ventas_por_colaborador.sql` aplicada a
producción el 2026-08-10. `tickets_select_event_owner` (que miraba `events.created_by`)
fue reemplazada por `tickets_select_event_team`, que usa `can_edit_event(evento_id)` del
spec 033. Verificado por consulta directa a `pg_policies` que la policy quedó con el
`qual` esperado y que `tickets_select_own`/`tickets_insert` no se tocaron.

**No toca frontend:** `VentasMusicoScreen` ya lee "lo que RLS deja ver" sin lógica propia,
así que empieza a mostrar lo correcto para local y músico sin cambiar una línea de `src/`.

**Falta el criterio de cierre completo** — no por código, por datos: producción tiene 0
tickets (confirmado arriba, spec 021) y una sola fila en `event_collaborators` (el owner
automático de un evento), así que no hay un segundo colaborador ni una venta real con que
comparar "ve ventas" vs "ve cero". Se cierra cuando exista un ticket real (depende del
021/028) y un segundo colaborador de prueba (invitado manual desde `EquipoEventoScreen`,
no depende de nada externo — se puede sembrar hoy).

Queda pendiente, del propio spec: borrar el comentario de 12 líneas en `MiLocalStack.tsx`
que documentaba este hueco — lo hace el spec 039, que ya toca ese archivo.

---

## Spec 036 — `ticket_items`, folio y token QR 🟢 aplicado, criterios 1-5 verificados

**Estado:** migración `20260811013847_spec_036_entradas_individuales.sql` aplicada a
producción el 2026-08-10. Crea `ticket_items`, `event_folio_counters`,
`issue_ticket_items()` y el trigger de inmutabilidad, tal como especifica el documento.

**Verificado por RPC directa** (dentro de una transacción con `ROLLBACK`, sin dejar datos
sintéticos en producción — se insertaron tickets de prueba, se corrieron los criterios y
se descartó todo en el mismo `BEGIN`):

1. Ticket `completed` con `cantidad=3` → 3 filas, folios 1,2,3, tokens distintos. OK.
2. Reentrada sobre el mismo ticket → devuelve 0, sigue en 3 filas. OK.
3. Ticket `pending` → excepción `"solo se emiten entradas de compras completed"`. OK.
4. Segunda compra del mismo evento (`cantidad=2`) → folios 4,5, continuando 1,2,3 sin
   huecos ni repetidos. OK.
5. El trigger de inmutabilidad rechaza un `UPDATE` de `folio` y uno de `evento_id` —
   probado como `postgres`, que bypasea RLS, así que la guarda no depende solo de la
   policy. La tabla solo tiene la policy `ti_select`: sin policy de INSERT/UPDATE/DELETE,
   RLS niega esas operaciones por defecto a `anon`/`authenticated`. OK.

**Faltan los criterios 6 y 7** (el comprador ve sus propias entradas; un `admin` que no
creó el evento ve todas) — no por código, por lo mismo que bloquea el spec 038: piden una
sesión autenticada real con `auth.uid()`, no una RPC de superusuario. Se cierran junto con
el resto de la serie cuando exista una compra real (021/028).

**Hallazgo de infraestructura, no del spec:** `qr_token DEFAULT gen_random_bytes(16)` sin
calificar fallaba en `supabase db push` (el CLI no reportó el motivo real — solo repetía
el statement). La causa: `db push` conecta vía el pooler de Supavisor
(`postgres.<ref>@aws-1-us-west-2.pooler.supabase.com`), y ese rol no trae `extensions` en
el `search_path` por defecto, a diferencia de una conexión directa. Se resolvió
calificando `extensions.gen_random_bytes(16)`. Vale para cualquier función de `pgcrypto`
en migraciones futuras — no es específico de este spec.

---

## Spec 040 — Canje atómico de entradas 🟢 aplicado y verificado

**Estado:** migración `20260811020000_spec_040_canje_entradas.sql` aplicada a producción el
2026-08-10. `comprador_de`, `redeem_ticket_item` y `peek_ticket_item` creadas. Los 8 puntos
del criterio de cierre verificados por RPC directa (7 dentro de una transacción con
`ROLLBACK`, el de concurrencia con datos committeados y luego borrados). Detalle completo,
incluido un bug de `RETURNING ... INTO` encontrado y corregido durante la verificación, en
`specs/040-canje-atomico-de-entradas.md`.

**A diferencia de 030/031/033/036/038**, este spec no queda con el criterio de cierre
pendiente por falta de datos: se pudo verificar entero porque no depende de una compra real
ni de una sesión HTTP autenticada — `set_config('request.jwt.claims', …)` simula
`auth.uid()` sin pasar por PostgREST. Es el primero de la serie 036-041 que cierra del todo.

---

## Spec 037 — Emisión de entradas al confirmar el pago 🟢 desplegado, falta punta a punta

**Estado:** migración de backfill `20260811051330_spec_037_backfill_entradas.sql` aplicada
(0 filas — coincide con las 0 compras `completed` de producción) y `webhook-mp` versión 5
desplegado con la llamada a `issue_ticket_items` tras confirmar el pago. Confirmado por
Management API que el código desplegado es el del repo (criterio 7).

**Ajuste sobre el documento del spec:** el `UPDATE` de `tickets` en el código real devuelve
un arreglo (`.select('id')`), no una fila (`.single()` como sugería el ejemplo del spec) —
usar `.single()` habría sumado un modo de fallo que el webhook no tenía (error si 0 filas
matchean `preference_id`). La emisión itera el arreglo; en la práctica es 0 o 1 fila, porque
`preference_id` es único por compra.

**Sin verificar de punta a punta** (criterios 1, 2, 3 y 5): piden que Mercado Pago le mande
una notificación real al webhook desplegado, y eso depende del 021 (flujo de compra cerrado)
y el 028 (correo, para no agotar el tope de 2 magic links/hora). La función que este spec
invoca, `issue_ticket_items`, ya tiene sus propios criterios de emisión verificados por RPC
directa en el spec 036 — este spec no los repite, solo confirma que el webhook la llama bien
y que lo desplegado coincide con el repo.

---

## Spec 034 — Editar evento 🟢 implementado, falta verificar en runtime

**Estado:** `updateEvento` en `EventosContext.tsx`, pantalla nueva `EditarEventoScreen.tsx`,
botón "✏️ Editar" en `DetalleEventoScreen.tsx` y ruta `EditarEvento` registrada en las tres
stacks (`CarteleraStack`, `MusicoStack`, `MiLocalStack`). `tsc --noEmit` limpio en `src/` y
`expo export --platform web` compila sin error. No toca migración: reutiliza
`events_update`/`can_edit_event()` del spec 033.

**Bug encontrado implementando:** el código de ejemplo del propio spec no recalculaba
`monto` al cambiar `precio` — mismo bug de "Sin precio" que el spec 021 encontró en la
creación. Corregido: `monto` solo se recalcula cuando `precio` viene en los cambios (evita
pisarlo con `0` en un `UPDATE` que edite otro campo). Detalle en
`specs/034-editar-evento.md`.

**Falta el criterio de cierre en runtime**, mismo bloqueo que 030/031/033/036/038: pide un
`admin` (no `owner`) editando un evento que no creó, y producción solo tiene un
`event_collaborators` (el owner automático). Se puede destrabar sembrando un segundo
colaborador desde `EquipoEventoScreen` — no depende de nada externo, no se hizo en esta
sesión.

---

## Spec 039 — Dashboard de entradas del evento 🟢 implementado, falta verificar en runtime

**Estado:** `react-native-qrcode-svg` + `react-native-svg` instaladas, `useEntradasEvento`
(hook nuevo, no en `EventosContext` — mismo criterio que `useEventoPermisos` del 033),
`EntradasEventoScreen` (contadores, lista de `ticket_items` por folio, QR por entrada,
bloque de compras sin emitir), botón "🎟️ Entradas" en `DetalleEventoScreen`, y
`CrearEventoScreen` navega al dashboard del evento recién publicado. Ruta `EntradasEvento`
registrada en las tres stacks. `tsc --noEmit` limpio en `src/`, `expo export --platform web`
compila (1.6MB → 1.7MB por las dos libs nuevas).

Se borró el comentario de 12 líneas de `MiLocalStack.tsx` que documentaba el hueco del 038
(tal como el 038 dejó anotado que le tocaba a este spec) y se reemplazó por una nota corta
y vigente.

**Falta el criterio de cierre en runtime**, mismo bloqueo que 030/031/033/034/038: producción
tiene 0 tickets (el 037 recién se desplegó, sin una compra real de punta a punta que lo
ejercite) y un solo `event_collaborators`. El render visual del QR en un navegador real
tampoco se verificó — solo se confirmó que el bundle compila con `react-native-svg`. Detalle
completo en `specs/039-dashboard-entradas-evento.md`.

---

## Spec 041 — Escáner de QR en los dos dashboards 🟢 implementado, falta la puerta

**Estado:** `expo-camera` instalada y declarada como plugin en `app.json` con su
`cameraPermission` (iOS exige `NSCameraUsageDescription`); `useCanjeEntrada` (hook nuevo) y
`EscanerQRScreen` (pantalla nueva); ruta `Escaner` registrada en las tres stacks con el mismo
nombre; botón "📷 Escanear entradas" en `EntradasEventoScreen` (con el evento fijado) y en
`PerfilMusicoScreen` / `DashboardLocalScreen` (sin evento — lo pide la pantalla).
`tsc --noEmit` limpio en `src/`; `expo export --platform web` compila (1.7MB → 1.8MB).

**Con esto cierra la serie 036-041 en código.** Los seis specs están escritos y aplicados; lo
que queda de todos ellos es la misma deuda, y es una sola: **nunca hubo una compra real**.

**La decisión de diseño que no estaba en el spec:** el escáner llama a `peek_ticket_item`
antes de `redeem_ticket_item`. El token no dice de qué evento es —eso lo sabe la base—, y la
alternativa barata (precargar los tokens del evento y comparar en el cliente) rechazaría como
"de otro evento" una entrada comprada durante el show. Cuesta dos RPC en el caso bueno y una
sola en todos los rechazos. Efecto secundario que vale por sí solo: un escaneo accidental no
quema una entrada, porque `peek` no escribe. Las otras tres desviaciones (4 s en pantalla para
los rechazos, el resultado `folio_no_existe` de la entrada manual, y dónde quedó el botón)
están en `specs/041-escaner-qr-en-dashboards.md`, sección *Verificación*.

**Lo que falta es la puerta**, y son 7 de los 9 puntos del criterio de cierre. El que importa
más es el 4 — **dos teléfonos escaneando el mismo QR a la vez** —, que es a la vez el criterio
que cierra "que no se pisen entre sí" y el único que la verificación del spec 040 no pudo
hacer de forma estrictamente simultánea (el CLI de `supabase` se cuelga con dos procesos en
paralelo). Necesita HTTPS: no se prueba en `localhost` ni con el dev server por IP de red.

---

## `comienza_at` en la app móvil 🟡 spec FRONTEND sin escribir (8-sep-2026)

`src/` no escribe `events.comienza_at` (`grep comienza src/` da cero): un evento creado desde
la app queda con `fecha`/`hora` en texto y `comienza_at = NULL`. Hasta ahora era cosmético
(la web cae al texto). Con el spec 083, "horas antes del inicio" de una preventa se calcula
contra `comienza_at`, y sin él la preventa **falla cerrado** (se cobra puerta). Hoy no muerde
porque solo la web crea preventas y la web sí escribe `comienza_at` (`libs/fecha.js`) — pero
un evento creado en la app y editado después en la web para agregarle preventas queda con
preventas que nunca se venden. El arreglo es que `mapEventoToDB` (`src/context/EventosContext.tsx`)
arme `comienza_at` desde los inputs, igual que `armarFechaHora` en la web. Va junto con el
spec de `pais` que también le falta a la app (ver el bloqueante de arriba): mismo archivo,
mismo motivo.

---

## Venta en México 🟡 specs 100-101 propuestos (22-sep-2026)

Lo que falta para **encender** la venta en México después de aplicar 100, 101, W-167 y W-168:

1. **La cuenta mexicana de Mercado Pago.** No existe. Con ella: `supabase secrets set
   MERCADOPAGO_ACCESS_TOKEN_MX=… MERCADOPAGO_WEBHOOK_SECRET_MX=…`, verificando antes con
   `GET /users/me` que `site_id` sea `MLM` (spec 101).
2. **Los datos bancarios del creador mexicano.** `FormEvento` (W-082) pide RUT y Cuenta RUT:
   sin CLABE no hay a dónde transferir lo cobrado. Spec propio en la web, antes de encender.
3. **Un spec DATOS de una línea:** `UPDATE paises_cobro SET activo = true WHERE pais = 'MX'`.
4. **V (criterio 6 del 101):** una compra mexicana real — cobra en MXN en la cuenta
   mexicana, el webhook la confirma con `?cuenta=MX`, `confirm-payment` la encuentra.

Deuda que queda declarada:

- ~~`src/context/EventosContext.tsx:57` — la copia móvil de `montoDesdePrecio` tiene el error
  de 100× con precios mexicanos (`"$1,200.00"` → 132.000). La web lo arregla en el W-167 con
  una regla sin rama por país; copiarla cuando se implemente el 095.~~ **Resuelto por el spec
  116** (17-oct-2026): regla de la web + recargo en `src/lib/precio.ts`. Quedan V (116-a)
  (editar precio a `"$1,200.00"` → `monto = 1320`) y V (116-b) (`moneda`/`comienzaAt` llegan a la app).
- `crm_contactos.total_gastado` suma `tickets.monto` sin moneda. Hoy nadie compró en dos
  países; el día que pase, el total mezcla CLP y MXN.

## Flow 🟡 specs 104-105 en producción, Flow apagado (3-oct-2026)

Decisión de Victor: Chile cobra con Mercado Pago **y** Flow (elige el comprador), México solo
con Flow. Specs 104 (DATOS) y 105 (LÓGICA), más `sonopolisWeb` W-189 y W-190.

Lo que falta para **encender** Flow, después de aplicar los cuatro:

1. **Credenciales.** Sandbox primero: cuenta en `sandbox.flow.cl`, y
   `supabase secrets set FLOW_API_URL=https://sandbox.flow.cl/api FLOW_API_KEY_CL=… FLOW_SECRET_KEY_CL=…`.
   Después las de producción de la cuenta chilena (la registrada el 30-sep-2026).
2. **Verificaciones en sandbox** (spec 105):
   - Crear, pagar y confirmar una orden, por `webhook-flow` y por `confirm-payment`.
   - Una orden abandonada queda `cancelled` en la reconciliación (más de 2 h).
   - Una orden anulada (estado 4) queda `cancelled`.
   - Un voucher en efectivo **no** se puede pagar después de los 30 minutos (`timeout`). Si
     se puede, hay que pasar a un `paymentMethod` solo con medios inmediatos.
3. **Un spec DATOS de una línea:**
   `UPDATE pasarelas_cobro SET activo = true WHERE pais = 'CL' AND pasarela = 'flow'`.
4. **México**, además: cuenta de Flow México (alta en el SAT), datos bancarios del creador
   (CLABE, pendiente #30 de la web) y el spec DATOS que encienda `paises_cobro` MX y
   `pasarelas_cobro` MX/flow.

Deuda que queda declarada:

- **La app nativa compra solo con Mercado Pago.** Con un país solo-Flow (México encendido),
  `create-preference` responde 409 `pasarela_inactiva` y la app muestra su error genérico.
  Además la app no mira `se_vende`: muestra el botón de compra en eventos de cualquier país.
- **`webhook-mp` y la rama MP de `confirm-payment` no usan `finalizarTicket`.** El camino de
  MP sigue sin la guarda de monto, y `webhook-mp` sin la guarda de `pending`.
- **El TTL de 30 minutos vive en tres lugares:** `ticket_reserva_ttl()`,
  `RESERVA_TTL_MINUTOS` en `create-preference` y el `timeout` de `create-payment-flow`.
- **La comisión de Flow no está en `monto_a_transferir`.** Igual que la de MP: el 10% de
  recargo la cubre, pero nadie lo verificó con las tarifas de Flow (Chile, y México
  3,25% + $2,50 + IVA).

## Sonópolis Pro con Mercado Pago 🟡 spec 109 en código, sin desplegar (6-oct-2026)

`crear-suscripcion-pro` y `webhook-mp-pro` existen en el repo; nada está desplegado. En orden:

1. `db push` del spec 110 (sus RPC son los que llaman las dos funciones).
2. `supabase functions deploy crear-suscripcion-pro webhook-mp-pro`.
3. **Paso manual en el panel de Mercado Pago** (spec 109): Webhooks de la aplicación de Chile,
   modo productivo, URL `…/functions/v1/webhook-mp-pro?cuenta=CL`, solo eventos **Planes y
   suscripciones**. No marcar «Pagos»: duplicaría hacia esta función los avisos de entradas.
4. Criterios 2-4 del 109: código con sesión de admin, con sesión no admin, firma inválida.
5. **V — ciclo con un cobro real:** suscribirse, ver correr `sonopolis_pro_hasta`, cancelar y
   ver `cancelada`. Cuesta un mes de Pro real.

Deuda que queda declarada:

- **La verificación de firma está duplicada.** `_shared/firmaMP.ts` es copia de la de
  `webhook-mp`, que no se tocó para no arriesgar la confirmación de entradas. Unificarlas es
  un spec aparte.
- **`monto_menor_al_plan` devuelve 500** en `webhook-mp-pro` (regla del spec: todo error del
  RPC salvo `suscripcion_desconocida`). Reintentar no lo arregla; MP insistirá hasta agotar
  sus reintentos y el cobro quedará sin registrar, visible solo en los logs.

## `create-preference` con `origen: 'app'` 🟢 spec 117 desplegado, falta verificar en runtime (17-oct-2026)

1. **Criterio 4 del 117:** con sesión válida, `origen: 'ios'` responde
   `400 { error: 'origen_invalido' }` sin crear ticket. No se probó: hace falta un JWT real.
2. **V (117-a):** compra de prueba con `origen: 'app'` → `GET /checkout/preferences/{id}` muestra
   `back_urls` hacia `https://sonopolis.org/app/volver?compra=…&ref=…`, y `ticket_ref` de la
   respuesta es igual a `tickets.preference_id`. Útil recién con W-245 (`/app/volver`) en la web.
3. **V (117-b):** una compra desde la web (sin `origen`) sigue volviendo a
   `/mis-entradas?compra=success&ref=…`.

## Contextos sin mock 🟢 spec 115 aplicado, falta verificar en runtime (17-oct-2026)

1. **V (115-a):** con el 095 todavía sin aplicar, publicar un evento desde la app muestra
   el `Alert` de error y el evento **no** aparece en la cartelera.
2. **V (115-b):** con la red cortada al abrir la app, la cartelera queda vacía (no muestra
   eventos de muestra) y `useEventos().error` trae el mensaje.

## Paridad con la web 🟢 cadena 114–142 aplicada, falta todo en runtime (17-oct-2026)

Los specs 095, 096 y 114–142 se cerraron con `tsc` y `expo export`: ninguno se probó en un
teléfono. Detalle y porqué en el vault: `02-PROJECTS/Sonópolis/Producto/App/Planes/2026-10-16
Plan — la app al nivel de la web.md` («Pendientes después de la orquestación»).

1. **V (paridad-a):** compra de punta a punta desde un teléfono: Mercado Pago → `/app/volver`
   (W245) → `appall://compra?ref=…` → `confirm-payment` (117, 118).
2. **V (paridad-b):** `appall://invitacion/<token>` abre la app y reclama el local (141).
3. **Build:** no existe `eas.json`; falta la clave de Google Maps para Android (127, paso
   manual de Victor).
4. **Specs candidatos, sin escribir:**
   - DATOS (seguridad, primero): `monto_a_transferir` no comprueba quién llama; cualquier
     sesión ve lo recaudado de cualquier evento.
   - DATOS (después del anterior): recalcular el `monto` con el recargo del 10 % de los
     eventos creados desde la app antes del 116.
   - FRONTEND: botones cancelar/borrar duplicados en `DetalleEventoScreen` tras el 137.
   - FRONTEND (web): «Abrir en la app» en `/invitacion/<token>`, o Universal Links.
   - LÓGICA: entradas sin conexión (tokens guardados en el teléfono).
   - FRONTEND: selector de fecha nativo (hoy `AAAA-MM-DD` a mano en `ModalSolicitud`, 132).
   - FRONTEND: «¿Olvidaste tu contraseña?» directo, como W-228 (hoy se llega por enlace por
     correo + 128).

## Contactos y correo gratis en la app 🟢 spec 184 aplicado, falta verificar en dispositivo (14-nov-2026)

Se cerró con `tsc` y `expo export`: no se probó en un teléfono.

1. **V (184-a):** cuenta **sin Pro** — en Contactos se ve el redactor de correo, la lista con
   «WhatsApp: con Sonópolis Pro» en vez del número y la tarjeta de Pro; un envío de correo
   real llega. Requiere W-276 desplegado en la web: sin él `/api/crm/correo` responde 402.
2. **V (184-b):** cuenta **con Pro** — la pantalla se ve igual que antes del spec 184.

## El muro en los perfiles de la app 🟢 spec 187 aplicado, falta verificar en dispositivo (15-nov-2026)

Se cerró con `tsc` y `expo export`: no se probó en un teléfono ni contra la base.

1. **V (187-a):** perfil de un local con eventos pasados — se ven los flyers en el muro, del
   más nuevo al más viejo.
2. **V (187-b):** con sesión de fan — comentar, ver el comentario con su nombre y borrarlo.
3. **V (187-c):** con sesión del dueño — borrar un comentario ajeno y quitar un correo del muro.

## Géneros en español y errores de cuenta 🟢 spec 194 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc` y `node`: no se probó en un teléfono ni contra Supabase.

1. **V (194-a):** al crear o editar un evento y un perfil de banda, el selector de géneros
   muestra «Metal», «Pop Latino», «Urbano», y buscar «romantico» encuentra «Romántico».
2. **V (194-b):** con las pantallas del spec 203 — crear cuenta con un correo que ya existe
   muestra el mensaje de cuenta existente y no «revisa tu correo».
3. **Deuda:** quitar `signIn` y `signUp` de `AuthContext` (marcados `@deprecated`) cuando
   queden sin llamadores, desde el spec 203.

## Invitaciones a Sonópolis desde la app 🟡 spec 190 aplicado (lógica), falta verificar en dispositivo (28-nov-2026)

Llega con las pantallas del spec 199.

1. **V (190-a):** invitar una banda desde la app — llega el correo con el enlace `/unete/<token>`.
2. **V (190-b):** como músico, invitar al dueño de un local que registró — llega el correo con el
   enlace `/invitacion/<token>`.

## Pantallas de invitación a Sonópolis 🟢 spec 199 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, `expo export` web y `grep`: no se probó en navegador, en teléfono ni contra las
rutas de invitación.

1. **V (199-a):** como local, crear un evento con una banda nueva (ficha) y su correo: llega el
   correo con `/unete/<token>`, y en la edición la banda sale «Invitada: <correo>» con Reenviar /
   Cambiar correo / Cancelar.
2. **V (199-b):** como músico, crear un evento en un local nuevo con el correo del local: llega el
   correo con `/invitacion/<token>`; en la edición aparece «Invita a <local> a Sonópolis».
3. **V (199-c):** panel del local: «Enviar invitación a Sonópolis» manda la invitación y la lista
   la muestra «Pendiente»; «Cancelar» la saca.
4. **V (199-d):** en el build web de Expo, el modal abre y cierra y los mensajes se ven.

Hueco: la línea «Invitación enviada» va en el `Alert` «Evento publicado», que en el build web no
se muestra (los fallos sí, en texto rojo sobre el botón). Si se quiere ver en web, es spec nuevo.

## Punto de la portada en la app 🟢 spec 192 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc` y `npx tsx`: no se probó en un teléfono ni contra la base.

1. **V (192-a):** `usePerfilMusico` de un músico que ajustó su portada en la web trae
   `portada` distinto de `50, 50`.
2. **V (192-b):** `guardarPuntoPortadaLocal` con una cuenta que no es dueña devuelve «Solo el
   dueño puede ajustar esta portada.».
3. **V (192-c):** cambiar la foto desde `EditarPerfilBandaScreen` deja el punto en `50, 50`
   (trigger de W-344 sobre el `upsert`).

## Ubicación del local con pin 🟢 spec 191 aplicado (lógica), falta verificar en runtime (28-nov-2026)

Se cerró con `tsc` y `tsx`: no se probó contra la web, la base ni un teléfono. La pantalla es el spec 200.

1. **V (191-a):** con sesión, `buscarUbicacion` contra la web de producción devuelve un punto para
   una dirección real y `coincide: false` para «calle 124 #1040, Peñalolén».
2. **V (191-b):** crear un local nuevo con pin desde la app (spec 200): después de `crearDireccion`,
   `venues.lat`/`lng` y la fila activa de `venue_addresses` tienen el mismo pin.
3. **V (191-c):** `guardarUbicacionLocal` con una cuenta que no es dueña del local devuelve «Solo el
   dueño del local puede mover su ubicación».

## La banda como cuenta de músico en la app 🟢 spec 188 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc` y `node`: no se probó en un teléfono ni contra la base.

1. **V (188-a):** fan que sigue a una banda con cuenta (p. ej. Felio Saud) ve en su feed un evento
   donde es `musico_id` y otro donde es banda adicional.
2. **V (188-b):** comprar una entrada de un evento con `musico_id`, sin local y con Pro: el opt-in
   sale a nombre de la banda.
3. **V (188-c):** Admin → CRM: los eventos activos de una banda con cuenta cuentan aquellos donde
   es principal o adicional.
4. **V (188-d):** músico con un evento creado por un local donde es banda: aparece en «Ventas» con
   sus entradas.

Deuda: borrar `buscarArtistas`, `crearArtista` y `ArtistaBreve` (`@deprecated` en
`src/lib/artistas.ts`): con el spec 198 aplicado (28-nov-2026) ya nadie los usa.

## Números del panel en la app 🟢 spec 195 aplicado (lógica), falta verificar contra la base (28-nov-2026)

Se cerró con `tsc` y `tsx`: no se probó contra la base ni en un teléfono. Las pantallas son el spec 204.

1. **V (195-a):** con la sesión de un local con eventos de colaboración (creados por una banda en
   su local), las ventas de esos eventos sí aparecen (`tickets_select_event_team`).

Deuda: `totalesPorMoneda` (`src/lib/panel.ts`) es copia de `formatearTotales`
(`src/hooks/useAdminPagos.ts`); moverlas a un solo módulo sin imports de Supabase.

## Números del panel en las pantallas 🟢 spec 204 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, `expo export --platform web` y `grep`: las pantallas no se abrieron.

1. **V (204-a):** local con una solicitud pendiente de una banda: «Por responder» en 1 y
   destacado, la solicitud en «Solicitudes de bandas»; «Aceptar» la saca de la lista y en
   `SolicitudesScreen` figura aceptada.
2. **V (204-b):** local con ventas en un evento creado por una banda en su local: aparecen en
   «Ventas recientes» y en «Vendidas por evento».
3. **V (204-c):** «Cobrado en {mes}» cuenta una venta del último día del mes a las 22:00 en
   Chile en ese mes, no en el siguiente.
4. **V (204-d):** músico con un evento pasado sin cerrar: «Próximos shows» no dice «Es hoy».
5. **V (204-e):** las dos pantallas en tema claro y oscuro.

Falta: el panel del local no vuelve a leer al regresar de otra pantalla (`usePanel` lee al
montar y al cambiar los eventos; expone `recargar`, que nadie llama). Responder en
«Solicitudes» y volver deja «Por responder» sin actualizar. El del músico sí relee, porque su
pantalla se vuelve a montar al recibir el foco.

## El admin edita como el dueño en la app 🟢 spec 197 aplicado (lógica), falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, `node` y `grep`: no se probó contra la base. Se prueba con las pantallas del
spec 206 (sesión del admin, eventos y fichas de prueba, logout con `scope: 'local'` al terminar,
sin cuentas de terceros).

1. **V (197-a):** guardar el perfil de una cuenta de músico ajena cambia los datos y deja una fila
   en `admin_ediciones`.
2. **V (197-b):** conectar una ficha suelta con una cuenta: la ficha desaparece y sus eventos salen
   en el perfil del músico.
3. **V (197-c):** cambiar la banda principal y el local de un evento; agregar y quitar una banda
   adicional.
4. **V (197-d):** un dueño de evento que no es admin sigue igual (sin «Equipo» de más ni bloque de
   admin).

## Bandas adicionales del evento en la app 🟢 spec 189 aplicado (lógica), falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, `node` y `grep`: no se probó contra la base. Llega con las pantallas del
spec 198.

1. **V (189-a):** abrir en la app un evento creado en la web con dos bandas y ver las dos en la
   ficha.
2. **V (189-b):** crear en la app un evento con una banda adicional: queda la fila en
   `event_artists` y la web la muestra.

## Cartelera: conteos, días con nombre y vacío 🟢 spec 205 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, `expo export --platform web` y `grep`: la pantalla no se abrió.

1. **V (205-a):** con eventos hoy y el finde, los números de «Hoy», «Finde» y «Esta semana»
   coinciden con lo que se ve al tocar cada uno, también con un género elegido.
2. **V (205-b):** un externo de hoy y uno de mañana muestran las insignias «HOY» y «MAÑANA»,
   la cantidad por día y la hora en cada tarjeta.
3. **V (205-c):** «Hoy» + un género sin eventos hoy dice «Hoy no hay {género} en Chile»,
   «Ver {género} en otras fechas» lleva a «Todos» con el género puesto, y aparece «Lo próximo
   de {género}».
4. **V (205-d):** las dos vistas en tema claro y oscuro.

## Próximos eventos y «Cómo llegar» en los perfiles 🟢 spec 193 aplicado (lógica), falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc` y `tsx`: no se probó contra la base ni en un teléfono. Las pantallas son el spec 202.

1. **V (193-a):** `useProximosEventos('musician', id, 3)` de una banda que solo figura como banda
   adicional (`event_artists`) de un evento futuro lo devuelve.
2. **V (193-b):** la misma consulta para una banda con cuenta que es `musico_id` de un evento creado
   por un local lo devuelve.

Deuda: el enlace de Google de `enlacesComoLlegar` (`src/lib/perfil.ts`) duplica `urlComoLlegar`
(`src/lib/mapa.ts`); unificarlos.

## Errores bajo el campo y «Correo» 🟡 spec 203 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, `expo export` y `grep`. Probar en la web de la app (export servido) y en un
teléfono.

1. **V (203-a):** entrar con `ana.rojas@gmail` muestra el error bajo el correo, sin llamar a la
   base; con contraseña incorrecta, «Correo o contraseña incorrectos» bajo la contraseña.
2. **V (203-b):** crear cuenta sin nombre muestra «Falta el nombre»; con un correo que ya tiene
   cuenta, el aviso sobre el botón (cubre V 194-b); con un correo nuevo, «Revisa tu correo para
   confirmar la cuenta.» en lugar del formulario.
3. **V (203-c):** «¿Olvidaste tu contraseña?» con `ana@` muestra el error nuevo bajo el campo.
4. **V (203-d):** en el panel del local y del músico, el botón «✉️ Correo» abre la pantalla
   titulada «Correo».
5. **Deuda:** `signIn` y `signUp` de `AuthContext` ya no tienen llamadores; se pueden quitar
   (anotado en el spec 194, fuera del alcance del 203).

## La confirmación de compra con el talón 🟢 spec 207 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, build web, `grep` y `node`: no se probó en un teléfono ni contra la base.

1. **V (207-a):** compra de 1 entrada con sesión (pago de prueba): talón con QR, folio «#001» y
   «Sin usar», sin saltar a Mis entradas; el escáner lee ese QR. Probar el retorno nativo con
   `status=success`.
2. **V (207-b):** pack con un destinatario: solo el talón del comprador y «Enviamos la entrada 2 a …».
3. **V (207-c):** compra como invitado: sin talones, mensaje de siempre y redirect a los 8 s.
4. **V (207-d):** evento de México desde un teléfono en Chile: la fecha corta es la del afiche
   (revisar que Hermes la formatee; si falla queda la línea anterior).
5. **V (207-e):** tema claro y oscuro: el QR sigue oscuro sobre blanco.
6. **Pendiente:** anotar en el spec 126 «redirect acotado por el spec 207».
7. **Riesgo:** `getPackDeTicket` devuelve destinatarios vacíos si falla; en un pack se verían
   también los QR de los destinatarios.

## Spec 200 — Pin del local al crear el evento y al editar el local (28-nov-2026)

Se cerró con `tsc`, `expo export` web y lectura del código: no se probó en un teléfono.

1. **V (200-a):** iPhone: crear un evento con local nuevo, «¿Es aquí?», «Sí, es aquí»; el local
   aparece en el mapa de Locales en ese punto.
2. **V (200-b):** Android con clave: «Ajustar pin», arrastrar fuera del círculo → vuelve al borde
   y sale «El pin solo se mueve hasta 150 m»; «Ubicar a mano» y tocar el mapa pone el pin.
3. **V (200-c):** «calle 124 #1040», Peñalolén → «Buscamos «calle 124 #1040» y el mapa encontró «…»».
4. **V (200-d):** dueño de Quintal Clandesta en «Editar local» → «Ajustar pin» → «Ubicar a mano» →
   guardar; activar después la misma dirección no borra el pin.
5. **V (200-e):** build web: crear con «Continuar sin ubicación» funciona y el local queda sin pin.
6. **V (200-f):** «Corregir» y «Corregir dirección» dejan el foco en el campo Dirección (el segundo
   espera 400 ms a que cierre el modal).
7. **Riesgo:** si un intento de publicar falla con el local ya creado, cambiar la dirección y
   confirmar otro pin no actualiza ese local (la dirección ya tenía este comportamiento).

## Bandas al crear el evento y enlaces a su perfil 🟢 spec 198 aplicado, falta verificar en dispositivo (28-nov-2026)

Se cerró con `tsc`, `expo export --platform web` y `grep`: las pantallas no se abrieron.

1. **V (198-a):** como local, crear un evento con «Felio Saud» (cuenta) de principal y una banda
   nueva de adicional: Felio sale con «En Sonópolis», el título es «Felio Saud + <banda nueva>», el
   evento aparece en el perfil de Felio y Felio queda admin.
2. **V (198-b):** como músico con nombre en su perfil, «Soy yo» en «Artista» y en «Otras bandas»;
   con el nombre vacío, el botón desactivado.
3. **V (198-c):** ficha de un evento con dos bandas: «Tocan» con un chip por banda (legible en claro
   y en oscuro); tocar la cuenta abre su perfil en la pestaña Locales.
4. **V (198-d):** ficha de un evento con una sola banda con cuenta: fila «Banda» antes de «Lugar».
5. **V (198-e):** tarjeta de un evento con `musicoId` en el panel del local, del músico y del fan:
   «Ver banda ›» abre el perfil sin abrir además la ficha.

Hueco: la Cartelera dibuja `EventoDestacado`, no `TarjetaEvento`, así que ahí no sale «Ver banda ›».
Si se quiere, es spec nuevo.

## Spec 201 — Respetar el punto de la portada y «Ajustar portada» (28-nov-2026)

Se cerró con `tsc`, `expo export` web y lectura del código: no se probó en navegador ni en teléfono.

1. **V (201-a):** ficha de un músico con portada ajustada en la web (Felio Saud): la app muestra el
   mismo encuadre que la web; el directorio también.
2. **V (201-b):** cuenta del músico: «Ajustar portada», arrastrar la foto hacia abajo → se ve más de
   arriba; «Guardar» → la ficha muestra el nuevo encuadre al volver.
3. **V (201-c):** cambiar la foto sin guardar → «Guarda la foto nueva para ajustar su encuadre.»;
   guardar el formulario → la ficha centra la foto nueva.
4. **V (201-d):** dueño de un local: ajustar y guardar; la ficha web en el celular muestra ese punto.
5. **V (201-e):** build web en computador: el marco del modal usa todo el ancho, así que en una
   ventana ancha puede quedar tan alto que «Guardar» no se vea (el modal no tiene scroll).

## Spec 202 — Próximos eventos, evento en cartelera sobre el muro y «Cómo llegar» (28-nov-2026)

Se cerró con `tsc`, `expo export` web y lectura del código: no se probó en navegador ni en teléfono.

1. **V (202-a):** ficha de una banda con eventos futuros (también uno donde es banda adicional): se
   ven en «Próximos eventos» con el bloque de fecha y el más próximo destacado sobre el muro con
   «● En cartelera · …»; tocar «Ver evento» abre la ficha del evento.
2. **V (202-b):** ficha de un local con un evento hoy que ya empezó: aparece destacado y no se
   repite como flyer en el muro.
3. **V (202-c):** iPhone: «Cómo llegar» muestra las tres opciones; Android y web, sin «Mapas de
   Apple»; Waze abre la app si está instalada.
4. **V (202-d):** una banda sin eventos futuros: no aparecen ni la sección ni la tarjeta destacada.

## Spec 206 — El admin edita como el dueño: pantallas (28-nov-2026)

Se cerró con `tsc`, `expo export` web y `grep`: no se abrió ninguna pantalla ni se probó contra la
base. Recorrido con la sesión del admin, sobre cuentas, fichas y eventos de prueba, logout con
`scope: 'local'` al terminar, sin cuentas de terceros. Cubre también V (197-a) a (197-d).

1. **V (206-a):** Admin → CRM → una cuenta de músico → «Editar perfil»: aviso de admin, cambiar bio y
   avatar, guardar; la ficha pública muestra lo nuevo.
2. **V (206-b):** Admin → Locales → «Editar perfil»: cambiar horario, agregar y activar una
   dirección; la ficha pública la muestra.
3. **V (206-c):** Admin → Músicos: «Conectar» desde una sugerencia y desde la ficha; unir dos fichas
   de prueba.
4. **V (206-d):** Admin → Eventos → «Editar» en un evento ajeno: cambiar banda principal (guardar no
   pisa el nombre), agregar y quitar una adicional, cambiar el local.
5. **V (206-e):** cuenta de músico normal: «Editar perfil» y «Editar local» iguales, sin bloque
   «Bandas y local».

Detectado al aplicar (addenda del spec 206): el texto «no se pueden cambiar desde acá» también lo ve
el admin; un borrador ajeno puede abrir como «Evento no encontrado»; la lista «Eventos» del admin no
relee al volver.

## «Pago pendiente» con salida 🟢 spec 219 aplicado, falta verificar en dispositivo (24-dic-2026)

Se cerró con `tsc`, `expo export` web y `grep`: no se abrió la pantalla ni se hizo una compra.

1. **V (219-a):** cerrar el navegador sin pagar, tocar «Reabrir», pagar: la pantalla pasa a éxito
   con el talón.
2. **V (219-b):** «¿Problemas con el pago? Escríbenos» en iPhone y en Android: abre WhatsApp con el
   evento y el código de compra (sin enviar el mensaje).
3. **V (219-c):** compra con Flow: el botón y el texto de espera dicen «Flow».
4. **V (219-d):** en web, «Reabrir» abre la pasarela también con el bloqueo de ventanas activo.

## Bandas y local para quien edita 🟢 spec 221 aplicado, falta verificar en dispositivo (24-dic-2026)

Se cerró con `tsc`, `expo export` web, `grep` y SQL en la base local: no se abrió la pantalla.
Con cuentas y eventos propios, logout con `scope: 'local'` al terminar. Reemplaza la mitad
«sin bloque «Bandas y local»» de **V (206-e)**.

1. **V (221-a):** owner → «Editar» su evento: el bloque dice «Bandas y local»; agrega y quita una
   banda, cambia el local y crea uno nuevo con pin (con correo propio, ver si llega la invitación).
2. **V (221-b):** editor → dice «Bandas», sin local ni «Cambiar» en la principal; agrega una banda
   (y crea una ficha nueva) y quita otra; su propia cuenta lleva «(tú)» y no tiene «Quitar».
3. **V (221-c):** admin → cambia banda principal y local en un evento ajeno.

Detectado al aplicar, sin corregir:

- Al cambiar a un local de **otro país**, el formulario conservaba el país anterior: resuelto con el spec 222.
- Un músico dueño del local que registró no podía marcar su pin en la app: resuelto con el spec 223.
- **V (223-a):** en el teléfono, un músico dueño de un local abre «Editar» en su evento, mueve el pin en
  «Dónde» y el punto nuevo se ve en la ficha del local.

## Cosas menores, anotadas para no perderlas

- Un deploy de Vercel quedó en estado **Error** (2026-08-06, ~23h antes del deploy actual). Nunca se revisaron sus logs
- El dashboard de Vercel tiene `buildCommand: npm run vercel-build` y output `public`, que no coinciden con el proyecto. Es inocuo porque `vercel.json` los sobrescribe, pero confunde a quien edite desde el dashboard
- `create-preference` usa `currency_id: 'CLP'`. Verificado correcto: la cuenta MP es `site_id: MLC` (Chile)
- **El filtro de género de `CarteleraScreen` (spec 056) queda peor que el de `sonopolisWeb`.**
  Ofrece los 174 géneros del listado cerrado completo en vez de derivar las opciones de los
  eventos que hay en pantalla — con pocos eventos cargados, la mayoría no devuelve nada.
  `sonopolisWeb/components/Cartelera.js` ya resolvía esto bien (opciones dinámicas, mismo
  criterio que sus filtros de local/comuna), pero el spec 056 se escribió antes de tocar ese
  repo. Ver el addendum del 2026-08-25 en `specs/056-frontend-picker-genero.md`. Recalibrar
  es spec nuevo (siguiente número libre) si Victor lo pide.

## Spec 211 — lo que el admin de la app no puede leer de los módulos (24-dic-2026)

La web lee con `service_role` o con variables del servidor; la app solo tiene la sesión del admin. Faltan:

- Si cada módulo está encendido en el servidor y qué variable falta (por eso el spec 216 no deja **poner**
  un módulo a la venta, solo quitarlo).
- Mensajes de WhatsApp de toda la plataforma.
- Avisos de WhatsApp enviados a mano y publicaciones de redes de cada tenant.

Cubrirlos pide una ruta nueva de admin en `sonopolisWeb` y un spec de app que la lea.

