// Spec 216 — los módulos de Pro de un local o banda en su ficha de admin: estado,
// suscripción, uso y los botones del admin, más lo último que salió, solo lectura. Port
// de `ModulosDelTenant.js` de la web (W-376), mismos textos. El admin no envía ni publica
// en nombre de nadie. Aquí sí van precios: solo lo ve el admin.

import { useState, type ReactNode } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useModulosDelTenant, type AvisosDelTenant } from '../../hooks/useModulosDelTenant';
import { darModulo, estadoDelModulo, type Bloque, type SuscripcionDeModulo } from '../../lib/adminModulos';
import { MODULOS_PRO, type ModuloPro } from '../../lib/modulosPro';
import type { TipoTenant } from '../../lib/adminPro';
import type { CupoCorreo } from '../../hooks/useCorreoCrm';
import { esPro, esProSinVencimiento, fechaLargaPro } from '../../lib/pro';
import { formatearMonto } from '../../lib/precio';
import { cuandoEs } from '../../lib/programarAviso';
import { confirmar } from '../../lib/confirm';
import { spacing, borderRadius, fontSize, Paleta } from '../../theme';
import { useEstilos } from '../../hooks/useEstilos';
import { useTema } from '../../context/TemaContext';

const PLAZOS = [
  { dias: 30, etiqueta: '+1 mes', texto: '1 mes' },
  { dias: 90, etiqueta: '+3 meses', texto: '3 meses' },
];

const ESTADOS_SUSCRIPCION: Record<string, string> = {
  esperando: 'esperando el pago',
  activa: 'activa',
  pausada: 'pausada',
  cancelada: 'cancelada',
};

const ULTIMOS = 5;

interface Props {
  tipo: TipoTenant;
  id: string;
  nombre: string;
  pais: string | null;
  proHasta: string | null;
  cupoCorreo: CupoCorreo | null | undefined;
  /** El hook vive en la pantalla: tirar hacia abajo también recarga esto. */
  datos: ReturnType<typeof useModulosDelTenant>;
  onCambio: () => void;
}

/** La línea de uso del módulo; `null` si no se sabe. */
function usoDelModulo(
  clave: ModuloPro['clave'],
  cupoCorreo: CupoCorreo | null | undefined,
  avisos: Bloque<AvisosDelTenant>
): string | null {
  if (clave === 'mailing') {
    if (!cupoCorreo) return null;
    return cupoCorreo.plan === 'mailing'
      ? `Correos: ${cupoCorreo.usadosHoy} de ${cupoCorreo.diario ?? 'sin tope'} hoy.`
      : `Correos gratis: ${cupoCorreo.usadosMes} de ${cupoCorreo.mensual ?? 'sin tope'} este mes.`;
  }
  if (clave === 'whatsapp') {
    const cupo = avisos.datos?.cupo;
    return cupo ? `Mensajes: ${cupo.usados} de ${cupo.mensual ?? 'sin tope'} este mes.` : null;
  }
  return null;
}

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

function Fila({ titulo, estado, detalle, error }: {
  titulo: string;
  estado: string;
  detalle: string;
  error?: string | null;
}) {
  const styles = useEstilos(crearEstilos);
  const fallo = estado === 'fallido' || estado === 'fallida';
  return (
    <View style={styles.tarjeta}>
      <View style={styles.filaTitulo}>
        <Text style={[styles.titulo, styles.tituloFlexible]} numberOfLines={1}>
          {titulo}
        </Text>
        <Text style={[styles.estado, fallo && styles.textoPeligro]}>{estado.replace('_', ' ')}</Text>
      </View>
      <Text style={styles.textoSecundario}>{detalle}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

interface PropsModulo {
  tipo: TipoTenant;
  id: string;
  nombre: string;
  modulo: ModuloPro;
  hasta: string | null;
  proHasta: string | null;
  suscripcion: SuscripcionDeModulo | undefined;
  errorSuscripciones: string | undefined;
  uso: string | null;
  onCambio: () => void;
}

function Modulo({
  tipo, id, nombre, modulo, hasta, proHasta, suscripcion, errorSuscripciones, uso, onCambio,
}: PropsModulo) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);

  const { texto: estado, vigente } = estadoDelModulo({ hasta, proHasta });
  const tenant = { sonopolisProHasta: proHasta };
  const proAnterior = esPro(tenant);
  const hastaProAnterior = !proAnterior
    ? null
    : esProSinVencimiento(tenant)
      ? 'sin vencimiento'
      : `hasta el ${fechaLargaPro(proHasta!)}`;
  const cobrando = suscripcion?.estado === 'activa' || suscripcion?.estado === 'pausada';

  const cambiar = (dias: number, title: string, message: string, ok: string, destructive = false) => {
    confirmar({ title, message, destructive }, async () => {
      setOcupado(true);
      setResultado(null);
      try {
        await darModulo(tipo, id, modulo.clave, dias);
        setResultado({ ok: true, texto: ok });
        onCambio();
      } catch (e: any) {
        setResultado({ ok: false, texto: e?.message ?? 'No se pudo cambiar el módulo' });
      } finally {
        setOcupado(false);
      }
    });
  };

  const avisosAlQuitar = [
    'Se apaga al instante.',
    cobrando && 'Su suscripción de Mercado Pago sigue cobrando y el próximo cobro lo vuelve a abrir.',
    proAnterior && 'Lo sigue teniendo por el Pro anterior.',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <View style={styles.tarjeta}>
      <Text style={styles.titulo}>{modulo.corto}</Text>
      <Text style={[styles.estado, (vigente || proAnterior) && styles.estadoActivo]}>{estado}</Text>
      {vigente && proAnterior && (
        <Text style={styles.textoSecundario}>También lo abre el Pro anterior, {hastaProAnterior}.</Text>
      )}
      {uso && <Text style={styles.textoSecundario}>{uso}</Text>}
      <Text style={styles.textoSecundario} selectable>
        {errorSuscripciones ??
          (suscripcion
            ? `Suscripción ${ESTADOS_SUSCRIPCION[suscripcion.estado] ?? suscripcion.estado} · ${formatearMonto(suscripcion.monto, suscripcion.moneda)} al mes · código ${suscripcion.codigo}`
            : 'Sin suscripción.')}
      </Text>

      <View style={styles.botones}>
        {PLAZOS.map((p) => (
          <TouchableOpacity
            key={p.dias}
            style={[styles.boton, ocupado && styles.deshabilitado]}
            disabled={ocupado}
            accessibilityRole="button"
            accessibilityLabel={`${p.etiqueta} de ${modulo.corto}`}
            onPress={() =>
              cambiar(
                p.dias,
                `¿Sumar ${p.texto} de ${modulo.corto} a ${nombre}?`,
                'Desde aquí no se cobra nada.',
                `${modulo.corto} extendido: ${nombre}`
              )
            }
          >
            <Text style={styles.botonTexto}>{p.etiqueta}</Text>
          </TouchableOpacity>
        ))}
        {vigente && (
          <TouchableOpacity
            style={[styles.boton, styles.botonFantasma, ocupado && styles.deshabilitado]}
            disabled={ocupado}
            accessibilityRole="button"
            accessibilityLabel={`Quitar ${modulo.corto}`}
            onPress={() =>
              cambiar(
                0,
                `¿Quitar ${modulo.corto} a ${nombre}?`,
                avisosAlQuitar,
                `${modulo.corto} quitado: ${nombre}`,
                true
              )
            }
          >
            <Text style={[styles.botonTexto, styles.textoPeligro]}>Quitar</Text>
          </TouchableOpacity>
        )}
      </View>
      {resultado && (
        <Text style={[styles.resultado, { color: resultado.ok ? colores.success : colores.danger }]}>
          {resultado.texto}
        </Text>
      )}
    </View>
  );
}

