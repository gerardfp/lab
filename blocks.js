'use strict';

/**
 * Catálogo declarativo de categorías y bloques de Circuit Lab.
 *
 * Para añadir, modificar o eliminar bloques:
 *  - Edita `BLOCK_CATEGORIES` para cambiar el orden, nombre, color o icono de las categorías.
 *  - Edita `CUSTOM_BLOCKS` para añadir, quitar o reprogramar bloques.
 *    Cada bloque define su interfaz (`label`, `args`, `kind`) y su comportamiento en JS (`run` o `eval`).
 */

const NOTES_LIST = [
  ['Do grave', 130.81],
  ['Re grave', 146.83],
  ['Mi grave', 164.81],
  ['Fa grave', 174.61],
  ['Sol grave', 196.00],
  ['La grave', 220.00],
  ['Si grave', 246.94],
  ['Do', 261.63],
  ['Re', 293.66],
  ['Mi', 329.63],
  ['Fa', 349.23],
  ['Sol', 392.00],
  ['La', 440.00],
  ['Si', 493.88],
  ['Do agudo', 523.25],
  ['Re agudo', 587.33],
  ['Mi agudo', 659.25],
  ['Sol agudo', 783.99]
];

const NOTE_FREQUENCIES = Object.fromEntries(NOTES_LIST);

const LED_PRESET_COLORS = [
  '#ef4444', '#f97316', '#ffb52e', '#eab308',
  '#22c55e', '#10b981', '#06b6d4', '#3b82f6',
  '#6366f1', '#a855f7', '#ec4899', '#ffffff'
];

const BLOCK_CATEGORIES = [
  { id: 'basic',     name: 'Básico',        color: '#2563eb', icon: 'bolt' },
  { id: 'button',    name: 'Botones',       color: '#db2777', iconSvg: 'icons/button.svg' },
  { id: 'led',       name: 'LED',           color: '#dc2626', iconSvg: 'icons/led.svg' },
  { id: 'strip',     name: 'Tira LED',      color: '#0d9488', iconSvg: 'icons/strip.svg' },
  { id: 'screen',    name: 'Pantalla',      color: '#4f46e5', iconSvg: 'icons/screen.svg' },
  { id: 'buzzer',    name: 'Sonido',        color: '#9333ea', iconSvg: 'icons/buzzer.svg' },
  { separator: true },
  { id: 'logic',     name: 'Lógica',        color: '#0891b2', icon: 'logic' },
  { id: 'loops',     name: 'Bucles',        color: '#16a34a', icon: 'loops' },
  { id: 'variables', name: 'Variables',     color: '#e11d48', icon: 'variables', custom: 'VARIABLE' },
  { id: 'math',      name: 'Matemáticas',   color: '#7c3aed', icon: 'math' },
  { id: 'text',      name: 'Texto y Color', color: '#d97706', icon: 'text' }
];

/**
 * Tipos de `kind`:
 *  - 'hat':       Evento raíz (sombrero), p. ej. `al iniciar`, `al pulsar`.
 *  - 'statement': Acción apilable, puede ser síncrona o `async` (p. ej. `esperar`, `tocar nota`).
 *  - 'value':     Expresión que devuelve un valor (`output`: 'Number' | 'String' | 'Colour').
 *  - 'boolean':   Expresión booleana hexagonal (`output`: 'Boolean').
 *
 * Tipos de `args`:
 *  - { name, type: 'component', componentType: 'button'|'led'|'strip'|'screen'|'buzzer' }
 *  - { name, type: 'dropdown',  options: [[etiqueta, valor], ...], default? }
 *  - { name, type: 'color_field', default: '#ffb52e' }
 *  - { name, type: 'number',    default: número | 'indexBase' | 'stripMax' }
 *  - { name, type: 'text',      default: string }
 *  - { name, type: 'color',     default: '#ffb52e' }
 *  - { name, type: 'any',       defaultText?: string, defaultNumber?: number }
 */
