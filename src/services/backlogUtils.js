export const getLocalDateString = (date = new Date()) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

export const isDatePaused = (date, pauses) => {
    if (!pauses || pauses.length === 0) return false;
    const dStr = getLocalDateString(date);
    return pauses.some(p => {
        const start = p.pause_start;
        const end = p.pause_end || '9999-12-31';
        return dStr >= start && dStr <= end;
    });
};


export const getQuotasForDate = (date, category) => {
    const dStr = getLocalDateString(date);
    const { start_date: startStr, days_of_week: daysOfWeek, frequency, quotas_history: history } = category;
    
    // 0. If before start, no quota
    if (startStr && dStr < startStr) return { Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0, Sunday: 0 };

    // 1. Check History first
    if (history && history.length > 0) {
        const record = history.find(h => {
            const hStart = h.start_date;
            const hEnd = h.end_date || '9999-12-31';
            return dStr >= hStart && dStr <= hEnd;
        });
        if (record) {
            try {
                return typeof record.quotas === 'string' ? JSON.parse(record.quotas) : record.quotas;
            } catch (e) {
                return record.quotas;
            }
        }
    }

    // 2. Fallback to current daysOfWeek
    let q = { Monday: 0, Tuesday: 0, Wednesday: 0, Thursday: 0, Friday: 0, Saturday: 0, Sunday: 0 };
    try {
        const parsed = typeof daysOfWeek === 'string' ? JSON.parse(daysOfWeek) : daysOfWeek;
        if (Array.isArray(parsed)) {
            // Legacy array format
            parsed.forEach(day => { if (q.hasOwnProperty(day)) q[day] = frequency || 0; });
        } else if (parsed && typeof parsed === 'object') {
            q = { ...q, ...parsed };
        }
    } catch (e) {}
    return q;
};

// Fase 7.4b: frecuencia de lectura vigente en una fecha = la del período del historial que la
// cubre o, si ese período no la tiene (NULL, datos de antes de la 7.4b), la de la categoría.
export const getFrequencyForDate = (date, category) => {
    const dStr = getLocalDateString(date);
    const history = category.quotas_history || [];
    const record = history.find(h => dStr >= h.start_date && dStr <= (h.end_date || '9999-12-31'));
    if (record && record.frequency !== null && record.frequency !== undefined) return Number(record.frequency);
    return category.frequency;
};

// Fase 7.7a2 (D7, D8): K («capítulos seguidos de cada obra») vigente en una fecha, solo en lectura =
// la del período del historial que la cubre o, si ese período no la tiene (NULL), la de la
// categoría; sin ninguna, 1. Entero de 1 a 99 (un valor fuera de rango cuenta como ausente). En video,
// siempre 1. Fase 7.7b1 (P8): en películas también 1 (no tienen K).
const validBlockSize = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
};
export const getBlockSizeForDate = (date, category) => {
    if (!category || category.type === 'video' || category.type === 'movie') return 1;
    const dStr = getLocalDateString(date);
    const history = category.quotas_history || [];
    const record = history.find(h => dStr >= h.start_date && dStr <= (h.end_date || '9999-12-31'));
    const own = record ? validBlockSize(record.block_size) : null;
    if (own !== null) return own;
    const cat = validBlockSize(category.block_size);
    return cat !== null ? cat : 1;
};

// Fase 7.7b2 (D1, D2, P11): período del ritmo vigente en una fecha, 'day' o 'week'. Solo Películas
// tiene modo semanal: el período del historial que cubre la fecha decide (`rhythm_period` 'week';
// NULL o cualquier otro valor = 'day', SIEMPRE, no «el de la categoría»); si ningún período la cubre,
// el de la categoría (como getFrequencyForDate). En video y lectura, siempre 'day'.
export const getRhythmPeriodForDate = (date, category) => {
    if (!category || category.type !== 'movie') return 'day';
    const dStr = getLocalDateString(date);
    const history = category.quotas_history || [];
    const record = history.find(h => dStr >= h.start_date && dStr <= (h.end_date || '9999-12-31'));
    const value = record ? record.rhythm_period : category.rhythm_period;
    return value === 'week' ? 'week' : 'day';
};

// Fase 7.7b2 (D4): el último domingo cerrado antes de `hoy` (Date local, sin hora): un lunes da el
// domingo de ayer; un domingo, el de hace 7 días (la semana en curso termina hoy, pero se cierra
// cuando termina el domingo).
export const lastClosedSunday = (hoy) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const isoDow = d.getDay() === 0 ? 7 : d.getDay(); // lunes = 1 … domingo = 7
    d.setDate(d.getDate() - isoDow);
    return d;
};

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
const lcm = (a, b) => (a / gcd(a, b)) * b;

