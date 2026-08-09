const path = require('path');

const DEFAULT_PROFILE_SETTINGS = Object.freeze({
  sendMode: 'clipboard',
  autoSend: false,
  beforePasteDelay: 40,
  textMinDelay: 80,
  textMaxDelay: 100,
  imageClipboardDelay: 300,
  imageLoadDelay: 1200,
  imageTextDelay: 250,
  restoreDelay: 150,
  emojiProbability: 80
});

function numberInRange(value, fallback, min = 0, max = 60000) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

function normalizeSettings(settings = {}) {
  const result = { ...DEFAULT_PROFILE_SETTINGS, ...settings };
  result.sendMode = result.sendMode === 'write' ? 'write' : 'clipboard';
  result.autoSend = result.autoSend === true;
  for (const key of ['beforePasteDelay', 'textMinDelay', 'textMaxDelay', 'imageClipboardDelay', 'imageLoadDelay', 'imageTextDelay', 'restoreDelay']) {
    result[key] = numberInRange(result[key], DEFAULT_PROFILE_SETTINGS[key]);
  }
  result.emojiProbability = numberInRange(result.emojiProbability, 80, 0, 100);
  if (result.textMaxDelay < result.textMinDelay) result.textMaxDelay = result.textMinDelay;
  return result;
}

