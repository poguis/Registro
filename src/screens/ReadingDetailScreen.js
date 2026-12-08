import React, { useState, useEffect, useRef } from 'react';
import { View, TouchableOpacity, StyleSheet, FlatList, Modal, ScrollView, useWindowDimensions } from 'react-native';
import { useSheet } from '../hooks/useSheet';
import { Text, TextInput } from '../components/AppText';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { alturaHoja } from '../components/alturaHoja';
import db from '../services/db';
import { useSyncRefresh } from '../sync/useSyncRefresh';
import { calculateBacklog, calculateBacklogV2, getLocalDateString, getAbsoluteEpisodeCount, getWatchedCountSinceStart } from '../services/backlogUtils';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
// Fase 7.3: las decisiones (validación, límite, orden, pausa, grilla, reinicio) viven en el
// motor puro (src/entertainment/), compartido con video; aquí quedan los textos, las alertas
// y las escrituras.
// Fase 7.4a: la grilla marca/desmarca leídos con filas de historial, el límite se avisa al tocar
// "Agregar" y una obra nueva o reanudada entra al final del ciclo actual.
import {
    filterSeriesByTab, reorderActive, validateSeriesForm, isActiveLimitReached, canAddSeries, buildSeriesSave,
    planChapterTap, restartWatchedCount, decideTogglePause, categoryPauseDates, seriesWatchedTotal, activeLimit,
    // Fase 7.6a: punto de inicio (Capítulo 0), grilla con los anteriores al inicio atenuados y % desde el inicio.
    toggleEpisodeZero, formStartContext, episodeLabel, startAfterStructureChange,
    structureFromRows, startOf, chapterNumbers, chapterCellState, progressFromStart,
    // Fase 7.6b: «Reanudar» (Continuar / Volver a leer) y la colocación al final de la vuelta en curso.
    canResume, decideContinue, decideRewatch, resumePlacement,
    // Corrección O17 (7.6b): con leídos el total no baja del capítulo actual y el Capítulo 0 no cambia.
    seasonEditState, episodeZeroLocked,
    // Fase 7.7a1 (D2, D3): una sola lista de capítulos; etiquetas «Capítulo N»; estructura vieja por secciones.
    readingChapterPhrase, readingShortRange, isLegacyReadingStructure,
    // Fase 7.7a2: la K de hoy (readingBlock) y el interruptor «Leer completa» (canReadWhole, N2).
    readingBlock, canReadWhole, categoryBlockSize,
} from '../entertainment/seriesDetail';
import { watchedCount } from '../entertainment/queue';
import PuntoInicio from '../components/PuntoInicio';
import HojaVolverAVer from '../components/HojaVolverAVer';
// Fase 7.5: vínculo con Pendiente (alta "De Pendiente" o "Nuevo título"; borrado en los dos lados).
import { validateNewTitle, SUBTYPE_LABELS, linkedKinds, compatibleBacklogTypes } from '../entertainment/link';
import PendientePicker from '../components/PendientePicker';
import HojaConTeclado, { ScrollDeHoja } from '../components/HojaConTeclado';
// Fase 7.8a: «Buscar en internet» en «Nuevo título» (P2, P4, A8).
import BuscarEnInternet from '../components/BuscarEnInternet';
import { fuenteDe, tipoAniListDe, aplicarResultado, externoDeResultado, externalSigueValido, TEXTOS_BUSQUEDA } from '../entertainment/externalSearch';

