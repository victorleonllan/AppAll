// Spec 159 — el CRM de un local o banda desde el admin, como lo ve ese tenant con Pro.
// Port de `admin/crm/[tipo]/[id]/page.js` y `CodigoSuscripcionPro.js` de la web
// (W-193, W-216, W-218, W-220). La lógica vive en `useTenantAdmin` (spec 153). Correo
// y WhatsApp van en modo vista: desde el admin no se envía nada.
// Spec 170 — Cobros de Pro (W-271).
// Spec 216 — módulos de Pro del tenant (W-376).

import { useEffect, useState, type ReactNode } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTenantAdmin, type ContactoCrm, type SuscripcionPro } from '../hooks/useTenantAdmin';
import type { EventoDeTenant } from '../hooks/useAdminCrm';
import { SEGMENTOS_BROADCAST } from '../hooks/useAvisoWhatsApp';
import BotonesPro, { EtiquetaPro, fechaCorta } from '../components/BotonesPro';
import CobrosPro from '../components/CobrosPro';
import ModulosDelTenant from '../components/modulos/ModulosDelTenant';
import { useModulosDelTenant } from '../hooks/useModulosDelTenant';
import { tieneModulo, type ClaveModulo } from '../lib/modulosPro';
import { useCobrosPro } from '../hooks/useCobrosPro';
import { generarCodigoPro, type TipoTenant } from '../lib/adminPro';
import { etiquetaPais } from '../constants/paises';
import { formatearMonto } from '../lib/precio';
import { formatearFechaEs, separarFechaHora } from '../lib/fecha';
import { formatearDiaLargo } from '../lib/fechaCartelera';
import { confirmar } from '../lib/confirm';
import type { AdminParamList } from '../navigation/pantallasAdmin';
import { spacing, borderRadius, fontSize, Paleta } from '../theme';
import { useEstilos } from '../hooks/useEstilos';
import { useTema } from '../context/TemaContext';

type TenantRoute = RouteProp<AdminParamList, 'AdminTenant'>;
type NavProp = NativeStackNavigationProp<AdminParamList, 'AdminTenant'>;

const ORIGEN_LABEL: Record<string, string> = { comprador: 'Comprador', seguidor: 'Seguidor', whatsapp: 'WhatsApp' };

// `CodigoSuscripcionPro.js:19-30`. «Abrió el pago» no es un estado de la base: es
// `esperando` con el link ya pedido.
const estados = (c: Paleta): Record<string, { texto: string; color: string }> => ({
  esperando: { texto: 'Esperando', color: c.muted },
  abrio: { texto: 'Abrió el pago', color: c.accent },
  activa: { texto: 'Activa', color: c.success },
  pausada: { texto: 'Pausada', color: c.muted },
  cancelada: { texto: 'Cancelada', color: c.muted },
  anulado: { texto: 'Anulado', color: c.danger },
});
const estadoDe = (s: SuscripcionPro) => (s.estado === 'esperando' && s.linkPedidoAt ? 'abrio' : s.estado);

const fechaEs = (iso: string) => formatearFechaEs(separarFechaHora(iso).fechaISO);
const fechaConAnio = (iso: string) => `${fechaCorta(iso)} ${new Date(iso).getFullYear()}`;

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  const styles = useEstilos(crearEstilos);
  return (
    <View style={styles.seccion}>
      <Text style={styles.tituloSeccion}>{titulo.toUpperCase()}</Text>
      {children}
    </View>
  );
}

function Vacio({ children }: { children: ReactNode }) {
  const styles = useEstilos(crearEstilos);
  return (
    <View style={styles.vacio}>
      <Text style={styles.vacioTexto}>{children}</Text>
    </View>
  );
}

interface PropsSuscripcion {
  tipo: TipoTenant;
  id: string;
  nombre: string;
  cuenta: { cuentaId: string; correo: string } | null;
  suscripciones: SuscripcionPro[];
  moneda: string | null;
  precioSugerido: number | null;
  errorSuscripcion: string | null;
  recargar: () => Promise<void>;
}

