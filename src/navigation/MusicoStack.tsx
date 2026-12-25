import { createNativeStackNavigator } from '@react-navigation/native-stack';
import PerfilMusicoScreen from '../screens/PerfilMusicoScreen';
import EditarPerfilBandaScreen from '../screens/EditarPerfilBandaScreen';
import CrearEventoScreen from '../screens/CrearEventoScreen';
import VentasMusicoScreen from '../screens/VentasMusicoScreen';
import EquipoEventoScreen from '../screens/EquipoEventoScreen';
import EditarEventoScreen from '../screens/EditarEventoScreen';
import EntradasEventoScreen from '../screens/EntradasEventoScreen';
import EscanerQRScreen from '../screens/EscanerQRScreen';
import MisEntradasScreen from '../screens/MisEntradasScreen';
import CambiarContrasenaScreen from '../screens/CambiarContrasenaScreen';
import SolicitudesScreen from '../screens/SolicitudesScreen';
import CobrarEventoScreen from '../screens/CobrarEventoScreen';
import ContactosScreen from '../screens/ContactosScreen';
import RedesScreen from '../screens/RedesScreen';
import PublicarRedesScreen from '../screens/PublicarRedesScreen';
import ModuloProScreen from '../screens/ModuloProScreen';
import { ClaveModulo, moduloPorClave } from '../lib/modulosPro';
import type { TipoTenant } from '../hooks/useTenantCrm';
import { pantallasAdmin, AdminParamList } from './pantallasAdmin';
import { fontSize } from '../theme';
import { useTema } from '../context/TemaContext';
import BotonTema from '../components/BotonTema';

export type MusicoStackParamList = {
  PerfilMusico: undefined;
  EditarPerfilBanda: undefined;
  CrearEvento: undefined;
  VentasMusico: undefined;
  EquipoEvento: { eventoId: string };
  EditarEvento: { eventoId: string };
  EntradasEvento: { eventoId: string };
  // Spec 041 — `eventoId` opcional: desde el dashboard se entra sin evento y la
  // pantalla lo pide; desde las entradas del evento se entra con él ya fijado.
  Escaner: { eventoId?: string } | undefined;
  MisEntradas: undefined;
  CambiarContrasena: undefined;
  Solicitudes: undefined;
  CobrarEvento: { eventoId: string };
  Contactos: { tipo: TipoTenant };
  Redes: undefined;
  PublicarRedes: { eventoId?: string } | undefined;
  ModuloPro: { modulo: ClaveModulo; tipo: TipoTenant };
} & AdminParamList;

const Stack = createNativeStackNavigator<MusicoStackParamList>();

export default function MusicoStack() {
  const { colores } = useTema();
  return (
    <Stack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colores.block },
        headerTintColor: colores.white,
        headerTitleStyle: { fontSize: fontSize.lg },
        // Spec 174 — botón de tema en toda pantalla con header, con o sin sesión.
        headerRight: () => <BotonTema />,
      }}
    >
      <Stack.Screen
        name="PerfilMusico"
        component={PerfilMusicoScreen}
        options={{ title: 'Mi Perfil' }}
      />
      <Stack.Screen
        name="EditarPerfilBanda"
        component={EditarPerfilBandaScreen}
        options={{ title: 'Editar perfil' }}
      />
      <Stack.Screen
        name="CrearEvento"
        component={CrearEventoScreen}
        options={{ title: 'Nuevo Evento' }}
      />
      <Stack.Screen
        name="VentasMusico"
        component={VentasMusicoScreen}
        options={{ title: 'Mis Ventas' }}
      />
      <Stack.Screen
        name="EquipoEvento"
        component={EquipoEventoScreen}
        options={{ title: 'Equipo del evento' }}
      />
      <Stack.Screen
        name="EditarEvento"
        component={EditarEventoScreen}
        options={{ title: 'Editar evento' }}
      />
      <Stack.Screen
        name="EntradasEvento"
        component={EntradasEventoScreen}
        options={{ title: 'Entradas' }}
      />
      {/* Mismo archivo y mismo nombre de ruta que en MiLocalStack y
          CarteleraStack (spec 041): no hay un escáner de banda y otro de local
          porque quien autoriza es can_edit_event(), que mira el equipo del
          evento y no el rol de la persona. */}
      <Stack.Screen
        name="Escaner"
        component={EscanerQRScreen}
        options={{ title: 'Escanear entradas' }}
      />
      {/* Spec 114 — registradas de antemano; cada spec de pantalla reemplaza solo su archivo. */}
      <Stack.Screen name="MisEntradas" component={MisEntradasScreen} options={{ title: 'Mis entradas' }} />
      <Stack.Screen name="CambiarContrasena" component={CambiarContrasenaScreen} options={{ title: 'Cambiar contraseña' }} />
      <Stack.Screen name="Solicitudes" component={SolicitudesScreen} options={{ title: 'Solicitudes' }} />
      <Stack.Screen name="CobrarEvento" component={CobrarEventoScreen} options={{ title: 'Cobrar' }} />
      {/* Spec 155 — la misma pantalla en los dos stacks, como Escaner: cambia el tenant, no el código. */}
      <Stack.Screen name="Contactos" component={ContactosScreen} options={{ title: 'Correo' }} />
      {/* Spec 157 — igual que Contactos: el tenant sale de useTenantRedes, no de la ruta. */}
      <Stack.Screen name="Redes" component={RedesScreen} options={{ title: 'Redes' }} />
      <Stack.Screen name="PublicarRedes" component={PublicarRedesScreen} options={{ title: 'Publicar en redes' }} />
      {/* Spec 212 — un módulo de Pro: qué trae y, si está activo, su herramienta. */}
      <Stack.Screen
        name="ModuloPro"
        component={ModuloProScreen}
        options={({ route }) => ({ title: moduloPorClave(route.params.modulo)?.corto ?? 'Sonópolis Pro' })}
      />
      {/* Spec 158 — el back office: admin es una fila en platform_admins, no un rol. */}
      {pantallasAdmin(Stack)}
    </Stack.Navigator>
  );
}
