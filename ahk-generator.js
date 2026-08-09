const path = require('path');

const DEFAULT_PROFILE_SETTINGS = Object.freeze({
  sendMode: 'clipboard',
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
  const autoSend = button.autoSend === true ? 'true' : 'false';
  const autoSendMode = button.autoSendMode === 'ctrl_enter' ? 'ctrl_enter' : 'enter';
  const systemActions = {
    reload_script: '    Reload()', exit_script: '    ExitApp()', pause_script: '    Pause(-1)', suspend_hotkeys: '    Suspend(-1)'
  };
  if (systemActions[button.action]) return [...header, systemActions[button.action], '}', ''].join('\n');
  if (button.action === 'no_action') return [...header, '    ; Atajo reservado sin acción.', '    return', '}', ''].join('\n');
  if (button.action === 'custom_ahk') {
    const raw = String(button.rawAhk || '').replace(/^\s+|\s+$/g, '').split(/\r?\n/);
    const indentation = Math.min(...raw.filter(line => line.trim()).map(line => line.match(/^\s*/)[0].length));
    return [...header, ...raw.map(line => `    ${line.slice(Number.isFinite(indentation) ? indentation : 0)}`), '}', ''].join('\n');
  }

  if (button.action === 'greeting_time') {
    const greeting = button.greeting || {};
    return [
      ...header,
      ...arrayLines('morning', greeting.morning || ['Buenos días']),
      ...arrayLines('afternoon', greeting.afternoon || ['Buenas tardes']),
      ...arrayLines('night', greeting.night || ['Buenas noches']),
      ...arrayLines('emojis', greeting.emojis || ['🙂', '👋', '✨']),
      `    sendGreetingByTime(morning, afternoon, night, emojis, ${numberInRange(greeting.emojiProbability, 80, 0, 100)}, ${autoSend}, "${autoSendMode}")`,
      '}', ''
    ].join('\n');
  }

  const lines = [...header];
  if (button.action === 'image_text') lines.push(`    imagePath := "${escapeAhk(button.imagePath || 'C:\\RUTA\\IMAGEN.jpg')}"`);
  lines.push(...arrayLines('variants', button.variants));
  if (button.action === 'image_text') {
    lines.push('    msg := variants[Random(1, variants.Length)]', `    sendImageThenText(imagePath, msg, ${autoSend}, "${autoSendMode}")`);
  } else {
    lines.push(`    sendRandom(variants, ${autoSend}, "${autoSendMode}")`);
  }
  lines.push('}', '');
  return lines.join('\n');
}

function settingsAhk(settings) {
  const value = normalizeSettings(settings);
  return [
    `global ZH_SEND_MODE := "${value.sendMode}"`,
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
    'submitConfigured(mode := "enter") {',
    '    if (mode = "ctrl_enter")',
    '        Send("^{Enter}")',
    '    else',
    '        Send("{Enter}")',
    '}', '',
    'sendConfigured(text, autoSend := false, autoSendMode := "enter") {',
    '    text := renderTemplate(text)',
    '    if (text = "")',
    '        return false',
    '    if (ZH_SEND_MODE = "write") {',
    '        SendText(text)',
    '        Sleep(Random(ZH_TEXT_MIN_DELAY, ZH_TEXT_MAX_DELAY))',
    '        if autoSend',
    '            submitConfigured(autoSendMode)',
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
    '    if autoSend',
    '        submitConfigured(autoSendMode)',
    '    Sleep(ZH_RESTORE_DELAY)',
    '    try A_Clipboard := oldClipboard',
    '    return true',
    '}', '',
    'sendRandom(variants, autoSend := false, autoSendMode := "enter") {',
    '    if (!IsObject(variants) || variants.Length = 0)',
    '        return false',
    '    return sendConfigured(variants[Random(1, variants.Length)], autoSend, autoSendMode)',
    '}', '',
    'sendGreetingByTime(morning, afternoon, night, emojis, probability := 80, autoSend := false, autoSendMode := "enter") {',
    '    hour := Integer(FormatTime(, "HH"))',
    '    variants := hour >= 5 && hour < 12 ? morning : hour >= 12 && hour < 19 ? afternoon : night',
    '    message := variants[Random(1, variants.Length)]',
    '    if (emojis.Length && Random(1, 100) <= probability)',
    '        message .= " " emojis[Random(1, emojis.Length)]',
    '    return sendConfigured(message, autoSend, autoSendMode)',
    '}', '',
    'sendImageThenText(imagePath, text, autoSend := false, autoSendMode := "enter") {',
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
    '    if autoSend {',
    '        Sleep(Random(ZH_TEXT_MIN_DELAY, ZH_TEXT_MAX_DELAY))',
    '        submitConfigured(autoSendMode)',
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
    ...(normalizedProfile.customAhkSupport ? ['; Soporte conservado del archivo importado', normalizedProfile.customAhkSupport, ''] : []),
    ...(Array.isArray(profile.buttons) ? profile.buttons : []).map(buildButtonAhk),
    helpers(), ''
  ].join('\n');
}

function unescapeAhk(text) {
  return String(text).replace(/`r`n/g, '{nl}').replace(/`[rn]/g, '{nl}').replace(/""/g, '"').replace(/``/g, '`');
}

function withoutAhkComments(source) {
  let result = ''; let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '"') { if (quoted && source[index + 1] === '"') { result += '""'; index += 1; continue; } quoted = !quoted; result += char; continue; }
    if (!quoted && char === ';') { while (index < source.length && source[index] !== '\n') index += 1; if (index < source.length) result += '\n'; continue; }
    result += char;
  }
  return result;
}

