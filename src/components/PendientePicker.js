import React, { useEffect, useMemo, useState } from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { Text, TextInput } from './AppText';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
import { SUBTYPE_LABELS, preselectKind } from '../entertainment/link';
import {
    effectiveYear, availableYears, pickerList, pickerTagSections, estadoInicialSelector, cambiarTipoSelector,
    etiquetasFilaSelector, PICKER_EMPTY_TEXT,
} from '../entertainment/backlogList';
import { registrarHoja } from '../hooks/hojasAbiertas';
import HojaConTeclado, { ListaDeHoja } from './HojaConTeclado';
import FilaTipos from './FilaTipos';
import EtiquetasFiltro from './EtiquetasFiltro';
import Icono from './Icono';

// Selector «De Pendiente» (Fase 7.5; dinámico desde la 7.5b2b, O10). Lista los candidatos (vivos, en
// Pendiente, de tipo compatible y sin serie viva vinculada: selectorCandidates, en el repositorio) y
// los filtra DENTRO de la misma hoja (F11): búsqueda, fila de tipo y una fila compacta con Año,
// Etiquetas y Orden, que se despliegan aquí mismo (un panel a la vez). Solo presentación: elegir
// llama a onPick.
//   - Es una HojaConTeclado (regla de la 7.5b1: ningún Modal con campos): HojasHost, alturaHoja y
//     Atrás por la pila de hojas. Un panel abierto se apila encima: Atrás lo cierra antes que la hoja.
//   - F5: abre con el tipo/subtipo más frecuente entre las series vivas y vinculadas de la categoría
//     (linkedKinds, que calcula la pantalla); empate, ninguno o sin candidatos → «Todos».
//   - F7: siempre empieza limpio (estadoInicialSelector); nada se recuerda entre aperturas.
//   - F12: las etiquetas dependen del tipo; cambiar el tipo las limpia. F13: órdenes de Pendiente.
//   - F14: las filas muestran el título completo.

const OPCIONES = {
    video: [
        { id: 'Todos', label: 'Todos', icono: 'todos' },
        { id: 'series', label: 'Serie', icono: 'series' },
        { id: 'anime', label: 'Anime', icono: 'anime' },
    ],
    reading: [
        { id: 'Todos', label: 'Todos', icono: 'todos' },
        { id: 'book', label: 'Libro', icono: 'libro' },
        { id: 'comic', label: 'Cómic', icono: 'comic' },
        { id: 'manga', label: 'Manga', icono: 'manga' },
    ],
};
const ORDENES = [
    { field: 'created_at', label: 'Registro' },
    { field: 'year', label: 'Año' },
    { field: 'title', label: 'Título' },
];
const DIRECCIONES = [
    { dir: 'asc', label: 'Ascendente' },
    { dir: 'desc', label: 'Descendente' },
];
const TIPOS = { series: 'Serie', anime: 'Anime' };

const tipoDe = (item) => (item.type === 'reading' ? (SUBTYPE_LABELS[item.subtype] || 'Sin subtipo') : (TIPOS[item.type] || ''));
const fechaDe = (iso) => {
    const d = iso ? new Date(iso) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('es-ES') : '';
};

