// Spec 216 — precio, venta y cupos de cada módulo de Pro, y el uso de correo de toda la
// plataforma. Port de `/admin/modulos` de la web (W-376). La app no sabe si el módulo
// está encendido en el servidor: desde aquí solo se puede sacar de la venta, nunca poner.
// Sin guarda propia: la de navegación es `AdminScreen` y la de seguridad son las RPC.

import { useEffect, useState, type ReactNode } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Switch,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { useAdminModulos } from '../hooks/useAdminModulos';
import {
  CUPOS,
  getPreciosDeModulos,
  guardarCupo,
  guardarPrecioModulo,
  leerCupo,
  type CampoCupo,
  type Cupo,
  type PaisCobro,
  type PrecioModulo,
} from '../lib/adminModulos';
import { MODULOS_PRO, type ModuloPro } from '../lib/modulosPro';
import { nombrePais } from '../constants/paises';
import { formatearMonto } from '../lib/precio';
import { confirmar } from '../lib/confirm';
import { spacing, borderRadius, fontSize, Paleta } from '../theme';
import { useEstilos } from '../hooks/useEstilos';
import { useTema } from '../context/TemaContext';

type Resultado = { ok: boolean; texto: string } | null;

const ETIQUETAS: Record<CampoCupo, string> = { diario: 'Por día', mensual: 'Por mes' };

const aTexto = (n: number | null) => (n == null ? '' : String(n));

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

function BotonGuardar({ ocupado, activo, etiqueta, onPress }: {
  ocupado: boolean;
  activo: boolean;
  etiqueta: string;
  onPress: () => void;
}) {
  const styles = useEstilos(crearEstilos);
  return (
    <TouchableOpacity
      style={[styles.botonPrimario, (ocupado || !activo) && styles.deshabilitado]}
      disabled={ocupado || !activo}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      onPress={onPress}
    >
      <Text style={styles.botonPrimarioTexto}>{ocupado ? 'Guardando…' : 'Guardar'}</Text>
    </TouchableOpacity>
  );
}

function AvisoResultado({ resultado }: { resultado: Resultado }) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  if (!resultado) return null;
  return (
    <Text style={[styles.resultado, { color: resultado.ok ? colores.success : colores.danger }]}>
      {resultado.texto}
    </Text>
  );
}

function PrecioEnPais({ modulo, pais, fila, recargar }: {
  modulo: ModuloPro;
  pais: PaisCobro;
  fila: PrecioModulo | undefined;
  recargar: () => Promise<void>;
}) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const precio = fila?.precio ?? null;
  const estabaALaVenta = fila?.aLaVenta ?? false;
  const [monto, setMonto] = useState(aTexto(precio));
  const [venta, setVenta] = useState(estabaALaVenta);
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<Resultado>(null);

  // Cuando cambia lo guardado, el formulario parte de ahí. Sin remontar: se perdería el resultado.
  useEffect(() => {
    setMonto(aTexto(precio));
    setVenta(estabaALaVenta);
  }, [precio, estabaALaVenta]);

  const nombre = nombrePais(pais.pais);
  // Entero: `formatearMonto` redondea, y se confirmaría un monto distinto del guardado.
  const montoNum = Number(monto);
  const montoValido = Number.isSafeInteger(montoNum) && montoNum > 0;
  const cambiado = montoNum !== precio || venta !== estabaALaVenta;

  const guardar = () => {
    const aLaVenta = venta && estabaALaVenta;
    confirmar(
      {
        title: `¿Guardar ${modulo.corto} en ${nombre}?`,
        message: `${formatearMonto(montoNum, pais.moneda)} al mes, ${aLaVenta ? 'a la venta' : 'fuera de venta'}.`,
      },
      async () => {
        setOcupado(true);
        setResultado(null);
        try {
          // La pantalla puede estar vieja: si en la web ya lo sacaron de la venta,
          // guardar con «a la venta» lo volvería a poner.
          if (aLaVenta) {
            const sigue = (await getPreciosDeModulos()).some(
              (p) => p.pais === pais.pais && p.modulo === modulo.clave && p.aLaVenta
            );
            if (!sigue) {
              setResultado({ ok: false, texto: 'Ya no está a la venta. No se guardó nada.' });
              await recargar();
              return;
            }
          }
          await guardarPrecioModulo(pais.pais, modulo.clave, montoNum, aLaVenta);
          setResultado({ ok: true, texto: `Precio guardado: ${modulo.corto}, ${nombre}` });
          await recargar();
        } catch (e: any) {
          setResultado({ ok: false, texto: e?.message ?? 'No se pudo guardar el precio' });
        } finally {
          setOcupado(false);
        }
      }
    );
  };

  return (
    <View style={styles.pais}>
      <Text style={styles.subtitulo}>
        {nombre}
        <Text style={styles.textoSecundario}>
          {precio == null
            ? ' · sin precio'
            : ` · ${formatearMonto(precio, pais.moneda)} al mes · ${estabaALaVenta ? 'a la venta' : 'no está a la venta'}`}
        </Text>
      </Text>

      <View style={styles.filaCampo}>
        <Text style={styles.etiquetaCampo}>Precio mensual</Text>
        <TextInput
          style={styles.input}
          value={monto}
          onChangeText={(v) => {
            setMonto(v);
            setResultado(null);
          }}
          keyboardType="numeric"
          accessibilityLabel={`Precio mensual de ${modulo.corto} en ${nombre}`}
        />
        <Text style={styles.moneda}>{pais.moneda}</Text>
      </View>

      <View style={styles.filaCampo}>
        <Switch
          value={venta}
          disabled={!estabaALaVenta || ocupado}
          onValueChange={(v) => {
            setVenta(v);
            setResultado(null);
          }}
          trackColor={{ false: colores.border, true: colores.accent }}
          thumbColor={colores.white}
          accessibilityLabel={`${modulo.corto} a la venta en ${nombre}`}
        />
        <Text style={styles.etiquetaCampo}>A la venta</Text>
      </View>
      {!estabaALaVenta && (
        <Text style={styles.textoSecundario}>
          Se pone a la venta desde la web: la app no sabe si el módulo está encendido en el servidor.
        </Text>
      )}
      {!pais.activo && (
        <Text style={styles.textoSecundario}>
          El cobro en {nombre} está apagado: no se vende aunque esté a la venta.
        </Text>
      )}

      <BotonGuardar
        ocupado={ocupado}
        activo={montoValido && cambiado}
        etiqueta={`Guardar ${modulo.corto} en ${nombre}`}
        onPress={guardar}
      />
      <AvisoResultado resultado={resultado} />
    </View>
  );
}

