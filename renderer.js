const THEMES = ['eva-01', 'eva-00', 'eva-02', 'eva-05', 'eva-13', 'rei'];
const THEME_COLORS = { 'eva-01': '#09060f', 'eva-00': '#0d0c08', 'eva-02': '#110607', 'eva-05': '#080d09', 'eva-13': '#050812', rei: '#06111b' };
let state = { profiles: [] };
let selectedProfileId = null;
let dirty = false;
const runtimeStates = new Map();
let toastTimer;
let capturedHotkey = null;
let hotkeyReceiver = null;
const visualModifiers = { ctrl: false, alt: false, shift: false, win: false, altgr: false };
let buttonSearchQuery = '';
let updateState = { status: 'starting', version: '0.2.0', progress: 0 };
const $ = id => document.getElementById(id);

function newId() { return crypto.randomUUID(); }
function currentProfile() { return state.profiles.find(profile => profile.id === selectedProfileId); }
function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}
function setDirty(value = true) {
  dirty = value;
  $('saveBtn').textContent = dirty ? 'Guardar cambios' : 'Guardado';
}
function showToast(text, type = 'success') {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  $('toast').className = `toast show ${type}`;
  toastTimer = setTimeout(() => { $('toast').className = 'toast'; }, 2800);
}
function applyTheme(theme) {
  const selected = THEMES.includes(theme) ? theme : 'eva-01';
  document.documentElement.dataset.theme = selected;
  $('themeSelect').value = selected;
  document.querySelector('meta[name="theme-color"]').content = THEME_COLORS[selected];
  localStorage.setItem('zerohk.theme', selected);
}

async function load() {
  applyTheme(localStorage.getItem('zerohk.theme') || 'eva-01');
  try {
    state = await window.api.loadProfiles();
    renderProfiles();
    if (state.profiles.length) selectProfile(state.profiles[0].id);
    updateShell();
    updateState = await window.api.getUpdateState();
    renderUpdateState();
  } catch (error) {
    showToast(error.message || 'No se pudieron cargar los perfiles.', 'error');
  }
}

function renderUpdateState() {
  const status = updateState.status || 'idle';
  const version = updateState.version || '';
  const available = updateState.availableVersion || '';
  const progress = Math.round(updateState.progress || 0);
  const content = {
    starting: ['Actualizaciones', 'Preparando actualizador…', 'Esperá…', true],
    development: [`ZeroHK v${version}`, 'Las actualizaciones funcionan en la versión instalada.', 'Modo desarrollo', true],
    idle: [`ZeroHK v${version}`, 'Buscá una versión nueva en GitHub.', 'Buscar actualización', false],
    checking: ['Buscando actualización', 'Consultando Ztrash-apps/ZeroHK…', 'Buscando…', true],
    current: [`ZeroHK v${version}`, 'Tenés la versión más reciente.', 'Buscar nuevamente', false],
    available: [`Nueva versión v${available}`, 'Disponible en GitHub Releases.', 'Descargar actualización', false],
    downloading: [`Descargando v${available}`, `${progress}% completado`, `Descargando ${progress}%`, true],
    downloaded: [`Versión v${available} lista`, 'Reiniciá para terminar la instalación.', 'Reiniciar e instalar', false],
    error: ['No se pudo actualizar', updateState.error || 'Revisá tu conexión e intentá nuevamente.', 'Reintentar', false]
  }[status] || [`ZeroHK v${version}`, 'Estado del actualizador desconocido.', 'Buscar actualización', false];
  $('updateCard').dataset.status = status;
  $('updateTitle').textContent = content[0]; $('updateDetail').textContent = content[1];
  $('updateActionBtn').textContent = content[2]; $('updateActionBtn').disabled = content[3];
  $('updateProgress').classList.toggle('hidden', status !== 'downloading');
  $('updateProgressBar').style.width = `${progress}%`;
}