export default function ReadingDetailScreen({ user, category, onBack, onNavigateRegistry }) {
    const { theme } = useTheme();
    const { confirm, informar, avisar } = useSheet();
    // Corrección 2 de la 7.6b (O18): el alto de la tarjeta de la grilla sale de la ventana y los
    // insets desde el primer dibujo (alturaHoja), no del tamaño que el Modal cree tener al abrirse.
    const { height: altoVentana } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const grilla = alturaHoja({ ventana: altoVentana, insets });
    // Fase 7.6b: la obra de la hoja «Volver a leer» (H19) y la guarda contra el doble toque de
    // «Reanudar» (ajuste 1: mientras el flujo está abierto, otro toque no hace nada).
    const [rewatchSeries, setRewatchSeries] = useState(null);
    const resumeBusy = useRef(false);
    const [seriesList, setSeriesList] = useState([]);
    const [modalVisible, setModalVisible] = useState(false);

    // Form State
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [status, setStatus] = useState('Nueva'); // 'Nueva' | 'Mirando'

    // { number, episodes (capítulos), zero } (7.6a: zero = «Capítulo 0»). Fase 7.7a1 (D2): una sola fila,
    // number 1; varias filas o la fila 0 solo llegan de obras viejas (se guardan tal cual).
    const [seasons, setSeasons] = useState([{ number: 1, episodes: '' }]);
    // Fase 7.7a2 (D9): «Leer completa (sin alternar)» de la obra del formulario.
    const [readWhole, setReadWhole] = useState(false);

    // Progress Grid Modal
    const [progressModalVisible, setProgressModalVisible] = useState(false);
    const [activeSeries, setActiveSeries] = useState(null);
    const [seasonVisibleCounts, setSeasonVisibleCounts] = useState({});

    // Punto de inicio elegido en «Empieza en» (7.6a, H2; antes «Progreso Actual»). Al crear también es
    // el puntero.
    const [currentSeason, setCurrentSeason] = useState(1);
    const [currentEpisode, setCurrentEpisode] = useState(1);

    const [backlogInfo, setBacklogInfo] = useState(null);

    // Edit State
    const [isEditing, setIsEditing] = useState(false);
    const [editingSeriesId, setEditingSeriesId] = useState(null);

    // Tab State
    const [currentStatusTab, setCurrentStatusTab] = useState('Viendo'); // 'Viendo' | 'En espera' | 'Terminado'
    const [originalList, setOriginalList] = useState([]);
    const [currentCategory, setCurrentCategory] = useState(category);

    // Fase 7.5: de dónde sale la serie nueva. null (edición) | { mode: 'pendiente', backlogId, title }
    // | { mode: 'nuevo' }; en "Nuevo título", el tipo (serie/anime o el subtipo de lectura) y el año.
    const [link, setLink] = useState(null);
    const [newType, setNewType] = useState(null);
    const [newStartYear, setNewStartYear] = useState('');
    // Fase 7.8a: resultado de «Buscar en internet» en «Nuevo título» (sus metadatos y su título).
    const [newExterno, setNewExterno] = useState(null);
    const [newExternoTitulo, setNewExternoTitulo] = useState('');
    const [pickerVisible, setPickerVisible] = useState(false);
    const [candidates, setCandidates] = useState([]);
    const [pickerCtx, setPickerCtx] = useState(null); // 7.5b2b: { kinds, catalog } del selector

    const refreshCategory = async () => {
        const result = await db.getEntertainmentCategories(user.id);
        if (result.success) {
            const updated = result.categories.find(c => c.id === category.id);
            if (updated) setCurrentCategory(updated);
        }
    };

    const fetchSeries = async () => {
        if (category?.id) {
            try {
                const result = await db.getSeriesByCategory(category.id);
                if (result.success) {
                    const list = result.series;
                    const enrichedList = await Promise.all(list.map(async (series) => {
                        const seasonsRes = await db.getSeasonsBySeries(series.id);
                        return {
                            ...series,
                            seasons: seasonsRes.success ? seasonsRes.seasons : []
                        };
                    }));
                    setOriginalList(enrichedList);
                }
            } catch (error) {
                console.error("Error fetching series:", error);
            }
        }
    };

    useEffect(() => {
        fetchSeries();
    }, [category]);
    // Recarga si la sync trae cambios del servidor (sin tocar formularios, filtros ni scroll).
    useSyncRefresh(() => Promise.all([refreshCategory(), fetchSeries()]));

    // Fase 7.5b2b (F5, F12): al abrir el selector, los subtipos de los títulos vinculados a TODAS las
    // obras vivas de la categoría (originalList, sin el filtro de la pestaña) y el catálogo de
    // etiquetas, con lecturas que ya existen. El selector se muestra cuando están listos.
    useEffect(() => {
        if (!pickerVisible) { setPickerCtx(null); return undefined; }
        let vigente = true;
        (async () => {
            const titulos = new Map();
            let catalogo = [];
            try {
                for (const tipo of compatibleBacklogTypes(category.type)) {
                    const r = await db.getBacklogItems(user.id, tipo, 'Total', 'created_at', 'DESC', null, 'Todos');
                    if (r.success) for (const b of r.data) titulos.set(b.id, b);
                }
                const t = await db.getBacklogTags(user.id);
                if (t.success) catalogo = t.data;
            } catch (e) {
                // sin preselección ni etiquetas: el selector se abre igual, en «Todos»
            }
            if (vigente) setPickerCtx({ kinds: linkedKinds(category.type, originalList, titulos), catalog: catalogo });
        })();
        return () => { vigente = false; };
    }, [pickerVisible]);

    useEffect(() => {
        setCurrentCategory(category);
    }, [category]);

    // Leídos = filas de historial de TODAS las obras de la categoría (watched_count, recién leído
    // por fetchSeries tras cada cambio).
    const calculateHeaderBacklog = (currentSeriesList = originalList, targetCategory = currentCategory) => {
        const calc = targetCategory ? calculateBacklog(targetCategory, seriesWatchedTotal(currentSeriesList)) : null;
        if (calc) {
            setBacklogInfo({
                items: calc.backlogItems,
                days: calc.diffDays,
                adelantoItems: calc.adelantoItems, 
                adelantoDays: calc.adelantoDays 
            });
        }
    };

    useEffect(() => {
        if (originalList.length > 0 || currentCategory) {
            calculateHeaderBacklog(originalList, currentCategory);
        }
    }, [originalList, currentCategory]);

    useEffect(() => {
        if (!activeSeries?.seasons) {
            setSeasonVisibleCounts({});
            return;
        }

        // Cuántas celdas se dibujan por sección (7.6a: con el capítulo 0, son N + 1).
        const initialCounts = {};
        activeSeries.seasons.forEach((season) => {
            const total = chapterNumbers(season).length;
            const isCurrentSeason = season.season_number === activeSeries.current_season;
            const currentPointer = isCurrentSeason ? (activeSeries.current_episode || 1) : 1;
            const baseVisible = isCurrentSeason ? Math.max(120, currentPointer + 20) : 120;
            initialCounts[season.season_number] = Math.min(total, baseVisible);
        });
        setSeasonVisibleCounts(initialCounts);
    }, [activeSeries]);

    // 7.6a: si el inicio elegido deja de existir al cambiar los capítulos (quitar el capítulo 0, menos
    // capítulos), vuelve al inicio por defecto (capítulo 1). Con leídos nunca cambia (H4).
    useEffect(() => {
        if (!modalVisible) return;
        const ctx = formStartContext(isEditing ? originalList.find((s) => s.id === editingSeriesId) : null);
        const nuevo = startAfterStructureChange(seasons, { season: currentSeason, episode: currentEpisode }, ctx.startLocked);
        if (nuevo) {
            setCurrentSeason(nuevo.season);
            setCurrentEpisode(nuevo.episode);
        }
    }, [modalVisible, seasons]);

    // Fase 7.7a1 (D2, P1): una obra es una sola lista de capítulos; ya no hay «+ / − Parte».
    const updateSeasonEpisodes = (index, value) => { const newS = [...seasons]; newS[index].episodes = value; setSeasons(newS); };

    const handleEdit = (series) => {
        clearLinkChoice(); // Fase 7.5: la edición nunca arrastra la elección de "Agregar"
        setIsEditing(true);
        setEditingSeriesId(series.id);
        setName(series.name);
        setDescription(series.description || '');
        setStatus(series.status);
        // 7.6a: el formulario muestra el inicio de la vuelta (initial_*), no el puntero.
        const inicio = startOf(series);
        setCurrentSeason(inicio.season);
        setCurrentEpisode(inicio.episode);

        if (series.seasons && series.seasons.length > 0) {
            setSeasons(series.seasons.map(s => ({
                number: s.season_number,
                episodes: String(s.episode_count),
                zero: !!s.has_episode_zero,
            })));
        } else {
            setSeasons([{ number: 1, episodes: '' }]);
        }
        setReadWhole(Number(series.read_whole) === 1); // 7.7a2 (D9)
        setModalVisible(true);
    };

    const moveUp = async (index) => {
        const newList = reorderActive(getFilteredSeries(), index, 'up', currentStatusTab);
        if (!newList) return;
        await Promise.all(newList.map((item, idx) => db.updateSeriesSortOrder(item.id, idx + 1)));
        fetchSeries();
    };

    const moveDown = async (index) => {
        const newList = reorderActive(getFilteredSeries(), index, 'down', currentStatusTab);
        if (!newList) return;
        await Promise.all(newList.map((item, idx) => db.updateSeriesSortOrder(item.id, idx + 1)));
        fetchSeries();
    };

    const getFilteredSeries = () => filterSeriesByTab(originalList, currentStatusTab);

    const handleDelete = (seriesId) => {
        // Vinculada solo si su título de Pendiente ya está en el celular (linked_title_alive).
        const linked = !!(originalList.find((s) => s.id === seriesId) || {}).linked_title_alive;
        confirm({
            titulo: 'Eliminar Obra',
            mensaje: linked ? 'Se borrarán la obra y su título en Pendiente. Se pierde el progreso.' : '¿Estás seguro?',
            acciones: [
                { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                { clave: 'eliminar', texto: 'Eliminar', variante: 'destructiva' },
            ],
        }).then(async (clave) => {
            if (clave !== 'eliminar') return;
            const result = await db.deleteSeries(seriesId);
            if (result.success) fetchSeries();
        });
    };

    const handleSave = async () => {
        // 7.6a (H2, H4): el inicio se valida contra la estructura; con leídos no se cambia, pero la
        // estructura no puede dejar fuera el inicio ni el puntero guardados.
        const ctx = formStartContext(isEditing ? originalList.find((s) => s.id === editingSeriesId) : null);
        // 7.7a1 (D2, P4): una sola lista de capítulos; la estructura vieja (secciones) tiene sus textos.
        const vieja = isLegacyReadingStructure(seasons);
        const formErrors = {
            nombre: () => 'El nombre es obligatorio',
            temporadaVista: () => (vieja ? 'No puedes cambiar capítulos que ya leíste.' : 'No puedes cambiar el capítulo 0: ya hay capítulos leídos.'),
            temporadaMinimo: (ref) => (vieja
                ? `La sección ${ref.season} no puede tener menos de ${ref.episode} capítulos (vas en el ${readingChapterPhrase(ref)}).`
                : `La obra no puede tener menos de ${ref.episode} capítulos (vas en el ${readingChapterPhrase(ref)}).`),
            temporadaVacia: () => 'La obra debe tener al menos 1 capítulo.',
            unidades: () => 'Capítulos inválidos',
            inicioInexistente: (ref) => `El punto de inicio (${episodeLabel(ref, true)}) no existe en la obra. Elige otro en «Empieza en».`,
            inicioBloqueado: (ref) => `La obra empieza en ${episodeLabel(ref, true)} y ya tiene leídos: no puedes quitar ese capítulo.`,
            punteroInexistente: (ref) => `El capítulo actual (${episodeLabel(ref, true)}) ya no existe en la obra.`,
        };
        const validation = validateSeriesForm({ name, seasons, status, currentSeason, currentEpisode, ...ctx });
        if (validation.error) { informar('Error', formErrors[validation.error](validation.ref)); return; }
        const { validSeasons } = validation;

        if (isActiveLimitReached({ originalList, status, isEditing, editingSeriesId, category: currentCategory || category })) {
            informar('Límite Alcanzado', `Máximo ${activeLimit(currentCategory || category)} obras activas.`);
            return;
        }

        // Fase 7.5: el vínculo con Pendiente (solo al crear). "Nuevo título" valida su tipo y año.
        let linkArg = null;
        if (!isEditing && link && link.mode === 'pendiente') linkArg = { backlogId: link.backlogId };
        if (!isEditing && link && link.mode === 'nuevo') {
            const linkErrors = {
                titulo: 'El nombre es obligatorio',
                tipo: 'Elige si es serie o anime.',
                subtipo: 'Elige el subtipo: libro, cómic o manga.',
                anio: 'El año de inicio debe tener 4 cifras.',
            };
            const nt = validateNewTitle({ categoryType: category.type, title: name, type: newType, subtype: newType, startYear: newStartYear, externo: newExterno });
            if (nt.error) { informar('Error', linkErrors[nt.error]); return; }
            // 7.8a (A8): ya hay un título vivo del mismo tipo con la misma fuente e id → «Ya está en Pendiente».
            if (nt.newTitle.externo) {
                const e = nt.newTitle.externo;
                const dup = await db.findBacklogByExternal(user.id, nt.newTitle.type, e.external_source, e.external_id, null);
                if (dup.success && dup.data.length > 0) {
                    const clave = await confirm({
                        titulo: TEXTOS_BUSQUEDA.duplicadoTitulo,
                        mensaje: TEXTOS_BUSQUEDA.duplicadoMensaje(dup.data[0].title),
                        acciones: [
                            { clave: 'guardar', texto: TEXTOS_BUSQUEDA.guardarIgual, variante: 'primaria' },
                            { clave: 'cancelar', texto: TEXTOS_BUSQUEDA.cancelar, variante: 'cancelar' },
                        ],
                    });
                    if (clave !== 'guardar') return;
                }
            }
            linkArg = { newTitle: nt.newTitle };
        }

        // 7.7a2: la K de hoy (colocación con bloque completo, D10), «completa» (D9) y la obra guardada
        // para N1 (sus leídos salen de originalList).
        const { seriesData, seasonsData } = buildSeriesSave({
            category, name, description, status, currentSeason, currentEpisode, validSeasons, isEditing, originalList,
            startLocked: ctx.startLocked,
            bloque: readingBlock(currentCategory || category, new Date()),
            readWhole,
            saved: isEditing ? originalList.find((s) => s.id === editingSeriesId) : null,
        });

        let result;
        if (isEditing) {
            result = await db.updateSeriesWithSeasons(editingSeriesId, seriesData, seasonsData);
        } else {
            result = await db.addSeriesWithSeasons(seriesData, seasonsData, linkArg);
        }

        if (result.success) {
            setModalVisible(false);
            fetchSeries();
            resetForm();
        } else {
            informar('Error', linkArg ? (result.error || 'No se pudo guardar') : 'No se pudo guardar');
        }
    };

    const resetForm = () => {
        setIsEditing(false);
        setEditingSeriesId(null);
        setName('');
        setDescription('');
        setStatus('Nueva');
        setSeasons([{ number: 1, episodes: '' }]);
        setCurrentSeason(1);
        setCurrentEpisode(1);
        setReadWhole(false); // 7.7a2
        clearLinkChoice();
    };

    // Fase 7.5: la elección de "Agregar" (De Pendiente / Nuevo título) vale solo para ese alta: se
    // limpia al guardar (resetForm), al editar y al cerrar o cancelar el formulario.
    const clearLinkChoice = () => {
        setLink(null);
        setNewType(null);
        setNewStartYear('');
        setNewExterno(null);
        setNewExternoTitulo('');
    };

    // 7.8a (P2, P12): elegir un resultado en «Nuevo título» llena el nombre (= el título) y el año de
    // inicio si está vacío.
    const handleElegirExterno = (resultado) => {
        const propuesta = aplicarResultado({ titulo: name, inicio: newStartYear, fin: null }, resultado, 'crear');
        setName(propuesta.titulo);
        setNewStartYear(propuesta.inicio);
        setNewExterno(externoDeResultado(resultado));
        setNewExternoTitulo(resultado.titulo);
    };

    // P4: cambiar el subtipo a uno de otra fuente (o a cómic) descarta el resultado elegido.
    const handleNewType = (clave) => {
        setNewType(clave);
        if (!externalSigueValido('reading', clave, newExterno)) {
            setNewExterno(null);
            setNewExternoTitulo('');
        }
    };
    const closeForm = () => {
        setModalVisible(false);
        clearLinkChoice();
    };

    // Qué muestra el formulario sobre el vínculo. Al editar nunca se usa `link`: solo cuenta si la
    // serie editada está vinculada y su título ya está en el celular.
    const formLinkView = () => {
        if (isEditing) {
            const s = originalList.find((x) => x.id === editingSeriesId);
            return s && s.linked_title_alive
                ? { chip: true, texto: 'El nombre se cambia también en Pendiente', tipos: false }
                : { chip: false, texto: null, tipos: false };
        }
        if (link && link.mode === 'pendiente') return { chip: true, texto: `De Pendiente: ${link.title}`, tipos: false };
        if (link && link.mode === 'nuevo') return { chip: false, texto: null, tipos: true };
        return { chip: false, texto: null, tipos: false };
    };

    const updateToChapter = async (seriesId, sNum, eNum) => {
        const series = activeSeries || originalList.find(x => x.id === seriesId);
        if (!series) return;
        const plan = planChapterTap(series, sNum, eNum);
        if (plan.kind === 'none') return;
        // 7.6a (H3, P3): un capítulo anterior al inicio no cuenta y no cambia nada. Con informar (una
        // hoja), no con un aviso: la grilla es un Modal nativo y taparía el aviso.
        if (plan.kind === 'antes') {
            informar('Antes del inicio', `Ese capítulo está antes del inicio (${episodeLabel(plan.start, true)}) y no cuenta.`);
            return;
        }
        // 7.7a1 (D5): más de MAX_CHAPTERS_PER_TAP de un solo toque → no se marca nada (nunca se trunca).
        if (plan.kind === 'demasiados') {
            informar('Demasiados capítulos', `Son más de ${plan.limite} capítulos de una vez. Marca menos, o cambia «Empieza en» al editar la obra.`);
            return;
        }
        const refresh = (pointer, status) => {
            fetchSeries();
            if (activeSeries && activeSeries.id === seriesId) {
                setActiveSeries(prev => ({ ...prev, current_season: pointer.season, current_episode: pointer.episode, status }));
            }
        };

        // Hacia atrás: desmarca desde el tocado (borrado lógico de las filas de historial).
        if (plan.kind === 'backward') {
            const clave = await confirm({
                titulo: 'Desmarcar',
                mensaje: `¿Desmarcar desde el ${readingChapterPhrase(plan.pointer)}?`,
                acciones: [
                    { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                    { clave: 'desmarcar', texto: 'Desmarcar', variante: 'destructiva' },
                ],
            });
            if (clave !== 'desmarcar') return;
            const result = await db.unmarkEpisodes(seriesId, category.type, plan.episodes, { ...plan.pointer, status: plan.status });
            if (result.success) refresh(plan.pointer, plan.status);
            return;
        }

        // 7.6b (P2): tocar hacia adelante una obra En espera / Terminado la reanuda como «Continuar»:
        // con el límite de activas lleno no marca nada (informar: la grilla es un Modal nativo) y, si
        // vuelve a Mirando, va al final de la vuelta en curso (colocación H8, en la misma escritura).
        if (plan.reopens) {
            const check = canAddSeries(originalList, category);
            if (!check.ok) { informar('Límite Alcanzado', `Máximo ${check.limit} obras activas.`); return; }
        }
        // Hacia adelante: marca leídos hasta el tocado (una fila de historial por capítulo).
        const mark = async (status) => {
            const progress = { ...plan.pointer, status };
            // 7.7a2 (D10, T6): con un bloque completo, con la K de hoy.
            if (plan.reopens && status === 'Mirando') progress.placement = resumePlacement(series, originalList, plan.episodes.length, readingBlock(currentCategory || category, new Date()));
            const result = await db.markEpisodesWatched(seriesId, category.type, plan.episodes, progress, Date.now());
            if (result.success) refresh(plan.pointer, status);
        };
        // Más de un capítulo: se confirma antes; con uno, directo.
        if (plan.episodes.length > 1) {
            // 7.7a1 (P2): rango corto («3 → 5»; en una obra con estructura vieja, «1·2 → 2·1»).
            const first = plan.episodes[0], last = plan.episodes[plan.episodes.length - 1];
            const clave = await confirm({
                titulo: 'Marcar leídos',
                mensaje: `¿Marcar ${plan.episodes.length} capítulos como leídos (${readingShortRange(first, last)})?`,
                acciones: [
                    { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                    { clave: 'marcar', texto: 'Marcar', variante: 'primaria' },
                ],
            });
            if (clave !== 'marcar') return;
        }

        if (plan.isFinal) {
            const destino = await confirm({
                titulo: '¡Obra Completada!',
                mensaje: 'Elige destino:',
                acciones: [
                    { clave: 'espera', texto: 'En espera', variante: 'secundaria' },
                    { clave: 'terminado', texto: 'Terminado', variante: 'primaria' },
                    { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                ],
            });
            if (destino === 'espera') await mark('En espera');
            else if (destino === 'terminado') await mark('Terminado');
        } else {
            await mark(plan.status);
        }
    };

    const handleRestart = async () => {
        if (!activeSeries) return;
        // cycle_offset se sigue escribiendo, pero ya no cuenta: los leídos salen del historial.
        const watchedInThisCycle = restartWatchedCount(activeSeries);

        // 7.6a (H10): vuelve al inicio de la vuelta actual (initial_*), no al capítulo 1.
        const clave = await confirm({
            titulo: 'Reiniciar',
            mensaje: `¿Volver al inicio (${episodeLabel(startOf(activeSeries), true)})? (${watchedCount(activeSeries)} capítulos)`,
            acciones: [
                { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                { clave: 'reiniciar', texto: 'Reiniciar', variante: 'primaria' },
            ],
        });
        if (clave !== 'reiniciar') return;
        const result = await db.restartSeries(activeSeries.id, watchedInThisCycle);
        if (result.success) {
            fetchSeries();
            setProgressModalVisible(false);
        }
    };

    // Fase 7.6b — «Reanudar» en las tarjetas de En espera y Terminado (H5, H9, H18). La guarda
    // (ajuste 1) vale para todo el flujo: la hoja de H5, la de H6, la de H19 y la escritura; otro toque
    // mientras tanto no hace nada. 'flujo' = H5/H6 o la escritura de «Continuar»; 'hoja' = H19
    // abierta; 'escribiendo' = la escritura de «Volver a leer».
    const handleResume = async (item) => {
        if (resumeBusy.current) return;
        resumeBusy.current = 'flujo';
        let sigueEnHoja = false;
        try {
            const check = canAddSeries(originalList, currentCategory || category);
            if (!check.ok) { informar('Límite Alcanzado', `Máximo ${check.limit} obras activas.`); return; }
            const modo = await confirm({
                titulo: 'Reanudar',
                mensaje: 'Continúa donde quedó o vuelve a leerla desde el inicio que elijas.',
                acciones: [
                    { clave: 'continuar', texto: 'Continuar', variante: 'primaria' },
                    { clave: 'volver', texto: 'Volver a leer', variante: 'secundaria' },
                    { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                ],
            });
            if (modo === 'continuar') await continueSeries(item);
            else if (modo === 'volver') {
                resumeBusy.current = 'hoja';
                sigueEnHoja = true;
                setRewatchSeries(item);
            }
        } finally {
            if (!sigueEnHoja) resumeBusy.current = false;
        }
    };

    // «Continuar» (H6, H8, H17, H18): sin capítulos nuevos ofrece editar la obra (no reanuda sola).
    const continueSeries = async (item) => {
        const decision = decideContinue(item);
        if (decision.kind === 'noNew') {
            const clave = await confirm({
                titulo: 'No hay capítulos nuevos',
                mensaje: 'Agrega capítulos y vuelve a tocar «Continuar».',
                acciones: [
                    { clave: 'editar', texto: 'Editar obra', variante: 'primaria' },
                    { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
                ],
            });
            if (clave === 'editar') handleEdit(item);
            return;
        }
        if (decision.kind !== 'continue') return;
        const { interleaveOffset } = resumePlacement(item, originalList, 0, readingBlock(currentCategory || category, new Date())); // 7.7a2 (D10)
        const result = await db.resumeSeries(item.id, { mode: 'continue', pointer: decision.pointer, interleaveOffset });
        if (result.success) {
            setCurrentStatusTab('Viendo');
            fetchSeries();
            avisar({ titulo: `Sigue en ${episodeLabel(decision.pointer, true)}`, mensaje: item.name });
        } else {
            informar('Error', 'No se pudo reanudar');
        }
    };

    // Hoja «Volver a leer» (H19): confirmar escribe Nueva con puntero = inicio = el elegido (H7, H8).
    const confirmRewatch = async (inicio) => {
        if (resumeBusy.current !== 'hoja' || !rewatchSeries) return;
        resumeBusy.current = 'escribiendo';
        const serie = rewatchSeries;
        const decision = decideRewatch(serie, inicio);
        let result = null;
        if (decision.kind === 'rewatch') {
            const { interleaveOffset } = resumePlacement(serie, originalList, 0, readingBlock(currentCategory || category, new Date())); // 7.7a2 (D10)
            result = await db.resumeSeries(serie.id, { mode: 'rewatch', pointer: decision.pointer, interleaveOffset });
        }
        setRewatchSeries(null);
        resumeBusy.current = false;
        if (decision.kind === 'error') { informar('Error', `El punto de inicio (${episodeLabel(decision.ref || { season: 1, episode: 1 }, true)}) no existe en la obra.`); return; }
        if (!result) return;
        if (result.success) {
            setCurrentStatusTab('Viendo');
            fetchSeries();
        } else {
            informar('Error', 'No se pudo reanudar');
        }
    };

    // Cancelar, el fondo o Atrás (después de plegar el panel): cierra sin cambiar nada.
    const closeRewatch = () => {
        if (resumeBusy.current === 'escribiendo') return;
        setRewatchSeries(null);
        resumeBusy.current = false;
    };

    // "+ Nueva Obra": con el límite alcanzado, el aviso sale antes de abrir el formulario (O1).
    const handleAddPress = async () => {
        const check = canAddSeries(originalList, currentCategory || category);
        if (!check.ok) { informar('Límite Alcanzado', `Máximo ${check.limit} obras activas.`); return; }
        // Fase 7.5: elegir un título de Pendiente o crear uno nuevo (que nace vinculado).
        const modo = await confirm({
            titulo: 'Agregar obra',
            mensaje: 'Elige un título que ya está en Pendiente o crea uno nuevo.',
            acciones: [
                { clave: 'pendiente', texto: 'De Pendiente', variante: 'primaria' },
                { clave: 'nuevo', texto: 'Nuevo título', variante: 'secundaria' },
                { clave: 'cancelar', texto: 'Cancelar', variante: 'cancelar' },
            ],
        });
        if (modo === 'pendiente') {
            const res = await db.getBacklogCandidates(user.id, category.type);
            const list = res.success ? res.data : [];
            if (list.length === 0) { informar('Sin títulos en Pendiente', 'No hay lecturas en estado Pendiente. Usa "Nuevo título".'); return; }
            setCandidates(list);
            setPickerVisible(true);
            return;
        }
        if (modo !== 'nuevo') return;
        resetForm();
        setLink({ mode: 'nuevo' });
        setModalVisible(true);
    };

    // Elegido en el selector: el formulario de siempre, con el nombre del título (editable; el
    // título de Pendiente se actualiza igual, D4).
    const handlePickCandidate = (item) => {
        setPickerVisible(false);
        resetForm();
        setLink({ mode: 'pendiente', backlogId: item.id, title: item.title });
        setName(item.title);
        setModalVisible(true);
    };

    const handleTogglePauseSeries = async (series) => {
        const decision = decideTogglePause(series, originalList, readingBlock(currentCategory || category, new Date())); // 7.7a2 (D10, T5)

        if (decision.action === 'resume') {
            const result = await db.updateSeriesProgress(
                series.id,
                series.current_season,
                series.current_episode,
                decision.status,
                null, // E3 opción B: conserva su sort_order
                undefined,
                undefined,
                decision.interleaveOffset
            );
            if (result.success) fetchSeries();
            return;
        }
        if (decision.action === 'none') return;

        const result = await db.updateSeriesProgress(series.id, series.current_season, series.current_episode, decision.status);
        if (result.success) fetchSeries();
    };

    const handleTogglePauseCategory = async () => {
        const { pauseDate, resumeDate } = categoryPauseDates(new Date());
        let result;
        if (currentCategory.is_paused) {
            result = await db.resumeCategory(currentCategory.id, resumeDate);
        } else {
            result = await db.pauseCategory(currentCategory.id, pauseDate);
        }

        if (result.success) {
            await refreshCategory();
        } else {
            informar('Error', 'No se pudo cambiar el estado de pausa de la categoría');
        }
    };

    const renderSeriesItem = ({ item, index }) => {
        let tone = theme.tones.azul;
        if (item.status === 'Nueva') tone = theme.tones.verde;
        if (item.status === 'En espera') tone = theme.tones.naranja;
        if (item.status === 'Terminado') tone = theme.tones.morado;
        if (item.status === 'Pausado') tone = theme.tones.pizarra;
        const badgeStyle = { backgroundColor: tone.bg };
        const isViendo = currentStatusTab === 'Viendo';

        return (
            <TouchableOpacity
                style={[styles.card, { backgroundColor: theme.surface, shadowColor: theme.shadow }]}
                activeOpacity={0.9}
                onPress={() => {
                    setActiveSeries(item);
                    setProgressModalVisible(true);
                }}
            >
                {/* Corrección 2 de la 7.6b (O19): la misma estructura que la tarjeta de video. Arriba,
                    el título y solo ✏️ 🗑️; debajo, el badge con ⏸ ↑ ↓ (Viendo) o «Reanudar». */}
                <View style={styles.cardHeader}>
                    <View style={[styles.cardHeaderLeft, { marginRight: 10 }]}>
                        {/* O15 (7.5b2b): dentro de la categoría el título se ve completo. */}
                        <Text style={[styles.seriesName, { color: theme.ink, fontSize: 16, lineHeight: 22 }]}>{item.name}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 15 }}>
                            <View style={[styles.badge, badgeStyle, { marginTop: 0 }]}>
                                <Text style={[styles.badgeText, { color: tone.fg }]} numberOfLines={1}>{item.status}</Text>
                            </View>
                            {/* 7.7a2 (N5): chip «Completa» al lado del estado. */}
                            {Number(item.read_whole) === 1 && (
                                <View style={[styles.badge, { backgroundColor: theme.tones.azul.bg, marginTop: 0 }]}>
                                    <Text style={[styles.badgeText, { color: theme.tones.azul.fg }]} numberOfLines={1}>Completa</Text>
                                </View>
                            )}
                            {/* 7.6b (H5): «Reanudar» solo en las tarjetas de En espera y Terminado. */}
                            {!isViendo && canResume(item) && (
                                <TouchableOpacity
                                    accessibilityRole="button"
                                    onPress={() => handleResume(item)}
                                    style={[styles.resumeBtn, { backgroundColor: theme.soft }]}
                                >
                                    <Text style={[styles.resumeBtnText, { color: theme.accent }]} numberOfLines={1}>Reanudar</Text>
                                </TouchableOpacity>
                            )}
                            {isViendo && (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 15, marginLeft: 5 }}>
                                    <TouchableOpacity onPress={() => handleTogglePauseSeries(item)} hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
                                        <Text style={{ fontSize: 18 }}>{item.status === 'Pausado' ? '▶️' : '⏸️'}</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={() => moveUp(index)} hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
                                        <Text style={{ fontSize: 18, color: theme.accent, fontFamily: FONT.bold }}>↑</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity onPress={() => moveDown(index)} hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}>
                                        <Text style={{ fontSize: 18, color: theme.accent, fontFamily: FONT.bold }}>↓</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                        </View>
                    </View>
                    <View style={styles.actionButtons}>
                        <TouchableOpacity onPress={() => handleEdit(item)} style={styles.iconButton}>
                            <Text style={{ fontSize: 18 }}>✏️</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => handleDelete(item.id)} style={styles.iconButton}>
                            <Text style={{ fontSize: 18 }}>🗑️</Text>
                        </TouchableOpacity>
                    </View>
                </View>
                <Text style={[styles.seriesDescription, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="tail">{item.description || 'Sin descripción'}</Text>
                <View style={styles.cardProgress}>
                    {/* 7.7a1 (D3): «Capítulo N» (en una obra con estructura vieja, «Sección s · Capítulo e»). */}
                    <Text style={[styles.progressText, { color: theme.ink, flexShrink: 1 }]} numberOfLines={1}>{episodeLabel({ season: Number(item.current_season) || 1, episode: item.current_episode ?? 1 }, true)}</Text>
                    {/* 7.6a (P5): el antiguo total mostraba siempre 0 (ninguna consulta trae total_episodes): ahora el % desde el inicio, como en video. */}
                    {progressFromStart(item) && (
                        <Text style={[styles.totalText, { color: theme.muted, flexShrink: 0, marginLeft: 8 }]} numberOfLines={1}>
                            {`${progressFromStart(item).percent}% (${progressFromStart(item).done}/${progressFromStart(item).total})`}
                        </Text>
                    )}
                </View>
            </TouchableOpacity>
        );
    };

    // Corrección O17 (H21–H23): bloqueos de la estructura de la obra guardada (null al crear o sin
    // leídos). Solo los usa el formulario de abajo; handleSave valida lo mismo por formStartContext.
    const bloqueos = formStartContext(isEditing ? originalList.find((x) => x.id === editingSeriesId) : null).locks;
    // Fase 7.7a1 (D2): una sola lista de capítulos (la fila 1 del formulario); con leídos, el total no
    // baja del capítulo actual («mín. N») y el Capítulo 0 no cambia. Una obra con estructura vieja
    // (varias filas o la fila 0) se muestra de solo lectura y se guarda tal cual (defensa de D2).
    const estructuraVieja = isLegacyReadingStructure(seasons);
    const edicionCapitulos = seasonEditState(bloqueos, 1);
    const ceroBloqueado = episodeZeroLocked(bloqueos, 1);

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
            <View style={[styles.header, { borderBottomColor: theme.line }]}>
                <View style={styles.headerTop}>
                    <TouchableOpacity onPress={onBack} style={styles.backButton}>
                        <Text style={[styles.backText, { color: theme.ink }]}>←</Text>
                    </TouchableOpacity>
                    <View style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
                        <Text style={[styles.headerTitle, { color: theme.ink }]} numberOfLines={2} ellipsizeMode="tail">{currentCategory.name}</Text>
                        <Text style={[styles.headerSubtitle, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="tail">
                            {backlogInfo 
                                ? (backlogInfo.items > 0 
                                    ? `Atraso: ${backlogInfo.days}d (${backlogInfo.items} Capítulos)`
                                    : (backlogInfo.adelantoItems > 0
                                        ? `Adelanto: ${backlogInfo.adelantoDays}d (${backlogInfo.adelantoItems} Capítulos)`
                                        : '¡Al día! 🎉'))
                                : 'Calculando...'}
                        </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0 }}>
                        <TouchableOpacity onPress={handleTogglePauseCategory} style={[styles.pauseCategoryBtn, { backgroundColor: currentCategory.is_paused ? theme.behindBg : theme.raised }]}>
                            <Text style={{ fontSize: 20 }}>{currentCategory.is_paused ? '▶️' : '⏸️'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity 
                            onPress={() => onNavigateRegistry(currentCategory)}
                            style={[styles.registryButton, { backgroundColor: theme.accent }]}
                        >
                            <Text style={[styles.registryButtonText, { color: theme.onAccent }]}>Registro</Text>
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.tabContainer}>
                    {['Viendo', 'En espera', 'Terminado'].map((t) => (
                        <TouchableOpacity
                            key={t}
                            onPress={() => setCurrentStatusTab(t)}
                            style={[styles.tab, currentStatusTab === t && { borderBottomColor: theme.accent, borderBottomWidth: 3 }]}
                        >
                            <Text style={[styles.tabTextHeader, { color: currentStatusTab === t ? theme.accent : theme.muted }]} numberOfLines={1}>{t}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>

            <FlatList
                data={getFilteredSeries()}
                renderItem={renderSeriesItem}
                keyExtractor={(item) => item.id.toString()}
                contentContainerStyle={styles.listContent}
                ListHeaderComponent={() => (
                    currentStatusTab === 'Viendo' && (
                        <TouchableOpacity style={[styles.addButton, { backgroundColor: theme.accent }]} onPress={handleAddPress}>
                            <Text style={[styles.addButtonText, { color: theme.onAccent }]}>+ Nueva Obra</Text>
                        </TouchableOpacity>
                    )
                )}
            />

            {/* Fase 7.5: selector "De Pendiente" */}
            <PendientePicker
                visible={pickerVisible && pickerCtx !== null}
                candidates={candidates}
                categoryType={category.type}
                linkedKinds={pickerCtx ? pickerCtx.kinds : []}
                catalog={pickerCtx ? pickerCtx.catalog : []}
                titulo="Elegir de Pendiente"
                onPick={handlePickCandidate}
                onClose={() => setPickerVisible(false)}
            />

            {/* 7.6b (H19): hoja «Volver a leer» con el panel «Empieza en» desplegado. */}
            <HojaVolverAVer
                key={rewatchSeries ? rewatchSeries.id : 'ninguna'}
                visible={!!rewatchSeries}
                serie={rewatchSeries}
                lectura
                onConfirmar={confirmRewatch}
                onCerrar={closeRewatch}
            />

            {/* Formulario de alta/edición (1.4.3: hoja con teclado; ningún campo queda tapado) */}
            <HojaConTeclado visible={modalVisible} onClose={closeForm} centrada>
                    <View style={[styles.modalContent, styles.formCard, { backgroundColor: theme.surface }]}>
                        <Text style={[styles.modalTitle, { color: theme.ink }]}>{isEditing ? 'Editar Obra' : 'Añadir Obra'}</Text>
                        <ScrollDeHoja>
                            {formLinkView().chip ? (
                                <View style={styles.linkRow}>
                                    <View style={[styles.linkChip, { backgroundColor: theme.soft }]}>
                                        <Text style={[styles.linkChipText, { color: theme.accent }]} numberOfLines={1}>Vinculado</Text>
                                    </View>
                                    <Text style={[styles.linkText, { color: theme.muted }]} numberOfLines={1} ellipsizeMode="tail">
                                        {formLinkView().texto}
                                    </Text>
                                </View>
                            ) : null}
                            <TextInput placeholder="Nombre" style={[styles.input, { color: theme.ink, backgroundColor: theme.raised, borderColor: theme.lineStrong }]} placeholderTextColor={theme.muted} value={name} onChangeText={setName} />
                            {formLinkView().tipos ? (
                                <View>
                                    <Text style={[styles.modalSubtitle, { color: theme.ink }]}>Subtipo en Pendiente</Text>
                                    <View style={styles.typeRow}>
                                        {Object.entries(SUBTYPE_LABELS).map(([clave, texto]) => {
                                            const activo = newType === clave;
                                            return (
                                                <TouchableOpacity
                                                    key={clave}
                                                    accessibilityRole="button"
                                                    onPress={() => handleNewType(clave)}
                                                    style={[styles.typeChip, { backgroundColor: activo ? theme.accent : theme.raised, borderColor: activo ? theme.accent : theme.lineStrong }]}
                                                >
                                                    <Text style={[styles.typeChipText, { color: activo ? theme.onAccent : theme.ink }]} numberOfLines={1}>{texto}</Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                    {/* Fase 7.8a: «Buscar en internet» con el subtipo ya elegido (libro o manga; P4) */}
                                    <BuscarEnInternet
                                        fuente={fuenteDe('reading', newType)}
                                        tipoAniList={tipoAniListDe('reading', newType)}
                                        consultaInicial={name}
                                        elegido={externalSigueValido('reading', newType, newExterno) ? { fuente: newExterno.external_source, titulo: newExternoTitulo } : null}
                                        onElegir={handleElegirExterno}
                                        onQuitar={() => { setNewExterno(null); setNewExternoTitulo(''); }}
                                    />
                                    <TextInput placeholder="Año de inicio (opcional)" keyboardType="numeric" maxLength={4} style={[styles.input, { color: theme.ink, backgroundColor: theme.raised, borderColor: theme.lineStrong }]} placeholderTextColor={theme.muted} value={newStartYear} onChangeText={setNewStartYear} />
                                </View>
                            ) : null}
                            <TextInput placeholder="Descripción" style={[styles.input, { color: theme.ink, backgroundColor: theme.raised, borderColor: theme.lineStrong }]} placeholderTextColor={theme.muted} value={description} onChangeText={setDescription} />
                            
                            <Text style={[styles.modalSubtitle, { color: theme.ink, marginTop: 10 }]}>Capítulos</Text>
                            {estructuraVieja ? (
                                /* 7.7a1 (defensa de D2): una obra vieja con varias secciones (o la 0) se muestra de
                                   solo lectura; al guardar se escriben las mismas filas, sin perder ninguna. */
                                <View>
                                    <Text style={[styles.legacyNote, { color: theme.muted }]}>Esta obra viene de una versión anterior, con varias secciones: aquí no se cambian sus capítulos.</Text>
                                    {seasons.map((s) => (
                                        <Text key={`s-${s.number}`} style={[styles.legacyRow, { color: theme.ink }]}>
                                            {`Sección ${s.number}: ${s.episodes} capítulos${s.zero ? ' · con capítulo 0' : ''}`}
                                        </Text>
                                    ))}
                                </View>
                            ) : (
                                /* 7.7a1 (D2): el total de capítulos y el Capítulo 0 (prólogo). Corrección O17: con
                                   leídos, el total no baja del capítulo actual («mín. N») y el Capítulo 0 no cambia. */
                                <View style={styles.seasonRow}>
                                    <TextInput
                                        placeholder="Total de capítulos"
                                        keyboardType="numeric"
                                        editable={edicionCapitulos.estado !== 'vista'}
                                        style={[styles.inputSeason, { color: theme.ink, backgroundColor: theme.raised, borderColor: theme.lineStrong }]}
                                        placeholderTextColor={theme.muted}
                                        value={seasons[0].episodes}
                                        onChangeText={(val) => updateSeasonEpisodes(0, val)}
                                    />
                                    <TouchableOpacity
                                        accessibilityRole="switch"
                                        accessibilityState={{ checked: !!seasons[0].zero, disabled: ceroBloqueado }}
                                        accessibilityLabel="Capítulo 0 (prólogo)"
                                        disabled={ceroBloqueado}
                                        onPress={() => setSeasons(toggleEpisodeZero(seasons, 1))}
                                        style={[styles.zeroChip, { backgroundColor: seasons[0].zero && !ceroBloqueado ? theme.accent : theme.raised, borderColor: seasons[0].zero && !ceroBloqueado ? theme.accent : theme.lineStrong }]}
                                    >
                                        <Text style={[styles.zeroChipText, { color: ceroBloqueado ? theme.muted : seasons[0].zero ? theme.onAccent : theme.ink }]} numberOfLines={1}>{seasons[0].zero && ceroBloqueado ? '✓ ' : ''}Capítulo 0</Text>
                                    </TouchableOpacity>
                                    {edicionCapitulos.estado === 'minimo' ? (
                                        <Text style={[styles.seasonMark, { color: theme.muted }]} numberOfLines={1}>mín. {Math.max(1, edicionCapitulos.minimo)}</Text>
                                    ) : null}
                                </View>
                            )}

                            {/* 7.7a2 (D9, N2): «Leer completa», solo si el total de capítulos (con el Capítulo 0)
                                supera la K guardada en la categoría; sin teclado. Oculto, lo guardado se conserva. */}
                            {canReadWhole(seasons, categoryBlockSize(currentCategory || category)) && (
                                <TouchableOpacity
                                    accessibilityRole="switch"
                                    accessibilityState={{ checked: readWhole }}
                                    accessibilityLabel="Leer completa (sin alternar)"
                                    onPress={() => setReadWhole(!readWhole)}
                                    style={[styles.wholeToggle, { backgroundColor: readWhole ? theme.accent : theme.raised, borderColor: readWhole ? theme.accent : theme.lineStrong }]}
                                >
                                    <Text style={[styles.wholeToggleText, { color: readWhole ? theme.onAccent : theme.ink }]}>
                                        {readWhole ? '✓ ' : ''}Leer completa (sin alternar)
                                    </Text>
                                </TouchableOpacity>
                            )}

                            {/* 7.6a (H2, H4): el punto de inicio, en un panel dentro de este formulario (sin teclado). */}
                            <Text style={[styles.modalSubtitle, { color: theme.ink, marginTop: 20 }]}>Punto de inicio</Text>
                            <PuntoInicio
                                temporadas={structureFromRows(seasons).seasons}
                                valor={{ season: Number(currentSeason), episode: Number(currentEpisode) }}
                                onCambiar={(ref) => { setCurrentSeason(ref.season); setCurrentEpisode(ref.episode); }}
                                bloqueado={formStartContext(isEditing ? originalList.find((x) => x.id === editingSeriesId) : null).startLocked}
                                etiqueta={(ref) => episodeLabel(ref, true)}
                                etiquetaTemporada={(n) => `Sección ${n}`}
                                conTemporadas={estructuraVieja}
                                textoBloqueado="Ya tiene leídos: el inicio no se puede cambiar."
                            />
                        </ScrollDeHoja>

                        <View style={styles.modalButtons}>
                            <TouchableOpacity style={[styles.modalButton, { backgroundColor: theme.raised }]} onPress={closeForm}>
                                <Text style={{ color: theme.ink }}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={[styles.modalButton, { backgroundColor: theme.accent }]} onPress={handleSave}>
                                <Text style={[styles.modalButtonText, { color: theme.onAccent }]}>Guardar</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
            </HojaConTeclado>

            {/* Progress Grid Modal. Corrección 2 de la 7.6b (O18): ventana a pantalla completa, tarjeta
                anclada arriba (insets.top + 24) con el alto de alturaHoja desde el primer dibujo, y
                Atrás la cierra (onRequestClose). */}
            <Modal visible={progressModalVisible} animationType="fade" transparent={true}
                statusBarTranslucent={true}
                navigationBarTranslucent={true}
                onRequestClose={() => setProgressModalVisible(false)}
            >
                <View style={[styles.modalOverlay, { backgroundColor: theme.overlay, paddingTop: grilla.tope }]}>
                    <View style={[styles.gridModalContent, { backgroundColor: theme.surface, height: grilla.maxAlto }]}>
                        {/* Corrección 2 de la 7.6b (O19): la misma cabecera que la grilla de video. */}
                        <View style={[styles.gridHeader, { alignItems: 'flex-start' }]}>
                            <View style={{ flex: 1, minWidth: 0, paddingRight: 10 }}>
                                {/* O15 (7.5b2b): título del detalle completo. */}
                                <Text style={[styles.modalTitle, { color: theme.ink, marginBottom: 0, fontSize: 18, lineHeight: 24 }]}>{activeSeries?.name}</Text>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 2, flexShrink: 0 }}>
                                {/* 7.6b (H10): «Reiniciar» solo para las obras en Viendo; en En espera y
                                    Terminado lo reemplaza «Reanudar» (en la tarjeta). */}
                                {!canResume(activeSeries) && (
                                    <TouchableOpacity onPress={handleRestart} style={[styles.restartBtn, { backgroundColor: theme.soft, marginRight: 15 }]}>
                                        <Text style={{ color: theme.accent, fontFamily: FONT.bold }}>Reiniciar</Text>
                                    </TouchableOpacity>
                                )}
                                <TouchableOpacity onPress={() => setProgressModalVisible(false)} style={{ padding: 5 }}>
                                    <Text style={{ fontSize: 20, color: theme.ink }}>✕</Text>
                                </TouchableOpacity>
                            </View>
                        </View>

                        <FlatList
                            style={{ flex: 1 }}
                            data={activeSeries?.seasons || []}
                            keyExtractor={(s) => s.id.toString()}
                            renderItem={({ item: season }) => (
                                <View style={styles.seasonGridContainer}>
                                    {/* 7.7a1 (D2): una sola lista de capítulos, sin título; solo una obra con
                                        estructura vieja muestra el de cada sección. */}
                                    {isLegacyReadingStructure(activeSeries?.seasons) && (
                                        <Text style={[styles.seasonGridTitle, { color: theme.ink }]}>Sección {season.season_number}</Text>
                                    )}
                                    <View style={styles.grid}>
                                        {/* 7.6a (H1, H3): capítulos desde el 0 si la obra lo tiene; los anteriores al inicio
                                            de la vuelta se ven atenuados (no cuentan). */}
                                        {chapterNumbers(season).slice(0, seasonVisibleCounts[season.season_number] || 0).map((epNum) => {
                                            const estado = chapterCellState(activeSeries, season.season_number, epNum);
                                            const isWatched = estado === 'visto';
                                            const isCurrent = estado === 'actual';
                                            const isBefore = estado === 'antes';

                                            return (
                                                <TouchableOpacity
                                                    key={epNum}
                                                    style={[
                                                        styles.gridItem,
                                                        { backgroundColor: theme.raised },
                                                        isWatched && { backgroundColor: theme.accent },
                                                        isCurrent && { borderWidth: 2, borderColor: theme.accent },
                                                        isBefore && styles.gridItemBefore,
                                                    ]}
                                                    onPress={() => updateToChapter(activeSeries.id, season.season_number, epNum)}
                                                >
                                                    <Text style={[styles.gridItemText, { color: isBefore ? theme.muted : theme.ink }, isWatched && { color: theme.onAccent }]}>{epNum}</Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                    {chapterNumbers(season).length > (seasonVisibleCounts[season.season_number] || 0) && (
                                        <TouchableOpacity
                                            onPress={() => setSeasonVisibleCounts(prev => ({ ...prev, [season.season_number]: Math.min(chapterNumbers(season).length, prev[season.season_number] + 100) }))}
                                            style={{ marginTop: 10, alignSelf: 'center' }}
                                        >
                                            <Text style={{ color: theme.accent }}>Cargar más...</Text>
                                        </TouchableOpacity>
                                    )}
                                </View>
                            )}
                        />
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: { padding: 15, borderBottomWidth: 1 },
    headerTop: { flexDirection: 'row', alignItems: 'center' },
    backButton: { padding: 5 },
    backText: { fontSize: 24, fontFamily: FONT.bold },
    headerTitle: { fontSize: 20, fontFamily: FONT.bold },
    headerSubtitle: { fontSize: 13 },
    registryButton: { paddingHorizontal: 15, paddingVertical: 8, borderRadius: RADIUS.sm, marginLeft: 10 },
    registryButtonText: { fontFamily: FONT.bold },
    pauseCategoryBtn: { padding: 8, borderRadius: RADIUS.sm },
    tabContainer: { flexDirection: 'row', marginTop: 15, gap: 20 },
    tab: { paddingVertical: 5 },
    tabTextHeader: { fontFamily: FONT.bold, fontSize: 15 },
    listContent: { padding: 15, paddingBottom: 100 },
    addButton: { padding: 15, borderRadius: RADIUS.sm, alignItems: 'center', marginBottom: 20, minHeight: 52, justifyContent: 'center' },
    addButtonText: { fontFamily: FONT.bold, fontSize: 16 },
    card: { padding: 15, borderRadius: RADIUS.base, marginBottom: 15, elevation: 3, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
    cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
    cardHeaderLeft: { flex: 1, minWidth: 0 },
    seriesName: { fontSize: 18, fontFamily: FONT.bold },
    badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 5, alignSelf: 'flex-start', marginTop: 5, flexShrink: 0 },
    badgeText: { fontSize: 10, fontFamily: FONT.bold },
    actionButtons: { flexDirection: 'row', gap: 10, flexShrink: 0 },
    iconButton: { padding: 5 },
    seriesDescription: { fontSize: 14, marginVertical: 10 },
    cardProgress: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    progressText: { fontFamily: FONT.bold },
    totalText: { fontSize: 12 },
    // Corrección 2 de la 7.6b (O18): la grilla va anclada arriba; el paddingTop (insets.top + 24) y el
    // alto de la tarjeta salen de alturaHoja en el render, nunca de un flex relativo.
    modalOverlay: { flex: 1, paddingHorizontal: 20 },
    modalContent: { borderRadius: RADIUS.base, padding: 20, elevation: 5 },
    formCard: { flexShrink: 1 }, // 1.4.3: dentro de HojaConTeclado, encoge con el teclado abierto
    modalTitle: { fontSize: 20, fontFamily: FONT.bold, marginBottom: 20 },
    // Fase 7.5: marca "Vinculado" y tipo del nuevo título.
    linkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
    linkChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADIUS.sm, flexShrink: 0 },
    linkChipText: { fontFamily: FONT.semibold, fontSize: 12 },
    linkText: { flex: 1, minWidth: 0, fontSize: 13 },
    typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, marginBottom: 10 },
    typeChip: { minHeight: 44, paddingHorizontal: 16, borderRadius: RADIUS.sm, borderWidth: 1, justifyContent: 'center', flexShrink: 0 },
    typeChipText: { fontFamily: FONT.semibold, fontSize: 14 },
    modalSubtitle: { fontSize: 14, fontFamily: FONT.bold, marginBottom: 10 },
    input: { borderWidth: 1, borderRadius: RADIUS.sm, padding: 12, marginBottom: 15 },
    seasonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
    inputSeason: { flex: 1, borderWidth: 1, borderRadius: 8, padding: 8 },
    // 7.7a1 (defensa de D2): la nota y las filas de solo lectura de una obra con estructura vieja.
    legacyNote: { fontFamily: FONT.regular, fontSize: 13, marginBottom: 8 },
    legacyRow: { fontFamily: FONT.medium, fontSize: 14, marginBottom: 6 },
    progressInputRow: { flexDirection: 'row', gap: 15 },
    // 7.6a: la chip «Capítulo 0» (7.7a1: ya no hay especiales ni partes).
    zeroChip: { minHeight: 40, borderWidth: 1, borderRadius: RADIUS.sm, paddingHorizontal: 10, justifyContent: 'center', flexShrink: 0 },
    zeroChipText: { fontFamily: FONT.semibold, fontSize: 13 },
    // 7.7a2 (D9): el interruptor «Leer completa (sin alternar)», ≥ 52 de alto como los botones de los formularios.
    wholeToggle: { minHeight: 52, borderWidth: 1, borderRadius: RADIUS.sm, paddingHorizontal: 14, justifyContent: 'center', marginTop: 12 },
    wholeToggleText: { fontFamily: FONT.semibold, fontSize: 15 },
    // Corrección O17: «mín. N» al final de la fila de capítulos.
    seasonMark: { fontFamily: FONT.medium, fontSize: 12, flexShrink: 0 },
    gridItemBefore: { opacity: 0.45 },
    modalButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 20 },
    modalButton: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: RADIUS.sm },
    modalButtonText: { fontFamily: FONT.bold },
    gridModalContent: { borderRadius: RADIUS.base, padding: 20 },
    // P5 (7.5b2b): con el título completo, "Reiniciar" y "✕" quedan arriba. Corrección 2 de la 7.6b
    // (O19): el mismo estilo que video (la cabecera de la grilla fija alignItems: 'flex-start' en línea).
    gridHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
    restartBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.sm },
    // 7.6b: botón de texto «Reanudar» de las tarjetas de En espera y Terminado (O19: en la fila del
    // badge, como en video).
    resumeBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: RADIUS.sm, justifyContent: 'center', flexShrink: 0 },
    resumeBtnText: { fontFamily: FONT.bold, fontSize: 14 },
    seasonGridContainer: { marginBottom: 25 },
    seasonGridTitle: { fontSize: 16, fontFamily: FONT.bold, marginBottom: 15 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    gridItem: { width: 45, height: 45, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    gridItemText: { fontFamily: FONT.bold }
});
