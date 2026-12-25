// Spec 206 — bloque «Bandas y local» de la edición del evento (W-355).
// Spec 221 — lo ve todo el que edita (W-360): la banda principal la cambia solo el admin y
// el local, el owner del evento y el admin (W-367). Hermano de
// sonopolisWeb/components/BandasYLocal.js. Qué se permite lo vuelve a decidir la base.

import { Fragment, useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import ArtistaSelector from './ArtistaSelector';
import LocalNuevo from './LocalNuevo';
import SelectorBandaAdmin, { EtiquetaBanda } from './SelectorBandaAdmin';
import {
  adminCambiarPrincipalEvento,
  agregarBandaAdicional,
  bandasDelEventoAdmin,
  cambiarLocalEvento,
  quitarBandaAdicional,
  type BandaDelEvento,
  type BandaEncontrada,
} from '../lib/adminEdicion';
import { estaEnElEvento, puedeQuitarBanda, siguienteOrden } from '../lib/bandas';
import { invitarDuenoLocalDelEvento } from '../lib/invitacionLocal';
import { mensajeErrorInvitacion } from '../lib/invitacionesSonopolis';
import { estadoUbicacionLocal } from '../lib/localDelEvento';
import {
  crearLocalConUbicacion,
  ErrorLocalNuevo,
  faltanDatosLocalNuevo,
  localNuevoVacio,
  type LocalNuevoDatos,
} from '../lib/localNuevo';
import type { Punto } from '../lib/ubicacion';
import type { Venue } from '../types';
import { useVenues } from '../context/VenuesContext';
import { usePais } from '../context/PaisContext';
import { spacing, borderRadius, fontSize, Paleta } from '../theme';
import { useEstilos } from '../hooks/useEstilos';
import { useTema } from '../context/TemaContext';

const comparable = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const nombreDe = (b: { nombre: string }) => b.nombre || 'Sin nombre';

// «Editar local» y no «Dónde», como en la web: esta pantalla no tiene ese bloque.
const AVISOS_UBICACION = {
  'sin-ubicacion-propio':
    'Este local todavía no tiene ubicación. Después de cambiarlo, márcala desde Editar local.',
  'sin-ubicacion-ajeno':
    'Este local todavía no tiene ubicación: el evento no va a aparecer en el mapa hasta que su dueño la marque. Si el evento es en otro lugar, crea el local nuevo.',
};

interface Props {
  eventoId: string;
  userId: string;
  admin: boolean;
  puedeCambiarLocal: boolean;
  esOwner: boolean;
  local: { id: string; nombre: string } | null;
  onCambio: () => Promise<void>;
  onCambioPrincipal: (artistName: string) => void;
}

export default function BandasYLocal({
  eventoId, userId, admin, puedeCambiarLocal, esOwner, local, onCambio, onCambioPrincipal,
}: Props) {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const { allVenues, createVenue, guardarUbicacionLocal } = useVenues();
  const { pais: paisActivo } = usePais();
  const [bandas, setBandas] = useState<BandaDelEvento[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  // `enLocal`: el aviso sale junto al local, para que se vea donde se tocó el botón.
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string; enLocal?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [cambiando, setCambiando] = useState(false);
  const [busquedaLocal, setBusquedaLocal] = useState('');
  const [localElegido, setLocalElegido] = useState<{ id: string; nombre: string } | null>(null);
  // `key` del selector de otras bandas: cambiarla lo vacía tras cada elección.
  const [selector, setSelector] = useState(0);
  const [creandoLocal, setCreandoLocal] = useState(false);
  // `null` hasta abrir el formulario por primera vez; cancelar no borra lo escrito.
  const [localNuevo, setLocalNuevo] = useState<LocalNuevoDatos | null>(null);
  const [ubicacion, setUbicacion] = useState<Punto | null>(null);
  // Sin punto pero resuelta es «Continuar sin ubicación», solo donde no hay mapa.
  const [ubicacionResuelta, setUbicacionResuelta] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setBandas(await bandasDelEventoAdmin(eventoId));
      setErrorCarga(null);
    } catch (e: any) {
      setErrorCarga(e?.message ?? 'No se pudieron leer las bandas');
    }
  }, [eventoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Toda escritura pasa por acá: bloquea los botones, avisa y relee. El mensaje de error
  // es el de la base, tal cual.
  const correr = async (accion: () => Promise<string>, enLocal = false) => {
    setOcupado(true);
    setAviso(null);
    try {
      const texto = await accion();
      setAviso({ ok: true, texto, enLocal });
      await cargar();
      await onCambio();
    } catch (e: any) {
      setAviso({ ok: false, texto: e?.message ?? 'No se pudo guardar', enLocal });
    } finally {
      setOcupado(false);
    }
  };

  const principal = bandas?.find((b) => b.orden === 0) ?? null;
  const adicionales = bandas?.filter((b) => b.orden !== 0) ?? [];

  const cambiarPrincipal = (banda: BandaEncontrada) =>
    correr(async () => {
      const fila = await adminCambiarPrincipalEvento(eventoId, banda);
      setCambiando(false);
      onCambioPrincipal(fila.artist_name);
      return `${nombreDe(banda)} es la banda principal`;
    });

  const agregar = (banda: BandaEncontrada) => {
    setSelector((n) => n + 1);
    if (estaEnElEvento(bandas ?? [], banda)) {
      setAviso({ ok: false, texto: 'Esa banda ya está en el evento' });
      return;
    }
    correr(async () => {
      await agregarBandaAdicional(eventoId, banda, siguienteOrden(adicionales));
      return `${nombreDe(banda)} se agregó al evento`;
    });
  };

  const quitar = (banda: BandaDelEvento) =>
    correr(async () => {
      await quitarBandaAdicional(eventoId, banda);
      return `${nombreDe(banda)} se quitó del evento`;
    });

  const cambiarLocal = () => {
    if (!localElegido) return;
    const elegido = localElegido;
    correr(async () => {
      await cambiarLocalEvento(eventoId, elegido.id);
      setLocalElegido(null);
      setBusquedaLocal('');
      return `El evento ahora es en ${elegido.nombre}`;
    }, true);
  };

  const abrirLocalNuevo = () => {
    const pais = allVenues.find((v) => v.id === local?.id)?.pais ?? paisActivo;
    setLocalNuevo((l) => l ?? localNuevoVacio(pais));
    setCreandoLocal(true);
    setAviso(null);
  };

  const marcarUbicacion = (punto: Punto | null, resuelta: boolean) => {
    setUbicacion(punto);
    setUbicacionResuelta(resuelta);
  };

  const cancelarLocalNuevo = () => {
    setCreandoLocal(false);
    marcarUbicacion(null, false);
  };

  const crearYCambiar = async () => {
    if (!localNuevo) return;
    setOcupado(true);
    setAviso(null);
    let venue: Venue | null = null;
    let cambiado = false;
    try {
      venue = await crearLocalConUbicacion({
        datos: localNuevo,
        ubicacion,
        ownerId: userId,
        createVenue,
        guardarUbicacionLocal,
      });
      await cambiarLocalEvento(eventoId, venue.id);
      cambiado = true;
      let texto = `El evento ahora es en ${venue.name}`;
      let ok = true;
      const correo = localNuevo.correo.trim();
      if (correo) {
        // El cambio ya está hecho: un fallo de la invitación no lo deshace.
        const motivo = await invitarDuenoLocalDelEvento({ email: correo, venueId: venue.id }).then(
          (r) => r.emailError,
          mensajeErrorInvitacion,
        );
        if (motivo) {
          texto = `Local cambiado, pero no salió la invitación — ${motivo}`;
          ok = false;
        }
      }
      setAviso({ ok, texto, enLocal: true });
    } catch (e: any) {
      if (e instanceof ErrorLocalNuevo) venue = e.venue;
      setAviso({ ok: false, texto: e?.message ?? 'No se pudo guardar', enLocal: true });
    } finally {
      // Si el local alcanzó a crearse, el formulario se cierra. Si el cambio no se hizo,
      // queda elegido en el buscador: se reintenta sin crearlo dos veces.
      if (venue) {
        setLocalElegido(cambiado ? null : { id: venue.id, nombre: venue.name });
        setBusquedaLocal(cambiado ? '' : venue.name);
        setLocalNuevo(null);
        cancelarLocalNuevo();
      }
      if (cambiado) await onCambio();
      setOcupado(false);
    }
  };

  const filtro = comparable(busquedaLocal);
  const locales = filtro ? allVenues.filter((v) => comparable(v.name).includes(filtro)).slice(0, 8) : [];
  const sinCambioDeLocal = !localElegido || localElegido.id === local?.id;
  const estadoElegido = sinCambioDeLocal
    ? null
    : estadoUbicacionLocal(allVenues.find((v) => v.id === localElegido.id), userId);
  const avisoUbicacion =
    estadoElegido && estadoElegido !== 'con-ubicacion' ? AVISOS_UBICACION[estadoElegido] : null;
  const sinDatosLocalNuevo = !localNuevo || faltanDatosLocalNuevo(localNuevo) || !ubicacionResuelta;

  const mensaje = aviso && (
    <Text style={[styles.aviso, aviso.ok ? styles.avisoOk : styles.avisoError]}>{aviso.texto}</Text>
  );

  return (
    <View style={styles.tarjeta}>
      <Text style={styles.titulo}>{puedeCambiarLocal ? 'Bandas y local' : 'Bandas'}</Text>
      <Text style={styles.bajada}>
        {admin
          ? 'Cambiar la banda principal o el local también cambia quién puede editar el evento.'
          : esOwner
            ? 'Para cambiar la banda principal, escríbenos.'
            : 'Para cambiar la banda principal o el local, escríbenos.'}
      </Text>
      {!aviso?.enLocal && mensaje}
      {errorCarga && <Text style={[styles.aviso, styles.avisoError]}>{errorCarga}</Text>}

      {!bandas ? (
        !errorCarga && <ActivityIndicator color={colores.accent} />
      ) : (
        <>
          <Text style={styles.label}>Banda principal</Text>
          {principal ? (
            <View style={styles.fila}>
              <View style={styles.datos}>
                <Text style={styles.texto}>{nombreDe(principal)}</Text>
                <EtiquetaBanda tipo={principal.tipo} />
              </View>
              {admin && (
                <TouchableOpacity
                  style={[styles.boton, ocupado && styles.deshabilitado]}
                  disabled={ocupado}
                  onPress={() => setCambiando((v) => !v)}
                >
                  <Text style={styles.botonTexto}>{cambiando ? 'Cancelar' : 'Cambiar'}</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            <Text style={styles.vacio}>Sin banda principal.</Text>
          )}
          {admin && (!principal || cambiando) && (
            <SelectorBandaAdmin
              tipos={['cuenta', 'ficha']}
              placeholder="Buscar banda o cuenta"
              textoAccion="Elegir"
              textoVacio="No hay bandas con ese nombre."
              deshabilitado={ocupado}
              onElegir={cambiarPrincipal}
            />
          )}

          <Text style={styles.label}>Otras bandas</Text>
          {adicionales.length === 0 && <Text style={styles.vacio}>No hay otras bandas.</Text>}
          {adicionales.map((b) => (
            <View key={`${b.tipo}:${b.id}`} style={styles.fila}>
              <View style={styles.datos}>
                <Text style={styles.texto}>{nombreDe(b)}</Text>
                <EtiquetaBanda tipo={b.tipo} />
                {b.tipo === 'cuenta' && b.id === userId && <Text style={styles.bajada}>(tú)</Text>}
              </View>
              {puedeQuitarBanda({ banda: b, userId, admin }) && (
                <TouchableOpacity
                  style={[styles.boton, ocupado && styles.deshabilitado]}
                  disabled={ocupado}
                  onPress={() => quitar(b)}
                >
                  <Text style={styles.botonTexto}>Quitar</Text>
                </TouchableOpacity>
              )}
            </View>
          ))}
          {admin ? (
            <SelectorBandaAdmin
              tipos={['cuenta', 'ficha']}
              placeholder="Agregar otra banda"
              textoAccion="Agregar"
              textoVacio="No hay bandas con ese nombre."
              deshabilitado={ocupado}
              onElegir={agregar}
            />
          ) : (
            <View pointerEvents={ocupado ? 'none' : 'auto'} style={ocupado && styles.deshabilitado}>
              <ArtistaSelector
                key={selector}
                userId={userId}
                value={null}
                onChange={(banda) => banda && agregar(banda)}
              />
            </View>
          )}
        </>
      )}

      {puedeCambiarLocal && (
        <>
          <Text style={styles.label}>Local</Text>
          <Text style={styles.texto}>{local?.nombre || 'Sin local'}</Text>
          {creandoLocal && localNuevo ? (
            <>
              <LocalNuevo
                value={localNuevo}
                onChange={setLocalNuevo}
                ubicacion={ubicacion}
                onUbicacion={marcarUbicacion}
                onCancelar={cancelarLocalNuevo}
              />
              <TouchableOpacity
                style={[styles.botonPrincipal, (ocupado || sinDatosLocalNuevo) && styles.deshabilitado]}
                disabled={ocupado || sinDatosLocalNuevo}
                onPress={crearYCambiar}
              >
                <Text style={styles.botonPrincipalTexto}>Crear local y cambiar</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TextInput
                style={styles.input}
                value={busquedaLocal}
                onChangeText={(t) => {
                  setBusquedaLocal(t);
                  setLocalElegido(null);
                }}
                placeholder="Buscar local"
                placeholderTextColor={colores.muted}
                autoCorrect={false}
              />
              {locales.map((v) => (
                <Fragment key={v.id}>
                  <TouchableOpacity
                    style={[styles.opcion, localElegido?.id === v.id && styles.opcionElegida]}
                    onPress={() => setLocalElegido({ id: v.id, nombre: v.name })}
                  >
                    <Text style={styles.texto}>{[v.name, v.comuna].filter(Boolean).join(' · ')}</Text>
                  </TouchableOpacity>
                  {localElegido?.id === v.id && avisoUbicacion && (
                    <Text style={styles.bajada}>{avisoUbicacion}</Text>
                  )}
                </Fragment>
              ))}
              <TouchableOpacity
                style={[styles.botonPrincipal, (ocupado || sinCambioDeLocal) && styles.deshabilitado]}
                disabled={ocupado || sinCambioDeLocal}
                onPress={cambiarLocal}
              >
                <Text style={styles.botonPrincipalTexto}>{local ? 'Cambiar local' : 'Poner local'}</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={ocupado} onPress={abrirLocalNuevo}>
                <Text style={styles.enlace}>+ Crear local nuevo</Text>
              </TouchableOpacity>
            </>
          )}
          {aviso?.enLocal && mensaje}
        </>
      )}
    </View>
  );
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  tarjeta: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.md,
    padding: spacing.lg,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  titulo: { fontSize: fontSize.lg, fontWeight: 'bold', color: c.primary },
  bajada: { fontSize: fontSize.xs, color: c.muted },
  label: { fontSize: fontSize.sm, fontWeight: '600', color: c.primary, marginTop: spacing.sm },
  texto: { fontSize: fontSize.sm, color: c.primary },
  vacio: { fontSize: fontSize.sm, color: c.secondary },
  aviso: { fontSize: fontSize.sm, marginTop: spacing.xs },
  avisoOk: { color: c.success },
  avisoError: { color: c.danger },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  datos: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  boton: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  botonTexto: { fontSize: fontSize.xs, fontWeight: '600', color: c.primary },
  input: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
    fontSize: fontSize.md,
    color: c.primary,
    backgroundColor: c.cardBackground,
  },
  opcion: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
  },
  opcionElegida: { borderColor: c.accent, backgroundColor: c.accentLight },
  botonPrincipal: {
    backgroundColor: c.accent,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  botonPrincipalTexto: { color: c.onAccent, fontWeight: 'bold', fontSize: fontSize.sm },
  deshabilitado: { opacity: 0.5 },
  enlace: { fontSize: fontSize.sm, color: c.accent, fontWeight: '600', marginTop: spacing.sm },
});
