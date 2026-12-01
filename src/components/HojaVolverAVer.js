import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
import HojaConTeclado, { ScrollDeHoja } from './HojaConTeclado';
import PuntoInicio from './PuntoInicio';
import { defaultRewatchStart, episodeLabel, isLegacyReadingStructure } from '../entertainment/seriesDetail';

// Hoja «Volver a ver» / «Volver a leer» (Fase 7.6b, H19). Una HojaConTeclado (por la pila de Atrás;
// no tiene campos de texto) con el título completo de la serie (O15), el panel «Empieza en» de la
// 7.6a desplegado en el inicio por defecto (P6), la nota fija y los botones. Atrás pliega primero el
// panel (se apila en hojasAbiertas al abrirse, después de la hoja) y después cierra la hoja, sin
// cambiar nada. La pantalla la monta con key = la serie, así cada apertura empieza en el inicio por
// defecto.
//
// Props: visible, serie (con sus temporadas), lectura (bool), onConfirmar(ref), onCerrar().
// 7.7a1 (D2): en lectura la obra es una sola lista de capítulos: sin la fila de temporadas y con
// «Capítulo N»; solo una obra con estructura vieja muestra sus secciones («Sección N»). Video no cambia.

export default function HojaVolverAVer({ visible, serie, lectura = false, onConfirmar, onCerrar }) {
    const { theme } = useTheme();
    const [inicio, setInicio] = useState(() => (serie ? defaultRewatchStart(serie) : { season: 1, episode: 1 }));
    const temporadas = useMemo(
        () => ((serie && serie.seasons) || [])
            .filter((t) => t.episode_count > 0)
            .map((t) => ({ season_number: t.season_number, episode_count: t.episode_count, has_episode_zero: t.has_episode_zero ? 1 : 0 }))
            .sort((a, b) => a.season_number - b.season_number),
        [serie]
    );
    const accion = lectura ? 'Volver a leer' : 'Volver a ver';
    const nota = lectura
        ? 'Lo leído antes se conserva y sigue contando para el ritmo.'
        : 'Lo visto antes se conserva y sigue contando para el ritmo.';

    return (
        <HojaConTeclado visible={visible && !!serie} onClose={onCerrar} centrada>
            <View style={[styles.tarjeta, { backgroundColor: theme.surface }]}>
                <ScrollDeHoja>
                    {/* O15: el título se ve completo. */}
                    <Text style={[styles.titulo, { color: theme.ink }]}>{serie ? serie.name : ''}</Text>
                    <Text style={[styles.subtitulo, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="tail">{accion}</Text>
                    <PuntoInicio
                        temporadas={temporadas}
                        valor={inicio}
                        onCambiar={setInicio}
                        bloqueado={false}
                        abiertoInicial
                        etiqueta={(ref) => episodeLabel(ref, lectura)}
                        etiquetaTemporada={(n) => (lectura ? `Sección ${n}` : `T${n}`)}
                        conTemporadas={lectura ? isLegacyReadingStructure(temporadas) : true}
                    />
                    <Text style={[styles.nota, { color: theme.muted }]}>{nota}</Text>
                </ScrollDeHoja>
                <View style={styles.botones}>
                    <TouchableOpacity
                        accessibilityRole="button"
                        onPress={onCerrar}
                        style={[styles.boton, { backgroundColor: theme.raised, borderColor: theme.lineStrong }]}
                    >
                        <Text style={[styles.botonTexto, { color: theme.ink }]} numberOfLines={1}>Cancelar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => onConfirmar(inicio)}
                        style={[styles.boton, { backgroundColor: theme.accent, borderColor: theme.accent }]}
                    >
                        <Text style={[styles.botonTexto, { color: theme.onAccent }]} numberOfLines={1}>{accion}</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </HojaConTeclado>
    );
}

const styles = StyleSheet.create({
    tarjeta: { borderRadius: RADIUS.base, padding: 20, elevation: 5, flexShrink: 1 },
    titulo: { fontFamily: FONT.bold, fontSize: 20, lineHeight: 26 },
    subtitulo: { fontFamily: FONT.semibold, fontSize: 14, marginTop: 4, marginBottom: 16 },
    nota: { fontFamily: FONT.regular, fontSize: 14, lineHeight: 20, marginTop: 16 },
    botones: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
    boton: { minHeight: 52, paddingHorizontal: 20, borderRadius: RADIUS.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexShrink: 1 },
    botonTexto: { fontFamily: FONT.bold, fontSize: 15 },
});
