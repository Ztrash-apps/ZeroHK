const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { buildProfileAhk, normalizeFileName, profileOutputPath, parseProfileAhk, normalizeSettings } = require('../ahk-generator');

test('genera una llamada RunWait válida para AutoHotkey v2', () => {
  const result = buildProfileAhk({
    name: 'TITO',
    buttons: [{ label: 'Imagen', hotkey: '+b', action: 'image_text', imagePath: "C:\\Fotos\\O'Brien.jpg", variants: ['Hola'] }]
  });
  assert.match(result, /safeImagePath := StrReplace\(imagePath, "'", "''"\)/);
  assert.match(result, /command := "powershell\.exe .*Set-Clipboard -LiteralPath/);
  assert.match(result, /RunWait\(command, , "Hide"\)/);
  assert.doesNotMatch(result, /RunWait\('/);
});

test('escapa comillas y saltos de línea en mensajes', () => {
  const result = buildProfileAhk({ buttons: [{ hotkey: '^1', variants: ['Hola "mundo"\notra línea'] }] });
  assert.match(result, /Hola ""mundo""`notra línea/);
});

test('normaliza nombres de archivo peligrosos o inválidos', () => {
  assert.equal(normalizeFileName('  ventas:*  '), 'ventas_');
  assert.equal(normalizeFileName('...'), 'perfil');
  assert.equal(profileOutputPath('C:\\salida', { name: '../TITO' }), path.join('C:\\salida', '.._TITO.ahk'));
});

test('un perfil ZeroHK conserva sus datos al generar e importar', () => {
  const profile = { id: 'original', name: 'Ventas', version: 4, buttons: [{ id: 'one', label: 'Saludo', hotkey: '^1', action: 'text', variants: ['Hola'], imagePath: '' }] };
  assert.deepEqual(parseProfileAhk(buildProfileAhk(profile)), { ...profile, settings: normalizeSettings() });
});

test('importa archivos antiguos generados sin metadatos', () => {
  const oldFile = '; Perfil generado: Antiguo\n\n; Saludo - +b\n+b:: {\n    variants := [\n        "Hola"\n    ]\n    sendRandom(variants)\n}\n';
  const profile = parseProfileAhk(oldFile);
  assert.equal(profile.name, 'Antiguo');
  assert.equal(profile.buttons[0].hotkey, '+b');
  assert.deepEqual(profile.buttons[0].variants, ['Hola']);
});

test('importa barras AHK reales con nombres, envío, prefijos y funciones dinámicas', () => {
  const legacy = `
sendRandomVariant(variants, enviar := false) { return }
; F5 - Cvu
F5:: {
  variants := ["0000151500031769325152"]
  sendRandomVariant(variants, true)
}
; Numpad + - Carga lista
NumpadAdd:: {
  user := Trim(A_Clipboard)
  variants := ["carga lista ✅"]
  sendRandomVariantWithPrefix(variants, user)
}
; F8 - Banca por hora
F8:: {
  horaFin := FormatTime(, "HH")
  horaInicio := Format("{:02}", Integer(horaFin) - 1)
  msg := horaInicio "hs - " horaFin "hs\`nBanca actual: "
  sendText(msg)
}`;
  const profile = parseProfileAhk(legacy, 'SLOTEAMOS');
  assert.equal(profile.buttons.length, 3);
  assert.deepEqual(profile.buttons[0], { id: '', label: 'Cvu', hotkey: 'F5', action: 'text', autoSend: true, autoSendMode: 'enter', variants: ['0000151500031769325152'], imagePath: '' });
  assert.equal(profile.buttons[1].variants[0], '{clip} carga lista ✅');
  assert.equal(profile.buttons[2].variants[0], '{antes}hs - {hora}hs{nl}Banca actual: {nl}Fichas actuales: ');
});

test('importa mensajes directos, concatenados, constantes y catálogo de atajos', () => {
  const source = `
; - Shift + D      Informacion de retiros
; - Shift + P      Explicacion de premio neto
global BRAND := "SLOTEAMOS"
+d:: {
  msg := "Retiros de " BRAND
    . "\`nMinimo: $5.000"
  PasteMessage(msg)
}
+p:: {
  PasteMessage("Premio neto", true)
}`;
  const profile = parseProfileAhk(source, 'Importado');
  assert.deepEqual(profile.buttons.map(button => button.action), ['text', 'text']);
  assert.equal(profile.buttons[0].label, 'Informacion de retiros');
  assert.equal(profile.buttons[0].variants[0], 'Retiros de SLOTEAMOS{nl}Minimo: $5.000');
  assert.equal(profile.buttons[1].label, 'Explicacion de premio neto');
  assert.equal(profile.buttons[1].variants[0], 'Premio neto');
  assert.equal(profile.buttons[1].autoSend, true);
});

test('importa pares de mensajes con usuario copiado sin confundir comentarios con envío', () => {
  const source = `NumpadAdd:: {
    user := Trim(A_Clipboard)
    variants := [["Confirmado", "Tenés 10% extra"], ["Listo", "Beneficio activo"]]
    selected := variants[Random(1, variants.Length)]
    confirmation := selected[1]
    benefit := selected[2]
    firstLine := user . " " . confirmation
    msg := firstLine . "\`r\`n" . benefit
    A_Clipboard := msg
    Send("^v")
    ; No contiene Send("{Enter}"), por eso no se envía automáticamente
  }`;
  const button = parseProfileAhk(source, 'TITO').buttons[0];
  assert.deepEqual(button.variants, ['{clip} Confirmado{nl}Tenés 10% extra', '{clip} Listo{nl}Beneficio activo']);
  assert.equal(button.autoSend, false);
});

test('importa msg iniciado en otra línea y variables de portapapeles personalizadas', () => {
  const source = `F8:: {
    previousHour := FormatTime(DateAdd(A_Now, -1, "Hours"), "HH")
    currentHour := FormatTime(A_Now, "HH")
    msg :=
      "REPORTE\`n"
      . previousHour ":00 a " currentHour ":00"
    sendSecure(msg)
  }
  +z:: {
    usuario := Trim(A_Clipboard)
    msg := "L " usuario " 🟣"
    sendSecure(msg)
  }`;
  const buttons = parseProfileAhk(source, 'TRBT').buttons;
  assert.equal(buttons[0].variants[0], 'REPORTE{nl}{antes}:00 a {hora}:00');
  assert.equal(buttons[1].variants[0], 'L {clip} 🟣');
});

test('conserva código AHK desconocido y sus funciones auxiliares', () => {
  const source = `#Requires AutoHotkey v2.0
CustomHelper(value) {
  MsgBox(value)
}
+y:: {
  CustomHelper("Mensaje especial")
}`;
  const profile = parseProfileAhk(source, 'Personalizado');
  assert.equal(profile.buttons[0].action, 'custom_ahk');
  assert.match(profile.buttons[0].rawAhk, /CustomHelper\("Mensaje especial"\)/);
  assert.match(profile.customAhkSupport, /CustomHelper\(value\)/);
  assert.doesNotMatch(profile.customAhkSupport, /\+y::/);
  const generated = buildProfileAhk(profile);
  assert.match(generated, /CustomHelper\(value\)/);
  assert.match(generated, /\+y:: \{[\s\S]*CustomHelper\("Mensaje especial"\)/);
});

test('mantiene como reservado un bloque realmente vacío', () => {
  const profile = parseProfileAhk('+Backspace:: {\n  ; Sin mensaje por ahora\n  return\n}', 'Vacío');
  assert.equal(profile.buttons[0].action, 'no_action');
});

test('reconoce alias, arreglos globales, portapapeles y cadenas de continuación', () => {
  const source = `
mensajes := ["Uno", "Dos"]
+y:: {
  indice := Random(1, mensajes.Length)
  msg := mensajes[indice]
  A_Clipboard := msg
  Send "^v"
}
F9:: {
  texto := "
  (
  Primera línea
  Segunda línea
  )"
  A_Clipboard := texto
  Send("^v")
}
F10:: {
  mensaje := "Hola"
  mensaje .= " mundo"
  A_Clipboard := mensaje
  Send("^v")
}`;
  const buttons = parseProfileAhk(source, 'Variantes').buttons;
  assert.deepEqual(buttons.map(button => button.action), ['text', 'text', 'text']);
  assert.deepEqual(buttons[0].variants, ['Uno', 'Dos']);
  assert.equal(buttons[1].variants[0], '  Primera línea{nl}  Segunda línea');
  assert.equal(buttons[2].variants[0], 'Hola mundo');
});

test('reconoce rutas y mensajes en español y reserva catálogos vacíos', () => {
  const source = `
+d:: {
  rutaImagen := "C:\\imagenes\\retiros.png"
  mensaje := "Primera"
  mensaje .= "\`nSegunda"
  A_Clipboard := mensaje
  Send("^v")
}
F12:: {
  opciones := []
  msg := opciones[Random(1, opciones.Length)]
  A_Clipboard := msg
  Send("^v")
}`;
  const buttons = parseProfileAhk(source, 'Español').buttons;
  assert.equal(buttons[0].action, 'image_text');
  assert.equal(buttons[0].imagePath, 'C:\\imagenes\\retiros.png');
  assert.equal(buttons[0].variants[0], 'Primera{nl}Segunda');
  assert.equal(buttons[1].action, 'no_action');
});

test('conserva automatizaciones interactivas aunque utilicen el portapapeles', () => {
  const source = `XButton1:: {
    KeyWait "XButton1"
    A_Clipboard := ""
    Send "^c"
    if !ClipWait(2) {
      ToolTip "No se copió nada"
      return
    }
    usuario := Trim(A_Clipboard)
    ToolTip usuario
  }`;
  const button = parseProfileAhk(source, 'Interactivo').buttons[0];
  assert.equal(button.action, 'custom_ahk');
  assert.match(button.rawAhk, /KeyWait/);
});

test('genera acciones nativas de control AutoHotkey', () => {
  const actions = [
    ['reload_script', 'Reload()'],
    ['exit_script', 'ExitApp()'],
    ['pause_script', 'Pause(-1)'],
    ['suspend_hotkeys', 'Suspend(-1)']
  ];
  for (const [action, instruction] of actions) {
    const source = buildProfileAhk({ buttons: [{ label: action, hotkey: '^!r', action }] });
    assert.match(source, new RegExp(instruction.replace(/[()]/g, '\\$&')));
    assert.doesNotMatch(source.split('renderTemplate(text)')[0], /variants :=/);
  }
});

test('imagen y texto esperan la carga y no envían por defecto', () => {
  const source = buildProfileAhk({ settings: { imageLoadDelay: 2400 }, buttons: [{ hotkey: '+s', action: 'image_text', imagePath: 'C:\\foto.png', variants: ['Hola'] }] });
  assert.match(source, /sendImageThenText\(imagePath, msg, false, "enter"\)/);
  assert.match(source, /global ZH_IMAGE_LOAD_DELAY := 2400/);
  assert.match(source, /Send\("\^v"\)\n    Sleep\(ZH_IMAGE_LOAD_DELAY\)/);
  assert.match(source, /if autoSend \{/);
});

test('puede activar envío automático y plantillas de portapapeles', () => {
  const source = buildProfileAhk({ settings: { sendMode: 'clipboard' }, buttons: [{ hotkey: '^1', action: 'text', autoSend: true, variants: ['Usuario: {portapapeles} · {hora}'] }] });
  assert.match(source, /sendRandom\(variants, true, "enter"\)/);
  assert.match(source, /StrReplace\(String\(text\), "\{portapapeles\}"/);
  assert.match(source, /StrReplace\(result, "\{clip\}"/);
  assert.match(source, /StrReplace\(result, "\{hora\}"/);
  assert.match(source, /DateAdd\(A_Now, -1, "Hours"\)/);
  assert.match(source, /StrReplace\(result, "\{hora anterior\}"/);
  assert.match(source, /StrReplace\(result, "\{antes\}"/);
  assert.match(source, /StrReplace\(result, "\{hm\}"/);
  assert.match(source, /StrReplace\(result, "\{hma\}"/);
  assert.match(source, /StrReplace\(result, "\{nl\}", "`n"\)/);
  assert.match(source, /"\{hora\}", FormatTime\(, "HH:00"\)/);
  assert.match(source, /"\{antes\}", FormatTime\(previousHour, "HH:00"\)/);
});

test('genera saludo por horario y atajo reservado', () => {
  const source = buildProfileAhk({ buttons: [
    { hotkey: 'NumpadMult', action: 'greeting_time', greeting: { morning: ['Día'], afternoon: ['Tarde'], night: ['Noche'], emojis: ['🙂'], emojiProbability: 55 } },
    { hotkey: '+Backspace', action: 'no_action' }
  ] });
  assert.match(source, /sendGreetingByTime\(morning, afternoon, night, emojis, 55, false, "enter"\)/);
  assert.match(source, /Atajo reservado sin acción/);
});
