(function initHotkeyCapture(root) {
  const CODE_MAP = {
    Escape: ['Esc', 'Esc'], PrintScreen: ['Impr Pant', 'PrintScreen'], ScrollLock: ['Bloq Despl', 'ScrollLock'], Pause: ['Pausa', 'Pause'],
    Backquote: ['º', 'SC029'], Minus: ["'", 'SC00C'], Equal: ['¡', 'SC00D'], Backspace: ['Retroceso', 'Backspace'],
    Tab: ['Tab', 'Tab'], BracketLeft: ['`', 'SC01A'], BracketRight: ['+', 'SC01B'], Backslash: ['Ç', 'SC02B'],
    CapsLock: ['Bloq Mayús', 'CapsLock'], Semicolon: ['Ñ', 'SC027'], Quote: ['´', 'SC028'], Enter: ['Intro', 'Enter'],
    ShiftLeft: ['Mayús', 'Shift'], ShiftRight: ['Mayús', 'Shift'], ControlLeft: ['Ctrl', 'Ctrl'], ControlRight: ['Ctrl', 'Ctrl'],
    IntlBackslash: ['<', 'SC056'],
    MetaLeft: ['Windows', 'LWin'], MetaRight: ['Windows', 'RWin'], AltLeft: ['Alt', 'Alt'], AltRight: ['Alt Gr', 'AltGr'],
    Comma: [',', ','], Period: ['.', '.'], Slash: ['-', 'SC035'], Space: ['Espacio', 'Space'], ContextMenu: ['Menú', 'AppsKey'],
    Insert: ['Insert', 'Insert'], Home: ['Inicio', 'Home'], PageUp: ['Re Pág', 'PgUp'], Delete: ['Supr', 'Delete'], End: ['Fin', 'End'], PageDown: ['Av Pág', 'PgDn'],
    ArrowUp: ['↑', 'Up'], ArrowLeft: ['←', 'Left'], ArrowDown: ['↓', 'Down'], ArrowRight: ['→', 'Right'],
    NumLock: ['Bloq Num', 'NumLock'], NumpadDivide: ['/', 'NumpadDiv'], NumpadMultiply: ['*', 'NumpadMult'], NumpadSubtract: ['-', 'NumpadSub'], NumpadAdd: ['+', 'NumpadAdd'], NumpadEnter: ['Intro', 'NumpadEnter'], NumpadDecimal: [',', 'NumpadDot']
  };
  for (let index = 1; index <= 12; index += 1) CODE_MAP[`F${index}`] = [`F${index}`, `F${index}`];
  for (let index = 0; index <= 9; index += 1) {
    CODE_MAP[`Digit${index}`] = [String(index), String(index)];
    CODE_MAP[`Numpad${index}`] = [String(index), `Numpad${index}`];
  }
  for (const letter of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') CODE_MAP[`Key${letter}`] = [letter, letter.toLowerCase()];

  const MODIFIER_CODES = new Set(['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight']);
  const MOUSE_MAP = Object.freeze({
    LButton: 'Clic izquierdo', RButton: 'Clic derecho', MButton: 'Clic central',
    XButton1: 'Botón lateral 1', XButton2: 'Botón lateral 2',
    WheelUp: 'Rueda arriba', WheelDown: 'Rueda abajo', WheelLeft: 'Rueda izquierda', WheelRight: 'Rueda derecha'
  });

  function modifierPrefix(modifiers = {}) {
    let prefix = '';
    if (modifiers.altGraph) prefix = '<^>!';
    else {
      if (modifiers.ctrlKey || modifiers.ctrl) prefix += '^';
      if (modifiers.altKey || modifiers.alt) prefix += '!';
    }
    if (modifiers.shiftKey || modifiers.shift) prefix += '+';
    if (modifiers.metaKey || modifiers.win) prefix += '#';
    return prefix;
  }

  function fromEvent(event) {
    if (MODIFIER_CODES.has(event.code)) return null;
    const key = CODE_MAP[event.code];
    if (!key) return null;
    const prefix = modifierPrefix({ ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey, altGraph: event.getModifierState?.('AltGraph') });
    return { ahk: `${prefix}${key[1]}`, label: describe(`${prefix}${key[1]}`, key[0]), code: event.code };
  }

  function compose(modifiers, code) {
    const key = CODE_MAP[code];
    if (!key || MODIFIER_CODES.has(code)) return null;
    let prefix = modifiers.altgr ? '<^>!' : `${modifiers.ctrl ? '^' : ''}${modifiers.alt ? '!' : ''}`;
    if (modifiers.shift) prefix += '+';
    if (modifiers.win) prefix += '#';
    return { ahk: `${prefix}${key[1]}`, label: describe(`${prefix}${key[1]}`, key[0]), code };
  }

  function composeMouse(modifiers, mouseKey) {
    const label = MOUSE_MAP[mouseKey];
    if (!label) return null;
    const prefix = modifierPrefix(modifiers);
    return { ahk: `${prefix}${mouseKey}`, label: describe(`${prefix}${mouseKey}`, label), code: mouseKey };
  }

  function fromMouseEvent(event, wheelDirection) {
    let mouseKey = wheelDirection;
    if (!mouseKey) mouseKey = ({ 0: 'LButton', 1: 'MButton', 2: 'RButton', 3: 'XButton1', 4: 'XButton2' })[event.button];
    return composeMouse({ ctrlKey: event.ctrlKey, altKey: event.altKey, shiftKey: event.shiftKey, metaKey: event.metaKey, altGraph: event.getModifierState?.('AltGraph') }, mouseKey);
  }

  function describe(ahk, keyLabel) {
    const parts = [];
    if (ahk.startsWith('<^>!')) parts.push('Alt Gr');
    else { if (ahk.includes('^')) parts.push('Ctrl'); if (ahk.includes('!')) parts.push('Alt'); }
    if (ahk.includes('+')) parts.push('Mayús');
    if (ahk.includes('#')) parts.push('Windows');
    parts.push(keyLabel || ahk.replace(/<\^>!|[\^!+#]/g, ''));
    return parts.join(' + ');
  }

  function isComplete(hotkey) {
    const value = String(hotkey || '').trim();
    if (!value) return false;
    // AutoHotkey accepts +:: as the main keyboard's literal plus-key hotkey.
    if (value === '+') return true;
    return !/^(?:(?:<\^>!)|[<>^!+#*~$])+$/u.test(value);
  }

  const api = Object.freeze({ CODE_MAP, MOUSE_MAP, MODIFIER_CODES, fromEvent, fromMouseEvent, compose, composeMouse, describe, isComplete });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ZeroHKHotkey = api;
})(typeof window !== 'undefined' ? window : null);