function updateShell() {
  const profile = currentProfile();
  $('profileCount').textContent = state.profiles.length;
  $('saveBtn').disabled = !profile;
  $('exportBtn').disabled = !profile;
  $('startBtn').disabled = !profile;
  $('pageTitle').textContent = profile ? (profile.name || 'Perfil sin nombre') : 'Tus barras AHK';
  if (profile) {
    $('buttonCount').textContent = profile.buttons.length;
    $('shortcutCount').textContent = profile.buttons.filter(button => button.hotkey?.trim()).length;
  }
  renderRuntime();
}

function renderRuntime() {
  const profile = currentProfile();
  const runtimeState = profile ? (runtimeStates.get(profile.id) || 'stopped') : 'stopped';
  $('runtimeBar').dataset.state = runtimeState;
  $('runtimeTitle').textContent = runtimeState === 'running' ? 'AHK en ejecución' : runtimeState === 'paused' ? 'AHK pausado' : 'AHK detenido';
  $('runtimeDetail').textContent = runtimeState === 'running' ? 'Los atajos de este perfil están activos.' : runtimeState === 'paused' ? 'El proceso sigue abierto, pero sus atajos están pausados.' : 'Iniciá este perfil cuando esté listo.';
  $('pauseBtn').disabled = !profile || runtimeState === 'stopped';
  $('stopBtn').disabled = !profile || runtimeState === 'stopped';
  $('pauseBtn').textContent = runtimeState === 'paused' ? '▶ Reanudar' : '⏸ Pausar';
  $('startBtn').disabled = !profile || runtimeState !== 'stopped';
  $('startBtn').textContent = runtimeState === 'stopped' ? '▶ Iniciar AHK' : runtimeState === 'paused' ? 'AHK pausado' : 'AHK activo';
}

function renderProfiles() {
  $('profilesList').replaceChildren();
  state.profiles.forEach(profile => {
    const button = document.createElement('button');
    button.className = `profile-item${profile.id === selectedProfileId ? ' active' : ''}`;
    button.textContent = profile.name || 'Sin nombre';
    button.onclick = () => selectProfile(profile.id);
    $('profilesList').appendChild(button);
  });
  updateShell();
}

function selectProfile(profileId) {
  selectedProfileId = profileId;
  const profile = currentProfile();
  if (!profile) return;
  $('emptyState').classList.add('hidden');
  $('editor').classList.remove('hidden');
  $('profileName').value = profile.name || '';
  buttonSearchQuery = '';
  $('buttonSearchInput').value = '';
  $('buttonSearchBar').classList.add('hidden');
  renderProfiles();
  renderButtons();
  renderPreview();
  setDirty(false);
}

function createProfile() {
  const profile = { id: newId(), name: `Perfil ${state.profiles.length + 1}`, version: 1, buttons: [] };
  state.profiles.push(profile);
  selectProfile(profile.id);
  setDirty(true);
  $('profileName').focus();
  $('profileName').select();
}

