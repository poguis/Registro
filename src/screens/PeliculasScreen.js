import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, FlatList, Keyboard } from 'react-native';
import { useSheet } from '../hooks/useSheet';
import { Text, TextInput } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import db from '../services/db';
import { useSyncRefresh } from '../sync/useSyncRefresh';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
import { calculateBacklog, getLocalDateString } from '../services/backlogUtils';
import { parseTags, sortForDisplay } from '../entertainment/tags';
import { availableYears, activeFilterCount, emptyText, normalizeSearch, DEFAULT_ORDER } from '../entertainment/backlogList';
// Fase 7.7b1 (O14): la categoría de Películas. Decisiones D1–D11 y P1–P13 en
// claude/DISENO-ENTRETENIMIENTO.md (Decisiones de la 7.7b). Reglas puras en src/entertainment/peliculas.ts;
// las escrituras van por la fachada (startMovie / markMovieSeen / undoMovieSeen / unmarkMovie), cada una
// en UNA transacción.
import { MOVIE_TABS, moviePages, movieActions, seenLabel, isDuplicateMoviesCategory, TEXTOS_PELICULAS } from '../entertainment/peliculas';
// Fase 7.7b2 (D5, D8): «N por semana»: «Esta semana: X de N» y el saldo en películas.
import { estadoSemanal, inicioDeSemana, inicioDelDiaMs } from '../entertainment/peliculas';
import EtiquetasCampo from '../components/EtiquetasCampo';
import FiltrosPendienteHoja from '../components/FiltrosPendienteHoja';
import PaginadorEstados from '../components/PaginadorEstados';
import BuscarPendiente from '../components/BuscarPendiente';
import Icono from '../components/Icono';
import HojaConTeclado, { ScrollDeHoja } from '../components/HojaConTeclado';

const FORM_VACIO = { title: '', year: '', tags: [] };
const FILTRO_VACIO = { keys: [], none: false };

// Tono de cada pestaña (el estado del título, como en Pendiente).
const TAB_TONES = { Pendientes: 'pizarra', Viendo: 'azul', Vistas: 'verde' };

// Año del formulario: solo dígitos, hasta 4.
const soloAnio = (text) => String(text || '').replace(/\D/g, '').slice(0, 4);
const fechaLocal = (ms) => new Date(ms).toLocaleDateString();

