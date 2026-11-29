import React, { useRef } from 'react';
import { Animated, PanResponder, View, StyleSheet } from 'react-native';
import { Text } from './AppText';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
import { deberiaCapturar, decidirSuelta, desplazamiento } from './filaDeslizableReglas';

// Fila deslizable del Registro (Fase 7.6c, H11–H15 y H28): deslizar hacia la derecha marca el
// capítulo; detrás aparece un fondo verde con ✓ (theme.tones.verde: el par ok del tema no es verde).
// Es la ÚNICA excepción a la prohibición de
// PanResponder (H15; scripts/probar-fase7-5b2a S3 y probar-fase7-6c lo comprueban): PanResponder +
// Animated de React Native, sin dependencias nuevas y sin vibración (H27).
//
//   <FilaDeslizable onCompletar={async () => marcó} onInicio={…} onFin={…} margenAbajo={10}>
//     {la fila de siempre}
//   </FilaDeslizable>
//
// - Toma el gesto solo hacia la derecha y en horizontal (deberiaCapturar); una vez tomado no lo
//   suelta (la lista no se mueve en vertical). onInicio / onFin avisan a la pantalla para que
//   desactive el scroll de la lista mientras tanto.
// - Al soltar (decidirSuelta): si cuenta, la fila sale hacia la derecha y llama a onCompletar; si
//   onCompletar devuelve falso (orden incorrecto, «Cancelar», otra marca en curso, error), vuelve a su
//   lugar. Si marcó, la recarga de la pantalla la quita de Pendientes.
// - Las funciones se leen de una ref actualizada en cada render (el PanResponder se crea una vez), así
//   que una recarga de la sync a medio deslizar no deja una función vieja.
// - margenAbajo: el margen inferior de la tarjeta, para que el fondo no lo pinte.

export default function FilaDeslizable({ children, onCompletar, onInicio, onFin, margenAbajo = 0 }) {
    const { theme } = useTheme();
    const x = useRef(new Animated.Value(0)).current;
    const ancho = useRef(0);
    const ocupada = useRef(false);
    const props = useRef({ onCompletar, onInicio, onFin });
    props.current = { onCompletar, onInicio, onFin };

    const volver = () => Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    const fin = () => { if (props.current.onFin) props.current.onFin(); };
    const soltar = async (g) => {
        fin();
        if (decidirSuelta({ dx: g.dx, vx: g.vx, ancho: ancho.current }) !== 'marcar') { volver(); return; }
        ocupada.current = true;
        Animated.timing(x, { toValue: ancho.current || 600, duration: 160, useNativeDriver: true }).start();
        let marco = false;
        try { marco = !!(await props.current.onCompletar()); } catch (e) { marco = false; }
        ocupada.current = false;
        if (!marco) volver();
    };

    const responder = useRef(PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) => !ocupada.current && deberiaCapturar(g),
        onMoveShouldSetPanResponderCapture: (_, g) => !ocupada.current && deberiaCapturar(g),
        onPanResponderGrant: () => { if (props.current.onInicio) props.current.onInicio(); },
        onPanResponderMove: (_, g) => x.setValue(desplazamiento(g.dx)),
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderRelease: (_, g) => { soltar(g); },
        onPanResponderTerminate: () => { fin(); volver(); },
    })).current;

    const opacidadFondo = x.interpolate({ inputRange: [0, 24], outputRange: [0, 1], extrapolate: 'clamp' });

    return (
        <View onLayout={(e) => { ancho.current = e.nativeEvent.layout.width; }}>
            <Animated.View
                pointerEvents="none"
                style={[styles.fondo, { bottom: margenAbajo, backgroundColor: theme.tones.verde.bg, opacity: opacidadFondo }]}
            >
                <Text style={[styles.check, { color: theme.tones.verde.fg }]}>✓</Text>
            </Animated.View>
            <Animated.View style={{ transform: [{ translateX: x }] }} {...responder.panHandlers}>
                {children}
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    fondo: { position: 'absolute', top: 0, left: 0, right: 0, borderRadius: RADIUS.base, justifyContent: 'center', paddingLeft: 24 },
    check: { fontSize: 24, fontFamily: FONT.bold },
});
