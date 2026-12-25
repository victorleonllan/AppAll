import { useState, useEffect, useRef } from 'react';
import { Platform, Share, Linking, Image } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  Alert, TextInput,
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';
import { useEventos } from '../context/EventosContext';
import { useEventoPermisos } from '../hooks/useEventoPermisos';
import { useBandasDelEvento } from '../hooks/useBandasDelEvento';
import { useEstadoEventoEnVivo } from '../hooks/useEstadoEventoEnVivo';
import { usePrecioVigente } from '../hooks/usePrecioVigente';
import { useEspecialesVigentes } from '../hooks/useEspecialesVigentes';
import AvisoCancelacion from '../components/AvisoCancelacion';
import PrecioEvento from '../components/PrecioEvento';
import SelectorTipoEntrada, { GENERAL } from '../components/SelectorTipoEntrada';
import DestinatariosPack from '../components/DestinatariosPack';
import { etiquetaDeEspecial, maxPacksPorCompra, primerDestinatarioInvalido } from '../lib/especiales';
import OptInWhatsApp from '../components/OptInWhatsApp';
import AvisarWhatsApp from '../components/AvisarWhatsApp';
import { useTenantDelEvento } from '../hooks/useTenantCrm';
import { useTenantRedes } from '../hooks/useTenantRedes';
import { useConexionesRedes } from '../hooks/useConexionesRedes';
import { useTelefonoPropio, dispararOptInDeCompra } from '../hooks/useOptInWhatsApp';
import { formatearMonto } from '../lib/precio';
import { URL_WEB, VERSION_PREVIEW_LINK } from '../constants/web';
import { Pasarela, getPasarelas, NOMBRE_PASARELA } from '../lib/pasarelas';
import { crearPagoCompra, ErrorPago, mensajeErrorPago } from '../lib/pagoCompra';
import { guardarCheckout } from '../lib/checkoutGuardado';
import { confirmar } from '../lib/confirm';
import { CarteleraStackParamList } from '../navigation/CarteleraStack';
import { spacing, borderRadius, fontSize, Paleta } from '../theme';
import { useEstilos } from '../hooks/useEstilos';
import { useTema } from '../context/TemaContext';

type DetalleRoute = RouteProp<CarteleraStackParamList, 'DetalleEvento'>;
type NavProp = NativeStackNavigationProp<CarteleraStackParamList, 'DetalleEvento'>;

// Spec 166 — qué se compra: la general (`especialId` null, de a una) o `cantidad` packs.
type CompraElegida = { especialId: string | null; cantidad: number; destinatarios: string[] };

