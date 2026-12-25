// Spec 155 — «Escribir a tu público»: elegir la lista, escribir y ver el texto del
// correo antes de mandarlo. Hermano de `components/RedactarCorreo.js` de la web (W-200).
//
// La vista previa es de texto, no el HTML real: la plantilla vive en la web
// (`libs/emails/correoCrm.js`) y mostrar HTML pediría `react-native-webview`. El correo
// lleva una parte de texto armada con las mismas piezas, así que lo que se ve acá es
// lo que dice el correo; solo faltan el logo, los colores y la tipografía.
//
// Se monta para cualquier tenant: `/api/crm/correo` ya no exige Pro (W-276 de la web).
//
// Spec 214 — el cupo se ve antes de mandar (`CupoCorreo` y `planDeEnvio`). Sin `cupo` en la
// respuesta (web sin la migración) se ve como antes.

import { useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useCorreoCrm, MAX_ASUNTO_CORREO, MAX_CUERPO_CORREO, MOTIVOS_CORREO } from '../hooks/useCorreoCrm';
import type { SegmentoCorreo } from '../hooks/useCorreoCrm';
import type { TipoTenant } from '../hooks/useTenantCrm';
import { confirmar } from '../lib/confirm';
import { planDeEnvio } from '../lib/correoCupo';
import CupoCorreo from './modulos/CupoCorreo';
import { formatearFechaEs, separarFechaHora } from '../lib/fecha';
import { spacing, borderRadius, fontSize, Paleta } from '../theme';
import { useEstilos } from '../hooks/useEstilos';

interface Props {
  tipo: TipoTenant;
  nombreTenant: string;
  onVerMailing?: () => void; // spec 214: sin él no se dibuja «Ver Pro Mailing»
}

const LISTAS: { value: SegmentoCorreo; label: string }[] = [
  { value: 'compradores', label: 'Compradores' },
  { value: 'seguidores', label: 'Seguidores' },
  { value: 'ambos', label: 'Ambos' },
];

function personas(n: number): string {
  return `${n} persona${n === 1 ? '' : 's'}`;
}

/** Spec 187 — lo que se suma al éxito según si el correo quedó en el muro
 * (`enMuro` de `/api/crm/correo`, W-279). `undefined`: la ruta no lo dijo, no se suma nada. */
function textoMuro(enMuro: boolean | undefined): string {
  if (enMuro === true) return ' Quedó publicado en tu muro.';
  if (enMuro === false) return ' No se pudo publicar en tu muro; el correo sí se envió.';
  return '';
}

/** Fecha y hora locales sin `toLocaleString` (Hermes, spec 148). */
function fechaYHora(iso: string): { fecha: string; hora: string } {
  const { fechaISO, horaISO } = separarFechaHora(iso);
  return { fecha: fechaISO ? formatearFechaEs(fechaISO) : '', hora: horaISO };
}

