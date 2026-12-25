// Spec 213 — programar el aviso de WhatsApp de un evento, en la pantalla del módulo.
// Hermana de `components/modulos/ProgramarWhatsApp.js` de la web (W-375), mismos textos.
// Las horas van siempre en el huso del evento, no en el del teléfono.
//
// La app no sabe si Kapso está encendido (en la web es una variable del servidor): el
// botón se ofrece y, apagado, el 503 llega como `no_conectado` y se muestra en gris.

import { useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { useProgramarWhatsApp, ResultadoProgramar } from '../../hooks/useProgramarWhatsApp';
import {
  SEGMENTOS_BROADCAST,
  SEGMENTO_BROADCAST_DEFAULT,
  SegmentoBroadcast,
} from '../../hooks/useAvisoWhatsApp';
import type { TenantCrm } from '../../hooks/useTenantCrm';
import type { AvisoProgramado, CupoWhatsApp } from '../../lib/whatsappProgramados';
import {
  ClaveOpcion,
  ciudadDelHuso,
  cuandoEs,
  mensajeDelAviso,
  opcionesDeFecha,
  validarProgramacion,
  zonaDelEvento,
} from '../../lib/programarAviso';
import { aISOEnZona } from '../../lib/redes/horario';
import { fechaHoraValidas } from '../../lib/fecha';
import { confirmar } from '../../lib/confirm';
import { CampoFecha, CampoHora } from '../CampoFecha';
import { spacing, borderRadius, fontSize, Paleta } from '../../theme';
import { useTema } from '../../context/TemaContext';
import { useEstilos } from '../../hooks/useEstilos';
import type { Evento } from '../../types';

const OTRA = 'otra';
const EVENTOS_A_LA_VISTA = 5;

type Programar = ReturnType<typeof useProgramarWhatsApp>;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** El resultado de una escritura, y en qué tarjeta se muestra. */
type Resultado = { donde: 'formulario' | 'lista'; tipo: ResultadoProgramar['tipo']; texto: string };

function aResultado(donde: Resultado['donde'], r: ResultadoProgramar, exito: string): Resultado {
  return { donde, tipo: r.tipo, texto: r.tipo === 'ok' ? exito : r.mensaje };
}

export default function ProgramarWhatsApp({ tenant }: { tenant: TenantCrm }) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const datos = useProgramarWhatsApp(tenant);
  // Vive aquí y no en cada tarjeta: sobrevive a que la relectura cambie lo que se muestra.
  const [resultado, setResultado] = useState<Resultado | null>(null);

  if (datos.cargando) {
    return (
      <Seccion titulo="Programar un aviso">
        <ActivityIndicator color={colores.accent} />
        <Text style={styles.tenue}>Cargando…</Text>
      </Seccion>
    );
  }

  const fallo = datos.error && (
    <>
      <Text style={styles.error}>{datos.error}</Text>
      <TouchableOpacity style={styles.botonSecundario} onPress={datos.recargar} accessibilityRole="button">
        <Text style={styles.textoSecundario}>Reintentar</Text>
      </TouchableOpacity>
    </>
  );

  // Con avisos ya en pantalla se quedan; sin ellos, solo el error.
  if (datos.error && datos.avisos.length === 0) {
    return (
      <Seccion titulo="Programar un aviso">
        {resultado && <LineaResultado resultado={resultado} />}
        {fallo}
      </Seccion>
    );
  }

  return (
    <>
      <Seccion titulo="Programar un aviso">
        {fallo}
        {datos.disponible ? (
          <Formulario nombreTenant={tenant.nombre} datos={datos} onResultado={setResultado} />
        ) : (
          <Text style={styles.tenue}>Programar avisos todavía no está disponible.</Text>
        )}
        {resultado?.donde === 'formulario' && <LineaResultado resultado={resultado} />}
      </Seccion>
      <Seccion titulo="Tus avisos">
        <Avisos datos={datos} onResultado={setResultado} />
        {resultado?.donde === 'lista' && <LineaResultado resultado={resultado} />}
      </Seccion>
    </>
  );
}

