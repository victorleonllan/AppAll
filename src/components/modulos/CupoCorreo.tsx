// Spec 214 — cuántos correos quedan y qué está saliendo en varios días, en el redactor.
// Hermano de `components/modulos/CupoCorreo.js` de la web (W-375). `cupo` y `cola` son los
// de `GET /api/crm/correo`; sin ninguno de los dos (web sin la migración) no dibuja nada.

import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import type { ColaCorreo, CupoCorreo as Cupo } from '../../hooks/useCorreoCrm';
import { confirmar } from '../../lib/confirm';
import { resumenCupo } from '../../lib/correoCupo';
import { spacing, borderRadius, fontSize, Paleta } from '../../theme';
import { useEstilos } from '../../hooks/useEstilos';

interface Props {
  cupo: Cupo | null;
  cola: ColaCorreo | null;
  cancelando: boolean;
  onCancelarCola: () => void;
}

export default function CupoCorreo({ cupo, cola, cancelando, onCancelarCola }: Props) {
  const styles = useEstilos(crearEstilos);
  if (!cupo && !cola) return null;
  const resumen = cupo ? resumenCupo(cupo) : null;

  const alCancelar = () => {
    if (!cola) return;
    confirmar(
      {
        title: '¿Cancelar lo que falta?',
        message: `Las ${cola.pendientes} personas que faltan no van a recibir «${cola.asunto}». A quienes ya les llegó no se les puede quitar.`,
        confirmText: 'Sí, cancelar',
        cancelText: 'Seguir enviando',
        destructive: true,
      },
      onCancelarCola
    );
  };

  return (
    <View>
      {resumen && (
        <View style={styles.cupo}>
          <Text style={styles.cupoTexto}>{resumen.texto}</Text>
          <View
            style={styles.barraFondo}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel="Correos usados"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={resumen.porcentaje}
            aria-valuetext={resumen.texto}
          >
            <View style={[styles.barra, resumen.poco && styles.barraPoco, { width: `${resumen.porcentaje}%` }]} />
          </View>
        </View>
      )}

      {cola && (
        <View style={styles.cola}>
          <Text style={styles.colaTitulo}>Saliendo: «{cola.asunto}»</Text>
          <Text style={styles.colaTexto}>
            Salieron {cola.enviados} y faltan {cola.pendientes}. El resto sale solo en los próximos días.
          </Text>
          <TouchableOpacity onPress={alCancelar} disabled={cancelando} accessibilityRole="button">
            <Text style={styles.cancelar}>{cancelando ? 'Cancelando…' : 'Cancelar lo que falta'}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const crearEstilos = (c: Paleta) =>
  StyleSheet.create({
    cupo: { marginTop: spacing.md },
    cupoTexto: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
    barraFondo: {
      height: 6,
      borderRadius: borderRadius.sm,
      backgroundColor: c.border,
      marginTop: spacing.xs,
      overflow: 'hidden',
    },
    barra: { height: '100%', borderRadius: borderRadius.sm, backgroundColor: c.accent },
    barraPoco: { backgroundColor: c.warning },
    cola: {
      backgroundColor: c.warningBg,
      borderRadius: borderRadius.md,
      borderWidth: 1,
      borderColor: c.warning,
      padding: spacing.sm,
      marginTop: spacing.sm,
      gap: spacing.xs,
    },
    colaTitulo: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
    colaTexto: { fontSize: fontSize.sm, color: c.primary },
    cancelar: { fontSize: fontSize.sm, color: c.secondary, textDecorationLine: 'underline' },
  });