function EditarCupo({ cupo, actual, recargar }: {
  cupo: (typeof CUPOS)[number];
  actual: Cupo;
  recargar: () => Promise<void>;
}) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const [valores, setValores] = useState({ diario: aTexto(actual.diario), mensual: aTexto(actual.mensual) });
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<Resultado>(null);

  useEffect(() => {
    setValores({ diario: aTexto(actual.diario), mensual: aTexto(actual.mensual) });
  }, [actual.diario, actual.mensual]);

  // El campo que no se edita se guarda como estaba.
  const leido = (campo: CampoCupo) => (cupo.campos.includes(campo) ? leerCupo(valores[campo]) : actual[campo]);
  const diario = leido('diario');
  const mensual = leido('mensual');
  const sirve = diario !== undefined && mensual !== undefined;
  const cambiado = diario !== actual.diario || mensual !== actual.mensual;

  const guardar = () => {
    if (diario === undefined || mensual === undefined) return;
    const nuevo = { diario, mensual };
    const resumen = cupo.campos
      .map((c) => `${ETIQUETAS[c].toLowerCase()}: ${nuevo[c] ?? 'sin tope'}`)
      .join(', ');
    confirmar(
      {
        title: `¿Cambiar «${cupo.titulo}»?`,
        message: `Queda ${resumen}. Vale para toda la plataforma al instante.`,
      },
      async () => {
        setOcupado(true);
        setResultado(null);
        try {
          await guardarCupo(cupo.clave, diario, mensual);
          setResultado({ ok: true, texto: `Cupo guardado: ${cupo.titulo}` });
          await recargar();
        } catch (e: any) {
          setResultado({ ok: false, texto: e?.message ?? 'No se pudo guardar el cupo' });
        } finally {
          setOcupado(false);
        }
      }
    );
  };

  return (
    <View style={styles.tarjeta}>
      <Text style={styles.subtitulo}>{cupo.titulo}</Text>
      <Text style={styles.textoSecundario}>{cupo.explicacion}</Text>
      {cupo.campos.map((campo) => (
        <View key={campo} style={styles.filaCampo}>
          <Text style={styles.etiquetaCampo}>{ETIQUETAS[campo]}</Text>
          <TextInput
            style={styles.input}
            value={valores[campo]}
            onChangeText={(v) => {
              setValores({ ...valores, [campo]: v });
              setResultado(null);
            }}
            keyboardType="number-pad"
            placeholder="Sin tope"
            placeholderTextColor={colores.muted}
            accessibilityLabel={`${cupo.titulo}, ${ETIQUETAS[campo].toLowerCase()}`}
          />
        </View>
      ))}
      <BotonGuardar
        ocupado={ocupado}
        activo={sirve && cambiado}
        etiqueta={`Guardar ${cupo.titulo}`}
        onPress={guardar}
      />
      <AvisoResultado resultado={resultado} />
    </View>
  );
}

