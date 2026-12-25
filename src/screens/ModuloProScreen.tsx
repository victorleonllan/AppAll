// Spec 212 — la pantalla de un módulo de Sonópolis Pro, en los paneles de local y de banda.
// Hermana de `components/modulos/PaginaModulo.js` de la web (W-373), sin lo que la app no
// muestra: Pro no se vende acá (specs 154 y 169). Dice qué trae el módulo y, si está
// activo, lleva a la herramienta.
//
// Una sola pantalla para MiLocalStack y MusicoStack, como `Contactos` (spec 155): cambian
// los params (`modulo`, `tipo`), no el código. `whatsapp` no tiene acceso: con el módulo
// activo monta su formulario aquí mismo (spec 213).

import { View, Text, TouchableOpacity, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTenantPropio } from '../hooks/useTenantCrm';
import { useModulosPro } from '../hooks/useModulosPro';
import BotonCancelarModulo from '../components/modulos/BotonCancelarModulo';
import ProgramarWhatsApp from '../components/modulos/ProgramarWhatsApp';
import {
  ClaveModulo,
  ModuloPro,
  MiModulo,
  moduloPorClave,
  tieneModulo,
  hastaDelModulo,
  cubiertoPorPro,
  cobroVivo,
  fechaFinSiCancelaModulo,
} from '../lib/modulosPro';
import { esPro, esProSinVencimiento, fechaLargaPro } from '../lib/pro';
import { TipoTenant } from '../lib/adminPro';
import { spacing, borderRadius, fontSize, Paleta } from '../theme';
import { useTema } from '../context/TemaContext';
import { useEstilos } from '../hooks/useEstilos';

type ModuloProRoute = RouteProp<{ ModuloPro: { modulo: ClaveModulo; tipo: TipoTenant } }, 'ModuloPro'>;
type ModuloProNav = NativeStackNavigationProp<{ Contactos: { tipo: TipoTenant }; Redes: undefined }>;

export default function ModuloProScreen() {
  const route = useRoute<ModuloProRoute>();
  const navigation = useNavigation<ModuloProNav>();
  const { colores } = useTema();
  const styles = useEstilos(crearEstilos);
  const { tipo } = route.params;
  const modulo = moduloPorClave(route.params.modulo)!;
  const { tenant, cargando: cargandoTenant, error: errorTenant } = useTenantPropio(tipo);
  const { activos, mios, cargando, error, recargar } = useModulosPro(tipo, tenant?.id ?? null);
  // Al recargar después de cancelar se queda lo que ya hay: el spinner es de la primera carga.
  const primeraCarga = cargando && Object.keys(activos).length === 0 && Object.keys(mios).length === 0;

  if (cargandoTenant || primeraCarga) {
    return (
      <View style={styles.centro}>
        <ActivityIndicator size="large" color={colores.accent} />
      </View>
    );
  }

  if (!tenant) {
    return (
      <View style={styles.centro}>
        <Text style={errorTenant ? styles.error : styles.mensaje}>
          {errorTenant ?? (tipo === 'venue' ? 'Primero crea tu local.' : 'Primero crea tu perfil.')}
        </Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centro}>
        <Text style={styles.error}>No pudimos leer tus módulos. Vuelve a intentarlo en un momento.</Text>
      </View>
    );
  }

  const conModulos = { sonopolisProHasta: tenant.sonopolisProHasta, modulosPro: activos };
  const activo = tieneModulo(conModulos, modulo.clave);
  const cobro = cobroVivo(mios[modulo.clave]);

  const cancelar = cobro && (
    <BotonCancelarModulo
      tipo={tipo}
      id={tenant.id}
      modulo={modulo.clave}
      nombre={modulo.corto}
      finTexto={finTexto(modulo, conModulos, cobro)}
      onCancelada={recargar}
    />
  );

  return (
    <ScrollView style={styles.contenedor} contentContainerStyle={styles.contenido}>
      <View style={styles.encabezado}>
        <View style={[styles.insignia, !activo && styles.insigniaCerrada]}>
          <Ionicons
            name={activo ? 'checkmark-circle' : 'lock-closed'}
            size={24}
            color={activo ? colores.success : colores.warning}
          />
        </View>
        <View style={styles.encabezadoTextos}>
          <Text style={styles.nombre}>{modulo.nombre}</Text>
          <Text style={styles.resumen}>{modulo.resumen}</Text>
        </View>
      </View>

      {activo ? (
        <View style={styles.card}>
          <TextoActivo modulo={modulo} tenant={conModulos} cobro={cobro} />
          {modulo.clave === 'mailing' && (
            <Acceso icono={modulo.icono} texto="Ir a tu correo" onPress={() => navigation.navigate('Contactos', { tipo })} />
          )}
          {modulo.clave === 'redes' && (
            <Acceso icono={modulo.icono} texto="Ir a tus redes" onPress={() => navigation.navigate('Redes')} />
          )}
          {cancelar}
        </View>
      ) : (
        <View style={styles.card}>
          {modulo.funciones.map((funcion) => (
            <View key={funcion} style={styles.funcion}>
              <Ionicons name="checkmark" size={18} color={colores.accent} />
              <Text style={styles.funcionTexto}>{funcion}</Text>
            </View>
          ))}
          {/* Un cobro vivo sin acceso: sin el botón no habría cómo dejarlo (W-373). */}
          <Text style={styles.sinAcceso}>
            {cobro ? 'No se pudo cobrar la renovación.' : 'Tu cuenta no tiene este módulo activo.'}
          </Text>
          {cancelar}
        </View>
      )}

      {activo && modulo.clave === 'whatsapp' && <ProgramarWhatsApp tenant={tenant} />}
    </ScrollView>
  );
}

