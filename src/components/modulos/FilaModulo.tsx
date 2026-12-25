// Spec 212 — un módulo de Sonópolis Pro en los paneles: «Activo» o con candado amarillo.
// Hermana de `FilaModulo` en sonopolisWeb/components/CardSonopolisPro.js (W-374). Sin
// `onPress` se ve igual y no se toca.

import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ModuloPro } from '../../lib/modulosPro';
import { spacing, borderRadius, fontSize, Paleta } from '../../theme';
import { useEstilos } from '../../hooks/useEstilos';
import { useTema } from '../../context/TemaContext';

interface Props {
  modulo: ModuloPro;
  activo: boolean;
  onPress?: () => void;
}

export default function FilaModulo({ modulo, activo, onPress }: Props) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const etiqueta = `${modulo.nombre}, ${activo ? 'activo' : 'cerrado'}`;
  const estilo = [styles.fila, !activo && styles.filaCerrada];
  const contenido = (
    <>
      <Ionicons name={modulo.icono} size={22} color={colores.accent} />
      <View style={styles.textos}>
        <Text style={styles.corto}>{modulo.corto}</Text>
        <Text style={styles.resumen}>{modulo.resumen}</Text>
      </View>
      {activo ? (
        <View style={styles.insignia}>
          <Text style={styles.insigniaTexto}>Activo</Text>
        </View>
      ) : (
        <Ionicons name="lock-closed" size={18} color={colores.warning} />
      )}
    </>
  );

  if (!onPress) {
    return (
      <View style={estilo} accessible accessibilityLabel={etiqueta}>
        {contenido}
      </View>
    );
  }
  return (
    <TouchableOpacity style={estilo} onPress={onPress} accessibilityRole="button" accessibilityLabel={etiqueta}>
      {contenido}
    </TouchableOpacity>
  );
}

const crearEstilos = (c: Paleta) =>
  StyleSheet.create({
    fila: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 44,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.sm,
      marginTop: spacing.sm,
      borderRadius: borderRadius.md,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.cardBackground,
    },
    filaCerrada: { backgroundColor: c.warningBg, borderColor: c.warning },
    textos: { flex: 1 },
    corto: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
    resumen: { fontSize: fontSize.xs, color: c.secondary, marginTop: 2 },
    insignia: {
      backgroundColor: c.successBg,
      borderRadius: borderRadius.sm,
      paddingHorizontal: spacing.sm,
      paddingVertical: 2,
    },
    insigniaTexto: { fontSize: fontSize.xs, fontWeight: 'bold', color: c.success },
  });