export default function ModulosDelTenant({
  tipo, id, nombre, pais, proHasta, cupoCorreo, datos, onCambio,
}: Props) {
  const styles = useEstilos(crearEstilos);
  const { modulos, suscripciones, correos, avisos } = datos;

  return (
    <View>
      <Seccion titulo="Módulos Pro">
        {modulos.error !== undefined ? (
          <Vacio>{modulos.error}</Vacio>
        ) : (
          MODULOS_PRO.map((m) => (
            <Modulo
              // La clave incluye el tenant: el aviso de un cambio no pasa a otra ficha.
              key={`${tipo}:${id}:${m.clave}`}
              tipo={tipo}
              id={id}
              nombre={nombre}
              modulo={m}
              hasta={modulos.datos![m.clave] ?? null}
              proHasta={proHasta}
              suscripcion={suscripciones.datos?.[m.clave]}
              errorSuscripciones={suscripciones.error}
              uso={usoDelModulo(m.clave, cupoCorreo, avisos)}
              onCambio={onCambio}
            />
          ))
        )}
      </Seccion>

      <Seccion titulo="Últimos correos">
        {correos.error !== undefined ? (
          <Vacio>{correos.error}</Vacio>
        ) : correos.datos.length === 0 ? (
          <Vacio>No ha mandado correos.</Vacio>
        ) : (
          correos.datos.map((c) => (
            <Fila
              key={c.id}
              titulo={c.asunto}
              estado={c.estado}
              detalle={[
                cuandoEs(c.createdAt, pais),
                `${c.destinatarios} enviados`,
                c.pendientes > 0 && `${c.pendientes} en cola`,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ))
        )}
      </Seccion>

      <Seccion titulo="Avisos de WhatsApp programados">
        {avisos.error !== undefined ? (
          <Vacio>{avisos.error}</Vacio>
        ) : avisos.datos.avisos.length === 0 ? (
          <Vacio>Sin avisos programados.</Vacio>
        ) : (
          avisos.datos.avisos.slice(0, ULTIMOS).map((a) => (
            <Fila
              key={a.id}
              titulo={a.evento?.artista ?? 'Evento'}
              estado={a.estado}
              detalle={[
                `Para el ${cuandoEs(a.programadoPara, a.evento?.pais ?? pais)}`,
                a.recipientsCount != null && `${a.recipientsCount} mensajes`,
              ]
                .filter(Boolean)
                .join(' · ')}
              error={a.error}
            />
          ))
        )}
      </Seccion>

      <Text style={styles.nota}>Los avisos enviados a mano y las publicaciones de redes se ven en la web.</Text>
    </View>
  );
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  seccion: { marginTop: spacing.lg, gap: spacing.sm },
  tituloSeccion: { fontSize: fontSize.xs, fontWeight: 'bold', letterSpacing: 0.6, color: c.accent },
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
  filaTitulo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titulo: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary },
  tituloFlexible: { flex: 1 },
  estado: { fontSize: fontSize.xs, fontWeight: '600', color: c.muted },
  estadoActivo: { color: c.success },
  textoSecundario: { fontSize: fontSize.xs, color: c.secondary },
  error: { fontSize: fontSize.xs, color: c.danger },
  botones: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  boton: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: c.cardBackground,
  },
  botonFantasma: { borderColor: 'transparent', backgroundColor: 'transparent' },
  botonTexto: { fontSize: fontSize.sm, fontWeight: '600', color: c.primary },
  textoPeligro: { color: c.danger },
  deshabilitado: { opacity: 0.5 },
  resultado: { fontSize: fontSize.sm },
  nota: { fontSize: fontSize.xs, color: c.secondary, marginTop: spacing.sm },
});