function Formulario({
  nombreTenant,
  datos,
  onResultado,
}: {
  nombreTenant: string;
  datos: Programar;
  onResultado: (r: Resultado | null) => void;
}) {
  const styles = useEstilos(crearEstilos);
  const { eventos, conteos, cupo, ocupado, programar } = datos;
  const [eventoId, setEventoId] = useState<string | null>(null);
  const [verTodos, setVerTodos] = useState(false);
  const [segmento, setSegmento] = useState<SegmentoBroadcast>(SEGMENTO_BROADCAST_DEFAULT);
  const [opcion, setOpcion] = useState<ClaveOpcion | typeof OTRA | null>(null);
  const [fecha, setFecha] = useState('');
  const [hora, setHora] = useState('');
  // `ocupado` del hook también se prende al cancelar: el texto del botón es solo de acá.
  const [programando, setProgramando] = useState(false);

  const evento: Evento | null = eventos.find((e) => e.id === eventoId) ?? eventos[0] ?? null;
  const zona = zonaDelEvento(evento?.pais);
  const opciones = opcionesDeFecha(evento);
  const sugerida =
    opcion === OTRA ? null : (opciones.find((o) => o.clave === opcion) ?? opciones[0] ?? null);
  const clave = sugerida?.clave ?? OTRA;
  const escrita = fechaHoraValidas(fecha, hora) ? aISOEnZona(fecha, hora, zona) : null;
  const programadoPara = sugerida ? sugerida.programadoPara : escrita;

  const personas = conteos?.[segmento] ?? 0;
  // `mensual: null` es sin tope; `cupo: null`, que no se pudo leer (se revisa al enviar).
  const conTope = cupo !== null && cupo.mensual !== null;
  const sinCupo = conTope && personas > cupo.disponibles;
  const invalida =
    evento && programadoPara ? validarProgramacion({ programadoPara, evento }) : null;
  const puede = Boolean(
    evento && programadoPara && !invalida && personas > 0 && !sinCupo && !ocupado
  );

  const elegirEvento = (id: string) => {
    setEventoId(id);
    setFecha('');
    setHora('');
    onResultado(null);
  };

  const pedirConfirmacion = () => {
    if (!evento || !programadoPara) return;
    // Lo que se confirma queda fijo: es lo que se manda.
    const pedido = { eventoId: evento.id, segmento, programadoPara };
    const mensaje =
      `El aviso de ${evento.artista} le llega a ${plural(personas, 'persona', 'personas')} el ` +
      `${cuandoEs(programadoPara, evento.pais)}. Una vez que sale no se puede deshacer.`;

    confirmar(
      { title: '¿Programar este aviso?', message: mensaje, confirmText: 'Programar', cancelText: 'Volver' },
      async () => {
        onResultado(null);
        setProgramando(true);
        const r = await programar(pedido);
        setProgramando(false);
        if (r.tipo === 'ok') {
          setEventoId(null);
          setOpcion(null);
          setFecha('');
          setHora('');
        }
        onResultado(aResultado('formulario', r, 'Aviso programado'));
      }
    );
  };

  const visibles = verTodos ? eventos : eventos.slice(0, EVENTOS_A_LA_VISTA);

  return (
    <>
      <Grupo titulo="Evento">
        {!evento && <Text style={styles.tenue}>No tienes eventos próximos sin aviso</Text>}
        {visibles.map((e) => (
          <Opcion
            key={e.id}
            etiqueta={`${e.artista} — ${cuandoEs(e.comienzaAt!, e.pais)}`}
            elegida={e.id === evento?.id}
            deshabilitada={ocupado}
            onPress={() => elegirEvento(e.id)}
          />
        ))}
        {!verTodos && eventos.length > EVENTOS_A_LA_VISTA && (
          <TouchableOpacity style={styles.enlace} onPress={() => setVerTodos(true)} accessibilityRole="button">
            <Text style={styles.textoEnlace}>Ver todos</Text>
          </TouchableOpacity>
        )}
      </Grupo>

      <Grupo titulo="A quién">
        {SEGMENTOS_BROADCAST.map((s) => {
          const n = conteos?.[s.value] ?? 0;
          return (
            <Opcion
              key={s.value}
              etiqueta={s.label}
              dato={conteos ? String(n) : '—'}
              elegida={segmento === s.value}
              deshabilitada={n === 0 || ocupado}
              onPress={() => setSegmento(s.value)}
            />
          );
        })}
        {!conteos && (
          <Text style={styles.error}>No pudimos contar tus contactos. Vuelve a intentarlo.</Text>
        )}
      </Grupo>

      {evento && (
        <Grupo titulo="Cuándo">
          {opciones.map((o) => (
            <Opcion
              key={o.clave}
              etiqueta={o.etiqueta}
              dato={cuandoEs(o.programadoPara, evento.pais)}
              elegida={clave === o.clave}
              deshabilitada={ocupado}
              onPress={() => setOpcion(o.clave)}
            />
          ))}
          <Opcion
            etiqueta="Elegir fecha y hora"
            elegida={clave === OTRA}
            deshabilitada={ocupado}
            onPress={() => setOpcion(OTRA)}
          />
          {clave === OTRA && (
            <View style={styles.campos}>
              <CampoFecha
                value={fecha}
                onChange={setFecha}
                placeholder="AAAA-MM-DD"
                minimo={new Date()}
                disabled={ocupado}
                style={styles.input}
              />
              <CampoHora
                value={hora}
                onChange={setHora}
                placeholder="HH:MM"
                disabled={ocupado}
                style={styles.input}
              />
            </View>
          )}
          <Text style={styles.nota}>Las horas son las del evento (hora de {ciudadDelHuso(zona)}).</Text>
          {invalida && <Text style={styles.error}>{invalida}</Text>}
        </Grupo>
      )}

      {evento && (
        <Grupo titulo="Así va a llegar">
          <Text style={styles.mensaje}>
            {mensajeDelAviso({
              artista: evento.artista,
              local: evento.venueName ?? nombreTenant,
              fecha: fechaDelMensaje(evento),
              eventoId: evento.id,
            })}
          </Text>
          <Text style={styles.nota}>El texto no se edita: es una plantilla aprobada por Meta.</Text>
        </Grupo>
      )}

      {conTope && personas > 0 && (
        <Text style={sinCupo ? styles.cupoSinSaldo : styles.cupo}>{textoCupo(personas, cupo)}</Text>
      )}

      <TouchableOpacity
        style={[styles.botonPrimario, !puede && styles.botonPrimarioDeshabilitado]}
        onPress={pedirConfirmacion}
        disabled={!puede}
        accessibilityRole="button"
        accessibilityState={{ disabled: !puede }}
      >
        <Text style={styles.textoPrimario}>{programando ? 'Programando…' : 'Programar aviso'}</Text>
      </TouchableOpacity>
    </>
  );
}

