// Spec 212 — «Cancelar suscripción» de un módulo, con confirmación. Hermano de
// `BotonCancelarSuscripcionPro` (spec 169) y de `components/modulos/BotonCancelarModulo.js`
// de la web. Cancelar no es vender: es dejar de cobrar algo ya contratado.
// `finTexto` lo arma la pantalla, con la fecha que va a quedar.

import { useState } from 'react';
import { Text, TouchableOpacity, StyleSheet, View } from 'react-native';
import { confirmar } from '../../lib/confirm';
import { cancelarModulo } from '../../lib/modulosProDatos';
import type { ClaveModulo } from '../../lib/modulosPro';
import { fechaLargaPro } from '../../lib/pro';
import { TipoTenant } from '../../lib/adminPro';
import { useEstilos } from '../../hooks/useEstilos';
import { Paleta, spacing, fontSize } from '../../theme';

interface Props {
  tipo: TipoTenant;
  id: string;
  modulo: ClaveModulo;
  nombre: string; // el `corto` del módulo
  finTexto: string;
  onCancelada?: () => void;
}

export default function BotonCancelarModulo({ tipo, id, modulo, nombre, finTexto, onCancelada }: Props) {
  const styles = useEstilos(crearEstilos);
  const [ocupado, setOcupado] = useState(false);
  const [exito, setExito] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function cancelar() {
    setOcupado(true);
    setError(null);
    try {
      const { hasta } = await cancelarModulo(tipo, id, modulo);
      setExito(`Listo. Tienes ${nombre} hasta el ${fechaLargaPro(hasta)}.`);
      onCancelada?.();
    } catch (e: any) {
      // El error queda bajo el botón para leerlo y reintentar.
      setError(e?.message ?? 'No se pudo cancelar la suscripción');
    } finally {
      setOcupado(false);
    }
  }

  function alTocar() {
    confirmar(
      {
        title: `¿Cancelar ${nombre}?`,
        message: `No se te va a cobrar más. ${finTexto}`,
        confirmText: 'Sí, cancelar',
        cancelText: `Seguir con ${nombre}`,
        destructive: true,
      },
      cancelar,
    );
  }

  return (
    <View style={styles.contenedor}>
      <TouchableOpacity onPress={alTocar} disabled={ocupado} accessibilityRole="button">
        <Text style={styles.boton}>{ocupado ? 'Cancelando…' : 'Cancelar suscripción'}</Text>
      </TouchableOpacity>
      {exito && <Text style={styles.exito}>{exito}</Text>}
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const crearEstilos = (c: Paleta) =>
  StyleSheet.create({
    contenedor: { marginTop: spacing.sm },
    boton: { fontSize: fontSize.sm, color: c.secondary, textDecorationLine: 'underline' },
    exito: { fontSize: fontSize.sm, color: c.success, marginTop: spacing.xs },
    error: { fontSize: fontSize.sm, color: c.danger, marginTop: spacing.xs },
  });