function CodigoSuscripcionPro({
  tipo, id, nombre, cuenta, suscripciones, moneda, precioSugerido, errorSuscripcion, recargar,
}: PropsSuscripcion) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const [monto, setMonto] = useState(precioSugerido != null ? String(precioSugerido) : '');
  const [tocado, setTocado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [generado, setGenerado] = useState<{ codigo: string; url: string } | null>(null);
  const [errorGenerar, setErrorGenerar] = useState<string | null>(null);

  // El precio llega después del primer render: se precarga mientras nadie haya escrito.
  useEffect(() => {
    if (!tocado) setMonto(precioSugerido != null ? String(precioSugerido) : '');
  }, [precioSugerido, tocado]);

  const etiqueta = tipo === 'venue' ? 'Este local' : 'Esta banda';
  const montoNum = Number(monto);
  const montoValido = monto.trim() !== '' && Number.isFinite(montoNum) && montoNum > 0;

  const generar = () => {
    if (!cuenta || !montoValido) return;
    confirmar(
      {
        title: `¿Generar un código para ${nombre}? Pro se activa en la cuenta ${cuenta.correo}. Son ${formatearMonto(montoNum, moneda)} al mes.`,
      },
      async () => {
        setOcupado(true);
        setErrorGenerar(null);
        try {
          setGenerado(await generarCodigoPro(tipo, id, montoNum));
          recargar();
        } catch (e: any) {
          setErrorGenerar(e?.message ?? 'No se pudo generar el código');
        } finally {
          setOcupado(false);
        }
      }
    );
  };

  return (
    <Seccion titulo="Suscripción a Pro con Mercado Pago">
      {errorSuscripcion ? (
        <Vacio>No se pudo leer la suscripción: {errorSuscripcion}</Vacio>
      ) : !cuenta ? (
        <Vacio>
          {etiqueta} no tiene cuenta en Sonópolis. Para suscribirlo, primero tiene que reclamarlo o crear una.
        </Vacio>
      ) : (
        <View style={styles.tarjeta}>
          <Text style={styles.texto}>
            Pro se activa en la cuenta <Text style={styles.negrita}>{cuenta.correo}</Text>
          </Text>
          <Text style={styles.etiquetaCampo}>Monto mensual</Text>
          <View style={styles.filaMonto}>
            <TextInput
              style={styles.inputMonto}
              value={monto}
              onChangeText={(v) => {
                setTocado(true);
                setMonto(v);
              }}
              keyboardType="numeric"
            />
            {moneda && <Text style={styles.moneda}>{moneda}</Text>}
          </View>
          <TouchableOpacity
            style={[styles.botonPrimario, (ocupado || !montoValido) && styles.deshabilitado]}
            disabled={ocupado || !montoValido}
            onPress={generar}
          >
            <Text style={styles.botonPrimarioTexto}>{ocupado ? 'Generando…' : 'Generar código de suscripción'}</Text>
          </TouchableOpacity>
          {errorGenerar && <Text style={styles.error}>{errorGenerar}</Text>}
          {generado && (
            <View style={styles.generado}>
              <Text style={styles.codigo} selectable>
                {generado.codigo}
              </Text>
              <Text style={styles.url} selectable>
                {generado.url}
              </Text>
            </View>
          )}
        </View>
      )}

      {!errorSuscripcion && suscripciones.length > 0 && (
        <View style={styles.anteriores}>
          <Text style={styles.subtitulo}>Códigos anteriores</Text>
          {suscripciones.map((s) => {
            const estado = estados(colores)[estadoDe(s)] ?? { texto: s.estado, color: colores.muted };
            return (
              <View key={s.codigo} style={styles.filaCodigo}>
                <Text style={styles.codigoChico}>{s.codigo}</Text>
                {s.correoCuenta && (
                  <Text style={styles.textoSecundario} numberOfLines={1}>
                    {s.correoCuenta}
                  </Text>
                )}
                <Text style={styles.textoChico}>{formatearMonto(s.monto, s.moneda)}</Text>
                <Text style={styles.textoSecundario}>{fechaConAnio(s.createdAt)}</Text>
                <Text style={[styles.estado, { color: estado.color }]}>{estado.texto}</Text>
              </View>
            );
          })}
        </View>
      )}
    </Seccion>
  );
}

