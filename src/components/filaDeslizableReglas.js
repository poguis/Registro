// Reglas de la fila deslizable del Registro (Fase 7.6c, H12 y H28). Funciones puras: sin React ni
// react-native, se prueban en Node (scripts/probar-fase7-6c.mjs).
//
//   deberiaCapturar({ dx, dy })        ¿la fila toma el gesto? Solo hacia la derecha y en horizontal
//                                      (|dx| claramente mayor que |dy|): así la lista no se mueve en
//                                      vertical mientras se desliza, y una lista que ya se mueve en
//                                      vertical nunca le da el gesto a la fila.
//   decidirSuelta({ dx, vx, ancho })   al soltar: 'marcar' si se pasó el ~35 % del ancho de la fila o
//                                      fue un deslizamiento rápido (con un mínimo, para que un toque
//                                      nervioso no cuente); si no, 'volver'.
//   desplazamiento(dx)                 cuánto se mueve la fila: solo hacia la derecha (nunca < 0).

export const UMBRAL = 0.35;          // fracción del ancho de la fila
export const VELOCIDAD = 0.8;        // px/ms (vx del PanResponder)
export const MINIMO_RAPIDO = 48;     // dp: distancia mínima de un deslizamiento rápido
export const CAPTURA = 12;           // dp: desde cuándo la fila toma el gesto
export const DOMINIO = 1.5;          // |dx| > DOMINIO · |dy|

export const deberiaCapturar = ({ dx = 0, dy = 0 } = {}) => dx > CAPTURA && Math.abs(dx) > DOMINIO * Math.abs(dy);

export function decidirSuelta({ dx = 0, vx = 0, ancho = 0 } = {}) {
    if (!(dx > 0)) return 'volver';
    if (ancho > 0 && dx >= UMBRAL * ancho) return 'marcar';
    if (vx >= VELOCIDAD && dx >= MINIMO_RAPIDO) return 'marcar';
    return 'volver';
}

export const desplazamiento = (dx) => Math.max(0, Number(dx) || 0);
