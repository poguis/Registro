import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, TouchableOpacity, Image, Linking, StyleSheet } from 'react-native';
import { Text, TextInput } from './AppText';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
import Icono from './Icono';
import { registrarHoja } from '../hooks/hojasAbiertas';
import { buscarTitulos } from '../services/buscarEnInternet';
import {
    crearControlBusqueda, normalizarConsulta, MIN_CONSULTA,
    TEXTOS_BUSQUEDA, TEXTO_ATRIBUCION, URL_FUENTE,
} from '../entertainment/externalSearch';

// «Buscar en internet» (Fase 7.8a; D6, D7, D10, P4–P9, A4, A11). Va DENTRO del ScrollDeHoja del
// formulario (la misma HojaConTeclado, sin Modal), así su TextInput nunca queda tapado por el
// teclado. Botón «Buscar en internet» → panel en línea con el campo de búsqueda (prellenado con el
// título), el botón «Buscar», hasta 10 resultados (miniatura remota solo para mostrar: no se descarga
// ni se guarda ningún archivo) y la atribución de la fuente (se puede tocar: abre su página, P8).
// Elegir un resultado cierra el panel y deja un chip con «Quitar».
//   - La búsqueda nunca es obligatoria: los errores se muestran como texto y no bloquean el guardado.
//   - Sin reintentos automáticos; «Buscar» desactivado mientras busca, con la guarda del control.
//   - A4: cerrar el panel o desmontar (cerrar el formulario) invalida el turno; una respuesta tardía
//     se ignora.
//   - A11: el panel abierto se apila en hojasAbiertas: Atrás lo cierra antes que la hoja.

export default function BuscarEnInternet({ fuente, tipoAniList = null, consultaInicial = '', elegido = null, onElegir, onQuitar, buscar = buscarTitulos }) {
    const { theme } = useTheme();
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const control = useRef(null);
    if (control.current === null) control.current = crearControlBusqueda(buscar);
    const [abierto, setAbierto] = useState(false);
    const [consulta, setConsulta] = useState('');
    const [buscando, setBuscando] = useState(false);
    const [respuesta, setRespuesta] = useState(null); // { ok, resultados } | { ok: false, error } | null

    // A4: al desmontar, ninguna respuesta pendiente se aplica.
    useEffect(() => () => control.current.invalidar(), []);

    // Cambió la fuente (otro tipo o subtipo): el panel se cierra y lo pendiente se ignora.
    useEffect(() => { cerrarPanel(); }, [fuente]);

    // A11: Atrás cierra el panel primero.
    useEffect(() => {
        if (!abierto) return undefined;
        return registrarHoja(() => cerrarPanel());
    }, [abierto]);

    function cerrarPanel() {
        control.current.invalidar();
        setAbierto(false);
        setBuscando(false);
        setRespuesta(null);
    }

    function abrirPanel() {
        setConsulta(normalizarConsulta(consultaInicial));
        setRespuesta(null);
        setAbierto(true);
    }

    async function ejecutarBusqueda() {
        if (control.current.ocupado()) return;
        const q = normalizarConsulta(consulta);
        if (q.length < MIN_CONSULTA) { setRespuesta({ ok: false, error: 'consultaCorta' }); return; }
        setBuscando(true);
        setRespuesta(null);
        const r = await control.current.buscar({ fuente, consulta: q, tipoAniList }, (res) => {
            setRespuesta(res);
            setBuscando(false);
        });
        // 'ocupado' no toca nada; 'ignorada' ya no es de este panel (lo limpió cerrarPanel).
        return r;
    }

    function elegir(resultado) {
        cerrarPanel();
        onElegir(resultado);
    }

    if (!fuente) return null;

    if (elegido && !abierto) {
        return (
            <View style={styles.chip}>
                <Text style={styles.chipTexto} numberOfLines={1} ellipsizeMode="tail">
                    {TEXTOS_BUSQUEDA.elegido(elegido.fuente, elegido.titulo)}
                </Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={TEXTOS_BUSQUEDA.quitar} onPress={onQuitar} style={styles.chipQuitar}>
                    <Text style={styles.chipQuitarTexto}>{TEXTOS_BUSQUEDA.quitar}</Text>
                </TouchableOpacity>
            </View>
        );
    }

    if (!abierto) {
        return (
            <TouchableOpacity accessibilityRole="button" style={styles.botonAbrir} onPress={abrirPanel}>
                <Icono nombre="buscar" tamano={18} color={theme.accent} />
                <Text style={styles.botonAbrirTexto}>{TEXTOS_BUSQUEDA.boton}</Text>
            </TouchableOpacity>
        );
    }

    const resultados = respuesta && respuesta.ok ? respuesta.resultados : [];
    return (
        <View style={styles.panel}>
            <View style={styles.filaBusqueda}>
                <TextInput
                    style={styles.campo}
                    value={consulta}
                    onChangeText={setConsulta}
                    placeholder={TEXTOS_BUSQUEDA.placeholder}
                    placeholderTextColor={theme.muted}
                    returnKeyType="search"
                    autoCorrect={false}
                    onSubmitEditing={ejecutarBusqueda}
                    accessibilityLabel={TEXTOS_BUSQUEDA.placeholder}
                />
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={TEXTOS_BUSQUEDA.cerrar} onPress={cerrarPanel} style={styles.cerrar}>
                    <Icono nombre="cerrar" tamano={20} color={theme.ink} />
                </TouchableOpacity>
            </View>
            <TouchableOpacity
                accessibilityRole="button"
                accessibilityState={{ disabled: buscando }}
                disabled={buscando}
                style={[styles.botonBuscar, buscando && styles.botonBuscarOcupado]}
                onPress={ejecutarBusqueda}
            >
                <Text style={styles.botonBuscarTexto}>{buscando ? TEXTOS_BUSQUEDA.buscando : TEXTOS_BUSQUEDA.buscar}</Text>
            </TouchableOpacity>

            {respuesta && !respuesta.ok ? (
                <Text style={styles.mensaje}>{TEXTOS_BUSQUEDA.errores[respuesta.error] || TEXTOS_BUSQUEDA.errores.servidor}</Text>
            ) : null}
            {respuesta && respuesta.ok && resultados.length === 0 ? (
                <Text style={styles.mensaje}>{TEXTOS_BUSQUEDA.sinResultados}</Text>
            ) : null}

            {resultados.map((r) => (
                <TouchableOpacity key={`${r.fuente}-${r.externalId}`} accessibilityRole="button" style={styles.resultado} onPress={() => elegir(r)}>
                    <Miniatura uri={r.portada} styles={styles} theme={theme} />
                    <View style={styles.resultadoTextos}>
                        <Text style={styles.resultadoTitulo}>{r.titulo}</Text>
                        <Text style={styles.resultadoAnio} numberOfLines={1} ellipsizeMode="tail">
                            {r.inicio !== null ? String(r.inicio) : TEXTOS_BUSQUEDA.sinAnio}
                        </Text>
                    </View>
                </TouchableOpacity>
            ))}

            {respuesta && respuesta.ok ? (
                <TouchableOpacity accessibilityRole="link" onPress={() => { Linking.openURL(URL_FUENTE[fuente]).catch(() => {}); }} style={styles.atribucion}>
                    <Text style={styles.atribucionTexto}>{TEXTO_ATRIBUCION[fuente]}</Text>
                </TouchableOpacity>
            ) : null}
        </View>
    );
}

