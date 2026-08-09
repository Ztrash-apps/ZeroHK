const THEMES = ['eva-01', 'eva-00', 'eva-02', 'eva-05', 'eva-13', 'rei'];
const THEME_COLORS = { 'eva-01': '#09060f', 'eva-00': '#0d0c08', 'eva-02': '#110607', 'eva-05': '#080d09', 'eva-13': '#050812', rei: '#06111b' };
const DEFAULT_PROFILE_SETTINGS = Object.freeze({ sendMode: 'clipboard', beforePasteDelay: 40, textMinDelay: 80, textMaxDelay: 100, imageClipboardDelay: 300, imageLoadDelay: 1200, imageTextDelay: 250, restoreDelay: 150, emojiProbability: 80 });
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
let expandedEditorSource = null;
let syncCodeExpiresAt = 0;
let syncCodeTimer = null;
let syncPairingPollTimer = null;
let pairingMemberIds = new Set();
let syncGroups = [];
let pendingRemoteState = null;
let pairingGroupId = null;
let pendingLeaveGroupId = null;
const SYNC_CODE_LIFETIME_MS = 5 * 60 * 1000;
const $ = id => document.getElementById(id);

function newId() { return crypto.randomUUID(); }
function currentProfile() { return state.profiles.find(profile => profile.id === selectedProfileId); }
function ensureProfileShape(profile) {
  profile.buttons = Array.isArray(profile.buttons) ? profile.buttons : [];
  if (!Object.hasOwn(profile, 'syncGroupId')) profile.syncGroupId = profile.buttons.find(button => button.syncGroupId)?.syncGroupId || null;
  const legacyAutoSend = profile.settings?.autoSend === true;
  profile.buttons.forEach(button => {
    if (!button.id) button.id = newId();
    delete button.syncGroupId;
    delete button.syncEnabled;
    if (typeof button.autoSend !== 'boolean') button.autoSend = legacyAutoSend;
    if (!['enter', 'ctrl_enter'].includes(button.autoSendMode)) button.autoSendMode = 'enter';
  });
  profile.settings = { ...DEFAULT_PROFILE_SETTINGS, ...(profile.settings || {}) };
  delete profile.settings.autoSend;
  return profile;
}
function defaultGreeting() {
  return { morning: ['Buenos días'], afternoon: ['Buenas tardes'], night: ['Buenas noches'], emojis: ['🙂', '👋', '✨'], emojiProbability: 80 };
}
function ensureGreeting(button) { button.greeting = { ...defaultGreeting(), ...(button.greeting || {}) }; return button.greeting; }
function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}
function highlightedTemplate(value) {
  return escapeHtml(value).replace(/\{(?:clip|hora|antes|hm|hma|nl|portapapeles|hora anterior)\}/g, token => {
    const name = token.slice(1, -1).replaceAll(' ', '-');
    return `<mark class="template-token token-${name}">${token}</mark>`;
  }) + '\n';
}
function setupTemplateEditor(card) {
  const textarea = card.querySelector('[data-field="variants"]');
  const highlight = card.querySelector('.template-highlight');
  const refresh = () => { highlight.innerHTML = highlightedTemplate(textarea.value); };
  textarea.addEventListener('input', refresh);
  textarea.addEventListener('scroll', () => {
    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;
  });
  textarea.addEventListener('keydown', event => {
    if (event.ctrlKey && event.key === 'F2') {
      event.preventDefault();
      openExpandedTextEditor(textarea, true);
    }
  });
  refresh();
}

function showVariableTooltip(button) {
  const tooltip = $('variableTooltip');
  $('variableTooltipToken').textContent = button.dataset.insertVariable;
  $('variableTooltipTitle').textContent = button.dataset.tooltipTitle;
  $('variableTooltipText').textContent = button.dataset.tooltip;
  $('variableTooltipExample').textContent = button.dataset.tooltipExample || '';
  tooltip.dataset.token = button.dataset.token;
  tooltip.classList.add('visible'); tooltip.setAttribute('aria-hidden', 'false');
  const anchor = button.getBoundingClientRect();
  const tooltipWidth = 270; const margin = 12;
  const left = Math.min(window.innerWidth - tooltipWidth - margin, Math.max(margin, anchor.right - tooltipWidth));
  tooltip.style.left = `${left}px`; tooltip.style.top = `${Math.max(margin, anchor.top - tooltip.offsetHeight - 10)}px`;
}
function hideVariableTooltip() { const tooltip = $('variableTooltip'); tooltip.classList.remove('visible'); tooltip.setAttribute('aria-hidden', 'true'); }

function selectedText(textarea) {
  return textarea.value.slice(textarea.selectionStart, textarea.selectionEnd);
}

function openExpandedTextEditor(source, useSelection = false) {
  expandedEditorSource = source;
  $('expandedTextEditor').value = source.value;
  $('replaceFindInput').value = useSelection ? selectedText(source) : '';
  $('replaceWithInput').value = '';
  $('replaceResult').textContent = useSelection && $('replaceFindInput').value
    ? `Listo para cambiar “${$('replaceFindInput').value}” en todas sus apariciones.`
    : 'Seleccioná texto dentro del editor y pulsá Ctrl+F2 para buscarlo.';
  $('textEditorDialog').classList.remove('hidden');
  if ($('replaceFindInput').value) $('replaceWithInput').focus();
  else $('expandedTextEditor').focus();
}

function closeExpandedTextEditor() {
  $('textEditorDialog').classList.add('hidden');
  expandedEditorSource = null;
}

function prepareExpandedReplacement() {
  const selection = selectedText($('expandedTextEditor'));
  if (!selection) return;
  $('replaceFindInput').value = selection;
  $('replaceResult').textContent = `Listo para cambiar “${selection}” en todas sus apariciones.`;
  $('replaceWithInput').focus();
}