export default function AdminModulosScreen() {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const { precios, paises, tenants, cupos, usoCorreo, cargando, recargar } = useAdminModulos();
  const errorPrecios = precios.error ?? paises.error;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contenido}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={<RefreshControl refreshing={cargando} onRefresh={recargar} tintColor={colores.accent} />}
    >
      <Seccion titulo="Módulos">
        {MODULOS_PRO.map((modulo) => {
          const uso = tenants.datos?.[modulo.clave];
          return (
            <View key={modulo.clave} style={styles.tarjeta}>
              <Text style={styles.titulo}>{modulo.nombre}</Text>
              <Text style={styles.textoSecundario}>
                {uso
                  ? `${uso.total} con el módulo activo` +
                    (uso.porProAnterior ? ` (${uso.porProAnterior} por el Pro anterior)` : '')
                  : tenants.error}
              </Text>
              {errorPrecios !== undefined ? (
                <Text style={styles.textoSecundario}>{errorPrecios}</Text>
              ) : (
                paises.datos!.map((pais) => {
                  const fila = precios.datos!.find((p) => p.modulo === modulo.clave && p.pais === pais.pais);
                  return (
                    <PrecioEnPais
                      key={pais.pais}
                      modulo={modulo}
                      pais={pais}
                      fila={fila}
                      recargar={recargar}
                    />
                  );
                })
              )}
            </View>
          );
        })}
      </Seccion>

      <Seccion titulo="Cupos">
        {cupos.error !== undefined ? (
          <Vacio>{cupos.error}</Vacio>
        ) : (
          CUPOS.map((cupo) => {
            const actual = cupos.datos[cupo.clave];
            return actual ? (
              <EditarCupo
                key={cupo.clave}
                cupo={cupo}
                actual={actual}
                recargar={recargar}
              />
            ) : null;
          })
        )}
      </Seccion>

      <Seccion titulo="Uso de correo, toda la plataforma">
        {usoCorreo.error !== undefined ? (
          <Vacio>{usoCorreo.error}</Vacio>
        ) : (
          <View style={styles.kpis}>
            {[
              { label: 'Gratis hoy', n: usoCorreo.datos.gratis.hoy },
              { label: 'Gratis este mes', n: usoCorreo.datos.gratis.mes },
              { label: 'Mailing hoy', n: usoCorreo.datos.mailing.hoy },
              { label: 'Mailing este mes', n: usoCorreo.datos.mailing.mes },
            ].map((k) => (
              <View key={k.label} style={styles.kpi}>
                <Text style={styles.kpiNumero}>{k.n}</Text>
                <Text style={styles.textoSecundario}>{k.label}</Text>
              </View>
            ))}
          </View>
        )}
        <Text style={styles.textoSecundario}>Los días y los meses se cuentan en UTC, igual que los cupos.</Text>
        <Text style={styles.textoSecundario}>Los mensajes de WhatsApp de toda la plataforma se ven en la web.</Text>
      </Seccion>
    </ScrollView>
  );
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  contenido: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.lg },
  seccion: { gap: spacing.sm },
  tituloSeccion: { fontSize: fontSize.xs, fontWeight: 'bold', letterSpacing: 0.6, color: c.accent },
  tarjeta: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.md,
    gap: spacing.sm,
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
  titulo: { fontSize: fontSize.lg, fontWeight: 'bold', color: c.primary },
  subtitulo: { fontSize: fontSize.sm, fontWeight: '600', color: c.primary },
  textoSecundario: { fontSize: fontSize.xs, color: c.secondary },
  pais: { borderTopWidth: 1, borderTopColor: c.border, paddingTop: spacing.sm, gap: spacing.sm },
  filaCampo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  etiquetaCampo: { fontSize: fontSize.sm, color: c.secondary },
  input: {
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
  },
  botonPrimarioTexto: { fontSize: fontSize.sm, fontWeight: '600', color: c.onAccent },
  deshabilitado: { opacity: 0.5 },
  resultado: { fontSize: fontSize.sm },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  kpi: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.sm,
    alignItems: 'center',
  },
  kpiNumero: { fontSize: fontSize.lg, fontWeight: 'bold', color: c.primary },
});