const CUSTOM_BLOCKS = [
  // ==================== BÁSICO / EVENTOS ====================
  {
    id: 'event_start',
    category: 'basic',
    kind: 'hat',
    label: 'al iniciar',
    tooltip: 'Ejecuta estos bloques al iniciar la simulación.'
  },
  {
    id: 'event_forever',
    category: 'basic',
    kind: 'hat',
    label: 'para siempre',
    tooltip: 'Repite continuamente estos bloques mientras dure la simulación.',
    toggleLabel: 'Evento «para siempre»'
  },
  {
    id: 'event_every',
    category: 'basic',
    kind: 'hat',
    label: 'cada %1 ms',
    args: [
      { name: 'MS', type: 'number', default: 1000 }
    ],
    tooltip: 'Ejecuta estos bloques periódicamente cada cierto número de milisegundos.',
    toggleLabel: 'Evento «cada X ms»'
  },
  {
    id: 'basic_wait',
    category: 'basic',
    kind: 'statement',
    label: 'esperar %1 ms',
    args: [
      { name: 'MS', type: 'number', default: 300 }
    ],
    tooltip: 'Detiene esta secuencia durante los milisegundos indicados.',
    async run(args, rt) {
      await rt.wait(args.MS);
    }
  },

  // ==================== BOTONES ====================
  {
    id: 'button_on_press',
    category: 'button',
    kind: 'hat',
    label: 'al pulsar %1',
    args: [
      { name: 'BUTTON', type: 'component', componentType: 'button' }
    ],
    tooltip: 'Se ejecuta cuando se pulsa el botón seleccionado (con ratón o teclado).'
  },
  {
    id: 'button_on_release',
    category: 'button',
    kind: 'hat',
    label: 'al soltar %1',
    args: [
      { name: 'BUTTON', type: 'component', componentType: 'button' }
    ],
    tooltip: 'Se ejecuta al soltar el botón seleccionado.'
  },
  {
    id: 'button_is_pressed',
    category: 'button',
    kind: 'boolean',
    label: '¿%1 está pulsado?',
    args: [
      { name: 'BUTTON', type: 'component', componentType: 'button' }
    ],
    tooltip: 'Devuelve verdadero mientras el botón esté mantenido pulsado.',
    eval(args, rt) {
      return rt.isButtonPressed(args.BUTTON);
    }
  },

  // ==================== LED SIMPLE ====================
  {
    id: 'led_set',
    category: 'led',
    kind: 'statement',
    label: '%1 %2',
    args: [
      { name: 'STATE', type: 'dropdown', options: [['encender', 'on'], ['apagar', 'off']] },
      { name: 'LED', type: 'component', componentType: 'led' }
    ],
    tooltip: 'Enciende o apaga un componente LED.',
    run(args, rt) {
      rt.setLed(args.LED, args.STATE === 'on');
    }
  },
  {
    id: 'led_toggle',
    category: 'led',
    kind: 'statement',
    label: 'alternar %1',
    args: [
      { name: 'LED', type: 'component', componentType: 'led' }
    ],
    tooltip: 'Cambia el estado del LED (si estaba encendido lo apaga y viceversa).',
    run(args, rt) {
      rt.toggleLed(args.LED);
    }
  },
  {
    id: 'led_is_on',
    category: 'led',
    kind: 'boolean',
    label: '¿%1 está encendido?',
    args: [
      { name: 'LED', type: 'component', componentType: 'led' }
    ],
    tooltip: 'Devuelve verdadero si el LED está encendido actualmente.',
    eval(args, rt) {
      return rt.isLedOn(args.LED);
    }
  },

  // ==================== TIRA LED ====================
  {
    id: 'strip_single_led',
    category: 'strip',
    kind: 'statement',
    label: 'encender un solo LED en %1 pos %2 color %3',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' },
      { name: 'POS', type: 'number', default: 'indexBase' },
      { name: 'COLOR', type: 'color', default: '#ffb52e' }
    ],
    tooltip: 'Apaga toda la tira y enciende únicamente el LED de la posición indicada.',
    toggleLabel: 'Bloque «encender un solo LED»',
    run(args, rt) {
      rt.setSingleStripPixel(args.STRIP, args.POS, args.COLOR);
    }
  },
  {
    id: 'strip_set_led',
    category: 'strip',
    kind: 'statement',
    label: 'encender LED en %1 pos %2 color %3',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' },
      { name: 'POS', type: 'number', default: 'indexBase' },
      { name: 'COLOR', type: 'color', default: '#ffb52e' }
    ],
    tooltip: 'Enciende el LED de esa posición con el color elegido sin alterar los demás.',
    run(args, rt) {
      rt.setStripPixel(args.STRIP, args.POS, args.COLOR);
    }
  },
  {
    id: 'strip_off_led',
    category: 'strip',
    kind: 'statement',
    label: 'apagar LED en %1 pos %2',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' },
      { name: 'POS', type: 'number', default: 'indexBase' }
    ],
    tooltip: 'Apaga el LED de esa posición dejando el resto como estaban.',
    run(args, rt) {
      rt.setStripPixel(args.STRIP, args.POS, null);
    }
  },
  {
    id: 'strip_fill',
    category: 'strip',
    kind: 'statement',
    label: 'rellenar %1 con color %2',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' },
      { name: 'COLOR', type: 'color', default: '#ffb52e' }
    ],
    tooltip: 'Enciende todos los LEDs de la tira con el mismo color.',
    run(args, rt) {
      rt.fillStrip(args.STRIP, args.COLOR);
    }
  },
  {
    id: 'strip_clear',
    category: 'strip',
    kind: 'statement',
    label: 'apagar toda la tira %1',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' }
    ],
    tooltip: 'Apaga todos los LEDs de la tira.',
    run(args, rt) {
      rt.clearStrip(args.STRIP);
    }
  },
  {
    id: 'strip_is_led_on',
    category: 'strip',
    kind: 'boolean',
    label: '¿LED encendido en %1 pos %2?',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' },
      { name: 'POS', type: 'number', default: 'indexBase' }
    ],
    tooltip: 'Devuelve verdadero si el LED de esa posición está encendido.',
    eval(args, rt) {
      return rt.isStripPixelOn(args.STRIP, args.POS);
    }
  },
  {
    id: 'strip_get_lit_led',
    category: 'strip',
    kind: 'value',
    output: 'Number',
    label: 'posición del LED encendido en %1',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' }
    ],
    tooltip: 'Devuelve la posición del primer LED encendido en la tira (o fuera de rango si está toda apagada).',
    toggleLabel: 'Bloque «posición del LED encendido»',
    eval(args, rt) {
      return rt.getFirstLitPixel(args.STRIP);
    }
  },
  {
    id: 'strip_get_led_color',
    category: 'strip',
    kind: 'value',
    output: 'Colour',
    label: 'color del LED en %1 pos %2',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' },
      { name: 'POS', type: 'number', default: 'indexBase' }
    ],
    tooltip: 'Devuelve el color actual del LED en esa posición (o vacío si está apagado).',
    eval(args, rt) {
      return rt.getStripPixelColor(args.STRIP, args.POS);
    }
  },
  {
    id: 'strip_length',
    category: 'strip',
    kind: 'value',
    output: 'Number',
    label: 'total de LEDs de %1',
    args: [
      { name: 'STRIP', type: 'component', componentType: 'strip' }
    ],
    tooltip: 'Devuelve cuántos LEDs tiene esta tira.',
    eval(args, rt) {
      return rt.getStripLength(args.STRIP);
    }
  },

  // ==================== PANTALLA OLED ====================
  {
    id: 'screen_text',
    category: 'screen',
    kind: 'statement',
    label: 'mostrar en %1 texto %2',
    args: [
      { name: 'SCREEN', type: 'component', componentType: 'screen' },
      { name: 'TEXT', type: 'any', defaultText: '¡Hola!' }
    ],
    tooltip: 'Muestra un texto único reemplazando el contenido de la pantalla.',
    run(args, rt) {
      rt.showScreenText(args.SCREEN, args.TEXT);
    }
  },
  {
    id: 'screen_line',
    category: 'screen',
    kind: 'statement',
    label: 'mostrar en %1 línea %2 texto %3',
    args: [
      { name: 'SCREEN', type: 'component', componentType: 'screen' },
      { name: 'LINE', type: 'number', default: 'indexBase' },
      { name: 'TEXT', type: 'any', defaultText: 'Puntos: 0' }
    ],
    tooltip: 'Escribe texto en una línea concreta sin borrar las demás líneas.',
    toggleLabel: 'Bloque «mostrar en línea»',
    run(args, rt) {
      rt.showScreenLine(args.SCREEN, args.LINE, args.TEXT);
    }
  },
  {
    id: 'screen_col',
    category: 'screen',
    kind: 'statement',
    label: 'mostrar en %1 columna %2 texto %3',
    args: [
      { name: 'SCREEN', type: 'component', componentType: 'screen' },
      { name: 'COL', type: 'number', default: 'indexBase' },
      { name: 'TEXT', type: 'any', defaultText: '0' }
    ],
    tooltip: 'Escribe texto a partir de la columna indicada en la primera línea sin borrar el resto.',
    toggleLabel: 'Bloque «mostrar en columna»',
    run(args, rt) {
      rt.showScreenColumn(args.SCREEN, args.COL, args.TEXT);
    }
  },
  {
    id: 'screen_at',
    category: 'screen',
    kind: 'statement',
    label: 'mostrar en %1 línea %2 col %3 texto %4',
    args: [
      { name: 'SCREEN', type: 'component', componentType: 'screen' },
      { name: 'LINE', type: 'number', default: 'indexBase' },
      { name: 'COL', type: 'number', default: 'indexBase' },
      { name: 'TEXT', type: 'any', defaultText: '0' }
    ],
    tooltip: 'Escribe texto en una línea y columna concretas de la pantalla.',
    toggleLabel: 'Bloque «mostrar en línea y columna»',
    run(args, rt) {
      rt.showScreenAt(args.SCREEN, args.LINE, args.COL, args.TEXT);
    }
  },
  {
    id: 'screen_clear',
    category: 'screen',
    kind: 'statement',
    label: 'limpiar pantalla %1',
    args: [
      { name: 'SCREEN', type: 'component', componentType: 'screen' }
    ],
    tooltip: 'Borra todo el contenido de la pantalla.',
    run(args, rt) {
      rt.clearScreen(args.SCREEN);
    }
  },

  // ==================== SONIDO / BUZZER ====================
  {
    id: 'buzzer_note',
    category: 'buzzer',
    kind: 'statement',
    label: 'tocar en %1 nota %2 durante %3 ms',
    args: [
      { name: 'BUZZER', type: 'component', componentType: 'buzzer' },
      { name: 'NOTE', type: 'dropdown', options: NOTES_LIST.map(([name]) => [name, name]), default: 'Do' },
      { name: 'MS', type: 'number', default: 200 }
    ],
    tooltip: 'Reproduce una nota musical en el buzzer durante el tiempo indicado.',
    async run(args, rt) {
      await rt.playNote(args.BUZZER, args.NOTE, args.MS);
    }
  },
  {
    id: 'buzzer_freq',
    category: 'buzzer',
    kind: 'statement',
    label: 'tocar en %1 tono %2 Hz durante %3 ms',
    args: [
      { name: 'BUZZER', type: 'component', componentType: 'buzzer' },
      { name: 'FREQ', type: 'number', default: 440 },
      { name: 'MS', type: 'number', default: 200 }
    ],
    tooltip: 'Reproduce una frecuencia en hercios (Hz) en el buzzer.',
    async run(args, rt) {
      await rt.playFreq(args.BUZZER, args.FREQ, args.MS);
    }
  },
  {
    id: 'buzzer_stop',
    category: 'buzzer',
    kind: 'statement',
    label: 'silenciar %1',
    args: [
      { name: 'BUZZER', type: 'component', componentType: 'buzzer' }
    ],
    tooltip: 'Detiene cualquier sonido activo en el buzzer.',
    run(args, rt) {
      rt.stopBuzzer(args.BUZZER);
    }
  },

  // ==================== TEXTO Y COLOR ====================
  {
    id: 'color_picker',
    category: 'text',
    kind: 'value',
    output: 'Colour',
    label: '%1',
    args: [
      { name: 'COLOR', type: 'color_field', default: '#ffb52e' }
    ],
    tooltip: 'Elige un color.',
    eval(args) {
      return args.COLOR;
    }
  },
  {
    id: 'text_join_2',
    category: 'text',
    kind: 'value',
    output: 'String',
    label: 'unir %1 %2',
    args: [
      { name: 'A', type: 'any', defaultText: 'Puntos: ' },
      { name: 'B', type: 'any', defaultNumber: 0 }
    ],
    tooltip: 'Une dos textos o números en un solo texto.',
    eval(args) {
      return String(args.A ?? '') + String(args.B ?? '');
    }
  },
  {
    id: 'text_join_3',
    category: 'text',
    kind: 'value',
    output: 'String',
    label: 'unir %1 %2 %3',
    args: [
      { name: 'A', type: 'any', defaultText: '' },
      { name: 'B', type: 'any', defaultText: ' · ' },
      { name: 'C', type: 'any', defaultText: '' }
    ],
    tooltip: 'Une tres textos o números en un solo texto.',
    eval(args) {
      return String(args.A ?? '') + String(args.B ?? '') + String(args.C ?? '');
    }
  }
];