export default function DetalleEventoScreen() {
  const styles = useEstilos(crearEstilos);
  const { colores } = useTema();
  const route = useRoute<DetalleRoute>();
  const navigation = useNavigation<NavProp>();
  const { user, signInOtp } = useAuth();
  const { eventos, deleteEvento } = useEventos();

  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'idle' | 'email' | 'enviado' | 'comprando'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [emailEnviado, setEmailEnviado] = useState('');
  const [gestionando, setGestionando] = useState(false);
  const [errorGestion, setErrorGestion] = useState<string | null>(null);

  // Candado de la auto-compra — ver comentario en el efecto de abajo
  const autoCompraIniciada = useRef(false);

  const evento = eventos.find((e) => e.id === route.params.eventoId);
  const permisos = useEventoPermisos(evento?.id);
  const { bandas } = useBandasDelEvento(evento);

  // Spec 120 — los hooks nuevos van antes del return temprano: un hook después
  // de un return cambia el número de hooks entre renders y React lo rompe.
  const enVivo = useEstadoEventoEnVivo(evento?.id ?? null, {
    cancelado: evento?.status === 'cancelled',
    motivo: evento?.cancelReason ?? null,
  });
  // Se consulta para todo evento no cancelado: además del precio, el RPC dice si
  // el país del evento vende hoy (`se_vende`, spec 100).
  const { vigente } = usePrecioVigente(evento && !enVivo.cancelado ? evento.id : null);

  // Spec 166 — mismas condiciones que la web para pedir packs (`page.js:153`).
  const { especiales, recargar: recargarEspeciales } = useEspecialesVigentes(
    evento && !enVivo.cancelado && (evento.monto ?? 0) > 0 ? evento.id : null
  );
  const [opcion, setOpcion] = useState<string>(GENERAL);
  const [cantidad, setCantidad] = useState(1); // con un pack son packs; la general va de a 1
  const [destinatarios, setDestinatarios] = useState<string[]>([]);
  // Default de la web: la general; agotada y con packs, el primer pack. No cabe en el
  // useState inicial porque la lista llega después, y se decide una sola vez.
  const opcionInicialFijada = useRef(false);
  useEffect(() => {
    if (especiales === null || opcionInicialFijada.current) return;
    opcionInicialFijada.current = true;
    const agotada = vigente?.restantes != null && vigente.restantes <= 0;
    if (agotada && especiales.length > 0) setOpcion(especiales[0].id);
  }, [especiales, vigente]);
  // Decisión 4 — si tras releer el pack elegido ya no viene, queda elegida la general.
  useEffect(() => {
    if (especiales === null || opcion === GENERAL || especiales.some((e) => e.id === opcion)) return;
    setOpcion(GENERAL);
    setCantidad(1);
    setDestinatarios([]);
  }, [especiales, opcion]);

  // Spec 160 — pasarelas activas del país del evento, como la web (W-190).
  const [pasarelas, setPasarelas] = useState<Pasarela[] | null>(null); // null = cargando
  const [recargaPasarelas, setRecargaPasarelas] = useState(0);
  const [pasarelaEnCurso, setPasarelaEnCurso] = useState<Pasarela | null>(null);
  const [errorCompra, setErrorCompra] = useState<string | null>(null);

  useEffect(() => {
    if (!evento?.pais || enVivo.cancelado) return;
    let activo = true;
    getPasarelas(evento.pais)
      .then((p) => { if (activo) setPasarelas(p); })
      .catch((err) => {
        // Mercado Pago y no `[]` como la web: es lo que la app hacía antes, y un error de
        // red no debe esconder la compra. La base vuelve a validar la pasarela al reservar.
        console.error('[DetalleEvento] getPasarelas falló:', err);
        if (activo) setPasarelas(['mercadopago']);
      });
    return () => { activo = false; };
  }, [evento?.pais, enVivo.cancelado, recargaPasarelas]);

  // Spec 156 — el tenant solo se resuelve si alguien lo necesita (owner o compra
  // posible), como la web (`page.js:172-179`): un fan sin sesión no paga tres consultas.
  const hayCompra = !!user && (evento?.monto ?? 0) > 0 && !enVivo.cancelado;
  const { tenant: tenantEvento } = useTenantDelEvento(
    evento && (permisos.rol === 'owner' || hayCompra) ? evento : null
  );
  const telefonoPropio = useTelefonoPropio();

  // Spec 157 — el tenant es el de quien publica, no el del evento: un local puede anunciar
  // el show de una banda en su sala. La API vuelve a revisar el rol (`event_role_of`).
  const tenantRedes = useTenantRedes();
  const redesHabilitado =
    tenantRedes.estado === 'listo' && tenantRedes.tieneRedes && !!permisos.rol && evento?.status !== 'cancelled';
  const { disponibles: redesDisponibles } = useConexionesRedes(tenantRedes.tenantType, redesHabilitado);
  const [optIn, setOptIn] = useState({ acepta: false, telefono: '' });
  useEffect(() => {
    if (telefonoPropio) setOptIn((v) => (v.telefono ? v : { ...v, telefono: telefonoPropio }));
  }, [telefonoPropio]);

  if (!evento) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorTexto}>Evento no encontrado</Text>
      </View>
    );
  }

  const cancelado = enVivo.cancelado;
  const monto = evento.monto ?? 0;
  // Si el RPC falló (`vigente === null`) no se bloquea: la base lo vuelve a
  // revisar al reservar, y un error de red no debe esconder la compra.
  // Spec 160 — sin pasarelas activas tampoco se vende, como la web (W-190).
  const ventaCerrada = vigente?.seVende === false || pasarelas?.length === 0;
  // Mientras carga se dibuja el botón de siempre: con una sola pasarela no hay parpadeo.
  const opciones: Pasarela[] = pasarelas ?? ['mercadopago'];

  // Spec 166 — packs. Si el pack elegido deja de venir en la lista, `especialElegido`
  // cae a null y la pantalla vuelve a la general sin comprar (Decisión 4).
  const generalAgotada = vigente?.restantes != null && vigente.restantes <= 0;
  const hayPacks = !ventaCerrada && (especiales?.length ?? 0) > 0;
  const especialElegido =
    opcion === GENERAL ? null : (especiales ?? []).find((e) => e.id === opcion) ?? null;
  const entradas = cantidad * (especialElegido?.multiplicador ?? 1);
  const tope = especialElegido
    ? Math.max(1, Math.min(maxPacksPorCompra(especialElegido.multiplicador), especialElegido.restantes))
    : 1;
  const filas = especialElegido ? entradas - 1 : 0;
  const visibles = Array.from({ length: filas }, (_, i) => destinatarios[i] ?? '');
  const invalida = primerDestinatarioInvalido(visibles);
  const errorDestinatarios = invalida >= 0 ? `Revisa el correo de la entrada ${invalida + 2}` : null;
  const total = (especialElegido?.monto ?? 0) * cantidad;
  const textoTotal = especialElegido
    ? formatearMonto(total, especialElegido.moneda ?? evento.moneda)
    : '';

  const elegirOpcion = (o: string) => {
    setOpcion(o);
    setCantidad(1);
    setDestinatarios([]);
  };
  // Recorta al final: lo escrito en las filas que quedan no se toca.
  const cambiarCantidad = (n: number) => {
    setCantidad(n);
    const multiplicador = especialElegido?.multiplicador ?? 1;
    setDestinatarios((d) => d.slice(0, Math.max(0, n * multiplicador - 1)));
  };
  const cambiarDestinatario = (i: number, valor: string) => {
    setDestinatarios((d) => {
      const nuevo = Array.from({ length: Math.max(d.length, i + 1) }, (_, k) => d[k] ?? '');
      nuevo[i] = valor;
      return nuevo;
    });
  };

  // Spec 166 — la elección del pack para la vuelta del enlace mágico (Decisión 5). Si el
  // almacenamiento no está, la compra sigue y la elección vuelve vacía.
  const borrarPendingCompra = async () => {
    try {
      if (Platform.OS === 'web') localStorage.removeItem('pending_compra');
      else await AsyncStorage.removeItem('pending_compra');
    } catch (e) {
      console.error('[DetalleEvento] no se pudo borrar pending_compra:', e);
    }
  };

  // Spec 120 — link a la web (quien lo recibe puede no tener la app) con `?v=` y
  // ningún otro parámetro, igual que BotonCompartir.js. Solo `message`: en iOS
  // `url` aparte llega junto a WhatsApp y el link se ve repetido.
  const urlEvento = `${URL_WEB}/cartelera/${evento.id}?v=${VERSION_PREVIEW_LINK}`;
  const urlFlyer = `${URL_WEB}/cartelera/${evento.id}/flyer`;

  const handleCompartir = async () => {
    try {
      await Share.share({ message: `${evento.artista} — ${evento.venueName}\n${urlEvento}` });
    } catch {
      // react-native-web sin navigator.share lanza; cancelar la hoja nativa no.
      Alert.alert('Copia este link', urlEvento);
    }
  };

  // Spec 143 — cancelar con motivo vive en Editar evento (spec 137, AccionesEvento).
  // Aquí solo queda borrar un evento ya cancelado, igual que la ficha web (W-047).
  // El trigger events_block_delete_with_tickets rechaza el borrado si hay entradas
  // vendidas o en proceso; su mensaje va a un Text porque Alert.alert no hace nada en web.
  const handleBorrar = () => {
    confirmar(
      {
        title: 'Borrar evento',
        message: 'Esta acción es definitiva. Si el evento tiene entradas vendidas o en proceso, la base lo va a rechazar — cancélalo en su lugar.',
        confirmText: 'Borrar',
        cancelText: 'Volver',
        destructive: true,
      },
      async () => {
        setGestionando(true);
        setErrorGestion(null);
        try {
          await deleteEvento(evento.id);
          navigation.goBack();
        } catch (err: any) {
          setErrorGestion(`No se pudo borrar: ${err?.message ?? 'Error desconocido'}`);
        } finally {
          setGestionando(false);
        }
      }
    );
  };

  // Auto-compra: si volvemos del magic link con una compra pendiente
  useEffect(() => {
    const checkPending = async () => {
      try {
        let pendingId: string | null = null;
        if (Platform.OS === 'web') {
          pendingId = localStorage.getItem('pending_ticket');
        } else {
          pendingId = await AsyncStorage.getItem('pending_ticket');
        }
        // En nativo el await de arriba abre un hueco donde dos ejecuciones del
        // efecto pueden solaparse y comprar dos veces. El chequeo del candado y
        // su marcado van juntos, sin await en medio, para cerrarlo.
        // Spec 160 — espera a las pasarelas: sin saber cuántas hay no se sabe si comprar.
        // Spec 166 — y a los packs: sin la lista no se sabe si el pack pedido sigue a la venta.
        if (
          pendingId !== evento.id || !user || pasarelas === null || especiales === null ||
          autoCompraIniciada.current
        ) return;
        autoCompraIniciada.current = true;

        if (Platform.OS === 'web') {
          localStorage.removeItem('pending_ticket');
        } else {
          await AsyncStorage.removeItem('pending_ticket');
        }

        // Spec 166 — la elección del pack, si la hubo. Leer y borrar en su propio
        // try/catch: sin almacenamiento la compra sigue como general (W-260 §2).
        let pendiente: { eventoId?: string; especialId?: string | null; cantidad?: number; destinatarios?: string[] } | null = null;
        try {
          const crudo = Platform.OS === 'web'
            ? localStorage.getItem('pending_compra')
            : await AsyncStorage.getItem('pending_compra');
          pendiente = crudo ? JSON.parse(crudo) : null;
        } catch (e) {
          console.error('[DetalleEvento] auto-compra: no se pudo leer pending_compra:', e);
        }
        await borrarPendingCompra();

        let compra: CompraElegida | undefined;
        if (pendiente?.especialId && pendiente.eventoId === evento.id) {
          const pack = especiales.find((e) => e.id === pendiente!.especialId);
          // Caer en la general sería cobrar algo que el fan no pidió (W-255).
          if (!pack) {
            setErrorCompra('Este pack ya no está a la venta.');
            return;
          }
          const topePack = Math.max(1, Math.min(maxPacksPorCompra(pack.multiplicador), pack.restantes));
          const packs = Math.min(Math.max(1, Math.floor(pendiente.cantidad ?? 1)), topePack);
          const correos = (pendiente.destinatarios ?? []).slice(0, packs * pack.multiplicador - 1);
          setOpcion(pack.id);
          setCantidad(packs);
          setDestinatarios(correos);
          // Explícitos: el setState de arriba todavía no se leyó en este render.
          compra = { especialId: pack.id, cantidad: packs, destinatarios: correos };
        }

        // Con varias no compra sola (W-190): elegir una por defecto mandaría a Mercado
        // Pago a quien quería Flow. Sin pasarelas no hay nada que comprar.
        if (pasarelas.length === 1) handleComprarLogueado(pasarelas[0], compra);
      } catch (e) {
        console.error('[DetalleEvento] auto-compra: no se pudo leer pending_ticket:', e);
      }
    };
    checkPending();
  }, [user, evento.id, pasarelas, especiales]);

  // ────────────── FLUJO: email → magic link ──────────────

  const handleEnviarLink = async () => {
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Ingresa un email válido');
      return;
    }
    setErrorMsg('');
    setLoading(true);
    const err = await signInOtp(email.trim());
    setLoading(false);
    if (err) {
      setErrorMsg(err);
    } else {
      // Guardar para auto-compra al volver del magic link
      if (Platform.OS === 'web') {
        localStorage.setItem('pending_ticket', evento.id);
      } else {
        await AsyncStorage.setItem('pending_ticket', evento.id);
      }
      // Spec 166 — la elección del pack va al lado, nunca en la URL (Decisión 5).
      if (especialElegido) {
        try {
          const valor = JSON.stringify({
            eventoId: evento.id, especialId: especialElegido.id, cantidad, destinatarios: visibles,
          });
          if (Platform.OS === 'web') localStorage.setItem('pending_compra', valor);
          else await AsyncStorage.setItem('pending_compra', valor);
        } catch (e) {
          console.error('[DetalleEvento] no se pudo guardar pending_compra:', e);
        }
      } else {
        await borrarPendingCompra();
      }
      setEmailEnviado(email.trim());
      setStep('enviado');
    }
  };

  // ────────────── FLUJO: usuario logueado ──────────────

  // Spec 160 — `crearPagoCompra` (spec 151) cobra con la pasarela elegida y decide el
  // `origen` por plataforma: en nativo la vuelta reabre la app (specs 117 y 147).
  // Spec 166 — `compra` llega explícita desde la auto-compra; si no, la del estado.
  const handleComprarLogueado = async (
    pasarela: Pasarela,
    compra: CompraElegida = {
      especialId: especialElegido?.id ?? null,
      cantidad,
      destinatarios: visibles,
    }
  ) => {
    if (monto <= 0) {
      Alert.alert('Sin precio', 'Este evento no tiene un precio definido');
      return;
    }

    // Spec 156 — sin await, como la web: un número mal escrito o una RPC caída no
    // pueden frenar una venta. La auto-compra llega con `optIn.acepta` en false.
    if (hayCompra && tenantEvento && optIn.acepta) {
      dispararOptInDeCompra({
        tenantTipo: tenantEvento.tipo, tenantId: tenantEvento.id, telefono: optIn.telefono,
        userId: user?.id, email: user?.email ?? undefined,
      });
    }

    setErrorCompra(null);
    setPasarelaEnCurso(pasarela);
    setStep('comprando');
    setLoading(true);
    try {
      // `crearPagoCompra` decide qué viaja (spec 164): sin pack, ni pack ni correos.
      const pago = await crearPagoCompra({
        eventoId: evento.id,
        userId: user!.id,
        pasarela,
        cantidad: compra.especialId ? compra.cantidad : 1,
        especialId: compra.especialId,
        destinatarios: compra.destinatarios,
      });
      // Los destinatarios no se quedan en el dispositivo una vez creado el pago.
      await borrarPendingCompra();

      // Spec 219 — se guarda antes de abrir la pasarela, para reabrirla desde «Pago pendiente».
      // En web sin `await`: el navegador puede bloquear un `window.open` que va después.
      if (Platform.OS === 'web') {
        void guardarCheckout(pago.ticketId, pago.checkoutUrl);
        window.open(pago.checkoutUrl, '_blank');

        navigation.replace('ConfirmacionCompra', {
          eventoId: evento.id,
          ticketId: pago.ticketId ?? undefined,
          status: 'pending',
        });
        return;
      }

      await guardarCheckout(pago.ticketId, pago.checkoutUrl);

      // Nativo: `window` no tiene `open`. openAuthSessionAsync espera a que el
      // navegador vuelva por appall://compra y lo cierra solo.
      const resultado = await WebBrowser.openAuthSessionAsync(pago.checkoutUrl, 'appall://compra');

      // Si cerró el navegador sin volver, el ticket existe y pudo haberse pagado:
      // se va igual a la confirmación como 'pending' y ella lo resuelve preguntando.
      // Flow vuelve siempre con `pending` (W-251): la confirmación pregunta el estado real.
      let status: 'success' | 'failure' | 'pending' = 'pending';
      if (resultado.type === 'success' && resultado.url) {
        const s = new URL(resultado.url).searchParams.get('status');
        if (s === 'success' || s === 'failure' || s === 'pending') status = s;
      }

      // navigate y no replace: ConfirmacionCompra tiene getId por `ref` (spec 114),
      // así el retorno que además llega por el linking cae en la misma pantalla.
      navigation.navigate('ConfirmacionCompra', {
        eventoId: evento.id,
        ticketId: pago.ticketId ?? undefined,
        ref: pago.ticketRef ?? undefined,
        status,
      });
      setStep('idle');
    } catch (err) {
      console.error('Error al comprar:', err);
      // A un Text y no a Alert.alert, que no hace nada en el build web (spec 137).
      setErrorCompra(mensajeErrorPago(err));
      // La pasarela se apagó con la pantalla abierta: releer quita el botón que solo
      // puede volver a fallar.
      if (err instanceof ErrorPago && err.codigo === 'pasarela_inactiva') {
        setRecargaPasarelas((n) => n + 1);
      }
      // Spec 166 — la lista de packs quedó vieja: releerla. Si el pack elegido ya no
      // viene, la pantalla vuelve a la general y el fan tiene que tocar de nuevo.
      if (
        err instanceof ErrorPago &&
        (err.codigo === 'especial_agotado' || err.codigo === 'especial_cerrado' || err.codigo === 'especial_invalido')
      ) {
        recargarEspeciales();
      }
      setStep('idle');
    } finally {
      setLoading(false);
      setPasarelaEnCurso(null);
    }
  };

  // ────────────── FORMULARIO EMAIL ──────────────

  const renderFormularioEmail = () => (
    <View style={styles.overlay}>
      <View style={styles.card}>
        {step === 'email' && (
          <>
            <Text style={styles.modalTitulo}>Para comprar tu entrada</Text>
            <Text style={styles.modalSubtitulo}>
              Ingresa tu correo electrónico. Te enviaremos un enlace mágico para continuar.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="tu@email.com"
              placeholderTextColor={colores.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={(t) => { setEmail(t); setErrorMsg(''); }}
            />
            {errorMsg ? <Text style={styles.errorText}>{errorMsg}</Text> : null}
            <TouchableOpacity
              style={[styles.boton, loading && styles.botonDesactivado]}
              onPress={handleEnviarLink}
              disabled={loading}
            >
              <Text style={styles.textoBoton}>
                {loading ? 'Enviando...' : 'Enviar enlace'}
              </Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'enviado' && (
          <>
            <Text style={styles.modalTitulo}>Enlace enviado ✅</Text>
            <Text style={styles.modalSubtitulo}>
              Revisa <Text style={styles.emailResaltado}>{emailEnviado}</Text>. Te llegó un enlace mágico para iniciar sesión.
            </Text>
            <View style={styles.instruccionesBox}>
              <Text style={styles.instruccionesTitulo}>Pasos:</Text>
              <Text style={styles.instruccionesTexto}>
                1. Abre tu correo{'\n'}
                2. Haz click en el enlace mágico{'\n'}
                3. Vuelve a esta pantalla{'\n'}
                4. Presiona "Comprar entrada" de nuevo
              </Text>
            </View>
            <TouchableOpacity
              style={styles.boton}
              onPress={() => setStep('idle')}
            >
              <Text style={styles.textoBoton}>Cerrar</Text>
            </TouchableOpacity>
          </>
        )}

        {step === 'comprando' && (
          <Text style={styles.modalSubtitulo}>Procesando compra...</Text>
        )}
      </View>
    </View>
  );

  // ────────────── BOTON PRINCIPAL ──────────────

  const handleBotonComprar = (pasarela: Pasarela) => {
    if (cancelado) return;
    if (user) {
      handleComprarLogueado(pasarela);
    } else if (Platform.OS === 'web') {
      setStep('email');
    } else {
      // Spec 118 — en nativo el enlace mágico abre la sesión en la web, no en la
      // app: se manda a iniciar sesión en la pestaña de cuenta.
      Alert.alert('Inicia sesión para comprar', undefined, [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Iniciar sesión', onPress: () => navigation.getParent()?.navigate('Sonópolis') },
      ]);
    }
  };

  // `VerMusico` vive en la pestaña Locales, no en `CarteleraStack` (patrón del spec 114).
  const verMusico = (id: string) =>
    navigation.getParent()?.navigate('Locales', { screen: 'VerMusico', params: { musicoId: id } });
  // Spec 198 — con `bandas === null` (cargando o error) la ficha queda solo con el título.
  const lineup = bandas && bandas.length > 1 ? bandas : null;
  const bandaUnica = bandas?.length === 1 && bandas[0].tipo === 'cuenta' ? bandas[0] : null;

  // ────────────── RENDER ──────────────

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {cancelado && (
        <AvisoCancelacion motivo={enVivo.motivo} onVerOtros={() => navigation.navigate('CarteleraList')} />
      )}

      <View style={styles.card}>
        <View style={styles.filaTitulo}>
          <Text style={[styles.artista, styles.artistaFlex]}>{evento.artista}</Text>
          {/* Visible también cancelado: quien lo recibe se entera de la cancelación. */}
          <TouchableOpacity style={styles.botonCompartir} onPress={handleCompartir}>
            <Text style={styles.textoBotonGestion}>Compartir</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.genero}>{evento.genero}</Text>

        {lineup && (
          <View style={styles.filaTocan}>
            <Text style={styles.tocan}>Tocan</Text>
            {lineup.map((b) =>
              b.tipo === 'cuenta' ? (
                <TouchableOpacity
                  key={`${b.tipo}:${b.id}`}
                  style={styles.chipBanda}
                  onPress={() => verMusico(b.id)}
                  accessibilityRole="link"
                >
                  <Text style={[styles.chipBandaTexto, styles.chipBandaEnlace]}>{b.nombre}</Text>
                </TouchableOpacity>
              ) : (
                <View key={`${b.tipo}:${b.id}`} style={styles.chipBanda}>
                  <Text style={styles.chipBandaTexto}>{b.nombre}</Text>
                </View>
              )
            )}
          </View>
        )}

        <View style={styles.divisor} />

        {bandaUnica && (
          <TouchableOpacity
            style={styles.infoRow}
            onPress={() => verMusico(bandaUnica.id)}
            accessibilityRole="link"
          >
            <Text style={styles.infoLabel}>Banda</Text>
            <Text style={[styles.infoValor, styles.infoValorEnlace]}>{bandaUnica.nombre} ›</Text>
          </TouchableOpacity>
        )}

        {/* Spec 114 — el lugar lleva al detalle del local. */}
        <TouchableOpacity
          style={styles.infoRow}
          onPress={() => navigation.navigate('DetalleLocal', { venueId: evento.venueId })}
        >
          <Text style={styles.infoLabel}>Lugar</Text>
          <Text style={[styles.infoValor, styles.infoValorEnlace]}>{evento.venueName} ›</Text>
        </TouchableOpacity>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Fecha</Text>
          <Text style={styles.infoValor}>{evento.fecha}</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Hora</Text>
          <Text style={styles.infoValor}>{evento.hora}</Text>
        </View>

        {evento.descripcion?.trim() ? (
          <>
            <View style={styles.divisor} />
            <Text style={styles.seccionTitulo}>Sobre el evento</Text>
            <Text style={styles.descripcion}>{evento.descripcion}</Text>
          </>
        ) : null}

        <View style={styles.divisor} />

        <Text style={styles.precioLabel}>Precio</Text>
        {!hayPacks ? (
          <PrecioEvento evento={evento} vigente={vigente} alinear="inicio" />
        ) : (
          // Spec 166 — con packs a la venta, el selector reemplaza al precio solo.
          <>
            <SelectorTipoEntrada
              evento={evento}
              vigente={vigente}
              especiales={especiales ?? []}
              opcion={opcion}
              onElegir={elegirOpcion}
              generalAgotada={generalAgotada}
            />
            {especialElegido && (
              <>
                <View style={styles.filaPacks}>
                  <Text style={styles.etiquetaPacks}>Packs</Text>
                  <View style={styles.contador}>
                    <TouchableOpacity
                      style={[styles.botonContador, cantidad <= 1 && styles.botonContadorOff]}
                      onPress={() => cambiarCantidad(cantidad - 1)}
                      disabled={cantidad <= 1}
                      accessibilityLabel="Menos"
                    >
                      <Text style={styles.textoContador}>−</Text>
                    </TouchableOpacity>
                    <Text style={styles.numeroContador}>{cantidad}</Text>
                    <TouchableOpacity
                      style={[styles.botonContador, cantidad >= tope && styles.botonContadorOff]}
                      onPress={() => cambiarCantidad(cantidad + 1)}
                      disabled={cantidad >= tope}
                      accessibilityLabel="Más"
                    >
                      <Text style={styles.textoContador}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                {filas > 0 && (
                  <DestinatariosPack
                    valores={visibles}
                    onCambiar={cambiarDestinatario}
                    correoComprador={user?.email ?? null}
                    error={errorDestinatarios}
                  />
                )}
                <Text style={styles.totalPack}>{textoTotal}</Text>
                <Text style={styles.detallePack}>
                  {entradas} entradas · pack {etiquetaDeEspecial(especialElegido)}
                </Text>
              </>
            )}
          </>
        )}

        {hayCompra && tenantEvento && !ventaCerrada && (
          <OptInWhatsApp
            tenantTipo={tenantEvento.tipo}
            tenantId={tenantEvento.id}
            etiqueta={`Avísame por WhatsApp de los próximos eventos de ${tenantEvento.nombre}`}
            valor={optIn}
            onCambiar={setOptIn}
          />
        )}

        {/* El monto del botón es solo lo que se muestra: lo que se cobra lo decide
            el servidor con la preventa vigente (create-preference). */}
        {!monto || cancelado || ventaCerrada || opciones.length === 1 ? (
          <TouchableOpacity
            style={[
              styles.botonComprar,
              (!monto || cancelado || ventaCerrada || !!errorDestinatarios) && styles.botonDesactivado,
            ]}
            onPress={() => handleBotonComprar(opciones[0])}
            disabled={!monto || cancelado || ventaCerrada || step === 'comprando' || !!errorDestinatarios}
          >
            <Text style={styles.textoBotonComprar}>
              {cancelado
                ? 'Evento cancelado'
                : step === 'comprando'
                  ? 'Procesando...'
                  : ventaCerrada
                    ? 'Venta no habilitada todavía en este país'
                    : especialElegido
                      ? cantidad === 1
                        ? `Comprar pack ${etiquetaDeEspecial(especialElegido)} — ${textoTotal}`
                        : `Comprar ${cantidad} packs — ${textoTotal}`
                      : monto > 0
                        ? `Comprar entrada — ${formatearMonto(vigente?.monto ?? monto, evento.moneda)}`
                        : 'Evento gratuito'}
            </Text>
          </TouchableOpacity>
        ) : (
          // Spec 160 — un botón por pasarela en el orden de `pasarelas_cobro`; el primero
          // es el sugerido (W-190). Sin monto en el texto: ya está en PrecioEvento.
          <View style={styles.listaPasarelas}>
            {opciones.map((p, i) => (
              <TouchableOpacity
                key={p}
                style={[
                  i === 0 ? styles.botonComprar : styles.botonPasarelaSecundaria,
                  styles.botonEnLista,
                  i === 0 && !!errorDestinatarios && styles.botonDesactivado,
                ]}
                onPress={() => handleBotonComprar(p)}
                disabled={step === 'comprando' || !!errorDestinatarios}
              >
                <Text style={i === 0 ? styles.textoBotonComprar : styles.textoBotonPasarelaSecundaria}>
                  {pasarelaEnCurso === p ? 'Procesando...' : `Pagar con ${NOMBRE_PASARELA[p]}`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {errorCompra && <Text style={styles.errorCompra}>{errorCompra}</Text>}
      </View>

      {/* Spec 120 — mismas condiciones que la web (W-244): sin imagen la ruta da
          404, y un evento cancelado no se difunde. */}
      {evento.imagen && !cancelado && (
        <View style={[styles.card, styles.cardSeparada]}>
          <Text style={styles.seccionTitulo}>Material de difusión</Text>
          <Image source={{ uri: urlFlyer }} style={styles.flyer} resizeMode="cover" />
          <TouchableOpacity style={styles.boton} onPress={() => Linking.openURL(urlFlyer)}>
            <Text style={styles.textoBoton}>Descargar flyer</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Spec 033 — panel de gestión, visible solo para el equipo del evento */}
      {permisos.puedeEditar && (
        <View style={styles.card}>
          <Text style={styles.tituloGestion}>Gestión del evento</Text>
          <Text style={styles.rolActual}>
            {permisos.rol ? `Tu rol: ${permisos.rol}` : 'Editas como admin de Sonópolis'}
          </Text>
          <View style={styles.filaGestion}>
            {/* Spec 034 — cualquier rol del equipo edita, igual que puedeEditar ya
                gatilla toda esta card; no hace falta otro chequeo de permiso acá. */}
            <TouchableOpacity
              style={styles.botonGestion}
              onPress={() => (navigation as any).navigate('EditarEvento', { eventoId: evento.id })}
            >
              <Text style={styles.textoBotonGestion}>✏️ Editar</Text>
            </TouchableOpacity>
            {/* Spec 039 — mismo criterio: cualquier rol del equipo ve las entradas. */}
            <TouchableOpacity
              style={styles.botonGestion}
              onPress={() => (navigation as any).navigate('EntradasEvento', { eventoId: evento.id })}
            >
              <Text style={styles.textoBotonGestion}>🎟️ Entradas</Text>
            </TouchableOpacity>
            {permisos.puedeInvitar && (
              <TouchableOpacity
                style={styles.botonGestion}
                onPress={() => (navigation as any).navigate('EquipoEvento', { eventoId: evento.id })}
              >
                <Text style={styles.textoBotonGestion}>👥 Equipo</Text>
              </TouchableOpacity>
            )}
            {/* Spec 157 — solo con el módulo Redes y las redes encendidas: sin él sería un botón que
                no lleva a nada que se pueda hacer en la app. */}
            {redesHabilitado && redesDisponibles.length > 0 && (
              <TouchableOpacity
                style={styles.botonGestion}
                onPress={() => navigation.navigate('PublicarRedes', { eventoId: evento.id })}
              >
                <Text style={styles.textoBotonGestion}>📣 Publicar en redes</Text>
              </TouchableOpacity>
            )}
            {/* Spec 114 — que el show ya haya terminado lo exige la pantalla
                CobrarEvento (spec 140), no el botón. */}
            {permisos.rol === 'owner' && !cancelado && (
              <TouchableOpacity
                style={styles.botonGestion}
                onPress={() => (navigation as any).navigate('CobrarEvento', { eventoId: evento.id })}
              >
                <Text style={styles.textoBotonGestion}>💰 Cobrar</Text>
              </TouchableOpacity>
            )}
            {/* Spec 059/060 — borrar es solo del owner: events_delete ya no acepta
                can_delete de un colaborador, RLS lo rechazaría igual.
                Spec 143 — y solo de un cancelado (W-047). */}
            {permisos.rol === 'owner' && cancelado && (
              <TouchableOpacity
                style={[styles.botonGestion, styles.botonPeligro]}
                onPress={handleBorrar}
                disabled={gestionando}
              >
                <Text style={[styles.textoBotonGestion, styles.textoBotonPeligro]}>🗑️ Borrar</Text>
              </TouchableOpacity>
            )}
          </View>
          {permisos.rol === 'owner' && !cancelado && tenantEvento && (
            <AvisarWhatsApp eventoId={evento.id} tenant={tenantEvento} />
          )}
          {errorGestion && <Text style={styles.errorGestion}>{errorGestion}</Text>}
        </View>
      )}

      {(step === 'email' || step === 'enviado' || step === 'comprando') && renderFormularioEmail()}
    </ScrollView>
  );
}

// ────────────── ESTILOS ──────────────

const crearEstilos = (c: Paleta) => StyleSheet.create({
  container: { flex: 1, backgroundColor: c.background },
  content: { padding: spacing.md, paddingBottom: 100 },
  card: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.lg,
    padding: spacing.lg,
  },
  artista: {
    fontSize: fontSize.xl,
    fontWeight: 'bold',
    color: c.primary,
  },
  genero: {
    fontSize: fontSize.md,
    color: c.secondary,
    marginTop: spacing.xs,
  },
  filaTocan: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  tocan: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.secondary },
  chipBanda: {
    backgroundColor: c.block,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 999,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  // `block` es oscuro en las dos paletas: el texto encima va en `white`.
  chipBandaTexto: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.white },
  chipBandaEnlace: { textDecorationLine: 'underline' },
  divisor: {
    height: 1,
    backgroundColor: c.border,
    marginVertical: spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },
  infoLabel: {
    fontSize: fontSize.md,
    color: c.muted,
  },
  infoValor: {
    fontSize: fontSize.md,
    color: c.primary,
    fontWeight: '500',
  },
  infoValorEnlace: { color: c.accent },
  precioLabel: {
    fontSize: fontSize.sm,
    color: c.muted,
    marginBottom: spacing.xs,
  },
  botonComprar: {
    backgroundColor: c.accent,
    padding: 16,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  botonDesactivado: {
    backgroundColor: c.muted,
  },
  textoBotonComprar: {
    color: c.onAccent,
    fontWeight: 'bold',
    fontSize: fontSize.md,
  },
  // Spec 160 — selector de pasarelas: el margen superior lo pone la lista.
  listaPasarelas: { marginTop: spacing.lg, gap: spacing.sm },
  botonEnLista: { marginTop: 0 },
  botonPasarelaSecundaria: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: c.accent,
    padding: 16,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
  },
  textoBotonPasarelaSecundaria: {
    color: c.accent,
    fontWeight: 'bold',
    fontSize: fontSize.md,
  },
  errorCompra: { fontSize: fontSize.sm, color: c.danger, marginTop: spacing.sm },
  // Spec 166 — contador de packs y total del pack.
  filaPacks: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  etiquetaPacks: { fontSize: fontSize.md, color: c.primary, fontWeight: '500' },
  contador: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  botonContador: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonContadorOff: { opacity: 0.4 },
  textoContador: { fontSize: fontSize.lg, color: c.primary },
  numeroContador: {
    minWidth: 24,
    textAlign: 'center',
    fontSize: fontSize.md,
    fontWeight: 'bold',
    color: c.primary,
  },
  totalPack: { fontSize: fontSize.lg, fontWeight: 'bold', color: c.primary, marginTop: spacing.md },
  detallePack: { fontSize: fontSize.sm, color: c.muted },
  errorTexto: {
    fontSize: fontSize.md,
    color: c.muted,
    textAlign: 'center',
    marginTop: 40,
  },
  filaTitulo: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  artistaFlex: { flex: 1 },
  botonCompartir: {
    backgroundColor: c.accentLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.sm,
    marginTop: 4,
  },
  seccionTitulo: {
    fontSize: fontSize.sm,
    color: c.muted,
    marginBottom: spacing.xs,
  },
  descripcion: {
    fontSize: fontSize.md,
    color: c.secondary,
    lineHeight: 22,
  },
  cardSeparada: { marginTop: spacing.md },
  // La ruta /flyer genera 1080×1350 (4:5).
  flyer: {
    width: 240,
    aspectRatio: 4 / 5,
    borderRadius: borderRadius.sm,
    alignSelf: 'center',
    backgroundColor: c.accentLight,
  },
  tituloGestion: {
    fontSize: fontSize.md,
    fontWeight: 'bold',
    color: c.primary,
    marginBottom: 2,
  },
  rolActual: {
    fontSize: fontSize.xs,
    color: c.muted,
    marginBottom: spacing.sm,
    textTransform: 'capitalize',
  },
  filaGestion: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  botonGestion: {
    backgroundColor: c.accentLight,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
  },
  textoBotonGestion: { color: c.accent, fontWeight: 'bold', fontSize: fontSize.sm },
  botonPeligro: { backgroundColor: c.dangerBg },
  textoBotonPeligro: { color: c.dangerText },
  errorGestion: { fontSize: fontSize.sm, color: c.danger, marginTop: spacing.sm },
  // Modal
  overlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalTitulo: {
    fontSize: fontSize.lg,
    fontWeight: 'bold',
    color: c.primary,
    marginBottom: spacing.sm,
  },
  modalSubtitulo: {
    fontSize: fontSize.md,
    color: c.secondary,
    marginBottom: spacing.md,
    lineHeight: 22,
  },
  emailResaltado: {
    fontWeight: 'bold',
    color: c.accent,
  },
  input: {
    backgroundColor: c.accentLight,
    borderRadius: borderRadius.sm,
    padding: 14,
    fontSize: fontSize.md,
    color: c.primary,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: c.border,
  },
  errorText: {
    color: c.dangerText,
    fontSize: fontSize.sm,
    marginBottom: spacing.sm,
  },
  boton: {
    backgroundColor: c.accent,
    padding: 14,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  textoBoton: {
    color: c.onAccent,
    fontWeight: 'bold',
    fontSize: fontSize.md,
  },
  instruccionesBox: {
    backgroundColor: c.accentLight,
    borderRadius: borderRadius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  instruccionesTitulo: {
    fontWeight: 'bold',
    color: c.primary,
    marginBottom: spacing.xs,
  },
  instruccionesTexto: {
    fontSize: fontSize.sm,
    color: c.secondary,
    lineHeight: 22,
  },
});