export default function PeliculasScreen({ user, category, onBack }) {
    const { theme } = useTheme();
    const styles = useMemo(() => makeStyles(theme), [theme]);
    const { confirm, informar, avisar, cerrarAviso } = useSheet();
    const tabTone = (tab) => theme.tones[TAB_TONES[tab]];

    const [items, setItems] = useState([]); // todas las películas vivas (D3)
    const [catalog, setCatalog] = useState([]);
    const [categories, setCategories] = useState([]);
    const [currentCategory, setCurrentCategory] = useState(category || null);
    const [totalWatched, setTotalWatched] = useState(0);
    const [vistasSemana, setVistasSemana] = useState(0); // 7.7b2 (D5): vistas desde el lunes
    const [activeTab, setActiveTab] = useState('Pendientes');
    const [orden, setOrden] = useState(DEFAULT_ORDER);
    const [tagFilter, setTagFilter] = useState(FILTRO_VACIO);
    const [yearFilter, setYearFilter] = useState(null);
    const [busqueda, setBusqueda] = useState('');
    const [buscando, setBuscando] = useState(false);
    const [teclado, setTeclado] = useState(0);
    const [filterModalVisible, setFilterModalVisible] = useState(false);
    const [modalVisible, setModalVisible] = useState(false);
    const [formData, setFormData] = useState(FORM_VACIO);
    const pedido = useRef(0);
    // Una acción a la vez (Empezar / Vista / Desmarcar), un deshacer a la vez y el aviso vigente (como
    // el Registro, 7.6c).
    const actuando = useRef(false);
    const deshaciendo = useRef(false);
    const avisoRef = useRef(null);

    useEffect(() => {
        loadItems();
    }, []);
    // Recarga si la sync trae cambios del servidor (sin tocar formularios, filtros, página ni scroll).
    useSyncRefresh(() => loadItems());
    // Al salir de la pantalla, el «Deshacer» deja de valer (D7).
    useEffect(() => () => { if (avisoRef.current) cerrarAviso(avisoRef.current); }, []);

    // Con el teclado abierto (búsqueda), la página suma su alto al relleno inferior.
    useEffect(() => {
        const a = Keyboard.addListener('keyboardDidShow', (e) => setTeclado(Math.max(0, (e && e.endCoordinates && e.endCoordinates.height) || 0)));
        const b = Keyboard.addListener('keyboardDidHide', () => setTeclado(0));
        return () => { a.remove(); b.remove(); };
    }, []);

    // Una lectura: las películas con su serie en esta categoría y su fecha, la categoría recién leída
    // (ritmo, pausa) y sus vistas desde el historial (D4: una Terminado sin fila no cuenta).
    // 7.7b2 (D5): también las vistas desde el lunes de esta semana (fecha local).
    const loadItems = async () => {
        if (!category) return;
        const n = ++pedido.current;
        const desdeLunes = inicioDelDiaMs(inicioDeSemana(getLocalDateString(new Date())));
        const [moviesRes, catsRes, totalRes, tagsRes, semanaRes] = await Promise.all([
            db.getMoviesForCategory(user.id, category.id),
            db.getEntertainmentCategories(user.id),
            db.getCategoryWatchedTotal(category.id),
            db.getBacklogTags(user.id),
            db.getCategoryWatchedSince(category.id, desdeLunes),
        ]);
        if (n !== pedido.current) return;
        if (moviesRes.success) setItems(moviesRes.data);
        if (catsRes.success) {
            setCategories(catsRes.categories);
            const fresca = catsRes.categories.find((c) => c.id === category.id);
            if (fresca) setCurrentCategory(fresca);
        }
        if (totalRes && totalRes.success) setTotalWatched(totalRes.total);
        if (semanaRes && semanaRes.success) setVistasSemana(semanaRes.total);
        if (tagsRes.success) setCatalog(tagsRes.data);
    };

    const filtros = useMemo(() => ({ subtype: 'Todos', tags: tagFilter, year: yearFilter, search: busqueda }),
        [tagFilter, yearFilter, busqueda]);
    const { pages, counts } = useMemo(() => moviePages(items, filtros, orden), [items, filtros, orden]);
    const anios = useMemo(() => availableYears(items), [items]);
    const nFiltros = activeFilterCount(filtros);
    const textoVacio = emptyText(filtros);
    const hayBusqueda = normalizeSearch(busqueda) !== '';
    const duplicada = !!currentCategory && isDuplicateMoviesCategory(currentCategory, categories);
    const calc = currentCategory ? calculateBacklog(currentCategory, totalWatched) : null;

    // Una acción a la vez: mientras una escribe y recarga, las demás se ignoran sin aviso.
    const conGuarda = async (fn) => {
        if (actuando.current) return;
        actuando.current = true;
        try {
            await fn();
        } finally {
            actuando.current = false;
        }
    };

    // «Empezar»: la película pasa a Viendo (serie en Mirando, sin límite: P8). Las tres acciones pasan el
    // estado que se mostró (`esperado`, corrección de la 7.7b1): con una lista vieja no escriben nada.
    const handleEmpezar = (item) => conGuarda(async () => {
        const res = await db.startMovie(item.id, category.id, item.status);
        if (!res.success) { informar('No disponible', TEXTOS_PELICULAS.noDisponible); }
        await loadItems();
    });

    // «Vista» (D7): una fila de historial en UNA transacción; desde Viendo (P2) o directo desde
    // Pendientes (D6). El aviso trae «Deshacer» (~6 s); uno nuevo reemplaza al anterior.
    const handleVista = (item) => conGuarda(async () => {
        const res = await db.markMovieSeen(item.id, category.id, Date.now(), item.status);
        if (!res.success || !res.undo) { informar('No disponible', TEXTOS_PELICULAS.noDisponible); await loadItems(); return; }
        await loadItems();
        const undo = res.undo;
        avisoRef.current = avisar({
            titulo: TEXTOS_PELICULAS.vista(item.title),
            accion: { texto: TEXTOS_PELICULAS.deshacer, onPress: () => deshacerVista(undo) },
            duracion: 6000,
        });
    });

    // «Deshacer»: exacto y revalidado; si algo cambió, no escribe nada y se avisa.
    const deshacerVista = async (undo) => {
        if (deshaciendo.current) return false;
        deshaciendo.current = true;
        try {
            const res = await db.undoMovieSeen(undo);
            if (!res.success) {
                informar(TEXTOS_PELICULAS.noDeshacerTitulo, TEXTOS_PELICULAS.noDeshacer);
                return false;
            }
            await loadItems();
            return true;
        } finally {
            deshaciendo.current = false;
        }
    };

    // «Desmarcar» desde Vistas, con confirmación: vuelve a Pendiente y se borra su historial.
    const handleDesmarcar = (item) => conGuarda(async () => {
        const clave = await confirm({
            titulo: TEXTOS_PELICULAS.desmarcarTitulo,
            mensaje: TEXTOS_PELICULAS.desmarcar(item.title),
            acciones: [
                { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                { clave: 'desmarcar', texto: 'Desmarcar', variante: 'destructiva' },
            ],
        });
        if (clave !== 'desmarcar') return;
        const res = await db.unmarkMovie(item.id, category.id, item.status);
        if (!res.success) informar('No disponible', TEXTOS_PELICULAS.noDisponible);
        await loadItems();
    });

    // «Nueva película»: un título de Pendiente (sección Películas), en Pendientes.
    const handleGuardarNueva = async () => {
        if (!String(formData.title || '').trim()) { informar('Error', 'El título es obligatorio'); return; }
        const res = await db.addBacklogItem(user.id, {
            type: 'movie',
            title: formData.title,
            year: formData.year ? parseInt(formData.year, 10) : null,
            tags: formData.tags,
        });
        if (!res.success) { informar('Error', 'No se pudo guardar'); return; }
        setModalVisible(false);
        setFormData(FORM_VACIO);
        setActiveTab('Pendientes');
        await loadItems();
    };

    const textoAccion = { empezar: 'Empezar', vista: 'Vista', desmarcar: 'Desmarcar' };
    const onAccion = { empezar: handleEmpezar, vista: handleVista, desmarcar: handleDesmarcar };

    // D6 completa (corrección de la 7.7b1): en Pendientes, «Empezar» y «Vista» apiladas; la primera con
    // el acento y las demás (y «Desmarcar») con el estilo secundario.
    const renderItem = ({ item }) => {
        const acciones = duplicada ? [] : movieActions(item);
        const etiquetas = parseTags(item.tags);
        return (
            <View style={[styles.itemCard, { backgroundColor: theme.surface, borderColor: theme.line }]}>
                <View style={styles.cardRow}>
                    <View style={styles.cardText}>
                        {/* El título completo, como en Pendiente. */}
                        <Text style={[styles.itemTitle, { color: theme.ink }]}>{item.title}</Text>
                        {(item.year || etiquetas.length > 0) && (
                            <Text style={[styles.itemMeta, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="tail">
                                {[item.year ? String(item.year) : null, etiquetas.length > 0 ? sortForDisplay(etiquetas).join(' · ') : null].filter(Boolean).join(' · ')}
                            </Text>
                        )}
                        {item.status === 'Terminado' && (
                            <Text style={[styles.itemMeta, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="tail">
                                {seenLabel(item, fechaLocal)}
                            </Text>
                        )}
                    </View>
                    {acciones.length > 0 && (
                        <View style={styles.actions}>
                            {acciones.map((accion, i) => {
                                const secundaria = accion === 'desmarcar' || i > 0;
                                return (
                                    <TouchableOpacity
                                        key={accion}
                                        accessibilityRole="button"
                                        style={[styles.actionBtn, secundaria
                                            ? { backgroundColor: theme.raised, borderColor: theme.lineStrong }
                                            : { backgroundColor: theme.accent, borderColor: theme.accent }]}
                                        onPress={() => onAccion[accion](item)}
                                    >
                                        <Text style={[styles.actionText, { color: secundaria ? theme.ink : theme.onAccent }]} numberOfLines={1}>
                                            {textoAccion[accion]}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    )}
                </View>
            </View>
        );
    };

    // Una página del paginador: la lista vertical de la pestaña.
    const renderPagina = (tab) => (
        <FlatList
            data={pages[tab]}
            renderItem={renderItem}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={[styles.listContent, { paddingBottom: 100 + teclado }]}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
                <View style={styles.emptyContainer}>
                    <Text style={[styles.emptyText, { color: theme.muted }]}>{textoVacio}</Text>
                </View>
            }
        />
    );

    // Texto y tono del chip de ritmo de la cabecera. 7.7b2 (D5, D8): con el período de hoy semanal,
    // «Esta semana: X de N · Atraso / Adelantado: K película(s)» o «· Al día» (estadoSemanal); en «N por
    // día», los textos de la 7.7b1 sin cambios.
    const estadoCabecera = (c, vistas) => {
        if (!c) return { texto: null, tono: null, semanal: false };
        const sem = estadoSemanal(c, vistas);
        if (sem) {
            const tono = sem.tono === 'atraso' ? { fg: theme.behindFg, bg: theme.behindBg }
                : sem.tono === 'adelanto' ? { fg: theme.aheadFg, bg: theme.aheadBg } : { fg: theme.okFg, bg: theme.okBg };
            return { texto: sem.texto, tono, semanal: true };
        }
        const texto = c.adelantoItems > 0 ? `Adelanto: ${c.adelantoDays}d (${c.adelantoItems} ${c.unit})`
            : (c.diffDays <= 0 && c.backlogItems <= 0) ? '¡Al día!'
                : `Atraso: ${c.diffDays}d (${c.backlogItems} ${c.unit})`;
        const tono = c.adelantoItems > 0 ? { fg: theme.aheadFg, bg: theme.aheadBg }
            : (c.diffDays <= 0 && c.backlogItems <= 0) ? { fg: theme.okFg, bg: theme.okBg }
                : { fg: theme.behindFg, bg: theme.behindBg };
        return { texto, tono, semanal: false };
    };
    const cabecera = estadoCabecera(calc, vistasSemana);
    const textoAtraso = cabecera.texto;
    const tonoAtraso = cabecera.tono;

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>

            {/* Cabecera: la búsqueda va en la fila del título, una vez y antes del paginador (la excepción
                del teclado, ampliada en la 7.7b1: Pendiente y Películas). */}
            <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.line }]}>
                <View style={styles.headerRow}>
                    <TouchableOpacity onPress={onBack} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Atrás">
                        <Icono nombre="atras" tamano={24} color={theme.ink} />
                    </TouchableOpacity>
                    {buscando ? (
                        <BuscarPendiente
                            value={busqueda}
                            onChange={setBusqueda}
                            onCerrar={() => { setBusqueda(''); setBuscando(false); }}
                        />
                    ) : (
                        <>
                            <Text style={[styles.headerTitle, { color: theme.ink }]} numberOfLines={2} ellipsizeMode="tail">
                                {(currentCategory && currentCategory.name) || 'Películas'}
                            </Text>
                            <TouchableOpacity onPress={() => setBuscando(true)} style={[styles.iconBtn, hayBusqueda && { backgroundColor: theme.soft }]} accessibilityRole="button" accessibilityLabel="Buscar">
                                <Icono nombre="buscar" tamano={22} color={hayBusqueda ? theme.accent : theme.ink} />
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => setFilterModalVisible(true)} style={[styles.iconBtn, nFiltros > 0 && { backgroundColor: theme.soft }]} accessibilityRole="button" accessibilityLabel={nFiltros > 0 ? `Filtros, ${nFiltros} activos` : 'Filtros'}>
                                <Icono nombre="filtros" tamano={22} color={nFiltros > 0 ? theme.accent : theme.ink} />
                                {nFiltros > 0 && (
                                    <View style={[styles.badge, { backgroundColor: theme.accent }]}>
                                        <Text style={[styles.badgeText, { color: theme.onAccent }]}>{nFiltros}</Text>
                                    </View>
                                )}
                            </TouchableOpacity>
                        </>
                    )}
                </View>

                {/* Atraso / adelanto en películas (D4: solo las vistas con fecha cuentan) y la pausa.
                    7.7b2 (P9): el texto semanal, en 2 líneas. */}
                <View style={styles.infoRow}>
                    {textoAtraso && (
                        <View style={[styles.infoChip, { backgroundColor: tonoAtraso.bg }, cabecera.semanal && { flexShrink: 1, minWidth: 0 }]}>
                            <Text style={[styles.infoChipText, { color: tonoAtraso.fg }]} numberOfLines={cabecera.semanal ? 2 : 1} ellipsizeMode="tail">{textoAtraso}</Text>
                        </View>
                    )}
                    {currentCategory && currentCategory.is_paused ? (
                        <View style={[styles.infoChip, { backgroundColor: theme.behindBg }]}>
                            <Text style={[styles.infoChipText, { color: theme.behindFg }]} numberOfLines={1}>⏸ En pausa</Text>
                        </View>
                    ) : null}
                </View>

                {duplicada && (
                    <Text style={[styles.duplicadaText, { color: theme.behindFg }]}>{TEXTOS_PELICULAS.duplicada}</Text>
                )}

                {/* Pestañas: un toque o deslizar la lista (PaginadorEstados) */}
                <View style={styles.statusTabsContainer}>
                    {MOVIE_TABS.map((tab) => (
                        <TouchableOpacity
                            key={tab}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: activeTab === tab }}
                            style={[
                                styles.statusTab,
                                { borderColor: tabTone(tab).fg },
                                activeTab === tab && { backgroundColor: tabTone(tab).bg },
                            ]}
                            onPress={() => setActiveTab(tab)}
                        >
                            <Text style={[styles.statusTabLabel, { color: tabTone(tab).fg }]} numberOfLines={1}>
                                {tab} ({counts[tab] || 0})
                            </Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            <PaginadorEstados
                estados={MOVIE_TABS}
                estado={activeTab}
                onCambiar={setActiveTab}
                renderPagina={renderPagina}
            />

            {!duplicada && (
                <TouchableOpacity
                    style={[styles.fab, { backgroundColor: theme.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel="Nueva película"
                    onPress={() => { setFormData(FORM_VACIO); setModalVisible(true); }}
                >
                    <Icono nombre="mas" tamano={28} color={theme.onAccent} />
                </TouchableOpacity>
            )}

            {/* Hoja "Filtros": etiquetas, año y orden (sin subtipo) */}
            <FiltrosPendienteHoja
                visible={filterModalVisible}
                section="movie"
                sectionLabel="Películas"
                catalog={catalog}
                years={anios}
                filtros={filtros}
                orden={orden}
                onAplicar={({ filtros: f, orden: o }) => {
                    setTagFilter(f.tags);
                    setYearFilter(f.year);
                    setOrden(o);
                    setFilterModalVisible(false);
                }}
                onClose={() => setFilterModalVisible(false)}
            />

            {/* «Nueva película» (hoja con teclado, el campo con el foco nunca queda tapado) */}
            <HojaConTeclado visible={modalVisible} onClose={() => setModalVisible(false)}>
                <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
                    <Text style={[styles.modalTitle, { color: theme.ink }]} numberOfLines={1} ellipsizeMode="tail">Nueva película</Text>
                    <ScrollDeHoja>
                        <Text style={[styles.inputLabel, styles.inputLabelPrimero, { color: theme.accent }]}>Título</Text>
                        <TextInput
                            style={[styles.input, styles.titleInput, { backgroundColor: theme.raised, color: theme.ink, borderColor: theme.lineStrong }]}
                            value={formData.title}
                            onChangeText={(text) => setFormData({ ...formData, title: text.replace(/\s*[\r\n]+\s*/g, ' ') })}
                            placeholder="Ingresa el título..."
                            placeholderTextColor={theme.muted}
                            multiline
                            submitBehavior="blurAndSubmit"
                            returnKeyType="done"
                        />
                        <Text style={[styles.inputLabel, { color: theme.accent }]}>Año</Text>
                        <TextInput
                            style={[styles.input, { backgroundColor: theme.raised, color: theme.ink, borderColor: theme.lineStrong }]}
                            value={formData.year}
                            onChangeText={(text) => setFormData({ ...formData, year: soloAnio(text) })}
                            placeholder="Ej: 1994"
                            keyboardType="number-pad"
                            maxLength={4}
                            placeholderTextColor={theme.muted}
                        />
                        <Text style={[styles.inputLabel, { color: theme.accent }]}>Etiquetas</Text>
                        <EtiquetasCampo
                            catalog={catalog}
                            section="movie"
                            selected={formData.tags}
                            onChange={(tags) => setFormData({ ...formData, tags })}
                            informar={informar}
                        />
                    </ScrollDeHoja>
                    <View style={styles.modalButtons}>
                        <TouchableOpacity style={[styles.modalButton, { backgroundColor: theme.raised }]} onPress={() => setModalVisible(false)}>
                            <Text style={[styles.modalButtonText, { color: theme.ink }]}>Cancelar</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={[styles.modalButton, { backgroundColor: theme.accent }]} onPress={handleGuardarNueva}>
                            <Text style={[styles.modalButtonText, { color: theme.onAccent }]}>Guardar</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </HojaConTeclado>
        </SafeAreaView>
    );
}

// Estilos en función del tema (dirección visual): ningún color fijo.
const makeStyles = (t) => StyleSheet.create({
    container: { flex: 1 },
    header: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10, borderBottomWidth: 1 },
    headerRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: 4 },
    headerTitle: { fontSize: 20, fontFamily: FONT.bold, flex: 1, minWidth: 0, marginLeft: 4 },
    iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    badge: { position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
    badgeText: { fontSize: 11, lineHeight: 14, fontFamily: FONT.bold, textAlign: 'center', includeFontPadding: false },
    infoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
    infoChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.sm, flexShrink: 0 },
    infoChipText: { fontSize: 12, fontFamily: FONT.bold },
    duplicadaText: { fontSize: 13, fontFamily: FONT.semibold, marginTop: 8 },
    statusTabsContainer: { flexDirection: 'row', gap: 8, marginTop: 8 },
    statusTab: { flex: 1, minWidth: 0, paddingVertical: 8, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    statusTabLabel: { fontSize: 11, fontFamily: FONT.bold },
    listContent: { padding: 15, paddingBottom: 100 },
    itemCard: { borderRadius: RADIUS.base, marginBottom: 10, borderWidth: 1, overflow: 'hidden' },
    cardRow: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 },
    cardText: { flex: 1, minWidth: 0 },
    itemTitle: { fontSize: 16, fontFamily: FONT.bold },
    itemMeta: { fontSize: 12, marginTop: 4 },
    actions: { gap: 8, flexShrink: 0 },
    actionBtn: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: RADIUS.sm, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
    actionText: { fontSize: 14, fontFamily: FONT.bold },
    fab: {
        position: 'absolute',
        bottom: 30,
        right: 30,
        width: 60,
        height: 60,
        borderRadius: 30,
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 10,
        shadowColor: t.shadow,
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
    },
    emptyContainer: { alignItems: 'center', marginTop: 100 },
    emptyText: { fontSize: 16 },
    modalCard: {
        backgroundColor: t.surface,
        borderTopLeftRadius: RADIUS.sheet,
        borderTopRightRadius: RADIUS.sheet,
        padding: 30,
        flexShrink: 1, // sin porcentaje: el alto máximo lo pone HojaConTeclado
    },
    modalTitle: { fontSize: 24, fontFamily: FONT.bold, marginBottom: 20 },
    inputLabel: { fontSize: 14, fontFamily: FONT.bold, marginBottom: 8, marginTop: 15 },
    inputLabelPrimero: { marginTop: 0 },
    input: { borderRadius: RADIUS.sm, padding: 15, borderWidth: 1, fontSize: 16 },
    titleInput: { lineHeight: 22, maxHeight: 5 * 22 + 30, textAlignVertical: 'top' },
    modalButtons: { flexDirection: 'row', gap: 15, marginTop: 30 },
    modalButton: { flex: 1, padding: 18, borderRadius: RADIUS.sm, alignItems: 'center', minHeight: 52, justifyContent: 'center' },
    modalButtonText: { fontSize: 16, fontFamily: FONT.bold },
});