function Avisos({ datos, onResultado }: { datos: Programar; onResultado: (r: Resultado | null) => void }) {
  const styles = useEstilos(crearEstilos);
  const { avisos, ocupado, cancelar } = datos;
  const [cancelando, setCancelando] = useState<string | null>(null);

  const pedirCancelacion = (id: string) =>
    confirmar(
      { title: '¿Cancelar este aviso?', confirmText: 'Cancelar aviso', cancelText: 'Volver', destructive: true },
      async () => {
        onResultado(null);
        setCancelando(id);
        const r = await cancelar(id);
        setCancelando(null);
        onResultado(aResultado('lista', r, 'Aviso cancelado'));
      }
    );

  // La lista llega de la fecha más lejana a la más vieja: lo que viene, al revés.
  const grupos = [
    {
      titulo: 'Programados',
      filas: avisos.filter((a) => a.estado === 'programado' || a.estado === 'enviando').reverse(),
    },
    { titulo: 'Enviados', filas: avisos.filter((a) => a.estado === 'enviado') },
    { titulo: 'Fallidos', filas: avisos.filter((a) => a.estado === 'fallido') },
  ].filter((g) => g.filas.length > 0);

  if (grupos.length === 0) return <Text style={styles.tenue}>Todavía no tienes avisos.</Text>;

  return (
    <>
      {grupos.map((g) => (
        <Grupo key={g.titulo} titulo={g.titulo}>
          {g.filas.map((a) => (
            <View key={a.id} style={styles.fila}>
              <View style={styles.filaTextos}>
                <Text style={styles.filaTitulo}>{a.evento?.artista ?? 'Evento'}</Text>
                <Text style={styles.nota}>{detalleDe(a)}</Text>
                {a.estado === 'fallido' && a.error && <Text style={styles.error}>{a.error}</Text>}
              </View>
              {a.estado === 'programado' && (
                <TouchableOpacity
                  style={[styles.botonSecundario, ocupado && styles.opcionAtenuada]}
                  onPress={() => pedirCancelacion(a.id)}
                  disabled={ocupado}
                  accessibilityRole="button"
                  accessibilityLabel={`Cancelar el aviso de ${a.evento?.artista ?? 'este evento'}`}
                >
                  <Text style={styles.textoSecundario}>
                    {cancelando === a.id ? 'Cancelando…' : 'Cancelar'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
        </Grupo>
      ))}
    </>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const styles = useEstilos(crearEstilos);
  return (
    <View style={styles.card}>
      <Text style={styles.titulo} accessibilityRole="header">{titulo}</Text>
      {children}
    </View>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const styles = useEstilos(crearEstilos);
  return (
    <View style={styles.grupo}>
      <Text style={styles.grupoTitulo}>{titulo}</Text>
      {children}
    </View>
  );
}

function Opcion({
  etiqueta,
  dato,
  elegida,
  deshabilitada,
  onPress,
}: {
  etiqueta: string;
  dato?: string;
  elegida: boolean;
  deshabilitada: boolean;
  onPress: () => void;
}) {
  const styles = useEstilos(crearEstilos);
  return (
    <TouchableOpacity
      style={[styles.opcion, deshabilitada && styles.opcionAtenuada]}
      onPress={onPress}
      disabled={deshabilitada}
      accessibilityRole="radio"
      accessibilityState={{ checked: elegida, disabled: deshabilitada }}
    >
      <View style={styles.radio}>{elegida && <View style={styles.radioLleno} />}</View>
      <View style={styles.opcionTextos}>
        <Text style={styles.opcionTexto}>{etiqueta}</Text>
        {dato !== undefined && <Text style={styles.opcionDato}>{dato}</Text>}
      </View>
    </TouchableOpacity>
  );
}

function LineaResultado({ resultado }: { resultado: Resultado }) {
  const styles = useEstilos(crearEstilos);
  const estilo = { ok: styles.exito, no_conectado: styles.tenue, error: styles.error }[resultado.tipo];
  return (
    <Text style={estilo} accessibilityLiveRegion="polite">
      {resultado.texto}
    </Text>
  );
}

/** La `{{fecha}}` de la plantilla, como `formatearFechaLarga` de la web: «Lunes 18 de agosto». */
function fechaDelMensaje(evento: Evento): string {
  if (!evento.comienzaAt) return evento.fecha ?? '';
  const texto = new Intl.DateTimeFormat('es-CL', {
    timeZone: zonaDelEvento(evento.pais),
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(evento.comienzaAt));
  return texto.charAt(0).toUpperCase() + texto.slice(1).replace(',', '');
}

function textoCupo(personas: number, cupo: CupoWhatsApp): string {
  const quedan = cupo.disponibles;
  if (personas > quedan) {
    return (
      `Tu aviso llega a ${plural(personas, 'persona', 'personas')} y te ` +
      `${quedan === 1 ? 'queda' : 'quedan'} ${plural(quedan, 'mensaje', 'mensajes')} este mes`
    );
  }
  return `Este aviso usa ${personas} de los ${plural(quedan, 'mensaje que te queda', 'mensajes que te quedan')} este mes`;
}

function detalleDe(aviso: AvisoProgramado): string {
  const pais = aviso.evento?.pais;
  if (aviso.estado === 'enviando') return 'Saliendo ahora';
  if (aviso.estado === 'enviado') {
    const fecha = cuandoEs(aviso.enviadoAt ?? aviso.programadoPara, pais);
    return `${fecha} · a ${plural(aviso.recipientsCount ?? 0, 'persona', 'personas')}`;
  }
  const grupo = SEGMENTOS_BROADCAST.find((s) => s.value === aviso.segmento)?.label;
  return [cuandoEs(aviso.programadoPara, pais), grupo].filter(Boolean).join(' · ');
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  card: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.md,
  },
  titulo: { fontSize: fontSize.md, fontWeight: 'bold', color: c.primary },
  grupo: { gap: spacing.xs },
  grupoTitulo: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
  tenue: { fontSize: fontSize.sm, color: c.secondary },
  nota: { fontSize: fontSize.sm, color: c.muted },
  error: { fontSize: fontSize.sm, color: c.danger },
  exito: { fontSize: fontSize.sm, color: c.success },
  opcion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
  },
  opcionAtenuada: { opacity: 0.4 },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: c.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioLleno: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.accent },
  opcionTextos: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: spacing.sm,
  },
  opcionTexto: { flexShrink: 1, fontSize: fontSize.sm, color: c.primary },
  opcionDato: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.secondary },
  enlace: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  textoEnlace: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.accent },
  campos: { gap: spacing.sm },
  input: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
    color: c.primary,
  },
  mensaje: {
    fontSize: fontSize.sm,
    color: c.primary,
    backgroundColor: c.background,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.sm,
  },
  cupo: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
  cupoSinSaldo: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.danger },
  botonPrimario: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: borderRadius.sm,
    backgroundColor: c.accent,
  },
  botonPrimarioDeshabilitado: { backgroundColor: c.muted },
  textoPrimario: { color: c.onAccent, fontWeight: 'bold', fontSize: fontSize.sm },
  botonSecundario: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    borderRadius: borderRadius.sm,
    backgroundColor: c.accentLight,
  },
  textoSecundario: { color: c.accent, fontWeight: 'bold', fontSize: fontSize.sm },
  fila: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
  },
  filaTextos: { flex: 1, minWidth: 180 },
  filaTitulo: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
});
