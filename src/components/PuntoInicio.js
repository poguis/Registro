import React, { useEffect, useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text } from './AppText';
import Icono from './Icono';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
import { registrarHoja } from '../hooks/hojasAbiertas';
import { chapterNumbers } from '../entertainment/start';

// Panel «Empieza en» del formulario de serie u obra (Fase 7.6a, H2). Va DENTRO del formulario (la
// HojaConTeclado ya abierta), sin una hoja encima de otra (como F11): una fila «Empieza en T1 · C1»
// que despliega los chips de temporada (T0, T1…) y la grilla de capítulos (0, 1, 2…), sin teclado.
// Mientras está abierto se apila en hojasAbiertas: Atrás lo cierra antes que la hoja (sin otro
// listener). Bloqueado (H4: la serie ya tiene vistos) solo muestra el inicio, de solo lectura.
//
// Props:
//   temporadas: [{ season_number, episode_count, has_episode_zero }] (la estructura del formulario)
//   valor: { season, episode }      onCambiar(ref)      bloqueado: boolean
//   etiqueta(ref) → texto («T1 · C1» / «Capítulo 1»)   etiquetaTemporada(n) → «T0» (lectura vieja: «Sección 2»)
//   abiertoInicial (7.6b, P6): el panel empieza desplegado (la hoja «Volver a ver», H19); por
//   defecto, plegado (el formulario no cambia).
//   conTemporadas (7.7a1, D2): false = sin la fila de temporadas (una obra de lectura es una sola
//   lista de capítulos); por defecto true (video no cambia).
//   textoBloqueado (7.7a1, P3): la nota del inicio bloqueado; por defecto la de video («vistos»).

const PASO = 120; // capítulos que se dibujan de una vez; «Más…» suma otros tantos
const TEXTO_BLOQUEADO = 'Ya tiene vistos: el inicio no se puede cambiar.';

export default function PuntoInicio({ temporadas, valor, onCambiar, bloqueado, etiqueta, etiquetaTemporada, abiertoInicial = false, conTemporadas = true, textoBloqueado = TEXTO_BLOQUEADO }) {
    const { theme } = useTheme();
    const [abierto, setAbierto] = useState(!!abiertoInicial);
    const [visibles, setVisibles] = useState(PASO);

    // Atrás cierra primero el panel abierto (App.js no cambia).
    useEffect(() => {
        if (!abierto || bloqueado) return undefined;
        return registrarHoja(() => setAbierto(false));
    }, [abierto, bloqueado]);

    const temporada = useMemo(
        () => (temporadas || []).find((t) => t.season_number === (valor && valor.season)) || (!conTemporadas && (temporadas || [])[0]) || null,
        [temporadas, valor, conTemporadas]
    );
    const capitulos = useMemo(() => (temporada ? chapterNumbers(temporada) : []), [temporada]);

    const texto = valor ? `Empieza en ${etiqueta(valor)}` : 'Empieza en —';

    if (bloqueado) {
        return (
            <View style={[styles.fila, { backgroundColor: theme.raised, borderColor: theme.lineStrong }]} accessibilityRole="text">
                <Text style={[styles.filaTexto, { color: theme.ink }]}>{texto}</Text>
                <Text style={[styles.nota, { color: theme.muted }]}>{textoBloqueado}</Text>
            </View>
        );
    }

    const chip = (key, textoChip, activo, onPress) => (
        <TouchableOpacity
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: activo }}
            onPress={onPress}
            style={[styles.chip, { backgroundColor: activo ? theme.accent : theme.raised, borderColor: activo ? theme.accent : theme.lineStrong }]}
        >
            <Text style={[styles.chipTexto, { color: activo ? theme.onAccent : theme.ink }]} numberOfLines={1}>{textoChip}</Text>
        </TouchableOpacity>
    );

    const elegirTemporada = (t) => {
        setVisibles(PASO);
        const primero = chapterNumbers(t)[0];
        if (primero !== undefined) onCambiar({ season: t.season_number, episode: primero });
    };

    return (
        <View>
            <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ expanded: abierto }}
                onPress={() => setAbierto(!abierto)}
                style={[styles.fila, styles.filaBoton, { backgroundColor: theme.raised, borderColor: abierto ? theme.accent : theme.lineStrong }]}
            >
                <Text style={[styles.filaTexto, styles.filaTextoFlex, { color: theme.ink }]}>{texto}</Text>
                <Icono nombre={abierto ? 'plegar' : 'desplegar'} tamano={18} color={theme.muted} />
            </TouchableOpacity>
            {abierto && (
                <View style={styles.panel}>
                    {conTemporadas && (
                        <View style={styles.chips}>
                            {(temporadas || []).map((t) => chip(`t-${t.season_number}`, etiquetaTemporada(t.season_number), !!temporada && t.season_number === temporada.season_number, () => elegirTemporada(t)))}
                        </View>
                    )}
                    {temporada && (
                        <View style={[styles.chips, styles.grilla]}>
                            {capitulos.slice(0, visibles).map((e) => chip(`c-${e}`, String(e), valor && valor.episode === e, () => onCambiar({ season: temporada.season_number, episode: e })))}
                        </View>
                    )}
                    {capitulos.length > visibles && (
                        <TouchableOpacity accessibilityRole="button" onPress={() => setVisibles(visibles + PASO)} style={styles.mas}>
                            <Text style={[styles.masTexto, { color: theme.accent }]}>Más…</Text>
                        </TouchableOpacity>
                    )}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    fila: { minHeight: 52, borderRadius: RADIUS.sm, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center' },
    filaBoton: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    filaTexto: { fontFamily: FONT.semibold, fontSize: 16 },
    filaTextoFlex: { flex: 1, minWidth: 0 },
    nota: { fontFamily: FONT.regular, fontSize: 13, marginTop: 4 },
    panel: { marginTop: 10 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    grilla: { marginTop: 10 },
    chip: {
        minHeight: 40, minWidth: 44, paddingHorizontal: 12, borderRadius: RADIUS.sm, borderWidth: 1,
        alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    },
    chipTexto: { fontFamily: FONT.semibold, fontSize: 14, lineHeight: 18, textAlign: 'center', includeFontPadding: false },
    mas: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 },
    masTexto: { fontFamily: FONT.semibold, fontSize: 14 },
});