// Día activo de lectura: el día tiene marca en los días de la categoría (objeto con cuota > 0 o
// arreglo viejo con el nombre del día).
const isReadingDayActive = (activeQuotas, dayName) =>
    (Array.isArray(activeQuotas) ? activeQuotas.includes(dayName) : !!(activeQuotas && activeQuotas[dayName] > 0));

// Fase 7.7a1 (corrección C-f): lo que avanza un día activo de lectura según la frecuencia de SU
// período, como fracción exacta { num, den }: n > 0 → n; n < 0 → 1/|n|; 0 → nada.
// Fase 7.7b2 (P2): un día de un período SEMANAL de Películas avanza N/7 (sin días activos).
const readingDayAmount = (date, category) => {
    const f = Number(getFrequencyForDate(date, category)) || 0;
    if (getRhythmPeriodForDate(date, category) === 'week') return f > 0 ? { num: f, den: 7 } : { num: 0, den: 1 };
    if (f > 0) return { num: f, den: 1 };
    if (f < 0) return { num: 1, den: -f };
    return { num: 0, den: 1 };
};
// Resta una fracción a un saldo fraccionario (denominador común exacto).
const subtractFraction = (saldo, cantidad) => {
    const den = lcm(saldo.den, cantidad.den);
    return { num: saldo.num * (den / saldo.den) - cantidad.num * (den / cantidad.den), den };
};