function TarjetaContacto({ c, moneda }: { c: ContactoCrm; moneda: string | null }) {
  const styles = useEstilos(crearEstilos);
  return (
    <View style={styles.contacto}>
      <Text style={c.email ? styles.contactoEmail : styles.textoSecundario}>{c.email ?? 'Sin correo'}</Text>
      {c.telefono && <Text style={styles.textoChico}>{c.telefono}</Text>}
      <View style={styles.insignias}>
        {c.origenes.map((o) => (
          <View key={o} style={styles.insignia}>
            <Text style={styles.insigniaTexto}>{ORIGEN_LABEL[o] ?? o}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.textoSecundario}>
        {c.entradas} {c.entradas === 1 ? 'entrada' : 'entradas'} · {formatearMonto(c.totalGastado, moneda)}
      </Text>
    </View>
  );
}

export default function AdminTenantScreen() {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const route = useRoute<TenantRoute>();
  const navigation = useNavigation<NavProp>();
  const { tipo, id } = route.params;
  const t = useTenantAdmin(tipo, id);
  const cobros = useCobrosPro(tipo, id);
  const modulos = useModulosDelTenant(tipo, id);

  if (t.cargando && !t.tenant && !t.error) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator color={colores.accent} />
      </View>
    );
  }

  // Con error principal (p. ej. «No existe») no hay nada más que mostrar.
  if (t.error || !t.tenant) {
    return (
      <View style={styles.centrado}>
        <Text style={styles.error}>{t.error ?? 'No existe'}</Text>
      </View>
    );
  }

  const { tenant } = t;
  const etiqueta = tipo === 'venue' ? 'Este local' : 'Esta banda';
  const conModulos = { sonopolisProHasta: tenant.proHasta, modulosPro: modulos.modulos.datos ?? {} };
  const tiene = (clave: ClaveModulo) => tieneModulo(conModulos, clave);
  // En la primera lectura todavía no se sabe: decir «Sin…» sería afirmarlo.
  const sabeModulos = Boolean(modulos.modulos.datos) || !modulos.cargando;
  const cola = t.correo?.cola;

  const recargarFicha = () => {
    t.recargar();
    modulos.recargar();
  };

  // DetalleEvento vive en CarteleraStack: `navigate` sube hasta el Tab que la tiene.
  const verEvento = (eventoId: string) =>
    (navigation as any).navigate('Cartelera', { screen: 'DetalleEvento', params: { eventoId } });

  // Spec 206 — el formulario del dueño, abierto por el admin, y su ficha pública.
  const editarPerfil = () => {
    if (tipo === 'venue') {
      navigation.navigate('AdminEditarLocal', { localId: id, nombre: tenant.nombre });
    } else {
      navigation.navigate('AdminEditarPerfilBanda', { cuentaId: id, nombre: tenant.nombre });
    }
  };
  const verFicha = () =>
    (navigation as any).navigate(
      'Locales',
      tipo === 'venue'
        ? { screen: 'DetalleLocal', params: { venueId: id } }
        : { screen: 'VerMusico', params: { musicoId: id } },
    );

  // Un elemento y no un componente: uno creado en cada render remontaría el encabezado
  // y el TextInput del monto perdería el foco a cada tecla.
  const encabezado = (
    <View>
      <View style={styles.cabecera}>
        <View style={styles.filaNombre}>
          <Text style={styles.nombre}>{tenant.nombre}</Text>
          <EtiquetaPro proHasta={tenant.proHasta} />
        </View>
        {tenant.pais && <Text style={styles.textoSecundario}>{etiquetaPais(tenant.pais)}</Text>}
        <Text style={styles.subtitulo}>Pro anterior (abre los tres módulos)</Text>
        <BotonesPro tipo={tipo} id={id} nombre={tenant.nombre} proHasta={tenant.proHasta} onCambio={recargarFicha} />
        <Text style={styles.texto}>
          {[
            `${etiqueta} ve esta misma lista en su panel de contactos y le escribe a su público por correo.`,
            sabeModulos &&
              (tiene('mailing') ? 'Con Pro Mailing tiene su cupo diario de correo.' : 'Sin Pro Mailing usa el cupo gratis.'),
            sabeModulos &&
              (tiene('whatsapp')
                ? 'Con Pro WhatsApp ve los números y avisa de sus eventos.'
                : 'Sin Pro WhatsApp no ve los números (aquí sí se muestran) ni avisa por WhatsApp.'),
            sabeModulos &&
              (tiene('redes') ? 'Con Pro Redes sociales publica en sus redes.' : 'Sin Pro Redes sociales no publica en redes.'),
          ]
            .filter(Boolean)
            .join(' ')}
        </Text>
        <View style={styles.notaAdmin}>
          <Text style={styles.textoChico}>
            <Text style={styles.negrita}>Vista de admin:</Text> así ve {tenant.nombre} su CRM. Desde aquí no se envía nada.
          </Text>
        </View>
      </View>

      <View style={styles.entradas}>
        <TouchableOpacity style={styles.botonEntrada} onPress={editarPerfil}>
          <Text style={styles.botonEntradaTexto}>Editar perfil</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.botonEntrada} onPress={verFicha}>
          <Text style={styles.botonEntradaTexto}>Ver ficha pública</Text>
        </TouchableOpacity>
      </View>

      <ModulosDelTenant
        tipo={tipo}
        id={id}
        nombre={tenant.nombre}
        pais={tenant.pais}
        proHasta={tenant.proHasta}
        cupoCorreo={t.correo?.cupo}
        datos={modulos}
        onCambio={recargarFicha}
      />

      <CodigoSuscripcionPro
        tipo={tipo}
        id={id}
        nombre={tenant.nombre}
        cuenta={t.cuenta}
        suscripciones={t.suscripciones}
        moneda={t.moneda}
        precioSugerido={t.precioSugerido}
        errorSuscripcion={t.errorSuscripcion}
        recargar={t.recargar}
      />

      <Seccion titulo="Cobros de Pro">
        {cobros.error ? (
          <Vacio>No se pudieron leer los cobros: {cobros.error}</Vacio>
        ) : cobros.cargando && cobros.suscripciones.length === 0 ? (
          <ActivityIndicator color={colores.accent} />
        ) : cobros.suscripciones.length === 0 ? (
          <Vacio>Sin intentos de suscripción.</Vacio>
        ) : (
          <CobrosPro suscripciones={cobros.suscripciones} />
        )}
        <Text style={styles.textoChico}>Leído en vivo de Mercado Pago al abrir esta página.</Text>
      </Seccion>

      <Seccion titulo={`Eventos activos · ${t.eventosActivos.length}`}>
        {t.eventosActivos.length === 0 ? (
          <Vacio>Sin eventos activos.</Vacio>
        ) : (
          t.eventosActivos.map((e: EventoDeTenant) => (
            <TouchableOpacity key={e.id} style={styles.tarjeta} onPress={() => verEvento(e.id)}>
              <Text style={styles.negrita} numberOfLines={1}>
                {e.artista}
              </Text>
              <Text style={styles.textoSecundario} numberOfLines={1}>
                {[e.comienzaAt ? formatearDiaLargo(e.comienzaAt) : e.fecha, e.venueName].filter(Boolean).join(' · ')}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </Seccion>

      <Seccion titulo="Correo">
        <View style={styles.tarjeta}>
          {t.errorCorreo ? (
            <Text style={styles.error}>No pudimos leer tus listas: {t.errorCorreo}</Text>
          ) : t.correo ? (
            <>
              <Text style={styles.texto}>
                {t.correo.conteos.compradores} compradores · {t.correo.conteos.seguidores} seguidores
              </Text>
              <Text style={styles.textoSecundario}>
                {t.correo.ultimoEnvio
                  ? `Último envío: ${fechaEs(t.correo.ultimoEnvio.createdAt)}, a ${t.correo.ultimoEnvio.destinatarios} personas`
                  : 'Todavía no ha enviado correos'}
              </Text>
              {cola && (
                <>
                  <Text style={styles.negrita}>Saliendo: «{cola.asunto}»</Text>
                  <Text style={styles.textoSecundario}>
                    Salieron {cola.enviados} y faltan {cola.pendientes}. El resto sale solo en los próximos días.
                  </Text>
                </>
              )}
            </>
          ) : (
            <ActivityIndicator color={colores.accent} />
          )}
        </View>
      </Seccion>

      <Seccion titulo="Avisar por WhatsApp">
        <View style={styles.tarjeta}>
          <Text style={styles.textoSecundario}>
            {etiqueta} lo usa desde la ficha de cada evento activo: un aviso por evento, a quienes dejaron su WhatsApp.
          </Text>
          {SEGMENTOS_BROADCAST.map((s) => (
            <View key={s.value} style={styles.filaSegmento}>
              <Text style={styles.textoChico}>{s.label}</Text>
              <Text style={styles.negrita}>{t.whatsapp[s.value]}</Text>
            </View>
          ))}
        </View>
      </Seccion>

      <View style={styles.resumenFila}>
        {[
          { label: 'Contactos', n: t.resumen.total },
          { label: 'Compradores', n: t.resumen.compradores },
          { label: 'Con WhatsApp', n: t.resumen.conWhatsapp },
        ].map((r) => (
          <View key={r.label} style={styles.resumenCard}>
            <Text style={styles.resumenNumero}>{r.n}</Text>
            <Text style={styles.resumenLabel}>{r.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.contenido}
      data={t.contactos}
      keyExtractor={(c) => c.clave}
      renderItem={({ item }) => <TarjetaContacto c={item} moneda={t.moneda} />}
      ListHeaderComponent={encabezado}
      ListEmptyComponent={<Vacio>Todavía no tiene contactos.</Vacio>}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={t.cargando}
          onRefresh={() => {
            recargarFicha();
            cobros.recargar();
          }}
          tintColor={colores.accent}
        />
      }
    />
  );
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  contenido: { padding: spacing.md, paddingBottom: spacing.xl },
  centrado: {
    flex: 1,
    backgroundColor: c.background,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.lg,
  },
  cabecera: { gap: spacing.sm },
  entradas: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  botonEntrada: {
    borderWidth: 1,
    borderColor: c.accent,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  botonEntradaTexto: { fontSize: fontSize.sm, fontWeight: '600', color: c.accent },
  filaNombre: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  nombre: { fontSize: fontSize.xl, fontWeight: 'bold', color: c.primary },
  texto: { fontSize: fontSize.sm, color: c.primary },
  textoChico: { fontSize: fontSize.sm, color: c.primary },
  textoSecundario: { fontSize: fontSize.xs, color: c.secondary },
  negrita: { fontWeight: 'bold', color: c.primary },
  error: { fontSize: fontSize.sm, color: c.danger },
  notaAdmin: {
    backgroundColor: c.highlightBg,
    borderWidth: 1,
    borderColor: c.highlightBorder,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
  },
  seccion: { marginTop: spacing.lg, gap: spacing.sm },
  tituloSeccion: { fontSize: fontSize.xs, fontWeight: 'bold', letterSpacing: 0.6, color: c.accent },
  subtitulo: { fontSize: fontSize.sm, fontWeight: '600', color: c.primary },
  tarjeta: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  vacio: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.border,
    borderRadius: borderRadius.md,
    padding: spacing.lg,
    alignItems: 'center',
  },
  vacioTexto: { fontSize: fontSize.sm, color: c.secondary, textAlign: 'center' },
  etiquetaCampo: { fontSize: fontSize.sm, color: c.secondary, marginTop: spacing.xs },
  filaMonto: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inputMonto: {
    width: 140,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    fontSize: fontSize.md,
    color: c.primary,
    backgroundColor: c.cardBackground,
  },
  moneda: { fontSize: fontSize.sm, fontWeight: '600', color: c.primary },
  botonPrimario: {
    alignSelf: 'flex-start',
    backgroundColor: c.accent,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  botonPrimarioTexto: { fontSize: fontSize.sm, fontWeight: '600', color: c.onAccent },
  deshabilitado: { opacity: 0.5 },
  generado: {
    backgroundColor: c.highlightBg,
    borderWidth: 1,
    borderColor: c.highlightBorder,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  codigo: { fontFamily: 'monospace', fontSize: fontSize.xl, fontWeight: '600', letterSpacing: 3, color: c.primary },
  url: { fontSize: fontSize.sm, color: c.primary },
  anteriores: { gap: spacing.xs },
  filaCodigo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: spacing.sm,
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.sm,
  },
  codigoChico: { fontFamily: 'monospace', fontWeight: '600', fontSize: fontSize.sm, color: c.primary },
  estado: { fontSize: fontSize.xs, fontWeight: '600', marginLeft: 'auto' },
  filaSegmento: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resumenFila: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.sm },
  resumenCard: {
    flex: 1,
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.sm,
    alignItems: 'center',
  },
  resumenNumero: { fontSize: fontSize.lg, fontWeight: 'bold', color: c.primary },
  resumenLabel: { fontSize: fontSize.xs, color: c.secondary },
  contacto: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  contactoEmail: { fontSize: fontSize.sm, fontWeight: '600', color: c.primary },
  insignias: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  insignia: { backgroundColor: c.accentLight, borderRadius: borderRadius.sm, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  insigniaTexto: { fontSize: fontSize.xs, color: c.secondary },
});