function findAhkClosing(source, openIndex, openChar, closeChar) {
  let depth = 0;
  let quoted = false;
  let lineComment = false;
  for (let index = openIndex; index < source.length; index += 1) {
    const char = source[index];
    if (lineComment) { if (char === '\n') lineComment = false; continue; }
    if (!quoted && char === ';') { lineComment = true; continue; }
    if (char === '"') {
      if (quoted && source[index + 1] === '"') { index += 1; continue; }
      quoted = !quoted; continue;
    }
    if (quoted) continue;
    if (char === openChar) depth += 1;
    else if (char === closeChar && --depth === 0) return index;
  }
  return -1;
}

function ahkArrayBody(body, assignment = 'variants') {
  const escapedAssignment = assignment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escapedAssignment}\\s*:=\\s*\\[`, 'i').exec(body);
  if (!match) return '';
  const openIndex = match.index + match[0].lastIndexOf('[');
  const closeIndex = findAhkClosing(body, openIndex, '[', ']');
  return closeIndex < 0 ? '' : body.slice(openIndex + 1, closeIndex);
}

function splitAhkArray(body) {
  const entries = [];
  let start = 0;
  let quoted = false;
  let depth = 0;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    if (char === '"') {
      if (quoted && body[index + 1] === '"') { index += 1; continue; }
      quoted = !quoted; continue;
    }
    if (quoted) continue;
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (char === ',' && depth === 0) { entries.push(body.slice(start, index)); start = index + 1; }
  }
  entries.push(body.slice(start));
  return entries.map(value => value.trim()).filter(Boolean);
}

function ahkStringConstants(source) {
  const constants = {};
  const pattern = /^\s*global\s+([A-Za-z_][A-Za-z0-9_]*)\s*:=\s*"((?:[^"]|"")*)"\s*$/gm;
  let match;
  while ((match = pattern.exec(source))) constants[match[1].toLowerCase()] = unescapeAhk(match[2]);
  return constants;
}

function ahkExpressionToTemplate(expression, constants = {}) {
  const parts = [];
  const tokenPattern = /"((?:[^"]|"")*)"|\b([A-Za-z_][A-Za-z0-9_]*)\b/g;
  let token;
  while ((token = tokenPattern.exec(expression))) {
    if (token[1] !== undefined) parts.push(unescapeAhk(token[1]));
    else if (/^(?:user|name|clipboardText|A_Clipboard)$/i.test(token[2])) parts.push('{clip}');
    else if (Object.hasOwn(constants, token[2].toLowerCase())) parts.push(constants[token[2].toLowerCase()]);
  }
  return parts.join('');
}

function ahkArrayEntryToTemplate(expression, constants = {}) {
  const trimmed = expression.trim();
  if (trimmed.startsWith('[')) {
    const closeIndex = findAhkClosing(trimmed, 0, '[', ']');
    if (closeIndex === trimmed.length - 1) return splitAhkArray(trimmed.slice(1, -1)).map(value => ahkExpressionToTemplate(value, constants)).filter(Boolean).join('{nl}');
  }
  return ahkExpressionToTemplate(expression, constants);
}

function parseAhkArray(body, assignment = 'variants', constants = {}) {
  return splitAhkArray(ahkArrayBody(body, assignment)).map(value => ahkArrayEntryToTemplate(value, constants)).filter(value => value !== '');
}

function parseAllAhkArrays(body, assignment = 'variants', constants = {}) {
  const arrays = []; const escaped = assignment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`${escaped}\\s*:=\\s*\\[`, 'gi'); let match;
  while ((match = pattern.exec(body))) {
    const openIndex = match.index + match[0].lastIndexOf('['); const closeIndex = findAhkClosing(body, openIndex, '[', ']');
    if (closeIndex < 0) break;
    arrays.push(splitAhkArray(body.slice(openIndex + 1, closeIndex)).map(value => ahkArrayEntryToTemplate(value, constants)).filter(Boolean));
    pattern.lastIndex = closeIndex + 1;
  }
  return arrays;
}

function ahkCallArguments(body, functionName) {
  const match = new RegExp(`\\b${functionName}\\s*\\(`, 'i').exec(body);
  if (!match) return [];
  const openIndex = body.indexOf('(', match.index); const closeIndex = findAhkClosing(body, openIndex, '(', ')');
  return closeIndex < 0 ? [] : splitAhkArray(body.slice(openIndex + 1, closeIndex));
}

function assignedAhkExpression(body, variableName) {
  const escaped = variableName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const initial = new RegExp(`^\\s*${escaped}\\s*:=\\s*(.*)$`, 'im').exec(body);
  if (!initial) return '';
  if (/^"\s*$/.test(initial[1])) {
    const continuationBody = body.slice(initial.index + initial[0].length);
    const continuationString = /^\s*\(\s*\r?\n([\s\S]*?)\r?\n\s*\)"/m.exec(continuationBody);
    if (continuationString) return `"${continuationString[1].replace(/"/g, '""').replace(/\r?\n/g, '`n')}"`;
  }
  const parts = [initial[1]];
  const tail = body.slice(initial.index + initial[0].length);
  const continuation = new RegExp(`^(?:\\s*\\.\\s*(.+)|\\s*${escaped}\\s*\\.=(?:\\s*)(.+))$`, 'gim');
  let match;
  while ((match = continuation.exec(tail))) parts.push(match[1] || match[2]);
  return parts.join(' . ');
}

