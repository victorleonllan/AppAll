# Spec 210 — Programar el aviso de WhatsApp de un evento (lógica)

> Estado: **aplicado en el repo** (2026-12-24) — `tsc` sin errores; 15/15 tests de la web contra el port; 53.760 comparaciones iguales a la web; hook probado con 200, 404, 402, 409, 500 y 503 simulados. No está en producción.
> Capa: LÓGICA. `src/lib/programarAviso.ts` (nuevo), `src/lib/whatsappProgramados.ts` (nuevo), `src/hooks/useProgramarWhatsApp.ts` (nuevo).
> Depende de: spec 208.
> Hermano en la web: `libs/programarAviso.js` y `/api/whatsapp/programados` (W-372), datos de `components/modulos/PaginaModulo.js` y `ProgramarWhatsApp.js` (W-375).

> **En una frase:** la app lee los avisos programados y su cupo, dice qué fechas sirven, y programa o
> cancela un aviso por la misma ruta de la web.

No tiene relación con la automatización de Quintal Clandesta: no se lee, no se copia y no se toca.

## Decisión

### `src/lib/programarAviso.ts` (puro; la zona sale de `PAISES` en `../constants/paises`)

- `validarProgramacion({ programadoPara, evento, ahora })` y `opcionesDeFecha(evento, ahora)`: port exacto,
  mismos mensajes y límites. `evento` es `{ comienzaAt?: string | null; pais?: string | null; status?: string }`.
- `zonaDelEvento(pais)`, `ciudadDelHuso(zona)` (`Santiago`, `Ciudad de México`; si no, la zona).
- `mensajeDelAviso({ artista, local, fecha, eventoId })`: copia del texto de `WHATSAPP_TEMPLATES.eventoNuevo`
  de `sonopolisWeb/libs/constants.js`: «Nuevo evento en Sonópolis: {artista} en {local}, {fecha}. Entradas:
  {link}», con link `https://sonopolis.org/cartelera/<id>` (`URL_WEB`). El texto no se edita: es una
  plantilla aprobada por Meta.
- `cuandoEs(iso, pais)`: día y hora en el huso del evento. Reusar `formatearProgramada` de
  `./redes/horario`; la fecha escrita a mano se convierte con `aISOEnZona` del mismo archivo. No se
  duplica nada de `horario.ts`.

### `src/lib/whatsappProgramados.ts` (con `llamarApiWeb`)

`interface AvisoProgramado { id, eventoId, segmento, programadoPara, estado, error, recipientsCount, enviadoAt, evento: { artista, pais } | null }`
con `estado: 'programado' | 'enviando' | 'enviado' | 'fallido' | 'cancelado'`; los nombres exactos se copian
del mapeo de `sonopolisWeb/libs/data/whatsappProgramados.js`. `CupoWhatsApp` igual, desde `getCupoWhatsApp`.

- `getProgramados(tipo, tenantId?)` → `GET /api/whatsapp/programados?tenantType=…[&tenantId=…]` →
  `{ avisos, cupo }`. Con `tenantId` es la lectura del admin (spec 211).
- `programarAviso({ eventoId, segmento, programadoPara })` → `POST`. `cancelarProgramado(id)` → `DELETE /[id]`.
- La web en producción todavía no tiene la ruta. Un **404 del `GET`** se traduce en
  `{ avisos: [], cupo: null, disponible: false }`; en los demás casos `disponible: true`.

### `src/hooks/useProgramarWhatsApp.ts`

`useProgramarWhatsApp(tenant: TenantCrm | null)` → `{ cargando, error, disponible, avisos, cupo, eventos, conteos, recargar, programar, cancelar, ocupado }`.

- `eventos`: los mismos filtros que `SeccionWhatsApp` de la web: la sesión es `owner` en
  `event_collaborators`, publicados, `comienza_at` a más de 10 minutos, y `resolverTenantDelEvento` (spec
  208) da este mismo tenant. Se leen con `mapEventoFromDB` y salen ordenados por fecha. Se quitan los que
  ya tienen un aviso `programado` o `enviando`.
- `conteos`: `contarPorSegmento` (`useContactosCrm`) sobre `crm_contactos`, como `useAvisoWhatsApp`; `null`
  si falla, para que la pantalla no diga 0.
- `programar` y `cancelar` devuelven `{ tipo: 'ok' } | { tipo: 'no_conectado'; mensaje } | { tipo: 'error'; mensaje }`
  (503 = Kapso sin conectar, igual que `useAvisoWhatsApp`) y siempre recargan.
- Un tenant sin el módulo `whatsapp` no consulta nada.

## Criterios de aceptación

1. `npx tsc --noEmit 2>&1 | grep -v "supabase/functions"` sin errores.
2. Con `npx tsx`, los casos de `sonopolisWeb/tests/programarAviso.test.mjs` contra el port, y el mismo
   resultado que la web con las mismas entradas (Chile y México, 10 días, 2 días y 3 horas, cambio de hora).
3. Con `llamarApiWeb` simulado: 200, 404 del `GET`, 402, 409 y 503.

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

- **El 404 del `GET` solo se ve como 404 en el teléfono.** En el build web de la app la llamada es de otro
  origen y lleva `Authorization`, así que el navegador manda antes un `OPTIONS`. Producción responde 404 a
  ese `OPTIONS` (comprobado con `curl`), el preflight falla y `fetch` lanza un error de red sin status. Ahí
  la pantalla mostraría «No pudimos conectar con Sonópolis…» en vez de `disponible: false`. Deducido de las
  reglas de CORS; no se probó en un navegador. Dura hasta que la web publique la ruta (W-372); no se cambió
  el código.
