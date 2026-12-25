import { useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { VENUE_LABEL, venueEmoji, venueLabel } from '../lib/venues';
import type { LocalNuevoDatos } from '../lib/localNuevoDatos';
import type { Punto } from '../lib/ubicacion';
import type { VenueType } from '../types';
import { etiquetaPais } from '../constants/paises';
import { spacing, borderRadius, fontSize, Paleta } from '../theme';
import { useEstilos } from '../hooks/useEstilos';
import { useTema } from '../context/TemaContext';
import PaisPicker from './PaisPicker';
import UbicacionLocal from './UbicacionLocal';

const TIPOS_VENUE = Object.keys(VENUE_LABEL) as VenueType[];

interface Props {
  value: LocalNuevoDatos;
  onChange: (value: LocalNuevoDatos) => void;
  ubicacion: Punto | null;
  /** `resuelta` sin punto es «Continuar sin ubicación», solo donde no hay mapa. */
  onUbicacion: (p: Punto | null, resuelta: boolean) => void;
  onCancelar: () => void;
}

// Spec 220 — el subformulario «local nuevo». Hermano de
// sonopolisWeb/components/LocalNuevo.js (W-367).
export default function LocalNuevo({ value, onChange, ubicacion, onUbicacion, onCancelar }: Props) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const [pickerPaisVisible, setPickerPaisVisible] = useState(false);
  const [buscarUbicacionAl, setBuscarUbicacionAl] = useState(0);
  const direccionRef = useRef<TextInput>(null);

  const cambiar = (campos: Partial<LocalNuevoDatos>) => onChange({ ...value, ...campos });
  // Spec 200 — cambiar dirección, comuna o país borra la confirmación del pin.
  const olvidarUbicacion = () => onUbicacion(null, false);

  return (
    <>
      <View style={styles.subform}>
        <Text style={styles.sublabel}>Nombre *</Text>
        <TextInput
          style={styles.input}
          value={value.nombre}
          onChangeText={(nombre) => cambiar({ nombre })}
          placeholderTextColor={colores.muted}
        />

        <Text style={styles.sublabel}>Tipo *</Text>
        <View style={styles.chips}>
          {TIPOS_VENUE.map((t) => {
            const activo = value.tipo === t;
            return (
              <TouchableOpacity
                key={t}
                style={[styles.chip, activo && styles.chipActivo]}
                onPress={() => cambiar({ tipo: t })}
              >
                <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>
                  {venueEmoji(t)} {venueLabel(t)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <Text style={styles.sublabel}>Dirección *</Text>
        <TextInput
          ref={direccionRef}
          style={styles.input}
          value={value.direccion}
          onChangeText={(direccion) => { cambiar({ direccion }); olvidarUbicacion(); }}
          onBlur={() => setBuscarUbicacionAl((n) => n + 1)}
          placeholder="Ej: Av. Italia 1234"
          placeholderTextColor={colores.muted}
        />

        <Text style={styles.sublabel}>País *</Text>
        <TouchableOpacity style={styles.input} onPress={() => setPickerPaisVisible(true)}>
          <Text style={styles.inputTexto}>{etiquetaPais(value.pais)}</Text>
        </TouchableOpacity>

        <Text style={styles.sublabel}>Comuna</Text>
        <TextInput
          style={styles.input}
          value={value.comuna}
          onChangeText={(comuna) => { cambiar({ comuna }); olvidarUbicacion(); }}
          onBlur={() => setBuscarUbicacionAl((n) => n + 1)}
          placeholder="Ej: Providencia"
          placeholderTextColor={colores.muted}
        />

        <Text style={styles.sublabel}>Teléfono (opcional)</Text>
        <TextInput
          style={styles.input}
          value={value.telefono}
          onChangeText={(telefono) => cambiar({ telefono })}
          placeholder="+56 9 1234 5678"
          placeholderTextColor={colores.muted}
          keyboardType="phone-pad"
        />

        <Text style={styles.sublabel}>Instagram (opcional)</Text>
        <TextInput
          style={styles.input}
          value={value.instagram}
          onChangeText={(instagram) => cambiar({ instagram })}
          placeholder="@local"
          placeholderTextColor={colores.muted}
          autoCapitalize="none"
          autoCorrect={false}
        />

        <TextInput
          style={[styles.input, styles.inputCorreoLocal]}
          value={value.correo}
          onChangeText={(correo) => cambiar({ correo })}
          placeholder="Correo del local para invitarlo a Sonópolis (opcional)"
          accessibilityLabel="Correo del local para invitarlo a Sonópolis"
          placeholderTextColor={colores.muted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />

        <UbicacionLocal
          direccion={value.direccion}
          comuna={value.comuna}
          pais={value.pais}
          nombre={value.nombre}
          tipo={value.tipo || null}
          valor={ubicacion}
          puedeMover
          modo="crear"
          buscarAl={buscarUbicacionAl}
          onCorregir={() => direccionRef.current?.focus()}
          onConfirmar={(p) => onUbicacion(p, true)}
        />

        <TouchableOpacity onPress={onCancelar}>
          <Text style={styles.enlace}>Cancelar, elegir de la lista</Text>
        </TouchableOpacity>
      </View>
      <PaisPicker
        visible={pickerPaisVisible}
        onClose={() => setPickerPaisVisible(false)}
        seleccionado={value.pais}
        onCambiar={(pais) => {
          if (pais === value.pais) return;
          cambiar({ pais });
          olvidarUbicacion();
        }}
        titulo="País del local"
      />
    </>
  );
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  subform: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
  },
  sublabel: {
    fontSize: fontSize.xs,
    fontWeight: '600',
    color: c.secondary,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: c.cardBackground,
    padding: 12,
    borderRadius: borderRadius.sm,
    fontSize: fontSize.md,
    color: c.primary,
    borderWidth: 1,
    borderColor: c.border,
  },
  inputTexto: { fontSize: fontSize.md, color: c.primary },
  inputCorreoLocal: { marginTop: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
  },
  chipActivo: { backgroundColor: c.accent, borderColor: c.accent },
  chipTexto: { fontSize: fontSize.sm, color: c.primary },
  chipTextoActivo: { color: c.onAccent, fontWeight: '600' },
  enlace: { fontSize: fontSize.sm, color: c.accent, fontWeight: '600', marginTop: spacing.sm },
});