// Miniatura remota del resultado (solo https, ya validada por urlHttpsSegura); sin URL o si falla al
// cargar, un ícono en su lugar.
function Miniatura({ uri, styles, theme }) {
    const [fallo, setFallo] = useState(false);
    if (!uri || fallo) {
        return (
            <View style={[styles.miniatura, styles.miniaturaVacia]}>
                <Icono nombre="todos" tamano={18} color={theme.muted} />
            </View>
        );
    }
    return <Image source={{ uri }} style={styles.miniatura} resizeMode="cover" onError={() => setFallo(true)} accessibilityIgnoresInvertColors />;
}

const makeStyles = (t) => StyleSheet.create({
    botonAbrir: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
        minHeight: 52, marginTop: 12, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.raised,
    },
    botonAbrirTexto: { fontFamily: FONT.semibold, fontSize: 15, color: t.accent },
    panel: { marginTop: 12, padding: 12, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.raised },
    filaBusqueda: { flexDirection: 'row', alignItems: 'center' },
    campo: {
        flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 16, color: t.ink, minHeight: 48,
        paddingHorizontal: 12, borderRadius: RADIUS.sm, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.surface,
    },
    cerrar: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    botonBuscar: { minHeight: 52, marginTop: 10, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: t.accent },
    botonBuscarOcupado: { opacity: 0.6 },
    botonBuscarTexto: { fontFamily: FONT.semibold, fontSize: 16, color: t.onAccent },
    mensaje: { marginTop: 10, fontFamily: FONT.regular, fontSize: 14, color: t.muted },
    resultado: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.line },
    miniatura: { width: 46, height: 68, borderRadius: 6, flexShrink: 0, backgroundColor: t.surface },
    miniaturaVacia: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.line },
    resultadoTextos: { flex: 1, minWidth: 0 },
    resultadoTitulo: { fontFamily: FONT.semibold, fontSize: 15, color: t.ink },
    resultadoAnio: { marginTop: 2, fontFamily: FONT.regular, fontSize: 13, color: t.muted },
    atribucion: { marginTop: 10, minHeight: 44, justifyContent: 'center' },
    atribucionTexto: { fontFamily: FONT.medium, fontSize: 13, color: t.accent, textDecorationLine: 'underline' },
    chip: {
        flexDirection: 'row', alignItems: 'center', marginTop: 12, minHeight: 52, paddingLeft: 12,
        borderRadius: RADIUS.sm, borderWidth: 1, borderColor: t.lineStrong, backgroundColor: t.soft,
    },
    chipTexto: { flex: 1, minWidth: 0, fontFamily: FONT.medium, fontSize: 14, color: t.ink },
    chipQuitar: { minHeight: 52, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    chipQuitarTexto: { fontFamily: FONT.semibold, fontSize: 14, color: t.accent },
});