// Fase 7.7b2 (P8): `hoy` opcional (las pantallas no lo pasan; las pruebas fijan la fecha). En
// Películas con períodos semanales (D3, D4, D7): cada día no pausado de un período semanal aporta N/7
// si ya terminó su semana (día ≤ último domingo cerrado) y nada si es de la semana en curso; los
// días de períodos diarios cuentan hasta hoy, como siempre. Fracciones exactas (séptimos) y solo se
// redondea hacia abajo el total. Con el período de HOY semanal no hay días de atraso / adelanto (D5)
// y el resultado suma `semanal: true` y `nSemana`; en todo lo demás el objeto es el de siempre.
export const calculateBacklog = (category, totalWatched = 0, hoy = new Date()) => {
    const { start_date: startStr, frequency: catFreq, days_of_week: daysOfWeek, type, pauses = [], quotas_history: history = [] } = category;

    if (!startStr) return null;

    const now = new Date(hoy.getTime());
    now.setHours(0, 0, 0, 0);
    const closedSundayStr = getLocalDateString(lastClosedSunday(now));
    // Suma de N de los días semanales que ya cuentan (cada uno aporta N/7).
    let weekSevenths = 0;

    const [y, m, d] = startStr.split('-').map(Number);
    const startDate = new Date(y, m - 1, d);

    let targetItems = 0;
    let validDaysPassed = 0;
    // Lectura (7.4b): cada día activo aporta la frecuencia de SU período: n > 0 suma n; n < 0 suma
    // 1/|n|. Las fracciones se acumulan exactas (días por cada N) y se redondea hacia abajo solo el
    // total, así partir un período sin cambiar N no cambia la meta.
    let readingIntItems = 0;
    const readingDaysByN = new Map();
    let current = new Date(startDate);
    const dayMap = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    // Loop to calculate target total and valid days passed
    while (current <= now) {
        if (!isDatePaused(current, pauses)) {
            const dayName = dayMap[current.getDay()];
            const activeQuotas = getQuotasForDate(current, category);
            
            if (type === 'video') {
                targetItems += activeQuotas[dayName] || 0;
            } else if (getRhythmPeriodForDate(current, category) === 'week') {
                // 7.7b2: semana cerrada → N/7; semana en curso → nada todavía (D4).
                if (getLocalDateString(current) <= closedSundayStr) {
                    const f = Number(getFrequencyForDate(current, category)) || 0;
                    if (f > 0) weekSevenths += f;
                }
            } else {
                // Reading logic: count as valid day if day has any quota/selection
                let isActive = false;
                if (Array.isArray(activeQuotas)) {
                    isActive = activeQuotas.includes(dayName);
                } else if (activeQuotas && activeQuotas[dayName] > 0) {
                    isActive = true;
                }
                if (isActive) {
                    validDaysPassed++;
                    const f = Number(getFrequencyForDate(current, category)) || 0;
                    if (f > 0) readingIntItems += f;
                    else if (f < 0) readingDaysByN.set(-f, (readingDaysByN.get(-f) || 0) + 1);
                }
            }
        }
        current.setDate(current.getDate() + 1);
    }

    // Meta exacta de lectura como fracción readingNum / readingDen (para los días de atraso/adelanto).
    // Fase 7.7b1 (D11): la rama de lectura vale para todo lo que no es video (lectura y películas,
    // que guardan su ritmo igual: frecuencia por período y días activos).
    let readingNum = 0;
    let readingDen = 1;
    if (type !== 'video') {
        // Sin ninguna frecuencia (ni en la categoría ni en los períodos), como antes: sin cálculo.
        if (!catFreq && !(history || []).some(h => h.frequency)) return null;
        readingDen = [...readingDaysByN.keys()].reduce((acc, n) => lcm(acc, n), weekSevenths > 0 ? 7 : 1);
        readingNum = readingIntItems * readingDen;
        for (const [n, days] of readingDaysByN) readingNum += days * (readingDen / n);
        if (weekSevenths > 0) readingNum += weekSevenths * (readingDen / 7);
        targetItems = Math.floor(readingNum / readingDen);
    }

    let backlogItems = targetItems - totalWatched;
    if (backlogItems < 0) backlogItems = 0;

    let adelantoItems = 0;
    if (targetItems - totalWatched < 0) {
        adelantoItems = totalWatched - targetItems;
    }

    // Days calculation
    let daysAtraso = 0;
    let adelantoDays = 0;

    // Use working pauses for projections (indefinite pause ends today for calculation purposes)
    const todayStr = getLocalDateString(now);
    const workingPauses = pauses.map(p => {
        if (!p.pause_end) return { ...p, pause_end: todayStr };
        return p;
    });

    // Lectura (7.4b): la rama ("n por día" frente a "1 cada N") la decide el período de HOY para el
    // atraso y el de MAÑANA para el adelanto (que se cuenta desde mañana). Con un solo período es
    // la frecuencia de siempre.
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const freqHoy = type !== 'video' ? Number(getFrequencyForDate(now, category)) || 0 : 0;
    const freqManana = type !== 'video' ? Number(getFrequencyForDate(tomorrow, category)) || 0 : 0;
    // 7.7b2 (D5): con el período de HOY semanal (Películas) no hay días de atraso ni de adelanto.
    const semanalHoy = getRhythmPeriodForDate(now, category) === 'week';
    const walkAtraso = !semanalHoy && (type === 'video' || freqHoy > 0);
    const walkAdelanto = !semanalHoy && (type === 'video' || freqManana > 0);
    // 7.7b2 (P2): en los paseos, un día de un período semanal cuenta (N/7) sin mirar días activos.
    const dayCounts = (date, activeQuotas, dayName) =>
        getRhythmPeriodForDate(date, category) === 'week' || isReadingDayActive(activeQuotas, dayName);

    if (walkAtraso || walkAdelanto) {
        // Video or Reading with daily quota: Count based on work days.
        // Fase 7.7a1 (corrección C-f): en lectura cada día activo y no pausado resta lo de SU período
        // (n si n > 0, 1/|n| si n < 0, en fracciones exactas); antes restaba 1 (la marca del día) y
        // con "3 por día" 6 atrasados daban 6 días en vez de 2. Video no cambia.
        if (walkAtraso && backlogItems > 0) {
            let tempBacklog = backlogItems;
            let saldo = { num: backlogItems, den: 1 };
            let checkDate = new Date(now);
            const safetyMax = 3650;
            let safety = 0;

            while ((type === 'video' ? tempBacklog > 0 : saldo.num > 0) && safety < safetyMax) {
                if (!isDatePaused(checkDate, workingPauses)) {
                    const activeQuotas = getQuotasForDate(checkDate, category);
                    const dayName = dayMap[checkDate.getDay()];
                    if (type === 'video') {
                        const quotaForDay = activeQuotas[dayName] || 0;
                        if (quotaForDay > 0) {
                            tempBacklog -= quotaForDay;
                            daysAtraso++;
                        }
                    } else if (dayCounts(checkDate, activeQuotas, dayName)) {
                        const cantidad = readingDayAmount(checkDate, category);
                        if (cantidad.num > 0) {
                            saldo = subtractFraction(saldo, cantidad);
                            daysAtraso++;
                        }
                    }
                }
                checkDate.setDate(checkDate.getDate() - 1);
                safety++;
                if (getLocalDateString(checkDate) < startStr) break;
            }
        }

        if (walkAdelanto && adelantoItems > 0) {
            let tempAdelanto = adelantoItems;
            let saldo = { num: adelantoItems, den: 1 };
            let checkDate = new Date(now);
            checkDate.setDate(checkDate.getDate() + 1);
            const safetyMax = 3650;
            let safety = 0;

            while ((type === 'video' ? tempAdelanto > 0 : saldo.num > 0) && safety < safetyMax) {
                if (!isDatePaused(checkDate, workingPauses)) {
                    const activeQuotas = getQuotasForDate(checkDate, category);
                    const dayName = dayMap[checkDate.getDay()];
                    if (type === 'video') {
                        const quotaForDay = activeQuotas[dayName] || 0;
                        if (quotaForDay > 0) {
                            tempAdelanto -= quotaForDay;
                            adelantoDays++;
                        }
                    } else if (dayCounts(checkDate, activeQuotas, dayName)) {
                        const cantidad = readingDayAmount(checkDate, category);
                        if (cantidad.num > 0) {
                            saldo = subtractFraction(saldo, cantidad);
                            adelantoDays++;
                        }
                    }
                }
                checkDate.setDate(checkDate.getDate() + 1);
                safety++;
            }
        }
    }
    // Reading with 1 item every N days (freq < 0): atraso/adelanto relative to completion of N-day
    // cycles. 7.4b: expressed in units of the N of the period (today for atraso, tomorrow for
    // adelanto) over the EXACT target fraction; with a single period N it is the same formula as
    // before: (validDays/N − watched) × N = validDays − watched × N.
    if (type !== 'video' && !semanalHoy && !walkAtraso && freqHoy < 0 && backlogItems > 0) {
        const N = Math.abs(freqHoy);
        daysAtraso = Math.ceil(((readingNum - totalWatched * readingDen) * N) / readingDen);
        if (daysAtraso < 0) daysAtraso = 0;
    }
    if (type !== 'video' && !semanalHoy && !walkAdelanto && freqManana < 0 && adelantoItems > 0) {
        // Example: totalWatched=2, N=3. Total capacity = 6 days. If validDaysPassed=4, then 2 days ahead.
        const N = Math.abs(freqManana);
        adelantoDays = Math.ceil(((totalWatched * readingDen - readingNum) * N) / readingDen);
        if (adelantoDays < 0) adelantoDays = 0;
    }

    // Fase 7.7a1: en lectura la unidad es siempre el capítulo (ya no hay tomos). 7.7b1 (P11): en
    // películas, «Películas».
    const unitLabel = type === 'video' ? 'Caps' : type === 'movie' ? 'Películas' : 'Capítulos';

    const result = {
        diffDays: Math.ceil(daysAtraso),
        backlogItems: Math.floor(backlogItems),
        adelantoDays: Math.ceil(adelantoDays),
        adelantoItems: Math.floor(adelantoItems),
        unit: unitLabel,
        targetItems,
        validDaysPassed
    };
    // 7.7b2 (P8): solo con el período de hoy semanal (Películas); en todo lo demás, el objeto de siempre.
    if (semanalHoy) {
        result.semanal = true;
        result.nSemana = freqHoy;
    }
    return result;
};