function replaceAllExpandedText() {
  const find = $('replaceFindInput').value;
  if (!find) {
    $('replaceResult').textContent = 'Primero seleccioná o escribí el texto que querés cambiar.';
    $('replaceFindInput').focus();
    return;
  }
  const editor = $('expandedTextEditor');
  const occurrences = editor.value.split(find).length - 1;
  if (!occurrences) {
    $('replaceResult').textContent = 'No hay coincidencias exactas en este contenido.';
    return;
  }
  editor.value = editor.value.split(find).join($('replaceWithInput').value);
  $('replaceResult').textContent = `${occurrences} ${occurrences === 1 ? 'coincidencia reemplazada' : 'coincidencias reemplazadas'}.`;
  editor.focus();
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

function renderSyncCodeExpiry() {
  const remaining = Math.max(0, syncCodeExpiresAt - Date.now());
  const ratio = syncCodeExpiresAt ? remaining / SYNC_CODE_LIFETIME_MS : 0;
  const seconds = Math.ceil(remaining / 1000);
  $('syncExpiryBar').style.transform = `scaleX(${ratio})`;
  $('syncExpiryTime').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  if (remaining > 0) { $('syncExpiryLabel').textContent = 'Código válido durante'; return; }
  clearInterval(syncCodeTimer); syncCodeTimer = null;
  clearInterval(syncPairingPollTimer); syncPairingPollTimer = null;
  if (syncCodeExpiresAt) {
    $('syncGeneratedCode').textContent = 'CÓDIGO VENCIDO';
    $('syncExpiryLabel').textContent = 'Generá uno nuevo';
    $('syncCodeHint').textContent = 'Este código ya no puede utilizarse.';
  }
}

function pairingMembers(groupId, groups = syncGroups) {
  return groups.find(group => group.id === groupId)?.members || [];
}

function resetSyncCreatePanel() {
  clearInterval(syncCodeTimer); syncCodeTimer = null;
  clearInterval(syncPairingPollTimer); syncPairingPollTimer = null;
  pairingGroupId = null; pairingMemberIds = new Set(); syncCodeExpiresAt = 0;
  $('syncCreatePanel').classList.remove('pairing-complete');
  $('syncNewGroupName').disabled = false; $('syncNewGroupName').value = '';
  $('syncGeneratedCode').textContent = 'ZHK · · · · · ·';
  $('copySyncCodeBtn').classList.add('hidden');
  $('syncExpiryLabel').textContent = 'Generá un código temporal';
  $('syncExpiryTime').textContent = '05:00'; $('syncExpiryBar').style.transform = 'scaleX(0)';
  $('syncCodeHint').textContent = 'Las PCs de otros grupos no tendrán acceso.';
  $('generatePairCodeBtn').textContent = 'Crear grupo y generar código';
}

async function checkPairingConnection() {
  if (!pairingGroupId || Date.now() >= syncCodeExpiresAt) return;
  try {
    const status = await window.api.getSyncStatus();
    const members = pairingMembers(pairingGroupId, status.groups || []);
    const connected = members.find(member => !pairingMemberIds.has(member.id));
    renderSyncStatus(status);
    if (!connected) return;
    pairingMemberIds = new Set(members.map(member => member.id));
    clearInterval(syncCodeTimer); syncCodeTimer = null;
    clearInterval(syncPairingPollTimer); syncPairingPollTimer = null;
    $('syncCreatePanel').classList.add('pairing-complete');
    $('syncGeneratedCode').textContent = 'PC CONECTADA';
    $('syncExpiryLabel').textContent = 'Vinculación completada';
    $('syncExpiryTime').textContent = '✓';
    $('syncExpiryBar').style.transform = 'scaleX(1)';
    $('syncCodeHint').textContent = `${connected.name || 'La otra PC'} ya forma parte de ${groupName(pairingGroupId)}.`;
    showToast(`¡${connected.name || 'La otra PC'} se conectó correctamente!`);
  } catch { /* Se reintenta mientras el código siga vigente. */ }
}

async function generateSyncCode(groupId = null) {
  pairingGroupId = groupId;
  document.querySelectorAll('[data-sync-mode]').forEach(option => option.classList.toggle('active', option.dataset.syncMode === 'create'));
  $('syncCreatePanel').classList.remove('hidden'); $('syncJoinPanel').classList.add('hidden');
  if (groupId) { $('syncNewGroupName').value = groupName(groupId); $('syncNewGroupName').disabled = true; }
  $('generatePairCodeBtn').disabled = true;
  $('generatePairCodeBtn').textContent = 'Generando…';
  $('syncCreatePanel').classList.remove('pairing-complete');
  try {
    const name = $('syncNewGroupName')?.value.trim() || `Grupo ${syncGroups.length + 1}`;
    const result = await window.api.createSyncCode({ groupId, name });
    pairingGroupId = result.group_id;
    const status = await window.api.getSyncStatus();
    renderSyncStatus(status);
    pairingMemberIds = new Set(pairingMembers(pairingGroupId, status.groups || []).map(member => member.id));
    $('syncNewGroupName').disabled = true;
    $('syncGeneratedCode').textContent = result.code;
    $('copySyncCodeBtn').classList.remove('hidden');
    $('syncCodeHint').textContent = 'Ingresá este código en la otra PC. Solo puede utilizarse una vez.';
    syncCodeExpiresAt = new Date(result.expires_at).getTime();
    clearInterval(syncCodeTimer); clearInterval(syncPairingPollTimer);
    renderSyncCodeExpiry(); syncCodeTimer = setInterval(renderSyncCodeExpiry, 250);
    syncPairingPollTimer = setInterval(checkPairingConnection, 2000);
  } catch (error) { showToast(error.message || 'No se pudo generar el código.', 'error'); }
  finally { $('generatePairCodeBtn').disabled = false; $('generatePairCodeBtn').textContent = 'Generar otro código'; }
}

function renderSyncStatus(next) {
  const linked = next?.linked === true;
  const previousGroups = JSON.stringify(syncGroups);
  if (Array.isArray(next?.groups)) syncGroups = next.groups;
  $('syncSidebarTitle').textContent = linked ? 'PCs sincronizadas' : 'Sincronizar PCs';
  $('syncSidebarDetail').textContent = next?.detail || (linked ? 'Sincronizado con Supabase' : 'Guardado local · Todo queda en tu PC');
  $('syncDevicesBtn').classList.toggle('sync-linked', linked);
  $('syncStatusTitle').textContent = linked ? `${syncGroups.length} grupo${syncGroups.length === 1 ? '' : 's'} disponible${syncGroups.length === 1 ? '' : 's'}` : 'Guardado local activo';
  $('syncStatusDetail').textContent = linked ? 'Cada perfil completo se guarda en el grupo que elijas.' : 'Todos los perfiles nuevos quedan solo en esta PC.';
  $('syncConnectionDetail').textContent = next?.status === 'error'
    ? `Error de conexión: ${next.detail}`
    : linked ? `Supabase conectado · Dispositivo ${next.deviceName || 'actual'}` : 'Supabase configurado · Esta PC todavía no está vinculada.';
  const legacyCount = Array.isArray(next?.legacyProfileIds) ? next.legacyProfileIds.length : 0;
  $('cleanupLegacySyncBtn').classList.toggle('hidden', legacyCount === 0);
  $('cleanupLegacySyncDetail').textContent = `${legacyCount} perfil${legacyCount === 1 ? '' : 'es'} de una conexión anterior permanece${legacyCount === 1 ? '' : 'n'} en esta PC.`;
  renderSyncGroups();
  if (previousGroups !== JSON.stringify(syncGroups) && currentProfile()) { populateProfileSyncGroup(currentProfile()); renderProfiles(); renderPreview(); }
}

function groupName(groupId) { return syncGroups.find(group => group.id === groupId)?.name || 'Grupo no disponible'; }
function syncGroupOptions(selected) {
  const unavailable = selected && !syncGroups.some(group => group.id === selected) ? `<option value="${escapeHtml(selected)}" selected disabled>Grupo no disponible</option>` : '';
  return `<option value="" ${!selected ? 'selected' : ''}>Solo en esta PC</option>${unavailable}${syncGroups.map(group => `<option value="${escapeHtml(group.id)}" ${selected === group.id ? 'selected' : ''}>${escapeHtml(group.name)} · ${group.members?.length || 1} PC</option>`).join('')}`;
}
function populateProfileSyncGroup(profile) {
  $('profileSyncGroup').innerHTML = syncGroupOptions(profile?.syncGroupId);
  $('profileSyncGroup').value = profile?.syncGroupId || '';
}
function renderSyncGroups() {
  if (!$('syncGroupsList')) return;
  $('syncGroupsList').innerHTML = syncGroups.length ? syncGroups.map(group => { const members = group.members || []; return `<div class="sync-group-row ${members.length > 1 ? 'has-linked-pcs' : ''}"><div><span class="sync-group-title"><strong>${escapeHtml(group.name)}</strong><b>${members.length} PC${members.length === 1 ? '' : 's'}</b></span><small>${members.map(member => escapeHtml(member.name)).join(' · ')}</small></div><div class="sync-group-actions"><button type="button" class="button" data-share-group="${escapeHtml(group.id)}">Generar código</button><button type="button" class="button danger" data-leave-group="${escapeHtml(group.id)}">Desvincular</button></div></div>`; }).join('') : '<div class="sync-groups-empty">Todavía no pertenecés a ningún grupo.</div>';
  $('syncGroupsList').querySelectorAll('[data-share-group]').forEach(button => button.onclick = () => generateSyncCode(button.dataset.shareGroup));
  $('syncGroupsList').querySelectorAll('[data-leave-group]').forEach(button => button.onclick = () => {
    pendingLeaveGroupId = button.dataset.leaveGroup;
    $('leaveGroupName').textContent = groupName(pendingLeaveGroupId);
    $('leaveGroupDialog').classList.remove('hidden');
  });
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
    state.profiles.forEach(ensureProfileShape);
    renderProfiles();
    if (state.profiles.length) selectProfile(state.profiles[0].id);
    updateShell();
    updateState = await window.api.getUpdateState();
    renderUpdateState();
    renderSyncStatus(await window.api.getSyncStatus());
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
  $('reloadBtn').disabled = !profile || runtimeState === 'stopped';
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
    const shared = Boolean(profile.syncGroupId);
    button.innerHTML = `<i class="profile-sync-dot ${shared ? '' : 'local'}" title="${shared ? `Grupo: ${groupName(profile.syncGroupId)}` : 'Solo local'}"></i><span class="profile-name-scroll"><span>${escapeHtml(profile.name || 'Sin nombre')}</span></span>`;
    button.onclick = () => selectProfile(profile.id);
    $('profilesList').appendChild(button);
    requestAnimationFrame(() => {
      const viewport = button.querySelector('.profile-name-scroll');
      const text = viewport.querySelector('span');
      const distance = Math.max(0, text.scrollWidth - viewport.clientWidth);
      if (distance > 2) {
        viewport.style.setProperty('--profile-marquee-distance', `${distance}px`);
        viewport.classList.add('marquee');
      }
    });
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
  populateProfileSyncGroup(profile);
  renderProfileSyncState(profile);
  populateProfileSettings(profile);
  buttonSearchQuery = '';
  $('buttonSearchInput').value = '';
  $('buttonSearchBar').classList.add('hidden');
  renderProfiles();
  renderButtons();
  renderPreview();
  setDirty(false);
}

function createProfile() {
  const profile = { id: newId(), name: `Perfil ${state.profiles.length + 1}`, version: 1, syncGroupId: null, settings: { ...DEFAULT_PROFILE_SETTINGS }, buttons: [] };
  state.profiles.push(profile);
  selectProfile(profile.id);
  setDirty(true);
  $('profileName').focus();
  $('profileName').select();
}

const SETTINGS_FIELDS = {
  settingBeforePasteDelay: 'beforePasteDelay', settingTextMinDelay: 'textMinDelay', settingTextMaxDelay: 'textMaxDelay',
  settingImageClipboardDelay: 'imageClipboardDelay', settingImageLoadDelay: 'imageLoadDelay', settingImageTextDelay: 'imageTextDelay', settingRestoreDelay: 'restoreDelay'
};

function populateProfileSettings(profile) {
  ensureProfileShape(profile);
  $('settingSendMode').value = profile.settings.sendMode;
  Object.entries(SETTINGS_FIELDS).forEach(([id, key]) => { $(id).value = profile.settings[key]; });
}

function updateProfileSetting(key, value) {
  const profile = currentProfile(); if (!profile) return;
  profile.settings[key] = value; setDirty(true);
}

function renderProfileSyncState(profile) {
  const shared = Boolean(profile?.syncGroupId);
  $('profileSyncControl').classList.toggle('shared', shared);
  $('profileSyncGroup').setAttribute('aria-label', shared ? `Perfil sincronizado con ${groupName(profile.syncGroupId)}` : 'Perfil guardado solo en esta PC');
}

function commitNewAction(hotkey) {
  const profile = currentProfile();
  if (!profile) return;
  profile.buttons.unshift({ id: newId(), label: 'Nueva acción', hotkey, action: 'text', autoSend: false, autoSendMode: 'enter', variants: ['Mensaje de ejemplo'], imagePath: 'C:\\RUTA\\BONO.jpg' });
  buttonSearchQuery = '';
  $('buttonSearchInput').value = '';
  renderButtons();
  renderPreview();
  setDirty(true);
  updateShell();
  $('buttonsList').firstElementChild?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      button.label, button.hotkey, actionDescription(button.action), ...(button.variants || []), button.imagePath, JSON.stringify(button.greeting || {})
    ].join(' ')).includes(normalizedQuery));
  if (!visibleButtons.length && normalizedQuery) {
    const empty = document.createElement('div'); empty.className = 'search-empty';
    empty.innerHTML = `<strong>No encontramos botones</strong><span>Probá con otro nombre, atajo, acción o mensaje.</span>`;
    $('buttonsList').appendChild(empty); return;
  }
  visibleButtons.forEach(({ button, index }) => {
    const greeting = ensureGreeting(button);
    const card = document.createElement('article');
    card.className = 'action-card';
    card.dataset.buttonId = button.id;
    card.innerHTML = `
      <div class="action-card-header"><div class="action-index"><span>${index + 1}</span> Acción</div><button class="button danger remove-action">Eliminar</button></div>
      <div class="form-grid"><div><label>Nombre visible</label><input data-field="label" value="${escapeHtml(button.label || '')}" placeholder="Ej: Extra activo"></div><div><label>Atajo AHK</label><div class="hotkey-input-row"><input data-field="hotkey" value="${escapeHtml(button.hotkey || '')}" readonly><button type="button" class="button capture-hotkey">⌨ Cambiar</button></div><small class="field-hint">Capturado y convertido automáticamente para AHK.</small></div></div>
      <div class="form-grid equal"><div><label>Qué debe hacer</label><select data-field="action"><optgroup label="Contenido"><option value="text" ${button.action === 'text' ? 'selected' : ''}>Enviar texto aleatorio</option><option value="image_text" ${button.action === 'image_text' ? 'selected' : ''}>Pegar imagen + texto</option><option value="greeting_time" ${button.action === 'greeting_time' ? 'selected' : ''}>Saludo según horario + emoji</option></optgroup><optgroup label="Control de AutoHotkey"><option value="reload_script" ${button.action === 'reload_script' ? 'selected' : ''}>Recargar este script · Reload</option><option value="exit_script" ${button.action === 'exit_script' ? 'selected' : ''}>Cerrar este script · ExitApp</option><option value="pause_script" ${button.action === 'pause_script' ? 'selected' : ''}>Pausar o reanudar · Pause</option><option value="suspend_hotkeys" ${button.action === 'suspend_hotkeys' ? 'selected' : ''}>Suspender o activar atajos · Suspend</option><option value="custom_ahk" ${button.action === 'custom_ahk' ? 'selected' : ''}>Código AHK personalizado</option><option value="no_action" ${button.action === 'no_action' ? 'selected' : ''}>Reservar atajo · Sin acción</option></optgroup></select><small class="field-hint action-hint">${escapeHtml(actionDescription(button.action))}</small></div><div class="image-field ${button.action === 'image_text' ? '' : 'hidden'}"><label>Imagen que se enviará</label><div class="image-picker-row"><input data-field="imagePath" value="${escapeHtml(button.imagePath || '')}" placeholder="Ninguna imagen seleccionada" readonly><button type="button" class="button choose-image">▧ Elegir imagen</button></div></div></div>
      <div class="action-autosend ${['text', 'image_text', 'greeting_time'].includes(button.action) ? '' : 'hidden'}"><label class="toggle-card"><div><span>Enviar automáticamente esta barra</span><small>Envía después de completar solamente esta acción.</small></div><input data-field="autoSend" type="checkbox" ${button.autoSend === true ? 'checked' : ''}><span class="toggle-track"></span></label><label class="autosend-key ${button.autoSend === true ? '' : 'hidden'}"><span>Combinación para enviar</span><select data-field="autoSendMode"><option value="enter" ${button.autoSendMode !== 'ctrl_enter' ? 'selected' : ''}>Enter</option><option value="ctrl_enter" ${button.autoSendMode === 'ctrl_enter' ? 'selected' : ''}>Ctrl + Enter</option></select></label></div>
      <div class="variants-field ${['text', 'image_text'].includes(button.action) ? '' : 'hidden'}"><div class="message-label-row"><label>Mensajes posibles · cada línea es una opción aleatoria</label><div class="message-tools"><button type="button" class="expand-text-button" title="Abrir editor ampliado">⛶ Editar en grande</button><div class="quick-variables" aria-label="Insertar variable"><button type="button" data-token="clip" data-insert-variable="{clip}" data-tooltip-title="Portapapeles" data-tooltip="Inserta el texto que tengas copiado." data-tooltip-example="Ejemplo · Juan" aria-label="Insertar contenido del portapapeles">{clip}</button><button type="button" data-token="hora" data-insert-variable="{hora}" data-tooltip-title="Hora actual" data-tooltip="Inserta la hora actual redondeada." data-tooltip-example="Ejemplo · 21:00" aria-label="Insertar hora actual redondeada">{hora}</button><button type="button" data-token="antes" data-insert-variable="{antes}" data-tooltip-title="Hora anterior" data-tooltip="Inserta una hora antes, redondeada." data-tooltip-example="Ejemplo · 20:00" aria-label="Insertar hora anterior redondeada">{antes}</button><button type="button" data-token="hm" data-insert-variable="{hm}" data-tooltip-title="Hora y minuto" data-tooltip="Inserta la hora y los minutos actuales." data-tooltip-example="Ejemplo · 21:37" aria-label="Insertar hora y minuto actuales">{hm}</button><button type="button" data-token="hma" data-insert-variable="{hma}" data-tooltip-title="Hora y minuto anteriores" data-tooltip="Inserta la hora exacta de una hora antes." data-tooltip-example="Ejemplo · 20:37" aria-label="Insertar hora y minuto anteriores">{hma}</button><button type="button" data-token="nl" data-insert-variable="{nl}" data-tooltip-title="Salto de línea" data-tooltip="Baja a otra línea sin crear una variante aleatoria." data-tooltip-example="Útil para mensajes de varias líneas" aria-label="Insertar salto de línea">{nl}</button></div></div></div><div class="template-editor"><pre class="template-highlight" aria-hidden="true"></pre><textarea data-field="variants" placeholder="Escribí al menos un mensaje" spellcheck="false">${escapeHtml((button.variants || []).join('\n'))}</textarea></div><small class="field-hint">Usá {nl} si querés un salto dentro del mismo mensaje. Seleccioná texto y pulsá Ctrl+F2 para cambiar todas sus coincidencias.</small></div>
      <div class="custom-ahk-field ${button.action === 'custom_ahk' ? '' : 'hidden'}"><label>Código conservado de esta acción</label><textarea data-field="rawAhk" spellcheck="false" placeholder="Código AutoHotkey v2">${escapeHtml(button.rawAhk || '')}</textarea><small class="field-hint">ZeroHK conserva este bloque porque no puede convertirlo a controles visuales sin cambiar su comportamiento.</small></div>
      <div class="greeting-fields ${button.action === 'greeting_time' ? '' : 'hidden'}">
        <div class="greeting-grid"><div><label>Buenos días · uno por línea</label><textarea data-greeting="morning">${escapeHtml(greeting.morning.join('\n'))}</textarea></div><div><label>Buenas tardes · uno por línea</label><textarea data-greeting="afternoon">${escapeHtml(greeting.afternoon.join('\n'))}</textarea></div><div><label>Buenas noches · uno por línea</label><textarea data-greeting="night">${escapeHtml(greeting.night.join('\n'))}</textarea></div></div>
        <div class="greeting-options"><div><label>Emojis · separados por espacios</label><input data-greeting="emojis" value="${escapeHtml(greeting.emojis.join(' '))}"></div><div><label>Probabilidad de emoji</label><div class="number-unit"><input data-greeting="emojiProbability" type="number" min="0" max="100" value="${greeting.emojiProbability}"><b>%</b></div></div></div>
      </div>`;
    setupTemplateEditor(card);
    card.querySelectorAll('[data-field]').forEach(input => {
      input.addEventListener('input', () => {
        button[input.dataset.field] = input.dataset.field === 'variants'
          ? input.value.split('\n').map(value => value.trim()).filter(Boolean)
          : input.type === 'checkbox' ? input.checked : input.value;
        if (input.dataset.field === 'action') {
          card.querySelector('.image-field').classList.toggle('hidden', input.value !== 'image_text');
          card.querySelector('.variants-field').classList.toggle('hidden', !['text', 'image_text'].includes(input.value));
          card.querySelector('.greeting-fields').classList.toggle('hidden', input.value !== 'greeting_time');
          card.querySelector('.custom-ahk-field').classList.toggle('hidden', input.value !== 'custom_ahk');
          card.querySelector('.action-autosend').classList.toggle('hidden', !['text', 'image_text', 'greeting_time'].includes(input.value));
          card.querySelector('.action-hint').textContent = actionDescription(input.value);
        }
        if (input.dataset.field === 'autoSend') card.querySelector('.autosend-key').classList.toggle('hidden', !input.checked);
        setDirty(true);
        renderPreview();
        updateShell();
      });
    });
    card.querySelector('select[data-field="action"]').addEventListener('pointerdown', event => reserveDropdownSpace(event.currentTarget), { capture: true });
    card.querySelectorAll('[data-greeting]').forEach(input => input.addEventListener('input', () => {
      const field = input.dataset.greeting;
      if (field === 'emojiProbability') greeting[field] = Math.max(0, Math.min(100, Number.parseInt(input.value, 10) || 0));
      else if (field === 'emojis') greeting[field] = input.value.split(/\s+/).filter(Boolean);
      else greeting[field] = input.value.split('\n').map(value => value.trim()).filter(Boolean);
      setDirty(true);
    }));
    card.querySelectorAll('[data-insert-variable]').forEach(variableButton => variableButton.addEventListener('click', () => {
      const textarea = card.querySelector('[data-field="variants"]');
      const token = variableButton.dataset.insertVariable;
      textarea.setRangeText(token, textarea.selectionStart, textarea.selectionEnd, 'end');
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      textarea.focus();
    }));
    card.querySelectorAll('[data-insert-variable]').forEach(variableButton => {
      variableButton.addEventListener('mouseenter', () => showVariableTooltip(variableButton));
      variableButton.addEventListener('mouseleave', hideVariableTooltip);
      variableButton.addEventListener('focus', () => showVariableTooltip(variableButton));
      variableButton.addEventListener('blur', hideVariableTooltip);
      variableButton.addEventListener('mousedown', hideVariableTooltip);
    });
    card.querySelector('.expand-text-button').onclick = () => openExpandedTextEditor(card.querySelector('[data-field="variants"]'));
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

function reserveDropdownSpace(select) {
  const workspace = document.querySelector('.workspace');
  if (!workspace) return;
  const rect = select.getBoundingClientRect();
  const desiredSpace = 360;
  const availableSpace = window.innerHeight - rect.bottom - 18;
  if (availableSpace < desiredSpace) workspace.scrollTop += desiredSpace - availableSpace;
}

function renderPreview() {
  const profile = currentProfile();
  $('preview').replaceChildren();
  if (!profile?.buttons.length) {
    const empty = document.createElement('div'); empty.className = 'preview-empty'; empty.textContent = 'Las acciones aparecerán aquí.'; $('preview').appendChild(empty); return;
  }
  profile.buttons.forEach(button => {
    const element = document.createElement('button'); element.type = 'button'; element.className = 'preview-button';
    const shared = Boolean(profile.syncGroupId);
    element.classList.toggle('preview-local', !shared);
    element.innerHTML = `<i class="preview-sync-indicator" aria-hidden="true"></i><strong class="preview-label"><span>${escapeHtml(button.label || 'Acción')}</span></strong><small>${escapeHtml(button.hotkey || 'sin atajo')}</small>`;
    element.title = `${shared ? `Grupo: ${groupName(profile.syncGroupId)}` : 'Solo local'} · Ir a ${button.label || 'esta acción'}`;
    element.addEventListener('click', () => focusActionCard(button.id));
    $('preview').appendChild(element);
    requestAnimationFrame(() => {
      const label = element.querySelector('.preview-label');
      const text = label.querySelector('span');
      const distance = Math.max(0, text.scrollWidth - label.clientWidth);
      if (distance > 2) {
        label.style.setProperty('--marquee-distance', `${distance}px`);
        label.classList.add('marquee');
      }
    });
  });
}

function focusActionCard(buttonId) {
  if (buttonSearchQuery) {
    buttonSearchQuery = '';
    $('buttonSearchInput').value = '';
    renderButtons();
  }
  const card = [...document.querySelectorAll('.action-card')].find(element => element.dataset.buttonId === buttonId);
  if (!card) return;
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.remove('action-card-target');
  requestAnimationFrame(() => card.classList.add('action-card-target'));
  setTimeout(() => card.classList.remove('action-card-target'), 1800);
}

function actionDescription(action) {
  return ({
    text: 'Elige y escribe una variante al azar.',
    image_text: 'Pega la imagen elegida y después escribe una variante.',
    greeting_time: 'Elige un saludo por horario y agrega un emoji según su probabilidad.',
    reload_script: 'Vuelve a cargar el archivo AHK y aplica sus cambios.',
    exit_script: 'Cierra completamente este script AHK.',
    pause_script: 'Alterna entre ejecución pausada y reanudada.',
    suspend_hotkeys: 'Desactiva o reactiva todos los atajos del script.',
    custom_ahk: 'Conserva y ejecuta una acción importada que no puede traducirse a controles visuales.',
    no_action: 'Reserva la combinación sin ejecutar ninguna acción.'
  })[action] || '';
}

function validateProfile(profile) {
  if (!profile.name?.trim()) return 'Escribí un nombre para el perfil.';
  if (!profile.buttons.length) return 'Agregá al menos una acción antes de generar el AHK.';
  for (const [index, button] of profile.buttons.entries()) {
    if (!button.hotkey?.trim()) return `La acción ${index + 1} necesita un atajo.`;
    if (!window.ZeroHKHotkey.isComplete(button.hotkey)) return `El atajo de la acción ${index + 1} está incompleto. Elegí una tecla final además de los modificadores.`;
    if (['text', 'image_text'].includes(button.action) && !button.variants?.length) return `La acción ${index + 1} necesita al menos un mensaje.`;
    if (button.action === 'image_text' && !button.imagePath?.trim()) return `La acción ${index + 1} necesita la ruta de una imagen.`;
    if (button.action === 'custom_ahk' && !button.rawAhk?.trim()) return `La acción ${index + 1} necesita código AHK personalizado.`;
    if (button.action === 'greeting_time') {
      const greeting = ensureGreeting(button);
      if (!greeting.morning.length || !greeting.afternoon.length || !greeting.night.length) return `La acción ${index + 1} necesita saludos para mañana, tarde y noche.`;
    }
  }
  const hotkeys = profile.buttons.map(button => button.hotkey.trim().toLowerCase());
  if (new Set(hotkeys).size !== hotkeys.length) return 'Hay atajos repetidos. Cada acción debe usar uno diferente.';
  return null;
}

async function save(showMessage = true, options = {}) {
  const profile = currentProfile();
  if (profile) profile.version = (profile.version || 0) + 1;
  try {
    const result = await window.api.saveProfiles(state, options); setDirty(false);
    if (showMessage) showToast(result?.sync?.imageCount ? `${result.sync.imageCount} imagen${result.sync.imageCount === 1 ? '' : 'es'} sincronizada${result.sync.imageCount === 1 ? '' : 's'} correctamente.` : 'Cambios guardados correctamente.');
    return true;
  } catch (error) {
    if (/Otra PC modificó|CONFLICT/i.test(error.message || '')) {
      try { const remote = await window.api.pullSyncState(); pendingRemoteState = remote.state; $('syncConflictDialog').classList.remove('hidden'); } catch {}
    }
    showToast(error.message || 'No se pudo guardar.', 'error'); return false;
  }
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
    ensureProfileShape(imported);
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
$('syncDevicesBtn').onclick = () => $('syncDialog').classList.remove('hidden');
$('closeSyncDialogBtn').onclick = () => $('syncDialog').classList.add('hidden');
$('cancelSyncDialogBtn').onclick = () => $('syncDialog').classList.add('hidden');
$('cancelLeaveGroupBtn').onclick = () => { pendingLeaveGroupId = null; $('leaveGroupDialog').classList.add('hidden'); };
$('cleanupLegacySyncBtn').onclick = () => $('cleanupLegacyDialog').classList.remove('hidden');
$('cancelCleanupLegacyBtn').onclick = () => $('cleanupLegacyDialog').classList.add('hidden');
$('confirmCleanupLegacyBtn').onclick = async () => {
  $('confirmCleanupLegacyBtn').disabled = true; $('confirmCleanupLegacyBtn').textContent = 'Quitando…';
  try {
    const result = await window.api.cleanupLegacySync();
    state = result.state; state.profiles.forEach(ensureProfileShape);
    if (!state.profiles.some(profile => profile.id === selectedProfileId)) selectedProfileId = state.profiles[0]?.id || null;
    $('cleanupLegacyDialog').classList.add('hidden'); $('cleanupLegacySyncBtn').classList.add('hidden');
    renderProfiles(); if (selectedProfileId) selectProfile(selectedProfileId); else updateShell();
    showToast(`${result.removed} perfil${result.removed === 1 ? '' : 'es'} anterior${result.removed === 1 ? '' : 'es'} eliminado${result.removed === 1 ? '' : 's'}.`);
  } catch (error) { showToast(error.message || 'No se pudieron quitar los perfiles anteriores.', 'error'); }
  finally { $('confirmCleanupLegacyBtn').disabled = false; $('confirmCleanupLegacyBtn').textContent = 'Quitar perfiles anteriores'; }
};
$('confirmLeaveGroupBtn').onclick = async () => {
  if (!pendingLeaveGroupId) return;
  $('confirmLeaveGroupBtn').disabled = true; $('confirmLeaveGroupBtn').textContent = 'Desvinculando…';
  try {
    const result = await window.api.leaveSyncGroup(pendingLeaveGroupId);
    syncGroups = result.groups || []; state = result.state; state.profiles.forEach(ensureProfileShape); pendingLeaveGroupId = null;
    $('leaveGroupDialog').classList.add('hidden'); renderSyncStatus({ linked: syncGroups.length > 0, groups: syncGroups, detail: syncGroups.length ? `${syncGroups.length} grupos conectados` : 'Sin grupos · Todo queda en esta PC' });
    renderProfiles(); if (selectedProfileId) selectProfile(selectedProfileId); showToast('PC desvinculada. Sus barras ahora son locales.');
  } catch (error) { showToast(error.message || 'No se pudo desvincular esta PC.', 'error'); }
  finally { $('confirmLeaveGroupBtn').disabled = false; $('confirmLeaveGroupBtn').textContent = 'Desvincular esta PC'; }
};
$('generatePairCodeBtn').onclick = () => generateSyncCode(pairingGroupId);
$('copySyncCodeBtn').onclick = async () => {
  const code = $('syncGeneratedCode').textContent.trim();
  if (!/^ZHK-\d{3}-\d{3}$/.test(code)) return;
  try {
    await window.api.copyText(code);
    $('copySyncCodeBtn').classList.add('copied'); $('copySyncCodeBtn').innerHTML = '<span>✓</span> Copiado';
    showToast('Código copiado.');
    setTimeout(() => { $('copySyncCodeBtn').classList.remove('copied'); $('copySyncCodeBtn').innerHTML = '<span>⧉</span> Copiar'; }, 1600);
  } catch (error) { showToast(error?.message || 'No se pudo copiar el código.', 'error'); }
};
$('syncPairCode').addEventListener('input', event => {
  let value = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (value.startsWith('ZHK')) value = `ZHK-${value.slice(3, 6)}${value.length > 6 ? `-${value.slice(6, 9)}` : ''}`;
  event.target.value = value.slice(0, 11);
  $('joinSyncBtn').disabled = !/^ZHK-\d{3}-\d{3}$/.test(event.target.value);
});
$('joinSyncBtn').onclick = async () => {
  $('joinSyncBtn').disabled = true; $('joinSyncBtn').textContent = 'Conectando…';
  try {
    const result = await window.api.joinSyncWorkspace($('syncPairCode').value);
    state = result.state; state.profiles.forEach(ensureProfileShape);
    renderProfiles();
    if (state.profiles.length) selectProfile(state.profiles[0].id); else updateShell();
    $('syncDialog').classList.add('hidden');
    showToast(`PC vinculada: ${result.deviceName}`);
  } catch (error) {
    const message = String(error?.message || '').replace(/^Error invoking remote method 'sync:join':\s*/i, '') || 'Código inválido o vencido.';
    $('syncJoinHint').textContent = message;
    showToast(message, 'error');
  } finally { $('joinSyncBtn').textContent = 'Conectar esta PC'; $('joinSyncBtn').disabled = !/^ZHK-\d{3}-\d{3}$/.test($('syncPairCode').value); }
};
document.querySelectorAll('[data-sync-mode]').forEach(button => button.addEventListener('click', () => {
  const joining = button.dataset.syncMode === 'join';
  if (!joining) resetSyncCreatePanel();
  document.querySelectorAll('[data-sync-mode]').forEach(option => option.classList.toggle('active', option === button));
  $('syncCreatePanel').classList.toggle('hidden', joining);
  $('syncJoinPanel').classList.toggle('hidden', !joining);
  if (joining) $('syncPairCode').focus();
}));
$('closeHotkeyBtn').onclick = closeHotkeyPicker;
$('closeTextEditorBtn').onclick = closeExpandedTextEditor;
$('cancelTextEditorBtn').onclick = closeExpandedTextEditor;
$('replaceAllBtn').onclick = replaceAllExpandedText;
$('expandedTextEditor').addEventListener('keydown', event => {
  if (event.ctrlKey && event.key === 'F2') { event.preventDefault(); prepareExpandedReplacement(); }
});
$('applyTextEditorBtn').onclick = () => {
  if (!expandedEditorSource) return closeExpandedTextEditor();
  expandedEditorSource.value = $('expandedTextEditor').value;
  expandedEditorSource.dispatchEvent(new Event('input', { bubbles: true }));
  closeExpandedTextEditor();
  showToast('Texto actualizado en la barra.');
};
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
$('toggleProfileSettings').onclick = () => $('profileSettingsPanel').classList.toggle('hidden');
$('settingSendMode').onchange = event => updateProfileSetting('sendMode', event.target.value);
Object.entries(SETTINGS_FIELDS).forEach(([id, key]) => {
  $(id).addEventListener('input', event => updateProfileSetting(key, Math.max(0, Math.min(60000, Number.parseInt(event.target.value, 10) || 0))));
});
$('resetProfileSettings').onclick = () => {
  const profile = currentProfile(); if (!profile) return;
  profile.settings = { ...DEFAULT_PROFILE_SETTINGS }; populateProfileSettings(profile); setDirty(true); showToast('Configuración restaurada.');
};
$('profileName').addEventListener('input', () => { const profile = currentProfile(); if (!profile) return; profile.name = $('profileName').value; renderProfiles(); updateShell(); setDirty(true); });
$('profileSyncGroup').addEventListener('change', async event => {
  const profile = currentProfile(); if (!profile) return;
  profile.syncGroupId = event.target.value || null;
  renderProfileSyncState(profile); renderProfiles(); renderPreview(); setDirty(true);
  if (await save(false)) showToast(profile.syncGroupId ? `Perfil guardado en ${groupName(profile.syncGroupId)}.` : 'Perfil guardado solamente en esta PC.');
});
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
$('reloadBtn').onclick = async () => {
  const profile = currentProfile(); if (!profile) return;
  const error = validateProfile(profile); if (error) { showToast(error, 'error'); return; }
  if (!await save(false)) return;
  $('reloadBtn').disabled = true;
  $('reloadBtn').textContent = '↻ Recargando…';
  try {
    const result = await window.api.reloadAhk(profile);
    runtimeStates.set(profile.id, result.state);
    renderRuntime();
    showToast('AHK recargado. Los cambios ya están activos.');
  } catch (error) {
    renderRuntime();
    showToast(error.message || 'No se pudo recargar el AHK.', 'error');
  }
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
window.api.onSyncStatus(next => {
  renderSyncStatus(next);
  if (!next.state) return;
  if (dirty) { pendingRemoteState = next.state; $('syncConflictDialog').classList.remove('hidden'); return; }
  state = next.state; state.profiles.forEach(ensureProfileShape);
  renderProfiles();
  if (!state.profiles.some(profile => profile.id === selectedProfileId)) selectedProfileId = state.profiles[0]?.id || null;
  if (selectedProfileId) selectProfile(selectedProfileId); else updateShell();
});
$('useCloudVersionBtn').onclick = () => {
  if (!pendingRemoteState) return;
  state = pendingRemoteState; pendingRemoteState = null; state.profiles.forEach(ensureProfileShape); setDirty(false);
  renderProfiles(); if (!state.profiles.some(profile => profile.id === selectedProfileId)) selectedProfileId = state.profiles[0]?.id || null;
  if (selectedProfileId) selectProfile(selectedProfileId); else updateShell();
  $('syncConflictDialog').classList.add('hidden'); showToast('Se aplicó la versión de la nube.');
};
$('keepLocalVersionBtn').onclick = async () => {
  $('keepLocalVersionBtn').disabled = true;
  const saved = await save(false, { force: true });
  $('keepLocalVersionBtn').disabled = false;
  if (saved) { pendingRemoteState = null; $('syncConflictDialog').classList.add('hidden'); showToast('Tu versión reemplazó la versión de la nube.'); }
};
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
async function removeSelectedProfileFromApp() {
  const removedId = selectedProfileId;
  state.profiles = state.profiles.filter(profile => profile.id !== removedId);
  selectedProfileId = state.profiles[0]?.id || null;
  $('confirmDialog').classList.add('hidden');
  await window.api.saveProfiles(state); renderProfiles();
  if (selectedProfileId) selectProfile(selectedProfileId); else { $('editor').classList.add('hidden'); $('emptyState').classList.remove('hidden'); updateShell(); }
}
$('deleteAppOnlyBtn').onclick = async () => {
  await removeSelectedProfileFromApp();
  showToast('Perfil eliminado de ZeroHK.');
};
$('deleteAhkOnlyBtn').onclick = async () => {
  const profile = currentProfile(); if (!profile) return;
  try {
    const result = await window.api.deleteProfileAhk(profile);
    runtimeStates.set(profile.id, 'stopped');
    $('confirmDialog').classList.add('hidden'); renderRuntime();
    showToast(result.removed ? 'Barra AHK detenida y eliminada.' : 'La barra fue detenida; no había un archivo generado.');
  } catch (error) { showToast(error.message || 'No se pudo eliminar la barra AHK.', 'error'); }
};
$('deleteBothBtn').onclick = async () => {
  const profile = currentProfile(); if (!profile) return;
  try {
    await window.api.deleteProfileAhk(profile);
    runtimeStates.delete(profile.id);
    await removeSelectedProfileFromApp();
    showToast('Perfil y barra AHK eliminados.');
  } catch (error) { showToast(error.message || 'No se pudo completar la eliminación.', 'error'); }
};
load();