/**
 * Contenido de las categorías del lenguaje que combinan bloques estándar de Blockly
 * con nuestros bloques personalizados. Usa `'indexBase'` para adaptar los valores sombra
 * iniciales al ajuste global (empezar en 1 o en 0).
 */
function buildStandardCategoryContents(categoryId, indexBase) {
  const maxDefault = indexBase + 3; // 1..4 en base 1, 0..3 en base 0
  switch (categoryId) {
    case 'logic':
      return [
        { kind: 'block', type: 'controls_if' },
        { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
        {
          kind: 'block',
          type: 'logic_compare',
          fields: { OP: 'EQ' },
          inputs: {
            A: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
            B: { shadow: { type: 'math_number', fields: { NUM: 0 } } }
          }
        },
        {
          kind: 'block',
          type: 'logic_compare',
          fields: { OP: 'GT' },
          inputs: {
            A: { shadow: { type: 'math_number', fields: { NUM: 0 } } },
            B: { shadow: { type: 'math_number', fields: { NUM: 0 } } }
          }
        },
        { kind: 'block', type: 'logic_operation', fields: { OP: 'AND' } },
        { kind: 'block', type: 'logic_operation', fields: { OP: 'OR' } },
        { kind: 'block', type: 'logic_negate' },
        { kind: 'block', type: 'logic_boolean', fields: { BOOL: 'TRUE' } }
      ];

    case 'loops':
      return [
        {
          kind: 'block',
          type: 'controls_repeat_ext',
          inputs: {
            TIMES: { shadow: { type: 'math_number', fields: { NUM: 4 } } }
          }
        },
        { kind: 'block', type: 'controls_whileUntil', fields: { MODE: 'WHILE' } },
        {
          kind: 'block',
          type: 'controls_for',
          inputs: {
            FROM: { shadow: { type: 'math_number', fields: { NUM: indexBase } } },
            TO:   { shadow: { type: 'math_number', fields: { NUM: maxDefault } } },
            BY:   { shadow: { type: 'math_number', fields: { NUM: 1 } } }
          }
        },
        { kind: 'block', type: 'controls_flow_statements', fields: { FLOW: 'BREAK' } }
      ];

    case 'math':
      return [
        { kind: 'block', type: 'math_number', fields: { NUM: 0 } },
        {
          kind: 'block',
          type: 'math_arithmetic',
          fields: { OP: 'ADD' },
          inputs: {
            A: { shadow: { type: 'math_number', fields: { NUM: 1 } } },
            B: { shadow: { type: 'math_number', fields: { NUM: 1 } } }
          }
        },
        {
          kind: 'block',
          type: 'math_random_int',
          inputs: {
            FROM: { shadow: { type: 'math_number', fields: { NUM: indexBase } } },
            TO:   { shadow: { type: 'math_number', fields: { NUM: maxDefault } } }
          }
        },
        {
          kind: 'block',
          type: 'math_modulo',
          inputs: {
            DIVIDEND: { shadow: { type: 'math_number', fields: { NUM: 10 } } },
            DIVISOR:  { shadow: { type: 'math_number', fields: { NUM: 2 } } }
          }
        }
      ];

    case 'text':
      return [
        { kind: 'block', type: 'text', fields: { TEXT: '¡Hola!' } }
        // Los bloques `text_join_2`, `text_join_3` y `color_picker` de CUSTOM_BLOCKS se añaden automáticamente
      ];

    default:
      return [];
  }
}

window.CircuitBlocks = {
  NOTES_LIST,
  NOTE_FREQUENCIES,
  LED_PRESET_COLORS,
  BLOCK_CATEGORIES,
  CUSTOM_BLOCKS,
  buildStandardCategoryContents
};