export default function RedactarCorreo({ tipo, nombreTenant, onVerMailing }: Props) {
  const styles = useEstilos(crearEstilos);
  const { estado, cargando, error, enviando, enviar, cancelarCola, cancelandoCola } = useCorreoCrm(tipo);
  const [lista, setLista] = useState<SegmentoCorreo | null>(null);
  const [asunto, setAsunto] = useState(`Gracias por estar, de parte de ${nombreTenant}`);
  const [cuerpo, setCuerpo] = useState(
    '¡Gracias por venir! Fue increíble tocar para ustedes.\n\nSi quieres enterarte del próximo show, síguenos en Sonópolis.'
  );
  const [pestana, setPestana] = useState<'escribir' | 'vista'>('escribir');
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);

  // La lista inicial, como la web: ambos si hay de los dos, si no la que tenga gente.
  const conteosCargados = estado?.conteos;
  useEffect(() => {
    if (!conteosCargados || lista !== null) return;
    const { compradores, seguidores } = conteosCargados;
    setLista(compradores && seguidores ? 'ambos' : compradores ? 'compradores' : seguidores ? 'seguidores' : 'ambos');
  }, [conteosCargados, lista]);

  const conteos = estado?.conteos ?? { compradores: 0, seguidores: 0 };
  const cuantos = (v: SegmentoCorreo) =>
    v === 'ambos' ? conteos.compradores + conteos.seguidores : conteos[v] ?? 0;
  const destinatarios = lista ? cuantos(lista) : 0;
  const etiquetaLista = LISTAS.find((l) => l.value === lista)?.label.toLowerCase() ?? '';
  // «Ambos» lleva el motivo de compradores, como la web: es el primero de la lista.
  const motivo = (lista === 'seguidores' ? MOTIVOS_CORREO.seguidores : MOTIVOS_CORREO.compradores)(nombreTenant);
  const parrafos = cuerpo
    .trim()
    .split(/\n\s*\n/)
    .filter((p) => p.trim());

  const proximoEnvio = estado?.proximoEnvio ?? null;
  const ultimoEnvio = estado?.ultimoEnvio ?? null;
  const cupo = estado?.cupo ?? null;
  const cola = estado?.cola ?? null;
  const plan = planDeEnvio({ cupo, cola, destinatarios });
  const puedeEnviar =
    !cargando && !error && lista !== null && destinatarios > 0 && Boolean(asunto.trim()) &&
    Boolean(cuerpo.trim()) && !proximoEnvio && !cola && !plan.bloqueo && !enviando;

  const alEnviar = () => {
    if (!puedeEnviar || !lista) return;
    confirmar(
      {
        title: '¿Mandar este correo?',
        message: `Vas a mandar «${asunto}» a ${personas(destinatarios)} (${etiquetaLista}). ${
          plan.partido ? `${plan.partido}. ` : ''
        }No se puede deshacer.`,
        confirmText: 'Mandar',
      },
      async () => {
        setResultado(null);
        const r = await enviar({ segmento: lista, asunto, cuerpo });
        if (!r.ok) {
          setResultado({ ok: false, texto: r.mensaje });
          return;
        }
        const enCola = r.enCola && r.enCola > 0 ? ` Faltan ${r.enCola}: salen solos en los próximos días.` : '';
        setResultado({ ok: true, texto: `Correo enviado a ${personas(r.enviados)}.${enCola}${textoMuro(r.enMuro)}` });
      }
    );
  };

  const alCancelarCola = async () => {
    setResultado(null);
    const r = await cancelarCola();
    setResultado({ ok: r.ok, texto: r.mensaje });
  };

  const textoUltimoEnvio = ultimoEnvio
    ? `Último envío: ${fechaYHora(ultimoEnvio.createdAt).fecha}, a ${ultimoEnvio.destinatarios} personas.`
    : null;
  // La espera de 24 horas es solo del plan gratis: con mailing queda el último envío.
  let lineaEstado = textoUltimoEnvio;
  if (!plan.mailing) {
    if (proximoEnvio) {
      const { fecha, hora } = fechaYHora(proximoEnvio);
      lineaEstado = `Puedes volver a escribir el ${fecha} a las ${hora}. Un correo cada 24 horas cuida que tus correos no terminen en spam.`;
    } else if (!textoUltimoEnvio) {
      lineaEstado = 'Puedes mandar un correo cada 24 horas.';
    }
  }

  return (
    <View style={styles.card}>
      <Text style={styles.titulo}>✉️ Escribir a tu público</Text>
      {error && <Text style={styles.error}>{error}</Text>}

      <Text style={styles.etiqueta}>¿A quién le escribes?</Text>
      <View style={styles.filaChips}>
        {LISTAS.map((l) => {
          const n = cuantos(l.value);
          const deshabilitado = !cargando && n === 0;
          const elegido = lista === l.value;
          return (
            <TouchableOpacity
              key={l.value}
              style={[styles.chip, elegido && styles.chipElegido, deshabilitado && styles.chipDeshabilitado]}
              onPress={() => setLista(l.value)}
              disabled={cargando || deshabilitado}
            >
              <Text style={[styles.chipTexto, elegido && styles.chipTextoElegido]}>
                {l.label} · {cargando ? '…' : n}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <CupoCorreo cupo={cupo} cola={cola} cancelando={cancelandoCola} onCancelarCola={alCancelarCola} />

      <View style={styles.pestanas}>
        <TouchableOpacity
          style={[styles.pestana, pestana === 'escribir' && styles.pestanaActiva]}
          onPress={() => setPestana('escribir')}
        >
          <Text style={[styles.pestanaTexto, pestana === 'escribir' && styles.pestanaTextoActivo]}>Escribir</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.pestana, pestana === 'vista' && styles.pestanaActiva]}
          onPress={() => setPestana('vista')}
        >
          <Text style={[styles.pestanaTexto, pestana === 'vista' && styles.pestanaTextoActivo]}>Vista previa</Text>
        </TouchableOpacity>
      </View>

      {pestana === 'escribir' ? (
        <View>
          <Text style={styles.etiqueta}>Asunto</Text>
          <TextInput
            style={styles.input}
            value={asunto}
            onChangeText={setAsunto}
            maxLength={MAX_ASUNTO_CORREO}
          />
          <View style={styles.filaMensaje}>
            <Text style={styles.etiqueta}>Mensaje</Text>
            <Text style={styles.contador}>
              {cuerpo.length}/{MAX_CUERPO_CORREO}
            </Text>
          </View>
          <TextInput
            style={[styles.input, styles.inputMensaje]}
            value={cuerpo}
            onChangeText={setCuerpo}
            maxLength={MAX_CUERPO_CORREO}
            multiline
            textAlignVertical="top"
          />
          <Text style={styles.ayuda}>
            Una línea en blanco separa párrafos. La firma de Sonópolis y el link para darse de baja se agregan solos.
          </Text>
        </View>
      ) : (
        <View>
          <Text style={styles.cabecera}>De: {nombreTenant} vía Sonópolis</Text>
          <Text style={styles.cabecera}>Asunto: {asunto || '(sin asunto)'}</Text>
          <Text style={styles.cabecera}>
            Para: {personas(destinatarios)} ({etiquetaLista})
          </Text>
          <View style={styles.vista}>
            <Text style={styles.vistaNombre}>{nombreTenant.toUpperCase()}</Text>
            <Text style={styles.vistaAsunto}>{asunto || '(sin asunto)'}</Text>
            {parrafos.map((p, i) => (
              <Text key={i} style={styles.vistaParrafo}>
                {p.trim()}
              </Text>
            ))}
            <View style={styles.separador} />
            <Text style={styles.vistaFirma}>Sonópolis · Música en vivo, cerca de ti</Text>
            <Text style={styles.vistaPie}>
              Te escribe {nombreTenant} a través de Sonópolis porque {motivo}. Darte de baja
            </Text>
          </View>
          <Text style={styles.ayuda}>
            Así se lee el texto del correo. El correo que llega lleva además el logo y los colores de Sonópolis.
          </Text>
        </View>
      )}

      <Text style={styles.aviso}>
        Este correo también se publica en tu muro: lo ve cualquiera que entre a tu perfil público en Sonópolis.
      </Text>
      {plan.bloqueo && <Text style={styles.avisoCupo}>{plan.bloqueo}</Text>}
      {plan.bloqueo && !plan.mailing && onVerMailing && (
        <TouchableOpacity onPress={onVerMailing} accessibilityRole="button">
          <Text style={styles.enlace}>Ver Pro Mailing</Text>
        </TouchableOpacity>
      )}
      {plan.partido && <Text style={styles.avisoCupo}>{plan.partido}.</Text>}
      <TouchableOpacity
        style={[styles.botonEnviar, !puedeEnviar && styles.botonDeshabilitado]}
        onPress={alEnviar}
        disabled={!puedeEnviar}
      >
        <Text style={styles.botonEnviarTexto}>{enviando ? 'Enviando…' : `Enviar a ${personas(destinatarios)}`}</Text>
      </TouchableOpacity>
      {resultado && <Text style={resultado.ok ? styles.exito : styles.error}>{resultado.texto}</Text>}
      {lineaEstado && <Text style={styles.ayuda}>{lineaEstado}</Text>}
    </View>
  );
}

const crearEstilos = (c: Paleta) => StyleSheet.create({
  card: {
    backgroundColor: c.cardBackground,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: c.border,
    padding: spacing.md,
  },
  titulo: { fontSize: fontSize.md, fontWeight: 'bold', color: c.primary, marginBottom: spacing.sm },
  error: { color: c.danger, fontSize: fontSize.sm, marginTop: spacing.xs },
  exito: { color: c.success, fontSize: fontSize.sm, marginTop: spacing.sm },
  etiqueta: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.secondary, marginTop: spacing.sm },
  filaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  chip: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.sm + 4,
    paddingVertical: spacing.xs + 2,
    backgroundColor: c.cardBackground,
  },
  chipElegido: { backgroundColor: c.accent, borderColor: c.accent },
  chipDeshabilitado: { opacity: 0.4 },
  chipTexto: { fontSize: fontSize.sm, color: c.secondary },
  chipTextoElegido: { color: c.onAccent, fontWeight: 'bold' },
  pestanas: { flexDirection: 'row', marginTop: spacing.md, borderBottomWidth: 1, borderBottomColor: c.border },
  pestana: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  pestanaActiva: { borderBottomWidth: 2, borderBottomColor: c.accent },
  pestanaTexto: { fontSize: fontSize.sm, color: c.muted },
  pestanaTextoActivo: { color: c.accent, fontWeight: 'bold' },
  input: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    padding: spacing.sm,
    fontSize: fontSize.sm,
    color: c.primary,
    backgroundColor: c.cardBackground,
    marginTop: spacing.xs,
  },
  inputMensaje: { minHeight: 180 },
  filaMensaje: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  contador: { fontSize: fontSize.xs, color: c.muted },
  ayuda: { fontSize: fontSize.xs, color: c.muted, marginTop: spacing.sm },
  cabecera: { fontSize: fontSize.sm, color: c.secondary, marginTop: spacing.xs },
  vista: {
    backgroundColor: c.cardBackground,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: borderRadius.sm,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  vistaNombre: { fontSize: fontSize.xs, color: c.muted, letterSpacing: 1 },
  vistaAsunto: { fontSize: fontSize.md, fontWeight: 'bold', color: c.primary, marginTop: spacing.xs },
  vistaParrafo: { fontSize: fontSize.sm, color: c.primary, marginTop: spacing.sm },
  separador: { height: 1, backgroundColor: c.border, marginVertical: spacing.md },
  vistaFirma: { fontSize: fontSize.sm, color: c.secondary },
  vistaPie: { fontSize: fontSize.xs, color: c.muted, marginTop: spacing.sm },
  botonEnviar: {
    backgroundColor: c.accent,
    padding: 14,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  aviso: { fontSize: fontSize.xs, color: c.secondary, marginTop: spacing.md },
  avisoCupo: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.primary, marginTop: spacing.sm },
  enlace: { fontSize: fontSize.sm, fontWeight: 'bold', color: c.accent, marginTop: spacing.xs },
  botonDeshabilitado: { opacity: 0.5 },
  botonEnviarTexto: { color: c.onAccent, fontWeight: 'bold', fontSize: fontSize.sm },
});