// Capítulos que hay antes de (seasonNum, episodeNum) en el orden de la serie. Fase 7.6a: cuenta la
// temporada 0 (fila con season_number 0) y el capítulo 0 de las temporadas con `has_episode_zero`
// (cada una aporta episode_count + 1). Sin T0 ni C0 da exactamente lo mismo que antes (incluido el
// −1 de un capítulo 0 sin la marca).
export const getAbsoluteEpisodeCount = (series, seasonNum, episodeNum) => {
    let count = 0;
    if (!series.seasons || !Array.isArray(series.seasons)) return episodeNum - 1;
    for (const sea of series.seasons) {
        if (sea.season_number < seasonNum) count += (sea.episode_count || 0) + (sea.has_episode_zero && sea.episode_count > 0 ? 1 : 0);
    }
    const current = series.seasons.find(se => se.season_number === seasonNum);
    const first = current && current.has_episode_zero ? 0 : 1;
    return count + (episodeNum - first);
};

export const getWatchedCountSinceStart = (series) => {
    const currentAbs = getAbsoluteEpisodeCount(series, series.current_season, series.current_episode);
    const initS = series.initial_season || 1;
    const initE = series.initial_episode || 1;
    const initialAbs = getAbsoluteEpisodeCount(series, initS, initE);

    let diff = currentAbs - initialAbs;
    if (series.status === 'Terminado' || series.status === 'En espera') diff += 1;

    return (diff > 0 ? diff : 0) + (series.cycle_offset || 0);
};

export const calculateBacklogV2 = (category, seriesList = []) => {
    // Match main screen's global logic: Target - Sum(all series progress in this category)
    let totalWatched = 0;
    seriesList.forEach(s => {
        totalWatched += getWatchedCountSinceStart(s);
    });

    const calc = calculateBacklog(category, totalWatched);
    if (!calc) return null;

    return {
        items: calc.backlogItems,
        days: calc.diffDays,
        adelantoItems: calc.adelantoItems,
        adelantoDays: calc.adelantoDays,
        targetItems: calc.targetItems
    };
};