function escapeAhk(text) {
  return String(text).replace(/`/g, '``').replace(/"/g, '""').replace(/\r?\n/g, '`n');
}

function normalizeFileName(name) {
  const cleaned = String(name || 'perfil').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_').replace(/[. ]+$/g, '').trim();
  return cleaned || 'perfil';
}

function arrayLines(name, values, indent = '    ') {
  const list = Array.isArray(values) && values.length ? values : [''];
  const lines = [`${indent}${name} := [`];
  list.forEach((value, index) => lines.push(`${indent}    "${escapeAhk(value)}"${index < list.length - 1 ? ',' : ''}`));
  lines.push(`${indent}]`);
  return lines;
}

function buildButtonAhk(button = {}) {
  const hotkey = String(button.hotkey || '').trim();
  if (!hotkey) return '';
  const header = [`; ${button.label || 'Acción AHK'} - ${hotkey}`, `${hotkey}:: {`];
  const systemActions = {
    reload_script: '    Reload()', exit_script: '    ExitApp()', pause_script: '    Pause(-1)', suspend_hotkeys: '    Suspend(-1)'
  };
  if (systemActions[button.action]) return [...header, systemActions[button.action], '}', ''].join('\n');
  if (button.action === 'no_action') return [...header, '    ; Atajo reservado sin acción.', '    return', '}', ''].join('\n');

  if (button.action === 'greeting_time') {
    const greeting = button.greeting || {};
    return [
      ...header,
      ...arrayLines('morning', greeting.morning || ['Buenos días']),
      ...arrayLines('afternoon', greeting.afternoon || ['Buenas tardes']),
      ...arrayLines('night', greeting.night || ['Buenas noches']),
      ...arrayLines('emojis', greeting.emojis || ['🙂', '👋', '✨']),
      `    sendGreetingByTime(morning, afternoon, night, emojis, ${numberInRange(greeting.emojiProbability, 80, 0, 100)})`,
      '}', ''
    ].join('\n');
  }

  const lines = [...header];
  if (button.action === 'image_text') lines.push(`    imagePath := "${escapeAhk(button.imagePath || 'C:\\RUTA\\IMAGEN.jpg')}"`);
  lines.push(...arrayLines('variants', button.variants));
  if (button.action === 'image_text') {
    lines.push('    msg := variants[Random(1, variants.Length)]', '    sendImageThenText(imagePath, msg)');
  } else {
    lines.push('    sendRandom(variants)');
  }
  lines.push('}', '');
  return lines.join('\n');
}

function settingsAhk(settings) {
  const value = normalizeSettings(settings);
  return [
    `global ZH_SEND_MODE := "${value.sendMode}"`,
    `global ZH_AUTO_SEND := ${value.autoSend ? 'true' : 'false'}`,
    `global ZH_BEFORE_PASTE_DELAY := ${value.beforePasteDelay}`,
    `global ZH_TEXT_MIN_DELAY := ${value.textMinDelay}`,
    `global ZH_TEXT_MAX_DELAY := ${value.textMaxDelay}`,
    `global ZH_IMAGE_CLIPBOARD_DELAY := ${value.imageClipboardDelay}`,
    `global ZH_IMAGE_LOAD_DELAY := ${value.imageLoadDelay}`,
    `global ZH_IMAGE_TEXT_DELAY := ${value.imageTextDelay}`,
    `global ZH_RESTORE_DELAY := ${value.restoreDelay}`
  ];
}

function helpers() {
  return [
    'renderTemplate(text) {',
    '    clipboardText := Trim(A_Clipboard)',
    '    result := StrReplace(String(text), "{portapapeles}", clipboardText)',
    '    result := StrReplace(result, "{clip}", clipboardText)',
    '    previousHour := DateAdd(A_Now, -1, "Hours")',
    '    result := StrReplace(result, "{hora anterior}", FormatTime(previousHour, "HH:00"))',
    '    result := StrReplace(result, "{antes}", FormatTime(previousHour, "HH:00"))',
    '    result := StrReplace(result, "{hma}", FormatTime(previousHour, "HH:mm"))',
    '    result := StrReplace(result, "{hm}", FormatTime(, "HH:mm"))',
    '    result := StrReplace(result, "{hora}", FormatTime(, "HH:00"))',
    '    result := StrReplace(result, "{nl}", "`n")',
    '    return result',
    '}', '',
    'sendConfigured(text) {',
    '    text := renderTemplate(text)',
    '    if (text = "")',
    '        return false',
    '    if (ZH_SEND_MODE = "write") {',
    '        SendText(text)',
    '        Sleep(Random(ZH_TEXT_MIN_DELAY, ZH_TEXT_MAX_DELAY))',
    '        if ZH_AUTO_SEND',
    '            Send("{Enter}")',
    '        return true',
    '    }',
    '    oldClipboard := ClipboardAll()',
    '    A_Clipboard := ""',
    '    Sleep(ZH_BEFORE_PASTE_DELAY)',
    '    A_Clipboard := text',
    '    if !ClipWait(1) {',
    '        try A_Clipboard := oldClipboard',
    '        return false',
    '    }',
    '    Send("^v")',
    '    Sleep(Random(ZH_TEXT_MIN_DELAY, ZH_TEXT_MAX_DELAY))',
    '    if ZH_AUTO_SEND',
    '        Send("{Enter}")',
    '    Sleep(ZH_RESTORE_DELAY)',
    '    try A_Clipboard := oldClipboard',
    '    return true',
    '}', '',
    'sendRandom(variants) {',
    '    if (!IsObject(variants) || variants.Length = 0)',
    '        return false',
    '    return sendConfigured(variants[Random(1, variants.Length)])',
    '}', '',
    'sendGreetingByTime(morning, afternoon, night, emojis, probability := 80) {',
    '    hour := Integer(FormatTime(, "HH"))',
    '    variants := hour >= 5 && hour < 12 ? morning : hour >= 12 && hour < 19 ? afternoon : night',
    '    message := variants[Random(1, variants.Length)]',
    '    if (emojis.Length && Random(1, 100) <= probability)',
    '        message .= " " emojis[Random(1, emojis.Length)]',
    '    return sendConfigured(message)',
    '}', '',
    'sendImageThenText(imagePath, text) {',
    '    text := renderTemplate(text)',
    '    if !FileExist(imagePath) {',
    '        MsgBox("No se encontró la imagen:`n" imagePath)',
    '        return false',
    '    }',
    '    oldClipboard := ClipboardAll()',
    '    A_Clipboard := ""',
    '    safeImagePath := StrReplace(imagePath, "\'", "\'\'")',
    '    quote := Chr(34)',
    '    command := "powershell.exe -NoProfile -NonInteractive -Command " quote "Set-Clipboard -LiteralPath \'" safeImagePath "\'" quote',
    '    RunWait(command, , "Hide")',
    '    if !ClipWait(2) {',
    '        try A_Clipboard := oldClipboard',
    '        MsgBox("No se pudo copiar la imagen al portapapeles.")',
    '        return false',
    '    }',
    '    Sleep(ZH_IMAGE_CLIPBOARD_DELAY)',
    '    Send("^v")',
    '    Sleep(ZH_IMAGE_LOAD_DELAY)',
    '    if (text != "") {',
    '        A_Clipboard := ""',
    '        Sleep(ZH_BEFORE_PASTE_DELAY)',
    '        A_Clipboard := text',
    '        if ClipWait(1) {',
    '            Sleep(ZH_IMAGE_TEXT_DELAY)',
    '            Send("^v")',
    '        }',
    '    }',
    '    if ZH_AUTO_SEND {',
    '        Sleep(Random(ZH_TEXT_MIN_DELAY, ZH_TEXT_MAX_DELAY))',
    '        Send("{Enter}")',
    '    }',
    '    Sleep(ZH_RESTORE_DELAY)',
    '    try A_Clipboard := oldClipboard',
    '    return true',
    '}'
  ].join('\n');
}

function buildProfileAhk(profile = {}) {
  const normalizedProfile = { ...profile, settings: normalizeSettings(profile.settings) };
  const metadata = Buffer.from(JSON.stringify(normalizedProfile), 'utf8').toString('base64');
  return [
    '#Requires AutoHotkey v2.0', '#SingleInstance Force', '',
    `; ZeroHK-Profile: ${metadata}`, `; Perfil generado: ${profile.name || 'Sin nombre'}`, '',
    ...settingsAhk(normalizedProfile.settings), '',
    ...(Array.isArray(profile.buttons) ? profile.buttons : []).map(buildButtonAhk),
    helpers(), ''
  ].join('\n');
}

function unescapeAhk(text) {
  return String(text).replace(/`n/g, '\n').replace(/""/g, '"').replace(/``/g, '`');
}

function parseProfileAhk(content, fallbackName = 'Perfil importado') {
  const source = String(content || '');
  const metadata = source.match(/^; ZeroHK-Profile: ([A-Za-z0-9+/=]+)$/m);
  if (metadata) {
    const profile = JSON.parse(Buffer.from(metadata[1], 'base64').toString('utf8'));
    if (!profile || !Array.isArray(profile.buttons)) throw new Error('Los metadatos del perfil no son válidos.');
    profile.settings = normalizeSettings(profile.settings);
    return profile;
  }
  const name = source.match(/^; Perfil generado: (.+)$/m)?.[1]?.trim() || fallbackName;
  const buttons = [];
  const oneLinePattern = /^([^;\s].*?)::\s*(Reload|ExitApp)\(\)\s*$/gm;
  let oneLine;
  while ((oneLine = oneLinePattern.exec(source))) buttons.push({ id: '', label: oneLine[2], hotkey: oneLine[1].trim(), action: oneLine[2] === 'Reload' ? 'reload_script' : 'exit_script', variants: [], imagePath: '' });
  const blockPattern = /^; (.+?) - (.+?)\r?\n(.+?):: \{([\s\S]*?)^\}/gm;
  let match;
  while ((match = blockPattern.exec(source))) {
    const body = match[4];
    const variantsBlock = body.match(/variants := \[([\s\S]*?)\]/)?.[1] || '';
    const variants = [...variantsBlock.matchAll(/^\s*"((?:[^"]|"")*)"\s*,?\s*$/gm)].map(item => unescapeAhk(item[1]));
    const imagePath = body.match(/imagePath := "((?:[^"]|"")*)"/)?.[1];
    buttons.push({
      id: '', label: match[1].trim(), hotkey: match[2].trim(),
      action: body.includes('Reload()') ? 'reload_script' : body.includes('ExitApp()') ? 'exit_script'
        : body.includes('Pause(-1)') ? 'pause_script' : body.includes('Suspend(-1)') ? 'suspend_hotkeys'
          : imagePath !== undefined ? 'image_text' : variants.length ? 'text' : 'no_action',
      variants, imagePath: imagePath === undefined ? '' : unescapeAhk(imagePath)
    });
  }
  if (!buttons.length) throw new Error('El archivo no contiene acciones reconocibles de ZeroHK.');
  return { id: '', name, version: 1, settings: normalizeSettings(), buttons };
}

function profileOutputPath(directory, profile = {}) {
  return path.join(directory, `${normalizeFileName(profile.name)}.ahk`);
}

module.exports = { buildProfileAhk, normalizeFileName, profileOutputPath, parseProfileAhk, normalizeSettings, DEFAULT_PROFILE_SETTINGS };