function namedAhkArrays(body, constants = {}) {
  const arrays = [];
  const pattern = /\b([A-Za-z_][A-Za-z0-9_]*)\s*:=\s*\[/gi;
  let match;
  while ((match = pattern.exec(body))) {
    const openIndex = match.index + match[0].lastIndexOf('[');
    const closeIndex = findAhkClosing(body, openIndex, '[', ']');
    if (closeIndex < 0) break;
    arrays.push({
      name: match[1],
      values: splitAhkArray(body.slice(openIndex + 1, closeIndex))
        .map(value => ahkArrayEntryToTemplate(value, constants)).filter(value => value !== '')
    });
    pattern.lastIndex = closeIndex + 1;
  }
  return arrays;
}

function inferredMessageTemplate(body, constants = {}, arrays = []) {
  const sink = /\bA_Clipboard\s*:=\s*([A-Za-z_][A-Za-z0-9_]*)\b/gi;
  const candidates = [];
  let match;
  while ((match = sink.exec(body))) {
    if (!/^(?:oldClip|oldClipboard)$/i.test(match[1])) candidates.push(match[1]);
  }
  candidates.push('msg', 'message', 'mensaje', 'text', 'texto');
  for (const variable of [...new Set(candidates.map(value => value.toLowerCase()))]) {
    const expression = assignedAhkExpression(body, variable);
    if (!expression) continue;
    const arrayReference = arrays.find(array => new RegExp(`\\b${array.name}\\s*\\[`, 'i').test(expression));
    if (arrayReference?.values.length) return { variants: arrayReference.values, variable };
    const template = ahkExpressionToTemplate(expression, constants);
    if (template) return { variants: [template], variable };
  }
  return { variants: [], variable: '' };
}

function ahkCatalogHotkey(value) {
  const text = value.trim();
  const numpad = text.match(/^Numpad\s+([*+-])$/i);
  if (numpad) return ({ '*': 'NumpadMult', '+': 'NumpadAdd', '-': 'NumpadSub' })[numpad[1]];
  const parts = text.split(/\s+\+\s+/); const key = parts.pop(); let prefix = '';
  for (const modifier of parts) prefix += ({ ctrl: '^', alt: '!', shift: '+', win: '#' })[modifier.toLowerCase()] || '';
  return `${prefix}${key.length === 1 ? key.toLowerCase() : key}`;
}

function ahkHotkeyCatalog(source) {
  const labels = {}; const pattern = /^\s*;\s*-\s*(.+?)\s{2,}(.+?)\s*$/gm; let match;
  while ((match = pattern.exec(source))) labels[ahkCatalogHotkey(match[1]).toLowerCase()] = match[2].trim();
  return labels;
}

function precedingAhkLabel(source, blockIndex, hotkey) {
  const prefix = source.slice(0, blockIndex);
  const lines = prefix.split(/\r?\n/);
  for (let index = lines.length - 1; index >= Math.max(0, lines.length - 4); index -= 1) {
    const comment = lines[index].match(/^\s*;\s*(.+?)\s*$/)?.[1];
    if (!comment) continue;
    if (/^[=-]{4,}$/.test(comment)) continue;
    const separator = comment.lastIndexOf(' - ');
    if (separator >= 0) return comment.slice(separator + 3).trim();
    return comment.trim();
  }
  return hotkey;
}

function extractAhkHotkeyBlocks(source) {
  const blocks = [];
  const pattern = /^\s*([^;\s][^\r\n]*?)::\s*\{/gm;
  let match;
  while ((match = pattern.exec(source))) {
    const openIndex = source.indexOf('{', match.index + match[0].indexOf('::'));
    const closeIndex = findAhkClosing(source, openIndex, '{', '}');
    if (closeIndex < 0) continue;
    blocks.push({ hotkey: match[1].trim(), body: source.slice(openIndex + 1, closeIndex), index: match.index });
    pattern.lastIndex = closeIndex + 1;
  }
  return blocks;
}

function parseLegacyAhkButton(source, block, constants = {}, catalog = {}) {
  const { hotkey, body } = block;
  const executableBody = withoutAhkComments(body);
  const localConstants = { ...constants, previoushour: '{antes}', horainicio: '{antes}', currenthour: '{hora}', horafin: '{hora}' };
  const clipboardAssignment = /\b([A-Za-z_][A-Za-z0-9_]*)\s*:=\s*(?:Trim\s*\(\s*)?A_Clipboard/i.exec(executableBody);
  if (clipboardAssignment) localConstants[clipboardAssignment[1].toLowerCase()] = '{clip}';
  let label = catalog[hotkey.toLowerCase()] || precedingAhkLabel(source, block.index, hotkey);
  label = label.replace(/\s*\([^)]*(?:variante|random|portapapeles)[^)]*\)\s*$/i, '').trim() || hotkey;
  const systemAction = /\breload\b/i.test(executableBody) ? 'reload_script' : /\bexitapp\b/i.test(executableBody) ? 'exit_script'
    : /\bpause\b/i.test(executableBody) ? 'pause_script' : /\bsuspend\b/i.test(executableBody) ? 'suspend_hotkeys' : '';
  if (systemAction) return { id: '', label, hotkey, action: systemAction, autoSend: false, variants: [], imagePath: '' };

  const namedArrays = namedAhkArrays(body, localConstants);
  const availableArrays = [...namedArrays, ...namedAhkArrays(source, localConstants)
    .filter(globalArray => !namedArrays.some(localArray => localArray.name.toLowerCase() === globalArray.name.toLowerCase()))];
  const allVariantArrays = parseAllAhkArrays(body, 'variants', localConstants);
  let variants = (namedArrays.find(array => /^(?:variants|variantes|mensajes|messages|opciones|options|respuestas)$/i.test(array.name) && array.values.length)
    || namedArrays.find(array => array.values.length))?.values || allVariantArrays[0] || [];
  let action = variants.length ? 'text' : 'no_action';
  let greeting;
  if (/saludos\s*\[\s*"dia"\s*\]/i.test(body) && /saludos\s*\[\s*"tarde"\s*\]/i.test(body)) {
    greeting = {
      morning: parseAhkArray(body, 'saludos["dia"]', localConstants),
      afternoon: parseAhkArray(body, 'saludos["tarde"]', localConstants),
      night: parseAhkArray(body, 'saludos["noche"]', localConstants),
      emojis: parseAhkArray(body, 'emojis', localConstants),
      emojiProbability: numberInRange(body.match(/emojiProb\s*:=\s*(\d+)/i)?.[1], 80, 0, 100)
    };
    action = 'greeting_time';
  }
  if (!greeting && allVariantArrays.length >= 3 && /\bif\s+hora\b/i.test(body) && /\belse\s+if\s+hora\b/i.test(body)) {
    greeting = { morning: allVariantArrays[0], afternoon: allVariantArrays[1], night: allVariantArrays[2], emojis: [], emojiProbability: 0 };
    variants = []; action = 'greeting_time';
  }
  if (!variants.length && /horaInicio\s*:=/i.test(body) && /horaFin\s*:=/i.test(body) && /(?:sendText|PasteMessage)\s*\(\s*msg/i.test(body)) {
    const heading = /REPORTES\s+SLOTEAMOS/i.test(body) ? 'REPORTES SLOTEAMOS{nl}' : '';
    variants = [`${heading}{antes}hs - {hora}hs{nl}Banca actual: {nl}Fichas actuales: `];
    action = 'text';
  }
  if (/sendRandomVariantWithPrefix\s*\(/i.test(body)) variants = variants.map(value => `{clip} ${value}`);
  if (/FriendlySentence\s*\(\s*base\s*,\s*name\s*\)/i.test(body)) variants = variants.map(value => `{clip} ${value}`);
  if (/user\s*\.\s*"\s*"\s*\.\s*confirmation/i.test(executableBody)) variants = variants.map(value => `{clip} ${value}`);
  if (!variants.length && action !== 'greeting_time') {
    const messageExpression = assignedAhkExpression(body, 'msg');
    const message = ahkExpressionToTemplate(messageExpression, localConstants);
    const pasteArguments = ahkCallArguments(body, 'PasteMessage');
    const sendTextArguments = ahkCallArguments(body, 'SendText');
    const secureArguments = ahkCallArguments(body, 'sendSecure');
    const directExpression = pasteArguments[0] || sendTextArguments[0] || secureArguments[0] || '';
    const direct = /^(?:msg|saludo)$/i.test(directExpression.trim()) ? message : ahkExpressionToTemplate(directExpression, localConstants);
    if (direct) { variants = [direct]; action = 'text'; }
    if (!variants.length) {
      const inferred = inferredMessageTemplate(executableBody, localConstants, availableArrays);
      if (inferred.variants.length) { variants = inferred.variants; action = 'text'; }
    }
  }
  const imagePath = body.match(/(?:imagePath|rutaImagen|imagenRuta|rutaImagenCompleta)\s*:=\s*"((?:[^"]|"")*)"/i)?.[1];
  if (imagePath !== undefined) action = 'image_text';
  const autoSend = /(?:sendRandomVariant|sendRandomVariantWithPrefix|sendText|SendVariant|PasteMessage)\s*\([^\r\n]*,\s*true\s*\)/i.test(executableBody)
    || /Send\s*\(\s*"\{Enter\}"\s*\)/i.test(executableBody)
    || /Send\s*\(\s*"\{Ctrl down\}"\s*\)[\s\S]*?Send\s*\(\s*"\{Enter\}"\s*\)/i.test(executableBody);
  const usesLegacySender = /(?:sendRandomVariant|sendRandomVariantWithPrefix|sendText)\s*\(/i.test(executableBody);
  const ctrlEnterPattern = /Send\s*\(\s*"\{Ctrl down\}"\s*\)[\s\S]*?Send\s*\(\s*"\{Enter\}"\s*\)[\s\S]*?Send\s*\(\s*"\{Ctrl up\}"\s*\)/i;
  const autoSendMode = ctrlEnterPattern.test(body) || (usesLegacySender && ctrlEnterPattern.test(source)) ? 'ctrl_enter' : 'enter';
  const meaningfulBody = withoutAhkComments(body).replace(/\breturn\b/gi, '').trim();
  const recognizedEmptyMessage = namedArrays.some(array => array.values.length === 0)
    && /\b(?:msg|message|mensaje|text|texto)\s*:=/i.test(executableBody)
    && /(?:A_Clipboard\s*:=|sendSecure\s*\(|Send\s*\(\s*"\^v")/i.test(executableBody);
  const recognizedEmptyAssignment = /\b(?:msg|message|mensaje|text|texto)\s*:=\s*""/i.test(executableBody)
    && /(?:A_Clipboard\s*:=|sendSecure\s*\(|Send\s*\(\s*"\^v")/i.test(executableBody);
  const complexAutomation = /\b(?:KeyWait|InputBox)\b/i.test(executableBody);
  if (complexAutomation) action = 'custom_ahk';
  else if (action === 'no_action' && meaningfulBody && !recognizedEmptyMessage && !recognizedEmptyAssignment) action = 'custom_ahk';
  return { id: '', label, hotkey, action, autoSend, autoSendMode, variants, imagePath: imagePath === undefined ? '' : unescapeAhk(imagePath), ...(greeting ? { greeting } : {}), ...(action === 'custom_ahk' ? { rawAhk: body.trim() } : {}) };
}

function ahkSupportSource(source) {
  const ranges = extractAhkHotkeyBlocks(source).map(block => {
    const openIndex = source.indexOf('{', block.index + source.slice(block.index).indexOf('::'));
    return [block.index, findAhkClosing(source, openIndex, '{', '}') + 1];
  });
  const oneLine = /^\s*[^;\s].*?::\s*(?:Reload|ExitApp)\(\)\s*$/gm; let match;
  while ((match = oneLine.exec(source))) ranges.push([match.index, oneLine.lastIndex]);
  let support = source; for (const [start, end] of ranges.sort((a, b) => b[0] - a[0])) support = `${support.slice(0, start)}${support.slice(end)}`;
  return support.replace(/^\s*#(?:Requires|SingleInstance).*$/gmi, '').replace(/\n{3,}/g, '\n\n').trim();
}

function parseProfileAhk(content, fallbackName = 'Perfil importado') {
  const source = String(content || '');
  const constants = ahkStringConstants(source);
  const catalog = ahkHotkeyCatalog(source);
  const metadata = source.match(/^; ZeroHK-Profile: ([A-Za-z0-9+/=]+)$/m);
  if (metadata) {
    const profile = JSON.parse(Buffer.from(metadata[1], 'base64').toString('utf8'));
    if (!profile || !Array.isArray(profile.buttons)) throw new Error('Los metadatos del perfil no son válidos.');
    profile.settings = normalizeSettings(profile.settings);
    return profile;
  }
  const name = source.match(/^; Perfil generado: (.+)$/m)?.[1]?.trim() || fallbackName;
  const buttons = [];
  const oneLinePattern = /^\s*([^;\s].*?)::\s*(Reload|ExitApp)\(\)\s*$/gm;
  let oneLine;
  while ((oneLine = oneLinePattern.exec(source))) { const hotkey = oneLine[1].trim(); buttons.push({ id: '', label: catalog[hotkey.toLowerCase()] || oneLine[2], hotkey, action: oneLine[2] === 'Reload' ? 'reload_script' : 'exit_script', variants: [], imagePath: '' }); }
  extractAhkHotkeyBlocks(source).forEach(block => buttons.push(parseLegacyAhkButton(source, block, constants, catalog)));
  if (!buttons.length) throw new Error('El archivo no contiene acciones reconocibles de ZeroHK.');
  const profile = { id: '', name, version: 1, settings: normalizeSettings(), buttons };
  if (buttons.some(button => button.action === 'custom_ahk')) profile.customAhkSupport = ahkSupportSource(source);
  return profile;
}

function profileOutputPath(directory, profile = {}) {
  return path.join(directory, `${normalizeFileName(profile.name)}.ahk`);
}

module.exports = { buildProfileAhk, normalizeFileName, profileOutputPath, parseProfileAhk, normalizeSettings, DEFAULT_PROFILE_SETTINGS };
