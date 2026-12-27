// Spanish is the default (workers), English on request. Keys are the English texts.
const KEY = 'cgi_lang';
let lang = 'es';
try { const v = localStorage.getItem(KEY); if (v === 'en' || v === 'es') lang = v; } catch (e) { /* ignore */ }
const EN = { 'Notas / Notes': 'Notes', 'cantidad / Qty': 'Qty' };
const ES = {
  'Avail': 'Disponible', 'Counting': 'Conteo', 'Transfer': 'Transferencia', 'Avail CTGrow': 'Disponible CTGrow', 'Notes': 'Notas', 'Audit': 'Auditoría',
  'Saved': 'Guardado', 'Saving…': 'Guardando…', 'Offline – will send later': 'Sin conexión – se enviará después', 'Problem – tap to retry': 'Problema – toca para reintentar',
  'Saved copy': 'Copia guardada', 'Updating…': 'Actualizando…', 'Loading…': 'Cargando…',
  'Search': 'Buscar', 'Refresh': 'Actualizar', 'User menu': 'Menú de usuario', 'Views': 'Pantallas', 'Clear': 'Borrar', 'Close': 'Cerrar', 'Info': 'Información', 'Cancel': 'Cancelar', 'Save': 'Guardar', 'Delete': 'Eliminar', 'Add': 'Añadir',
  'CTGrow Avail Filter': 'Filtro de disponibles CTGrow', 'Filter': 'Filtro', 'HB Only': 'Solo HB', 'CTGrow Avail': 'Disponibles CTGrow',
  'No items to show': 'No hay artículos para mostrar', 'Items appear here after a counting or transfer record.': 'Los artículos aparecen aquí después de un registro de conteo o transferencia.',
  'Nothing found': 'No se encontró nada', 'Try another word.': 'Prueba otra palabra.',
  'Shows all items of the Avail CTGrow tab, also those with 0 on hand.': 'Muestra todos los artículos de la pestaña Avail CTGrow, también los que tienen 0 en mano.', 'Use Add for items that are not on hand.': 'Usa Agregar para artículos que no están en mano.',
  'HB Only is ON: only items marked HB are shown.': 'Solo HB está ACTIVADO: solo se muestran los artículos marcados HB.', 'HB Only is OFF: all items are shown.': 'Solo HB está DESACTIVADO: se muestran todos los artículos.',
  'Sorted by size, A to Z. Y = available, N = not available.': 'Ordenado por tamaño, de la A a la Z. Y = disponible, N = no disponible.',
  'Showing': 'Mostrando', 'of': 'de', 'rows in the Avail tab.': 'filas de la pestaña Avail.', 'To make an item show up, submit a counting or transfer record.': 'Para que un artículo aparezca, envía un registro de conteo o transferencia.',
  'Select an item': 'Selecciona un artículo', 'Tap an item in the list to edit it.': 'Toca un artículo de la lista para editarlo.',
  'Location': 'Ubicación', 'AVAILABLE': 'DISPONIBLE', 'FUTURE AVAIL': 'DISPONIBLE FUTURO', 'CTGrow avail qty': 'Cant. disponible CTGrow', '2wks+ avail': 'Disponible en 2+ semanas',
  'Crop Notes/Future': 'Notas del cultivo/Futuro', 'back in stock': 'de vuelta en stock', 'CTGrow OH Qty': 'CTGrow OH Qty (en mano)', 'Watch': 'Vigilar', 'Read only': 'Solo lectura',
  'CT - ITEM CODE': 'CT - ITEM CODE', 'CT price': 'Precio CT', 'CT QTY AVAIL': 'CT cant. disponible', 'Barcode': 'Código de barras', 'More info': 'Más información', 'Last edited in App': 'Última edición en la app',
  'CT On Hand': 'CT en mano', 'Qty Received Last 7 Days': 'Cant. recibida últimos 7 días', 'wks available': 'semanas disponibles', 'QTY SOLD LAST WEEK': 'CANT. VENDIDA SEMANA PASADA', 'AVRG QTY SOLD': 'CANT. VENDIDA PROMEDIO',
  'CTG Price': 'Precio CTG', 'Margin': 'Margen', 'Profitability (winter)': 'Rentabilidad (invierno)', 'Focus Items': 'Artículos foco', 'Sales': 'Ventas', 'Zamzows': 'Zamzows', 'Last Zamzows': 'Último Zamzows',
  'CG PROD. ITEMS': 'CG PROD. ITEMS', 'CT Avail Check': 'Revisión CT Avail', 'weekly Forecast this month': 'Pronóstico semanal de este mes',
  'Scan UPC': 'Escanear UPC', 'Choose Plant': 'Elegir planta', 'cantidad / Qty': 'Cantidad', 'Qty': 'Cantidad', 'Notas / Notes': 'Notas', 'Date': 'Fecha',
  'Current Qty On Hand': 'Cantidad actual en mano', 'Avail Qty': 'Cantidad disponible', 'This plant has no item code yet.': 'Esta planta todavía no tiene código de artículo.',
  'Fill in the plant, quantity and location.': 'Completa la planta, la cantidad y la ubicación.', 'Counting saved.': 'Conteo guardado.', 'Transfer saved.': 'Transferencia guardada.',
  'Saved. This item is not in the Avail tab yet.': 'Guardado. Este artículo todavía no está en la pestaña Avail.',
  'Scanning is not supported on this phone. Type the number.': 'Este teléfono no puede escanear. Escribe el número.', 'Camera not available. Type the number.': 'Cámara no disponible. Escribe el número.', 'Point the camera at the barcode.': 'Apunta la cámara al código de barras.',
  'CTGrow App Notes': 'Notas de la app CTGrow', 'Notes for the CT Grow team. Tap a note to change or delete it.': 'Notas para el equipo de CT Grow. Toca una nota para cambiarla o eliminarla.', 'notes.': 'notas.',
  'No notes yet': 'Todavía no hay notas', 'Edit note': 'Editar nota', 'New note': 'Nota nueva', 'Delete this note?': '¿Eliminar esta nota?', 'This cannot be undone.': 'No se puede deshacer.',
  'Not counted in': 'Sin contar en', 'days': 'días', 'days.': 'días.', 'days (Pacific time).': 'días (hora del Pacífico).', 'items were not counted in the last': 'artículos no se contaron en los últimos', 'All items were counted recently.': 'Todos los artículos se contaron recientemente.',
  'Shows items in the Avail CTGrow list (item code and CTGrow OH Qty above 0) with no counting record in the last': 'Muestra los artículos de la lista Disponibles CTGrow (con código y CTGrow OH Qty mayor que 0) sin registro de conteo en los últimos',
  'Oldest first. Items that were never counted come first.': 'Los más antiguos primero. Los artículos que nunca se contaron van al principio.', 'Tap an item to add a counting record.': 'Toca un artículo para añadir un registro de conteo.',
  'The Avail list HB Only filter does not change this screen.': 'El filtro Solo HB de la lista Disponibles no cambia esta pantalla.', 'items.': 'artículos.', 'Only for you, saved on this device.': 'Solo para ti, guardado en este dispositivo.', 'Add': 'Agregar', 'Never': 'Nunca', 'Nothing to count': 'Nada que contar', 'Choose the plant for this item.': 'Elige la planta de este artículo.',
  'Quick count': 'Conteo rápido', 'Quick count list': 'Lista de conteo rápido', 'Not counted 22 days': 'Sin contar en 22 días', 'Not available': 'No disponible', 'AVAIL': 'DISP.', 'Saved together with the count.': 'Se guarda junto con el conteo.', 'Y = available, N = not available. Change it in Avail CTGrow.': 'Y = disponible, N = no disponible. Cámbialo en Disponible CTGrow.', 'HB': 'HB', 'Available': 'Disponible', 'On hand 0': 'En mano 0', 'Clear filters': 'Quitar filtros',
  'Type the number you counted. It saves by itself when you tap out of the box or press Enter.': 'Escribe el número que contaste. Se guarda solo al tocar fuera de la casilla o al pulsar Enter.',
  'Every save adds one counting record (same as the Counting tab) with your email and Pacific time. The location is the one of the latest counting record of this plant.': 'Cada guardado añade un registro de conteo (igual que en la pestaña Conteo) con tu correo y hora del Pacífico. La ubicación es la del último registro de conteo de esta planta.',
  'If you type the same number nothing is saved. To confirm an unchanged count use the Counting tab.': 'Si escribes el mismo número no se guarda nada. Para confirmar un conteo sin cambios usa la pestaña Conteo.',
  'Shows all items of the Avail CTGrow tab, also those with 0 on hand. Filters at the top can be combined.': 'Muestra todos los artículos de la pestaña Avail CTGrow, también los que tienen 0 en mano. Los filtros de arriba se pueden combinar.',
  'Sorted by size, A to Z.': 'Ordenado por tamaño, de la A a la Z.', 'items': 'artículos', 'saved': 'guardado', 'Saved:': 'Guardado:', 'Undo': 'Deshacer', 'Undone.': 'Deshecho.', 'Enter a whole number, 0 or more.': 'Escribe un número entero, 0 o más.', 'Not counted': 'Sin contar',
  'Already counted today': 'Ya se contó hoy', 'Counted today so far': 'Contado hoy hasta ahora', 'This count': 'Este conteo', 'CTGrow OH Qty will show': 'CTGrow OH Qty mostrará', 'Counts of the same day are added up. To replace the number, cancel and use Quick count.': 'Los conteos del mismo día se suman. Para reemplazar el número, cancela y usa Conteo rápido.', 'No connection: these numbers may be out of date.': 'Sin conexión: estos números pueden no estar al día.', 'Checking…': 'Revisando…',
  'Items with CTGrow on hand are added to this list by themselves.': 'Las plantas con existencias en CTGrow se agregan solas a esta lista.', 'This plant is not in the Avail list.': 'Esta planta no está en la lista de disponibles.',
  'Qty on hand': 'Cantidad en mano', 'Plant': 'Planta', 'CTGrow qty OH': 'Cant. OH CTGrow', 'No items match these filters.': 'Ningún artículo coincide con estos filtros.',
  'Signed in as': 'Sesión de', 'Add an item': 'Agregar un artículo', 'It is added to the Avail list for everyone.': 'Se agrega a la lista de disponibles para todos.', 'Adding…': 'Agregando…', 'Item added.': 'Artículo agregado.', 'This item code is not in the plant list. Nothing was added.': 'Este código no está en la lista de plantas. No se agregó nada.', 'The Avail tab is full. Please tell Mika.': 'La lista de disponibles está llena. Avisa a Mika.', 'Language': 'Idioma', 'Open CTG Dash': 'Abrir CTG Dash', 'Refresh now': 'Actualizar ahora', 'Switch user': 'Cambiar de usuario',
  'Give feedback': 'Dar opinión', 'The app is easy to use.': 'La app es fácil de usar.', 'The app helps me do my work.': 'La app me ayuda a hacer mi trabajo.',
  'Strongly disagree': 'Muy en desacuerdo', 'Disagree': 'En desacuerdo', 'Neutral': 'Neutral', 'Agree': 'De acuerdo', 'Strongly agree': 'Muy de acuerdo',
  'Add photo or screenshot': 'Añadir foto o captura de pantalla', 'Skip': 'Omitir', 'Send': 'Enviar', 'Anything else? (optional)': '¿Algo más? (opcional)', 'Please do not write names.': 'Por favor no escribas nombres.',
  'You can also paste or drop a screenshot here.': 'También puedes pegar o soltar aquí una captura de pantalla.', 'This image could not be read.': 'No se pudo leer esta imagen.', 'Maximum 3 photos.': 'Máximo 3 fotos.',
  'Remove photo': 'Quitar foto', 'Please answer at least one question.': 'Responde al menos una pregunta.', 'Thank you for your feedback!': '¡Gracias por tu opinión!', 'Could not send. Your answer is kept, try again.': 'No se pudo enviar. Tu respuesta se guarda, inténtalo de nuevo.',
  'Continue': 'Continuar', 'Counting, transfers and availability for CT Grow': 'Conteo, transferencias y disponibilidad de CT Grow', 'Sign in with Google to continue.': 'Inicia sesión con Google para continuar.',
  'Google sign-in failed. Please try again.': 'Falló el inicio de sesión con Google. Inténtalo de nuevo.', 'No connection. Try again.': 'Sin conexión. Inténtalo de nuevo.',
  'This Google account is not allowed to use the app. Ask your manager to add it.': 'Esta cuenta de Google no tiene permiso para usar la app. Pide a tu gerente que la añada.',
  'This row changed in the sheet. Nothing was saved. Please tap again.': 'Esta fila cambió en la hoja. No se guardó nada. Toca de nuevo.', 'This note changed in the sheet. Nothing was saved. Please tap again.': 'Esta nota cambió en la hoja. No se guardó nada. Toca de nuevo.'
};
export const getLang = () => lang;
export function setLang(l) { lang = l === 'en' ? 'en' : 'es'; try { localStorage.setItem(KEY, lang); } catch (e) { /* ignore */ } }
export const t = k => (lang === 'en' ? (EN[k] || k) : (ES[k] || k));
