import { useContext } from 'react';
import { SheetContext, okSheet } from '../contexts/SheetContext';

// Hook de la UI para las hojas inferiores y los avisos (O6). Uso:
//   const { confirm, informar, avisar } = useSheet();
//   const clave = await confirm({ titulo, mensaje, acciones: [...] });   // null = cancelado
//   await informar('Error', 'El nombre es obligatorio');                 // hoja de solo "OK"
//   avisar({ titulo: 'Éxito', mensaje: 'Guardado correctamente' });     // aviso breve
//   const id = avisar({ titulo, mensaje, accion: { texto: 'Deshacer', onPress }, duracion: 6000 });
//   cerrarAviso(id);                                                     // cierra solo ese aviso (7.6c)
export function useSheet() {
    const ctx = useContext(SheetContext);
    if (!ctx) throw new Error('useSheet necesita SheetProvider en la raíz (App.js).');
    return { confirm: ctx.confirm, avisar: ctx.avisar, cerrarAviso: ctx.cerrarAviso, informar: (titulo, mensaje) => okSheet(ctx.confirm, titulo, mensaje) };
}
