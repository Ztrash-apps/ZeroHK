const path = require('path');

function escapeAhk(text) {
  return String(text).replace(/`/g, '``').replace(/"/g, '""').replace(/\r?\n/g, '`n');
}

function normalizeFileName(name) {
  const cleaned = String(name || 'perfil')
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  return cleaned || 'perfil';
}

function buildButtonAhk(button = {}) {
  const hotkey = String(button.hotkey || '').trim();
  if (!hotkey) return '';
  const systemActions = {
    reload_script: ['    Reload()'],
    exit_script: ['    ExitApp()'],
    pause_script: ['    Pause(-1)'],
    suspend_hotkeys: ['    Suspend(-1)']
  };
  if (systemActions[button.action]) {
    return [`; ${button.label || 'Acción AHK'} - ${hotkey}`, `${hotkey}:: {`, ...systemActions[button.action], '}', ''].join('\n');
  }
  const variants = Array.isArray(button.variants) && button.variants.length ? button.variants : [''];
  const lines = [`; ${button.label || 'Botón'} - ${hotkey}`, `${hotkey}:: {`];

  if (button.action === 'image_text') {
    lines.push(`    imagePath := "${escapeAhk(button.imagePath || 'C:\\RUTA\\BONO.jpg')}"`);
  }
  lines.push('    variants := [');
  variants.forEach((variant, index) => {
    lines.push(`        "${escapeAhk(variant)}"${index < variants.length - 1 ? ',' : ''}`);
  });
  lines.push('    ]');
  if (button.action === 'image_text') {
    lines.push('    msg := variants[Random(1, variants.Length)]');
    lines.push('    sendImageThenText(imagePath, msg, 1200)');
  } else {
    lines.push('    sendRandom(variants)');
  }
  lines.push('}', '');
  return lines.join('\n');
}

function helpers() {
  return [
    'sendRandom(variants) {',
    '    idx := Random(1, variants.Length)',
    '    SendText(variants[idx])',
    '}',
    '',
    'sendImageThenText(imagePath, text, waitMs := 1200) {',
    '    if !FileExist(imagePath) {',
    '        MsgBox("No se encontró la imagen:`n" imagePath)',
    '        return',
    '    }',
    '',
    '    oldClipboard := ClipboardAll()',
    '    A_Clipboard := ""',
    '    safeImagePath := StrReplace(imagePath, "\'", "\'\'")',
    '    quote := Chr(34)',
    '    command := "powershell.exe -NoProfile -NonInteractive -Command " quote "Set-Clipboard -LiteralPath \'" safeImagePath "\'" quote',
    '    RunWait(command, , "Hide")',
    '    if !ClipWait(2) {',
    '        A_Clipboard := oldClipboard',
    '        MsgBox("No se pudo copiar la imagen al portapapeles.")',
    '        return',
    '    }',
    '    Send("^v")',
    '    Sleep(waitMs)',
    '    Send("{Enter}")',
    '    Sleep(300)',
    '    SendText(text)',
    '    A_Clipboard := oldClipboard',
    '}'
  ].join('\n');
}

function buildProfileAhk(profile = {}) {
  const metadata = Buffer.from(JSON.stringify(profile), 'utf8').toString('base64');
  return [
    '#Requires AutoHotkey v2.0', '#SingleInstance Force', '',
    `; ZeroHK-Profile: ${metadata}`,
    `; Perfil generado: ${profile.name || 'Sin nombre'}`, '',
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
    return profile;
  }

  const name = source.match(/^; Perfil generado: (.+)$/m)?.[1]?.trim() || fallbackName;
  const buttons = [];
  const blockPattern = /^; (.+?) - (.+?)\r?\n(.+?):: \{([\s\S]*?)^\}/gm;
  let match;
  while ((match = blockPattern.exec(source))) {
    const body = match[4];
    const variantsBlock = body.match(/variants := \[([\s\S]*?)\]/)?.[1] || '';
    const variants = [...variantsBlock.matchAll(/^\s*"((?:[^"]|"")*)"\s*,?\s*$/gm)].map(item => unescapeAhk(item[1]));
    const imagePath = body.match(/imagePath := "((?:[^"]|"")*)"/)?.[1];
    buttons.push({
      id: '', label: match[1].trim(), hotkey: match[2].trim(),
      action: body.includes('Reload()') ? 'reload_script'
        : body.includes('ExitApp()') ? 'exit_script'
          : body.includes('Pause(-1)') ? 'pause_script'
            : body.includes('Suspend(-1)') ? 'suspend_hotkeys'
              : imagePath !== undefined ? 'image_text' : 'text',
      variants: variants.length ? variants : [''],
      imagePath: imagePath === undefined ? '' : unescapeAhk(imagePath)
    });
  }
  if (!buttons.length) throw new Error('El archivo no contiene acciones reconocibles de ZeroHK.');
  return { id: '', name, version: 1, buttons };
}

function profileOutputPath(directory, profile = {}) {
  return path.join(directory, `${normalizeFileName(profile.name)}.ahk`);
}

module.exports = { buildProfileAhk, normalizeFileName, profileOutputPath, parseProfileAhk };