function commitNewAction(hotkey) {
  const profile = currentProfile();
  if (!profile) return;
  profile.buttons.push({ id: newId(), label: 'Nueva acción', hotkey, action: 'text', variants: ['Mensaje de ejemplo'], imagePath: 'C:\\RUTA\\BONO.jpg' });
  renderButtons();
  renderPreview();
  setDirty(true);
  updateShell();
  $('buttonsList').lastElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function addAction() { openHotkeyPicker(hotkey => commitNewAction(hotkey)); }

const KEYBOARD_ROWS = [
  [['Escape','Esc'],['F1'],['F2'],['F3'],['F4','F4','gap-after'],['F5'],['F6'],['F7'],['F8','F8','gap-after'],['F9'],['F10'],['F11'],['F12'],['PrintScreen'],['ScrollLock'],['Pause']],
  [['Backquote'],['Digit1'],['Digit2'],['Digit3'],['Digit4'],['Digit5'],['Digit6'],['Digit7'],['Digit8'],['Digit9'],['Digit0'],['Minus'],['Equal'],['Backspace','Retroceso','wide-2'],['Insert'],['Home'],['PageUp'],['NumLock'],['NumpadDivide'],['NumpadMultiply'],['NumpadSubtract']],
  [['Tab','Tab','wide-15'],['KeyQ'],['KeyW'],['KeyE'],['KeyR'],['KeyT'],['KeyY'],['KeyU'],['KeyI'],['KeyO'],['KeyP'],['BracketLeft'],['BracketRight'],['Enter','Intro','wide-175'],['Delete'],['End'],['PageDown'],['Numpad7'],['Numpad8'],['Numpad9'],['NumpadAdd']],
  [['CapsLock','Bloq Mayús','wide-175'],['KeyA'],['KeyS'],['KeyD'],['KeyF'],['KeyG'],['KeyH'],['KeyJ'],['KeyK'],['KeyL'],['Semicolon'],['Quote'],['Backslash'],['Numpad4'],['Numpad5'],['Numpad6']],
  [['ShiftLeft','Mayús','wide-225','modifier'],['IntlBackslash'],['Slash'],['KeyZ'],['KeyX'],['KeyC'],['KeyV'],['KeyB'],['KeyN'],['KeyM'],['Comma'],['Period'],['ShiftRight','Mayús','wide-225','modifier'],['ArrowUp'],['Numpad1'],['Numpad2'],['Numpad3'],['NumpadEnter']],
  [['ControlLeft','Ctrl','wide-15','modifier'],['MetaLeft','Windows','wide-15','modifier'],['AltLeft','Alt','wide-15','modifier'],['Space','Espacio','space'],['AltRight','Alt Gr','wide-15','modifier'],['MetaRight','Windows','wide-15','modifier'],['ContextMenu'],['ControlRight','Ctrl','wide-15','modifier'],['ArrowLeft'],['ArrowDown'],['ArrowRight'],['Numpad0','0','wide-2'],['NumpadDecimal']]
];

function renderKeyboard() {
  const keyboard = $('spanishKeyboard'); keyboard.replaceChildren();
  KEYBOARD_ROWS.forEach((row, rowIndex) => {
    const rowElement = document.createElement('div'); rowElement.className = `keyboard-row${rowIndex === 0 ? ' function-row' : ''}`;
    row.forEach(([code, customLabel, widthClass, extraClass]) => {
      const keyData = window.ZeroHKHotkey.CODE_MAP[code]; if (!keyData) return;
      const key = document.createElement('button'); key.type = 'button'; key.className = `keyboard-key ${widthClass || ''} ${extraClass || ''}`.trim();
      key.dataset.code = code; key.textContent = customLabel || keyData[0]; key.onclick = () => handleVisualKey(key); rowElement.appendChild(key);
    });
    keyboard.appendChild(rowElement);
  });
}

function modifierName(code) {
  if (code.startsWith('Control')) return 'ctrl'; if (code.startsWith('Shift')) return 'shift';
  if (code === 'AltLeft') return 'alt'; if (code === 'AltRight') return 'altgr'; if (code.startsWith('Meta')) return 'win'; return null;
}

function handleVisualKey(element) {
  const modifier = modifierName(element.dataset.code);
  if (modifier) {
    if (modifier === 'altgr') { visualModifiers.altgr = !visualModifiers.altgr; visualModifiers.ctrl = false; visualModifiers.alt = false; }
    else { visualModifiers[modifier] = !visualModifiers[modifier]; if (modifier === 'ctrl' || modifier === 'alt') visualModifiers.altgr = false; }
    document.querySelectorAll('.keyboard-key.modifier').forEach(key => key.classList.toggle('selected', Boolean(visualModifiers[modifierName(key.dataset.code)])));
    return;
  }
  setCapturedHotkey(window.ZeroHKHotkey.compose(visualModifiers, element.dataset.code));
}

function setCapturedHotkey(result) {
  if (!result) return; capturedHotkey = result;
  $('hotkeyResult').querySelector('span').textContent = 'Combinación detectada'; $('hotkeyResult').querySelector('strong').textContent = result.label;
  $('hotkeyResult').querySelector('code').textContent = `AHK: ${result.ahk}`; $('acceptHotkeyBtn').disabled = false;
  document.querySelectorAll('.keyboard-key').forEach(key => key.classList.toggle('active', key.dataset.code === result.code));
}

function openHotkeyPicker(receiver, existing = '') {
  capturedHotkey = existing ? { ahk: existing, label: existing, code: '' } : null; hotkeyReceiver = receiver;
  Object.keys(visualModifiers).forEach(key => { visualModifiers[key] = false; }); renderKeyboard();
  $('hotkeyResult').querySelector('span').textContent = existing ? 'Atajo actual' : 'Esperando combinación…';
  $('hotkeyResult').querySelector('strong').textContent = existing || '—'; $('hotkeyResult').querySelector('code').textContent = existing ? `AHK: ${existing}` : 'AHK: —';
  $('acceptHotkeyBtn').disabled = !existing; $('hotkeyDialog').classList.remove('hidden');
}

function closeHotkeyPicker() { $('hotkeyDialog').classList.add('hidden'); hotkeyReceiver = null; capturedHotkey = null; }

function renderButtons() {
  const profile = currentProfile();
  $('buttonsList').replaceChildren();
  if (!profile) return;
  if (!profile.buttons.length) {
    const empty = document.createElement('div');
    empty.className = 'preview-empty';
    empty.innerHTML = '<strong>Este perfil todavía está vacío</strong><br><small>Agregá una acción de texto o de imagen + texto.</small>';
    $('buttonsList').appendChild(empty);
    return;
  }
  const normalizedQuery = normalizeSearch(buttonSearchQuery);
  const visibleButtons = profile.buttons
    .map((button, index) => ({ button, index }))
    .filter(({ button }) => !normalizedQuery || normalizeSearch([
      button.label, button.hotkey, actionDescription(button.action), ...(button.variants || []), button.imagePath
    ].join(' ')).includes(normalizedQuery));
  if (!visibleButtons.length && normalizedQuery) {
    const empty = document.createElement('div'); empty.className = 'search-empty';
    empty.innerHTML = `<strong>No encontramos botones</strong><span>Probá con otro nombre, atajo, acción o mensaje.</span>`;
    $('buttonsList').appendChild(empty); return;
  }
  visibleButtons.forEach(({ button, index }) => {
    const card = document.createElement('article');
    card.className = 'action-card';
    card.innerHTML = `
      <div class="action-card-header"><div class="action-index"><span>${index + 1}</span> Acción</div><button class="button danger remove-action">Eliminar</button></div>
      <div class="form-grid"><div><label>Nombre visible</label><input data-field="label" value="${escapeHtml(button.label || '')}" placeholder="Ej: Extra activo"></div><div><label>Atajo AHK</label><div class="hotkey-input-row"><input data-field="hotkey" value="${escapeHtml(button.hotkey || '')}" readonly><button type="button" class="button capture-hotkey">⌨ Cambiar</button></div><small class="field-hint">Capturado y convertido automáticamente para AHK.</small></div></div>
      <div class="form-grid equal"><div><label>Qué debe hacer</label><select data-field="action"><optgroup label="Contenido"><option value="text" ${button.action === 'text' ? 'selected' : ''}>Enviar texto aleatorio</option><option value="image_text" ${button.action === 'image_text' ? 'selected' : ''}>Pegar imagen + escribir texto</option></optgroup><optgroup label="Control de AutoHotkey"><option value="reload_script" ${button.action === 'reload_script' ? 'selected' : ''}>Recargar este script · Reload</option><option value="exit_script" ${button.action === 'exit_script' ? 'selected' : ''}>Cerrar este script · ExitApp</option><option value="pause_script" ${button.action === 'pause_script' ? 'selected' : ''}>Pausar o reanudar · Pause</option><option value="suspend_hotkeys" ${button.action === 'suspend_hotkeys' ? 'selected' : ''}>Suspender o activar atajos · Suspend</option></optgroup></select><small class="field-hint action-hint">${escapeHtml(actionDescription(button.action))}</small></div><div class="image-field ${button.action === 'image_text' ? '' : 'hidden'}"><label>Imagen que se enviará</label><div class="image-picker-row"><input data-field="imagePath" value="${escapeHtml(button.imagePath || '')}" placeholder="Ninguna imagen seleccionada" readonly><button type="button" class="button choose-image">▧ Elegir imagen</button></div></div></div>
      <div class="variants-field ${['text', 'image_text'].includes(button.action) ? '' : 'hidden'}"><label>Mensajes posibles · uno por línea</label><textarea data-field="variants" placeholder="Escribí al menos un mensaje">${escapeHtml((button.variants || []).join('\n'))}</textarea><small class="field-hint">Al usar el atajo se elegirá una variante al azar.</small></div>`;
    card.querySelectorAll('[data-field]').forEach(input => {
      input.addEventListener('input', () => {
        button[input.dataset.field] = input.dataset.field === 'variants'
          ? input.value.split('\n').map(value => value.trim()).filter(Boolean)
          : input.value;
        if (input.dataset.field === 'action') {
          card.querySelector('.image-field').classList.toggle('hidden', input.value !== 'image_text');
          card.querySelector('.variants-field').classList.toggle('hidden', !['text', 'image_text'].includes(input.value));
          card.querySelector('.action-hint').textContent = actionDescription(input.value);
        }
        setDirty(true);
        renderPreview();
        updateShell();
      });
    });
    card.querySelector('.capture-hotkey').onclick = () => openHotkeyPicker(hotkey => { button.hotkey = hotkey; renderButtons(); renderPreview(); updateShell(); setDirty(true); }, button.hotkey);
    card.querySelector('.choose-image').onclick = async () => {
      try {
        const result = await window.api.chooseImage();
        if (result.canceled) return;
        button.imagePath = result.path;
        card.querySelector('[data-field="imagePath"]').value = result.path;
        setDirty(true);
      } catch (error) { showToast(error.message || 'No se pudo abrir el explorador de archivos.', 'error'); }
    };
    card.querySelector('.remove-action').onclick = () => {
      profile.buttons.splice(index, 1);
      renderButtons(); renderPreview(); updateShell(); setDirty(true);
    };
    $('buttonsList').appendChild(card);
  });
}

function normalizeSearch(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

function renderPreview() {
  const profile = currentProfile();
  $('preview').replaceChildren();
  if (!profile?.buttons.length) {
    const empty = document.createElement('div'); empty.className = 'preview-empty'; empty.textContent = 'Las acciones aparecerán aquí.'; $('preview').appendChild(empty); return;
  }
  profile.buttons.forEach(button => {
    const element = document.createElement('div'); element.className = 'preview-button';
    element.innerHTML = `<strong>${escapeHtml(button.label || 'Acción')}</strong><small>${escapeHtml(button.hotkey || 'sin atajo')}</small>`;
    $('preview').appendChild(element);
  });
}

function actionDescription(action) {
  return ({
    text: 'Elige y escribe una variante al azar.',
    image_text: 'Pega la imagen elegida y después escribe una variante.',
    reload_script: 'Vuelve a cargar el archivo AHK y aplica sus cambios.',
    exit_script: 'Cierra completamente este script AHK.',
    pause_script: 'Alterna entre ejecución pausada y reanudada.',
    suspend_hotkeys: 'Desactiva o reactiva todos los atajos del script.'
  })[action] || '';
}

function validateProfile(profile) {
  if (!profile.name?.trim()) return 'Escribí un nombre para el perfil.';
  if (!profile.buttons.length) return 'Agregá al menos una acción antes de generar el AHK.';
  for (const [index, button] of profile.buttons.entries()) {
    if (!button.hotkey?.trim()) return `La acción ${index + 1} necesita un atajo.`;
    if (!/[a-z0-9]/i.test(button.hotkey)) return `El atajo de la acción ${index + 1} está incompleto. Ejemplos: +b, ^1 o F2.`;
    if (['text', 'image_text'].includes(button.action) && !button.variants?.length) return `La acción ${index + 1} necesita al menos un mensaje.`;
    if (button.action === 'image_text' && !button.imagePath?.trim()) return `La acción ${index + 1} necesita la ruta de una imagen.`;
  }
  const hotkeys = profile.buttons.map(button => button.hotkey.trim().toLowerCase());
  if (new Set(hotkeys).size !== hotkeys.length) return 'Hay atajos repetidos. Cada acción debe usar uno diferente.';
  return null;
}

async function save(showMessage = true) {
  const profile = currentProfile();
  if (profile) profile.version = (profile.version || 0) + 1;
  try {
    await window.api.saveProfiles(state); setDirty(false); if (showMessage) showToast('Cambios guardados correctamente.'); return true;
  } catch (error) { showToast(error.message || 'No se pudo guardar.', 'error'); return false; }
}

$('newProfileBtn').onclick = createProfile;
$('emptyCreateBtn').onclick = createProfile;
$('importBtn').onclick = async () => {
  try {
    const result = await window.api.importProfile();
    if (result.canceled) return;
    const imported = result.profile;
    imported.id = newId();
    imported.version = Number(imported.version) || 1;
    imported.buttons = (imported.buttons || []).map(button => ({ ...button, id: newId() }));
    state.profiles.push(imported);
    selectProfile(imported.id);
    setDirty(true);
    await save(false);
    showToast(`Perfil importado: ${imported.name || 'Sin nombre'}`);
  } catch (error) { showToast(error.message || 'No se pudo importar el archivo.', 'error'); }
};
$('addButtonBtn').onclick = addAction;
$('toggleSearchBtn').onclick = () => {
  const opening = $('buttonSearchBar').classList.contains('hidden');
  $('buttonSearchBar').classList.toggle('hidden', !opening);
  if (opening) $('buttonSearchInput').focus();
};
$('buttonSearchInput').addEventListener('input', event => { buttonSearchQuery = event.target.value; renderButtons(); });
$('clearButtonSearch').onclick = () => { buttonSearchQuery = ''; $('buttonSearchInput').value = ''; renderButtons(); $('buttonSearchInput').focus(); };
$('closeHotkeyBtn').onclick = closeHotkeyPicker;
$('cancelHotkeyBtn').onclick = closeHotkeyPicker;
$('acceptHotkeyBtn').onclick = () => { if (!capturedHotkey || !hotkeyReceiver) return; const receiver = hotkeyReceiver; const value = capturedHotkey.ahk; closeHotkeyPicker(); receiver(value); };
document.addEventListener('keydown', event => {
  if ($('hotkeyDialog').classList.contains('hidden')) return;
  event.preventDefault(); event.stopPropagation();
  const result = window.ZeroHKHotkey.fromEvent(event); if (result) setCapturedHotkey(result);
}, true);
const mouseCapturePad = $('mouseCapturePad');
mouseCapturePad.addEventListener('mousedown', event => {
  event.preventDefault(); event.stopPropagation();
  setCapturedHotkey(window.ZeroHKHotkey.fromMouseEvent(event));
});
mouseCapturePad.addEventListener('contextmenu', event => event.preventDefault());
mouseCapturePad.addEventListener('wheel', event => {
  event.preventDefault(); event.stopPropagation();
  const direction = Math.abs(event.deltaX) > Math.abs(event.deltaY)
    ? (event.deltaX < 0 ? 'WheelLeft' : 'WheelRight')
    : (event.deltaY < 0 ? 'WheelUp' : 'WheelDown');
  setCapturedHotkey(window.ZeroHKHotkey.fromMouseEvent(event, direction));
}, { passive: false });
mouseCapturePad.addEventListener('pointerenter', () => mouseCapturePad.classList.add('active'));
mouseCapturePad.addEventListener('pointerleave', () => mouseCapturePad.classList.remove('active'));
$('themeSelect').onchange = event => applyTheme(event.target.value);
$('profileName').addEventListener('input', () => { const profile = currentProfile(); if (!profile) return; profile.name = $('profileName').value; renderProfiles(); updateShell(); setDirty(true); });
$('saveBtn').onclick = () => save(true);
$('exportBtn').onclick = async () => {
  const profile = currentProfile(); if (!profile) return;
  const error = validateProfile(profile); if (error) { showToast(error, 'error'); return; }
  if (!await save(false)) return;
  try { const result = await window.api.exportProfileAhk(profile); showToast(`AHK generado: ${result.path}`); } catch (exportError) { showToast(exportError.message || 'No se pudo generar el AHK.', 'error'); }
};
$('startBtn').onclick = async () => {
  const profile = currentProfile(); if (!profile) return;
  const error = validateProfile(profile); if (error) { showToast(error, 'error'); return; }
  if (!await save(false)) return;
  try {
    const result = await window.api.startAhk(profile);
    runtimeStates.set(profile.id, result.state); renderRuntime();
    showToast('AHK iniciado. Los atajos ya están activos.');
  } catch (error) { showToast(error.message || 'No se pudo iniciar el AHK.', 'error'); }
};
$('pauseBtn').onclick = async () => {
  const profile = currentProfile(); if (!profile) return;
  try {
    const result = await window.api.togglePauseAhk(profile.id);
    runtimeStates.set(profile.id, result.state); renderRuntime();
    showToast(result.state === 'paused' ? 'AHK pausado.' : 'AHK reanudado.');
  } catch (error) { showToast(error.message || 'No se pudo cambiar la pausa.', 'error'); }
};
$('stopBtn').onclick = async () => {
  const profile = currentProfile(); if (!profile) return;
  try { await window.api.stopAhk(profile.id); runtimeStates.set(profile.id, 'stopped'); renderRuntime(); showToast('AHK cerrado.'); }
  catch (error) { showToast(error.message || 'No se pudo cerrar el AHK.', 'error'); }
};
window.api.onAhkStatus(({ profileId, state: nextState }) => {
  runtimeStates.set(profileId, nextState);
  if (profileId === selectedProfileId) renderRuntime();
});
window.api.onUpdateStatus(nextState => { updateState = nextState; renderUpdateState(); });
$('updateActionBtn').onclick = async () => {
  const status = updateState.status;
  $('updateActionBtn').disabled = true;
  try {
    if (status === 'available') await window.api.downloadUpdate();
    else if (status === 'downloaded') await window.api.installUpdate();
    else await window.api.checkForUpdates();
  } catch (error) {
    updateState = { ...updateState, status: 'error', error: error.message || 'No se pudo completar la actualización.' };
    renderUpdateState();
  }
};
$('deleteProfileBtn').onclick = () => $('confirmDialog').classList.remove('hidden');
$('cancelDeleteBtn').onclick = () => $('confirmDialog').classList.add('hidden');
$('confirmDeleteBtn').onclick = async () => {
  state.profiles = state.profiles.filter(profile => profile.id !== selectedProfileId);
  selectedProfileId = state.profiles[0]?.id || null;
  $('confirmDialog').classList.add('hidden');
  await window.api.saveProfiles(state); renderProfiles();
  if (selectedProfileId) selectProfile(selectedProfileId); else { $('editor').classList.add('hidden'); $('emptyState').classList.remove('hidden'); updateShell(); }
  showToast('Perfil eliminado.');
};
window.addEventListener('beforeunload', event => { if (dirty) { event.preventDefault(); event.returnValue = ''; } });
load();
