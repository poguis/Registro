import React, { useState, useRef } from 'react';
import { View, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Text } from '../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme, FONT, RADIUS } from '../contexts/ThemeContext';
import { useSheet } from '../hooks/useSheet';
import { backupAndShare, backupButtonText } from '../services/backup';
import { showBackupResult } from './backupResult';

// Se muestra si la base de datos no se pudo abrir o migrar. No deja entrar a la app
// (nunca se trabaja con un esquema a medias), pero sí permite sacar un respaldo:
// backup.js usa su propia conexión y no depende de las migraciones. Aquí no hay limpieza de
// respaldos/ (no hay conexión de la app para registrarla en sync_meta).
export default function DatabaseErrorScreen({ errorMessage, onRetry }) {
    const { theme } = useTheme();
    const { confirm, informar } = useSheet();
    // 7.5c (G6, B3): guarda con ref y fase del respaldo ('generando' → 'compartiendo' → null).
    const backupRunning = useRef(false);
    const [backupPhase, setBackupPhase] = useState(null);
    const isBackingUp = backupPhase !== null;

    const handleBackup = async () => {
        if (backupRunning.current) return;
        backupRunning.current = true;
        setBackupPhase('generando');
        try {
            const summary = await backupAndShare({ onPhase: setBackupPhase });
            showBackupResult(confirm, summary, 'Guárdalos fuera del teléfono antes de reintentar.');
        } catch (error) {
            console.error('Error creating backup from error screen:', error);
            informar('Error', `No se pudo generar el respaldo.\n\n${error.message}`);
        } finally {
            backupRunning.current = false;
            setBackupPhase(null);
        }
    };

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
            <ScrollView contentContainerStyle={styles.content}>
                <Text style={[styles.title, { color: theme.ink }]}>No se pudo preparar la base de datos</Text>
                <Text style={[styles.body, { color: theme.muted }]}>
                    Tus datos no se modificaron. Antes de reintentar, saca un respaldo y guárdalo fuera del teléfono.
                    No desinstales la app: perderías los datos.
                </Text>
                {errorMessage ? (
                    <Text style={[styles.detail, { color: theme.muted, backgroundColor: theme.raised }]}>
                        {errorMessage}
                    </Text>
                ) : null}

                <TouchableOpacity
                    style={[styles.button, { backgroundColor: theme.accent, opacity: isBackingUp ? 0.6 : 1 }]}
                    onPress={handleBackup}
                    disabled={isBackingUp}
                >
                    <Text style={[styles.buttonText, { color: theme.onAccent }]} numberOfLines={2}>{backupButtonText(backupPhase)}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.button, { backgroundColor: theme.raised }]}
                    onPress={onRetry}
                    disabled={isBackingUp}
                >
                    <Text style={[styles.buttonText, { color: theme.ink }]} numberOfLines={1}>Reintentar</Text>
                </TouchableOpacity>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    content: {
        flexGrow: 1,
        justifyContent: 'center',
        padding: 24,
    },
    title: {
        fontSize: 22,
        fontFamily: FONT.bold,
        marginBottom: 12,
    },
    body: {
        fontSize: 16,
        lineHeight: 22,
        marginBottom: 16,
    },
    detail: {
        fontSize: 13,
        padding: 12,
        borderRadius: RADIUS.sm,
        marginBottom: 24,
    },
    button: {
        paddingVertical: 14,
        minHeight: 52,
        justifyContent: 'center',
        borderRadius: RADIUS.sm,
        alignItems: 'center',
        marginBottom: 12,
    },
    buttonText: {
        fontSize: 16,
        fontFamily: FONT.semibold,
        textAlign: 'center',
    },
});