export default function PendientePicker({ visible, candidates, categoryType, linkedKinds, catalog, titulo, onPick, onClose }) {
    const { theme } = useTheme();
    const tipoCategoria = categoryType === 'reading' ? 'reading' : 'video';
    const [estado, setEstado] = useState(() => estadoInicialSelector());
    const [panel, setPanel] = useState(null); // 'anio' | 'etiquetas' | 'orden' | null

    // F7 + F5: cada vez que se abre, empieza limpio con la preselección.
    useEffect(() => {
        if (!visible) return;
        setEstado(estadoInicialSelector(preselectKind(tipoCategoria, linkedKinds || [], candidates || [])));
        setPanel(null);
    }, [visible]);

    // Un panel abierto se apila sobre la hoja: Atrás lo cierra primero (App.js no cambia).
    useEffect(() => {
        if (!visible || !panel) return undefined;
        return registrarHoja(() => setPanel(null));
    }, [visible, panel]);

    const lista = useMemo(() => pickerList(candidates || [], tipoCategoria, estado), [candidates, tipoCategoria, estado]);
    const anios = useMemo(() => availableYears(candidates || []), [candidates]);
    const textos = etiquetasFilaSelector(estado);
    const secciones = pickerTagSections(tipoCategoria, estado.kind);
    const listaAnios = typeof estado.year === 'number' && !anios.years.includes(estado.year) ? [estado.year, ...anios.years] : anios.years;

    const alternarPanel = (p) => setPanel((actual) => (actual === p ? null : p));
    const chip = (texto, activo, onPress, key) => (
        <TouchableOpacity
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: activo }}
            onPress={onPress}
            style={[styles.chip, { backgroundColor: activo ? theme.accent : theme.raised, borderColor: activo ? theme.accent : theme.lineStrong }]}
        >
            <Text style={[styles.chipTexto, { color: activo ? theme.onAccent : theme.ink }]} numberOfLines={1} ellipsizeMode="tail">{texto}</Text>
        </TouchableOpacity>
    );
    const botonPanel = (clave, icono, texto, activo) => {
        const abierto = panel === clave;
        return (
            <TouchableOpacity
                key={clave}
                accessibilityRole="button"
                accessibilityState={{ expanded: abierto, selected: activo }}
                onPress={() => alternarPanel(clave)}
                style={[styles.botonPanel, { backgroundColor: activo ? theme.soft : theme.raised, borderColor: abierto || activo ? theme.accent : theme.lineStrong }]}
            >
                <Icono nombre={icono} tamano={16} color={activo ? theme.accent : theme.muted} />
                <Text style={[styles.botonPanelTexto, { color: activo ? theme.accent : theme.ink }]} numberOfLines={1} ellipsizeMode="tail">{texto}</Text>
                <Icono nombre={abierto ? 'plegar' : 'desplegar'} tamano={16} color={theme.muted} />
            </TouchableOpacity>
        );
    };

    return (
        <HojaConTeclado visible={!!visible} onClose={onClose}>
            <View style={[styles.hoja, { backgroundColor: theme.surface }]}>
                <View style={[styles.asa, { backgroundColor: theme.line }]} />
                <Text style={[styles.titulo, { color: theme.ink }]} numberOfLines={1} ellipsizeMode="tail" accessibilityRole="header">{titulo}</Text>

                <View style={[styles.busqueda, { backgroundColor: theme.raised, borderColor: theme.lineStrong }]}>
                    <Icono nombre="buscar" tamano={18} color={theme.muted} />
                    <TextInput
                        style={[styles.campo, { color: theme.ink }]}
                        value={estado.search}
                        onChangeText={(search) => setEstado({ ...estado, search })}
                        placeholder="Buscar por título…"
                        placeholderTextColor={theme.muted}
                        returnKeyType="search"
                        autoCorrect={false}
                        accessibilityLabel="Buscar por título"
                    />
                    {estado.search ? (
                        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Borrar búsqueda" onPress={() => setEstado({ ...estado, search: '' })} style={styles.borrar}>
                            <Icono nombre="cerrar" tamano={18} color={theme.ink} />
                        </TouchableOpacity>
                    ) : null}
                </View>

                <View style={styles.tipos}>
                    <FilaTipos value={estado.kind} opciones={OPCIONES[tipoCategoria]} compacta onChange={(k) => { if (k !== estado.kind) setEstado(cambiarTipoSelector(estado, k)); }} />
                </View>

                <View style={styles.filaPaneles}>
                    {botonPanel('anio', 'anio', textos.anio, estado.year !== null)}
                    {botonPanel('etiquetas', 'etiquetas', textos.etiquetas, textos.etiquetas !== 'Etiquetas')}
                    {botonPanel('orden', 'orden', textos.orden, false)}
                </View>

                {panel === 'anio' && (
                    <View style={styles.panel}>
                        {chip('Todos', estado.year === null, () => setEstado({ ...estado, year: null }), 'y-todos')}
                        {listaAnios.map((y) => chip(String(y), estado.year === y, () => setEstado({ ...estado, year: y }), `y-${y}`))}
                        {anios.hasNone ? chip('Sin año', estado.year === 'none', () => setEstado({ ...estado, year: 'none' }), 'y-none') : null}
                    </View>
                )}
                {panel === 'etiquetas' && (
                    <View style={styles.panelBloque}>
                        <EtiquetasFiltro
                            catalog={catalog}
                            section={secciones[0]}
                            secciones={secciones}
                            keys={(estado.tags && estado.tags.keys) || []}
                            none={!!(estado.tags && estado.tags.none)}
                            onChange={(tags) => setEstado({ ...estado, tags })}
                        />
                    </View>
                )}
                {panel === 'orden' && (
                    <View style={styles.panelBloque}>
                        <View style={styles.panelFila}>
                            {ORDENES.map((o) => chip(o.label, estado.order.field === o.field, () => setEstado({ ...estado, order: { ...estado.order, field: o.field } }), `o-${o.field}`))}
                        </View>
                        <View style={[styles.panelFila, styles.panelFilaDir]}>
                            {DIRECCIONES.map((d) => chip(d.label, estado.order.dir === d.dir, () => setEstado({ ...estado, order: { ...estado.order, dir: d.dir } }), `d-${d.dir}`))}
                        </View>
                    </View>
                )}

                <ListaDeHoja
                    data={lista}
                    keyExtractor={(item) => String(item.id)}
                    style={styles.lista}
                    ListEmptyComponent={<Text style={[styles.vacio, { color: theme.muted }]}>{PICKER_EMPTY_TEXT}</Text>}
                    renderItem={({ item }) => (
                        <TouchableOpacity
                            accessibilityRole="button"
                            onPress={() => onPick(item)}
                            style={[styles.fila, { borderBottomColor: theme.line }]}
                        >
                            <View style={styles.filaTextos}>
                                {/* F14: el título completo, sin límite de líneas. */}
                                <Text style={[styles.filaTitulo, { color: theme.ink }]}>{item.title}</Text>
                                <Text style={[styles.filaMeta, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="tail">
                                    {[tipoDe(item), effectiveYear(item) !== null ? String(effectiveYear(item)) : 'Sin año', `Registrado ${fechaDe(item.created_at)}`].filter(Boolean).join(' · ')}
                                </Text>
                            </View>
                        </TouchableOpacity>
                    )}
                />
                <TouchableOpacity accessibilityRole="button" onPress={onClose} style={[styles.boton, { backgroundColor: theme.raised }]}>
                    <Text style={[styles.botonTexto, { color: theme.ink }]}>Cancelar</Text>
                </TouchableOpacity>
            </View>
        </HojaConTeclado>
    );
}

const styles = StyleSheet.create({
    // Sin alto fijo ni porcentaje: el máximo lo pone HojaConTeclado (alturaHoja).
    hoja: { borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, flexShrink: 1 },
    asa: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, marginBottom: 14 },
    titulo: { fontFamily: FONT.bold, fontSize: 22, lineHeight: 28, marginBottom: 10 },
    busqueda: { flexDirection: 'row', alignItems: 'center', minHeight: 44, borderRadius: RADIUS.sm, borderWidth: 1, paddingLeft: 12 },
    campo: { flex: 1, minWidth: 0, fontFamily: FONT.regular, fontSize: 16, paddingVertical: 8, paddingHorizontal: 8 },
    borrar: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    tipos: { marginTop: 10 },
    filaPaneles: { flexDirection: 'row', gap: 8, marginTop: 10 },
    botonPanel: {
        flex: 1, minWidth: 0, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
        paddingHorizontal: 8, borderRadius: RADIUS.sm, borderWidth: 1,
    },
    botonPanelTexto: { flexShrink: 1, minWidth: 0, fontFamily: FONT.semibold, fontSize: 13, textAlign: 'center', includeFontPadding: false },
    panel: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
    panelBloque: { marginTop: 10 },
    panelFila: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    panelFilaDir: { marginTop: 8 },
    chip: {
        minHeight: 40, maxWidth: '100%', paddingHorizontal: 14, borderRadius: RADIUS.sm, borderWidth: 1,
        alignItems: 'center', justifyContent: 'center', flexShrink: 1,
    },
    chipTexto: { fontFamily: FONT.semibold, fontSize: 14, lineHeight: 18, textAlign: 'center', textAlignVertical: 'center', includeFontPadding: false },
    lista: { flexGrow: 0, marginTop: 8 },
    vacio: { fontFamily: FONT.regular, fontSize: 15, textAlign: 'center', paddingVertical: 24 },
    fila: { paddingVertical: 12, borderBottomWidth: 1, minHeight: 52, justifyContent: 'center' },
    filaTextos: { flex: 1, minWidth: 0 },
    filaTitulo: { fontFamily: FONT.semibold, fontSize: 16 },
    filaMeta: { fontFamily: FONT.regular, fontSize: 13, marginTop: 2 },
    boton: { minHeight: 52, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
    botonTexto: { fontFamily: FONT.semibold, fontSize: 16 },
});