type ConModulos = Parameters<typeof tieneModulo>[0];

// `TextoActivo` de la web, sin monto ni medio de pago.
function TextoActivo({ modulo, tenant, cobro }: { modulo: ModuloPro; tenant: ConModulos; cobro: MiModulo | null }) {
  const styles = useEstilos(crearEstilos);
  const hasta = hastaDelModulo(tenant, modulo.clave);

  if (cobro?.estado === 'activa') {
    const renueva = cobro.proximoCobroAt ?? cobro.hasta ?? hasta;
    return <Text style={styles.texto}>Se renueva el {renueva ? fechaLargaPro(renueva) : ''}.</Text>;
  }
  const incluido = esProSinVencimiento(tenant) || (!cobro && cubiertoPorPro(tenant, modulo.clave));
  return (
    <Text style={styles.texto}>
      {incluido ? 'Incluido en tu Sonópolis Pro.' : `Activo hasta el ${hasta ? fechaLargaPro(hasta) : ''}.`}
      {cobro ? ' No se pudo cobrar la renovación.' : ''}
    </Text>
  );
}

function Acceso({ icono, texto, onPress }: { icono: ModuloPro['icono']; texto: string; onPress: () => void }) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  return (
    <TouchableOpacity style={styles.acceso} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icono} size={20} color={colores.accent} />
      <Text style={styles.accesoTexto}>{texto}</Text>
      <Ionicons name="chevron-forward" size={18} color={colores.accent} />
    </TouchableOpacity>
  );
}

// La fecha que va a quedar al cancelar, para el diálogo (`finSiCancela` de la web).
function finTexto(modulo: ModuloPro, tenant: ConModulos, cobro: MiModulo): string {
  if (esPro(tenant)) return `${modulo.corto} sigue incluido en tu Sonópolis Pro.`;
  const fin = fechaFinSiCancelaModulo(cobro);
  return fin
    ? `Puedes seguir usando ${modulo.corto} hasta el ${fechaLargaPro(fin)}.`
    : `${modulo.corto} termina hoy, porque el último mes no se pudo cobrar.`;
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: c.background },
  contenido: { padding: spacing.md, paddingBottom: spacing.xl },
  centro: {
    flex: 1,
    backgroundColor: c.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  mensaje: { fontSize: fontSize.md, color: c.primary, textAlign: 'center' },
  error: { fontSize: fontSize.md, color: c.danger, textAlign: 'center' },
  encabezado: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  insignia: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.successBg,
  },
  insigniaCerrada: { backgroundColor: c.warningBg },
  encabezadoTextos: { flex: 1 },
  nombre: { fontSize: fontSize.lg, fontWeight: 'bold', color: c.primary },
  resumen: { fontSize: fontSize.sm, color: c.secondary, marginTop: 2 },
  card: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  texto: { fontSize: fontSize.sm, color: c.secondary },
  funcion: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  funcionTexto: { flex: 1, fontSize: fontSize.sm, color: c.primary },
  sinAcceso: { fontSize: fontSize.sm, color: c.muted, marginTop: spacing.sm },
  acceso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.sm,
    backgroundColor: c.accentLight,
  },
  accesoTexto: { flex: 1, fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
});
