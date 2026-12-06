'use strict';

const $ = (id) => document.getElementById(id);
const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
};

const BOARDS = {
  esp32: {
    id: 'esp32',
    name: 'ESP32-C3',
    subtitle: 'SIMULADOR ESP32',
    title: 'Circuit Lab · Simulador ESP32',
    pins: [
      'GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21',
      '5V', 'GND', '3V3', 'GPIO4', 'GPIO3', 'GPIO2', 'GPIO1', 'GPIO0'
    ]
  },
  rp2040: {
    id: 'rp2040',
    name: 'RP2040-Zero',
    subtitle: 'SIMULADOR RP2040-ZERO',
    title: 'Circuit Lab · Simulador RP2040-Zero',
    pins: [
      '5V', 'GND', '3V3',
      'GPIO0', 'GPIO1', 'GPIO2', 'GPIO3', 'GPIO4', 'GPIO5', 'GPIO6', 'GPIO7', 'GPIO8',
      'GPIO9', 'GPIO10', 'GPIO11', 'GPIO12', 'GPIO13',
      'GPIO14', 'GPIO15', 'GPIO26', 'GPIO27', 'GPIO28', 'GPIO29'
    ]
  }
};
let ports = BOARDS.esp32.pins;
const deviceTypes = { button: 'Botón', led: 'LED', strip: 'Tira LED', buzzer: 'Buzzer', screen: 'Pantalla', bus: 'Bus' };

// ==================== CONFIGURACIÓN GLOBAL ====================
const SETTINGS_KEY = 'circuit-lab-settings-v1';
const defaultSettings = () => ({ indexBase: 1, disabledBlocks: [], defaultBoard: 'esp32' });
let settings = defaultSettings();
try {
  const savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY));
  if (savedSettings && (savedSettings.indexBase === 0 || savedSettings.indexBase === 1)) {
    settings = {
      indexBase: savedSettings.indexBase,
      disabledBlocks: Array.isArray(savedSettings.disabledBlocks) ? savedSettings.disabledBlocks : [],
      defaultBoard: BOARDS[savedSettings.defaultBoard] ? savedSettings.defaultBoard : 'esp32'
    };
  }
} catch {}

function saveSettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}

// ==================== PROYECTO Y ALMACENAMIENTO ====================
const empty = () => ({
  boardType: settings.defaultBoard || 'esp32',
  components: [],
  wires: {},
  blocklyState: window.CircuitBlockEngine.createStarterWorkspaceState(),
  nextId: 1
});

function migrateLegacyProgramToBlockly(legacyProgram) {
  if (!legacyProgram || typeof legacyProgram !== 'object') {
    return window.CircuitBlockEngine.createStarterWorkspaceState();
  }
  const topBlocks = [];
  let xCursor = 30;
  for (const [evKey, list] of Object.entries(legacyProgram)) {
    if (!Array.isArray(list) || (!list.length && evKey !== 'start')) continue;
    const chain = [];
    if (evKey === 'start') {
      chain.push({ type: 'event_start', x: xCursor, y: 28 });
    } else {
      chain.push({ type: 'button_on_press', x: xCursor, y: 28, fields: { BUTTON: evKey } });
    }
    for (const b of list) {
      if (b.type === 'wait') {
        chain.push({
          type: 'basic_wait',
          inputs: { MS: { shadow: { type: 'math_number', fields: { NUM: Number(b.duration) || 300 } } } }
        });
      } else if (b.type === 'screen') {
        chain.push({
          type: 'screen_text',
          fields: { SCREEN: b.target || '' },
          inputs: { TEXT: { shadow: { type: 'text', fields: { TEXT: String(b.value ?? '') } } } }
        });
      } else if (b.type === 'sound') {
        chain.push({
          type: 'buzzer_note',
          fields: { BUZZER: b.target || '', NOTE: b.value || 'Do' },
          inputs: { MS: { shadow: { type: 'math_number', fields: { NUM: Number(b.duration) || 300 } } } }
        });
      } else if (b.type === 'light') {
        const targetComp = project?.components?.find((c) => c.id === b.target);
        if (targetComp?.type === 'led') {
          chain.push({
            type: 'led_set',
            fields: { STATE: b.value === 'off' ? 'off' : 'on', LED: b.target }
          });
        } else if (b.value === 'off') {
          chain.push({ type: 'strip_clear', fields: { STRIP: b.target || '' } });
        } else {
          chain.push({
            type: 'strip_fill',
            fields: { STRIP: b.target || '' },
            inputs: { COLOR: { shadow: { type: 'color_picker', fields: { COLOR: b.color || '#ffb52e' } } } }
          });
        }
      }
    }
    for (let i = 0; i < chain.length - 1; i++) {
      chain[i].next = { block: chain[i + 1] };
    }
    topBlocks.push(chain[0]);
    xCursor += 380;
  }
  if (!topBlocks.length) return window.CircuitBlockEngine.createStarterWorkspaceState();
  return { blocks: { languageVersion: 0, blocks: topBlocks } };
}

let project = empty();
try {
  const saved = JSON.parse(localStorage.getItem('circuit-lab-v2'));
  if (saved?.components) {
    project = saved;
    if (!BOARDS[project.boardType]) project.boardType = 'esp32';
    if (!project.blocklyState) {
      project.blocklyState = saved.game
        ? window.CircuitBlockEngine.createGrandPianoWorkspaceState(settings.indexBase)
        : migrateLegacyProgramToBlockly(saved.program);
    }
    delete project.program;
  }
} catch {}

function currentBoardId() {
  return BOARDS[project?.boardType] ? project.boardType : 'esp32';
}
function currentBoard() {
  return BOARDS[currentBoardId()];
}
function syncActiveBoardPorts() {
  ports = currentBoard().pins;
}
syncActiveBoardPorts();

let selected = null;
let selectedComponent = null;
let selectedWire = null;
let selectedBoard = false;
let controller = null;
let audio = null;
let blockEditor = null;

function component(id) { return project.components.find((item) => item.id === id); }
function save() {
  try {
    if (blockEditor) {
      project.blocklyState = blockEditor.saveState();
    }
    localStorage.setItem('circuit-lab-v2', JSON.stringify(project));
  } catch {
    $('run-state').textContent = 'Guardado local no disponible';
  }
}

function button(label, action) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  node.addEventListener('click', action);
  return node;
}

const pinSets = {
  button: ['SIG', 'GND'],
  led: ['SIG', 'GND'],
  buzzer: ['SIG', 'VCC', 'GND'],
  screen: ['SDA', 'SCL', 'VCC', 'GND'],
  strip: ['DIN', 'VCC', 'GND'],
  bus: []
};
function terminals(item) {
  if (item.type === 'bus') {
    const rails = item.rails || 2;
    const pins = item.pins || 6;
    const list = [];
    for (let r = 0; r < rails; r++) {
      for (let p = 0; p < pins; p++) list.push(`R${r}P${p}`);
    }
    return list;
  }
  const pins = pinSets[item.type];
  return item.type === 'strip' ? [...pins, 'DOUT', 'V+', 'G−'] : pins;
}

function parseBusPin(key) {
  if (!key || !key.includes(':')) return null;
  const [id, pin] = key.split(':');
  const item = component(id);
  if (!item || item.type !== 'bus') return null;
  const m = /^R(\d+)P(\d+)$/.exec(pin);
  if (!m) return null;
  const rail = Number(m[1]);
  const hole = Number(m[2]);
  if (rail >= (item.rails || 2) || hole >= (item.pins || 6)) return null;
  return { id, rail, pin: hole };
}

function migrateWires() {
  const legacy = project.wires || {};
  project.wires = {};
  for (const [id, source] of Object.entries(legacy)) {
    if (id.includes(':')) { project.wires[id] = source; continue; }
    const item = component(id);
    if (!item) continue;
    project.wires[id + ':' + pinSets[item.type][0]] = ports.includes(source) ? source : source + ':DOUT';
    project.wires[id + ':GND'] = 'GND';
    if (item.type !== 'button' && item.type !== 'led') project.wires[id + ':VCC'] = item.type === 'screen' ? '3V3' : '5V';
    if (item.type === 'screen') project.wires[id + ':SCL'] = ports.find((pin) => pin.startsWith('GPIO') && !Object.values(legacy).includes(pin));
  }
}
migrateWires();

function sourceName(key) {
  if (ports.includes(key)) {
    return currentBoardId() === 'rp2040'
      ? key.replace('GPIO', '')
      : key.replace('GPIO', '').replace('3V3', '3V');
  }
  const busInfo = parseBusPin(key);
  if (busInfo) {
    const base = settings.indexBase ?? 1;
    return `${component(busInfo.id)?.name || busInfo.id} C${busInfo.rail + base}·P${busInfo.pin + base}`;
  }
  const [id, pin] = key.split(':');
  return (component(id)?.name || id) + ' ' + pin;
}
const outputPins = { DOUT: 'DIN', 'V+': 'VCC', 'G−': 'GND' };
function isStripOutput(key) { return Boolean(key && key.includes(':') && (key.split(':')[1] in outputPins)); }
function isActiveSource(key) { return ports.includes(key) || isStripOutput(key); }
function isComponentSink(key) {
  if (!key || !key.includes(':') || parseBusPin(key) || isStripOutput(key)) return false;
  const [id, pin] = key.split(':');
  const item = component(id);
  return Boolean(item && pinSets[item.type]?.includes(pin));
}
function sinkCategory(pinName) {
  if (pinName === 'GND' || pinName === 'G−') return 'GND';
  if (pinName === 'VCC' || pinName === 'V+') return 'VCC';
  return 'GPIO';
}
function portMatchesCategory(port, cat) {
  if (cat === 'GND') return port === 'GND';
  if (cat === 'VCC') return port === '3V3' || port === '5V';
  return port.startsWith('GPIO');
}
function colorForRootPort(port) {
  if (port === 'GND') return '#20252b';
  if (port === '3V3') return '#dc712b';
  if (port === '5V') return '#dc3545';
  if (port?.startsWith('GPIO')) {
    const num = Number.parseInt(port.slice(4), 10);
    const idx = Number.isFinite(num) ? num : Math.max(0, ports.indexOf(port));
    return ['#347bc5', '#268358', '#cb9b00', '#8061b3', '#168b9e'][idx % 5];
  }
  return null;
}

/**
 * Resuelve la red eléctrica conectada a `startKey` sobre `wiresMap` (incluyendo carriles de bus
 * y cascadas de tiras LED). Devuelve `{ roots: Set<port>, categories: Set<'GND'|'VCC'|'GPIO'> }`.
 */
function traceNet(startKey, wiresMap = project.wires) {
  const roots = new Set();
  const categories = new Set();
  if (!startKey) return { roots, categories };

  const visited = new Set();
  const queue = [startKey];
  const addNode = (k) => {
    if (k && !visited.has(k)) {
      visited.add(k);
      queue.push(k);
    }
  };

  while (queue.length) {
    const cur = queue.shift();
    if (ports.includes(cur)) {
      roots.add(cur);
      categories.add(cur === 'GND' ? 'GND' : (cur === '3V3' || cur === '5V') ? 'VCC' : 'GPIO');
      continue;
    }

    const busInfo = parseBusPin(cur);
    if (busInfo) {
      const busItem = component(busInfo.id);
      const pinCount = busItem?.pins || 6;
      for (let p = 0; p < pinCount; p++) {
        const sibling = `${busInfo.id}:R${busInfo.rail}P${p}`;
        addNode(sibling);
      }
      if (wiresMap[cur]) addNode(wiresMap[cur]);
      for (const [t, s] of Object.entries(wiresMap)) {
        if (s === cur) {
          if (parseBusPin(t)) addNode(t);
          else if (isComponentSink(t)) categories.add(sinkCategory(t.split(':')[1]));
        }
      }
      continue;
    }

    if (isStripOutput(cur)) {
      const [id, out] = cur.split(':');
      categories.add(sinkCategory(out));
      addNode(`${id}:${outputPins[out]}`);
      for (const [t, s] of Object.entries(wiresMap)) {
        if (s === cur && parseBusPin(t)) addNode(t);
      }
      continue;
    }

    if (isComponentSink(cur)) {
      const [id, pin] = cur.split(':');
      categories.add(sinkCategory(pin));
      if (wiresMap[cur]) addNode(wiresMap[cur]);
      if (component(id)?.type === 'strip') {
        const matchOut = Object.entries(outputPins).find(([, inPin]) => inPin === pin)?.[0];
        if (matchOut) {
          for (const [t, s] of Object.entries(wiresMap)) {
            if (s === `${id}:${matchOut}`) addNode(t);
          }
        }
      }
    }
  }

  return { roots, categories };
}

function resolvePinRoot(pinKey, wiresMap = project.wires) {
  const { roots } = traceNet(pinKey, wiresMap);
  return roots.size === 1 ? [...roots][0] : null;
}

function hasStripCascadeCycle(wiresMap) {
  // Busca si alguna tira LED se alimenta directa o indirectamente (vía bus) de su propia salida
  const strips = project.components.filter((c) => c.type === 'strip');
  for (const s of strips) {
    for (const [outPin, inPin] of Object.entries(outputPins)) {
      // Desde la entrada `s.id:inPin`, seguir hacia la fuente sin cruzar internamente otras tiras salvo hacia arriba
      const seenPins = new Set();
      const stack = [wiresMap[`${s.id}:${inPin}`]].filter(Boolean);
      while (stack.length) {
        const k = stack.pop();
        if (!k || seenPins.has(k) || ports.includes(k)) continue;
        seenPins.add(k);
        if (k === `${s.id}:${outPin}`) return true;
        const b = parseBusPin(k);
        if (b) {
          const pinCount = component(b.id)?.pins || 6;
          for (let p = 0; p < pinCount; p++) {
            const sib = `${b.id}:R${b.rail}P${p}`;
            if (!seenPins.has(sib)) stack.push(sib);
            if (wiresMap[sib]) stack.push(wiresMap[sib]);
          }
          for (const [wt, ws] of Object.entries(wiresMap)) {
            if (ws === k && parseBusPin(wt)) stack.push(wt);
          }
        } else if (isStripOutput(k)) {
          const [upId, upOut] = k.split(':');
          if (upId === s.id) return true;
          const nextUp = wiresMap[`${upId}:${outputPins[upOut]}`];
          if (nextUp) stack.push(nextUp);
        }
      }
    }
  }
  return false;
}

function isWireGraphValid(wiresMap) {
  const busHoleUsage = new Map();
  const bumpHole = (k) => {
    busHoleUsage.set(k, (busHoleUsage.get(k) || 0) + 1);
  };

  for (const [target, source] of Object.entries(wiresMap)) {
    if (!target || !source || target === source) return false;
    const tBus = parseBusPin(target);
    const sBus = parseBusPin(source);
    if (tBus) bumpHole(target);
    if (sBus) bumpHole(source);

    if (isComponentSink(target)) {
      const [tId, tPin] = target.split(':');
      if (ports.includes(source)) {
        if (!portMatchesCategory(source, sinkCategory(tPin))) return false;
      } else if (isStripOutput(source)) {
        const [sId, sOut] = source.split(':');
        if (sId === tId || component(tId)?.type !== 'strip' || outputPins[sOut] !== tPin) return false;
      } else if (!sBus) {
        return false;
      }
    } else if (tBus) {
      // Un agujero de bus puede recibir de puerto de placa, salida de tira o puente desde otro agujero de bus
      if (!ports.includes(source) && !isStripOutput(source) && !sBus) return false;
    } else {
      return false;
    }
  }

  // Como en una protoboard física: máximo 1 cable insertado por agujero individual del bus
  for (const count of busHoleUsage.values()) {
    if (count > 1) return false;
  }

  if (hasStripCascadeCycle(wiresMap)) return false;

  // Comprobar coherencia eléctrica en cada cable/red (sin cortocircuitos ni mezcla VCC/GND/GPIO)
  for (const target of Object.keys(wiresMap)) {
    const { roots, categories } = traceNet(target, wiresMap);
    if (roots.size > 1 || categories.size > 1) return false;
    if (roots.size === 1 && categories.size === 1) {
      const root = [...roots][0];
      const cat = [...categories][0];
      if (!portMatchesCategory(root, cat)) return false;
    }
  }

  return true;
}

function buildCandidateWires(a, b, baseWires = project.wires) {
  if (!a || !b || a === b) return null;
  const next = { ...baseWires };
  if (isComponentSink(a) && (isActiveSource(b) || parseBusPin(b))) {
    next[a] = b;
    return next;
  }
  if (isComponentSink(b) && (isActiveSource(a) || parseBusPin(a))) {
    next[b] = a;
    return next;
  }
  if (parseBusPin(a) && isActiveSource(b)) {
    next[a] = b;
    return next;
  }
  if (parseBusPin(b) && isActiveSource(a)) {
    next[b] = a;
    return next;
  }
  if (parseBusPin(a) && parseBusPin(b)) {
    next[b] = a;
    return next;
  }
  return null;
}

function selectSource(key) {
  if (controller) return;
  if (!selected || selected === key) {
    selected = selected === key ? null : key;
  } else {
    const a = selected;
    const b = key;
    if (project.wires[a] === b) {
      halt();
      delete project.wires[a];
      save();
    } else if (project.wires[b] === a) {
      halt();
      delete project.wires[b];
      save();
    } else {
      const candidate = buildCandidateWires(a, b, project.wires);
      if (candidate && isWireGraphValid(candidate)) {
        halt();
        project.wires = candidate;
        save();
      }
    }
    selected = null;
  }
  renderWires();
}

function connected(id) {
  const item = component(id);
  if (!item) return false;
  return pinSets[item.type].every((pin) => {
    const root = resolvePinRoot(id + ':' + pin);
    return Boolean(root && portMatchesCategory(root, sinkCategory(pin)));
  });
}

const board = document.querySelector('.c3-board');
function positionBoard() {
  const pos = project.board || { x: 35, y: 50 };
  board.style.left = pos.x + 'px';
  board.style.top = pos.y + 'px';
}
let boardDragged = false;
board.onclick = (e) => {
  if (controller) return;
  if (!boardDragged && !e.target.closest('.svg-pin, .resize-handle')) selectBoard(true);
};
board.onpointerdown = (e) => {
  if (controller || e.button !== 0 || e.target.closest('button, .svg-pin, .resize-handle')) return;
  boardDragged = false;
  const pos = project.board || { x: 35, y: 50 };
  const startX = e.clientX, startY = e.clientY, origX = pos.x, origY = pos.y;
  board.setPointerCapture(e.pointerId);
  board.onpointermove = (move) => {
    if (!boardDragged && Math.hypot(move.clientX - startX, move.clientY - startY) < 4) return;
    boardDragged = true;
    const zoom = circuitView.zoom;
    project.board = {
      x: Math.max(0, origX + (move.clientX - startX) / zoom),
      y: Math.max(4, origY + (move.clientY - startY) / zoom)
    };
    positionBoard();
    fitCanvas();
    drawWires();
  };
  board.onlostpointercapture = () => {
    board.onpointermove = null;
    if (boardDragged) save();
  };
};

function colorForNet(key, wiresMap = project.wires) {
  const { roots, categories } = traceNet(key, wiresMap);
  if (roots.size === 1) {
    const c = colorForRootPort([...roots][0]);
    if (c) return c;
  }
  if (categories.has('GND')) return '#20252b';
  if (categories.has('VCC')) return '#dc3545';
  if (categories.has('GPIO')) return '#347bc5';
  return '#64748b';
}
function wireColor(id) {
  return colorForNet(id);
}
function wirePath(x1, y1, x2, y2) {
  const dx = Math.max(24, Math.abs(x2 - x1) * 0.4);
  return `M ${x1} ${y1} C ${x1 + (x2 >= x1 ? dx : -dx)} ${y1}, ${x2 + (x2 >= x1 ? -dx : dx)} ${y2}, ${x2} ${y2}`;
}
function previewColor(key) {
  if (ports.includes(key)) return colorForRootPort(key) || '#347bc5';
  return colorForNet(key);
}
function clearWirePreview() {
  $('wire-preview')?.remove();
}
function updateWirePreview(clientX, clientY) {
  if (!selected) { clearWirePreview(); return; }
  const origin = $('hole-' + selected);
  if (!origin) return;
  const zoom = circuitView?.zoom || 1;
  const bounds = $('schematic').getBoundingClientRect();
  const vp = $('circuit-viewport').getBoundingClientRect();
  const cx = Math.min(vp.right, Math.max(vp.left, clientX));
  const cy = Math.min(vp.bottom, Math.max(vp.top, clientY));
  const start = origin.getBoundingClientRect();
  const x1 = (start.left + start.width / 2 - bounds.left) / zoom;
  const y1 = (start.top + start.height / 2 - bounds.top) / zoom;
  const x2 = (cx - bounds.left) / zoom;
  const y2 = (cy - bounds.top) / zoom;
  let preview = $('wire-preview');
  if (!preview) {
    preview = svg('path', { id: 'wire-preview', class: 'wire-preview' });
    $('wires').append(preview);
  }
  preview.setAttribute('d', wirePath(x1, y1, x2, y2));
  preview.style.setProperty('--wire', previewColor(selected));
}
function clearTrace() {
  $('schematic').classList.remove('tracing');
  $('schematic').querySelectorAll('.traced').forEach((node) => node.classList.remove('traced'));
}
function drawWires() {
  clearTrace();
  const preview = selected ? $('wire-preview') : null;
  const zoom = circuitView?.zoom || 1;
  const bounds = $('schematic').getBoundingClientRect();
  $('wires').setAttribute('viewBox', `0 0 ${bounds.width / zoom} ${bounds.height / zoom}`);
  const lines = [];
  for (const [id, source] of Object.entries(project.wires)) {
    const origin = $('hole-' + source);
    const destination = $('hole-' + id);
    if (!origin || !destination) continue;
    const start = origin.getBoundingClientRect();
    const end = destination.getBoundingClientRect();
    const x1 = (start.left + start.width / 2 - bounds.left) / zoom;
    const y1 = (start.top + start.height / 2 - bounds.top) / zoom;
    const x2 = (end.left + end.width / 2 - bounds.left) / zoom;
    const y2 = (end.top + end.height / 2 - bounds.top) / zoom;
    const d = wirePath(x1, y1, x2, y2);
    const line = svg('g', { class: 'wire-group' },
      svg('path', { class: 'wire-hit', d }),
      svg('path', { class: 'wire-path', d })
    );
    line.style.setProperty('--wire', wireColor(id, source));
    line.dataset.wire = id;
    if (selectedWire === id) line.classList.add('is-selected');
    line.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!controller && !selected) selectWire(id);
    });
    line.onpointerenter = () => {
      if (controller || selected) return;
      clearTrace();
      $('schematic').classList.add('tracing');
      for (const hole of [origin, destination]) {
        hole.closest('.device-card,.c3-board')?.classList.add('traced');
        hole.classList.add('traced');
      }
      line.classList.add('traced');
    };
    line.onpointerleave = clearTrace;
    lines.push(line);
  }
  if (preview) lines.push(preview);
  $('wires').replaceChildren(...lines);
  syncBusRailColors();
  syncWireSelectionClasses();
}
function syncBusRailColors() {
  for (const item of project.components) {
    if (item.type !== 'bus') continue;
    const card = $('device-' + item.id);
    if (!card) continue;
    card.querySelectorAll('.bus-rail-line').forEach((lineEl) => {
      const r = Number(lineEl.dataset.rail);
      const { roots, categories } = traceNet(`${item.id}:R${r}P0`);
      const poweredColor = roots.size === 1
        ? colorForRootPort([...roots][0])
        : categories.has('GND')
          ? '#20252b'
          : categories.has('VCC')
            ? '#dc3545'
            : null;
      lineEl.classList.toggle('is-powered', Boolean(roots.size === 1 && poweredColor));
      if (poweredColor) lineEl.style.setProperty('--rail-color', poweredColor);
      else lineEl.style.removeProperty('--rail-color');
    });
  }
}
function renderWires() {
  $('schematic').classList.toggle('wiring', Boolean(selected));
  if (!selected) clearWirePreview();
  document.querySelectorAll('[data-source]').forEach((node) => {
    node.classList.toggle('selected', selected === node.dataset.source);
    node.setAttribute('aria-pressed', String(selected === node.dataset.source));
  });
  drawWires();
}

function removeComponent(id) {
  halt();
  project.components = project.components.filter((item) => item.id !== id);
  for (const [target, source] of Object.entries(project.wires)) {
    if ([target, source].some((key) => key.startsWith(id + ':'))) delete project.wires[target];
  }
  selected = null;
  selectedComponent = null;
  selectedWire = null;
  selectedBoard = false;
  renderComponents();
  blockEditor?.syncComponentFields();
  save();
}

function normalizeKey(rawKey) {
  if (!rawKey) return '';
  return rawKey.length === 1 ? rawKey.toLowerCase() : rawKey;
}
function formatKeyLabel(k, short = false) {
  if (!k) return '';
  if (k === ' ') return short ? '␣' : 'Espacio';
  const arrows = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
  if (arrows[k]) return arrows[k];
  if (k === 'Enter') return short ? '⏎' : 'Enter';
  return k.length === 1 ? k.toUpperCase() : k;
}

function addComponent(type) {
  if (controller) return;
  halt();
  const id = 'c' + project.nextId++;
  const index = project.components.filter((item) => item.type === type).length + 1;
  const entry = { id, type, name: deviceTypes[type] + ' ' + index };
  if (type === 'button') { entry.color = '#de4855'; entry.key = ''; }
  if (type === 'led') entry.color = '#e0473c';
  if (type === 'strip') entry.count = project.lastStripCount || 4;
  if (type === 'bus') {
    entry.rails = project.lastBusRails || 2;
    entry.pins = project.lastBusPins || 6;
  }
  if (type === 'screen') entry.resolution = '128x64';
  project.components.push(entry);
  selectedComponent = id;
  renderComponents();
  blockEditor?.syncComponentFields();
  save();
}

const svgCache = new Map();
const iconCache = new Map();
function scopeSvgDefs(el, scopeId) {
  if (!scopeId) return el;
  const idMap = new Map();
  el.querySelectorAll('defs [id]').forEach((node) => {
    const oldId = node.id;
    const newId = `${oldId}-${scopeId}`;
    node.id = newId;
    idMap.set(oldId, newId);
  });
  if (idMap.size) {
    el.querySelectorAll('*').forEach((node) => {
      for (const attr of node.attributes) {
        for (const [oldId, newId] of idMap) {
          if (attr.value.includes(`#${oldId}`)) {
            attr.value = attr.value.replaceAll(`#${oldId}`, `#${newId}`);
          }
        }
      }
    });
  }
  return el;
}
function cloneComponentSvg(type, scopeId = '') {
  const tpl = svgCache.get(type);
  const el = tpl ? document.importNode(tpl, true) : svg('svg', { viewBox: '0 0 80 60' });
  return scopeSvgDefs(el, scopeId);
}
function createComponentIcon(type, scopeId) {
  const tpl = iconCache.get(type) || svgCache.get(type);
  const icon = scopeSvgDefs(tpl ? document.importNode(tpl, true) : svg('svg', { viewBox: '0 0 24 24' }), scopeId);
  icon.setAttribute('focusable', 'false');
  return icon;
}
function renderToolboxIcons() {
  document.querySelectorAll('#component-toolbox button[data-add]').forEach((btn) => {
    const slot = btn.querySelector('.tool-icon');
    if (!slot) return;
    const type = btn.dataset.add;
    slot.replaceChildren(createComponentIcon(type, 'tool-' + type));
  });
}

function createResizeHandle(svgEl, type, getScale, onScale) {
  const handle = document.createElement('div');
  handle.className = 'resize-handle';
  handle.title = 'Arrastrar para redimensionar';
  handle.setAttribute('aria-hidden', 'true');
  handle.append(svg('svg', { viewBox: '0 0 16 16', focusable: 'false' },
    svg('path', {
      d: 'M 3.5 8 V 3.5 H 8 M 12.5 8 V 12.5 H 8 M 4 4 L 12 12',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.8,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    })
  ));
  handle.onclick = (e) => e.stopPropagation();
  handle.onpointerdown = (e) => {
    if (controller || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const origScale = getScale();
    const { w, h } = getBaseSize(svgEl, type);
    const origW = w * origScale;
    const origH = h * origScale;
    const denom = origW * origW + origH * origH;
    const startX = e.clientX;
    const startY = e.clientY;
    handle.classList.add('dragging');
    handle.setPointerCapture(e.pointerId);
    handle.onpointermove = (move) => {
      const dx = (move.clientX - startX) / circuitView.zoom;
      const dy = (move.clientY - startY) / circuitView.zoom;
      const factor = 1 + (dx * origW + dy * origH) / denom;
      const nextScale = Math.round(Math.min(3, Math.max(0.4, origScale * factor)) * 100) / 100;
      onScale(nextScale);
      fitCanvas();
      drawWires();
    };
    handle.onlostpointercapture = () => {
      handle.classList.remove('dragging');
      handle.onpointermove = null;
      save();
    };
  };
  return handle;
}

function applyBoardScale() {
  const svgEl = board.querySelector('.board-svg');
  if (!svgEl) return;
  const scale = project.boardScale || 1;
  const { w, h } = getBaseSize(svgEl, currentBoardId());
  svgEl.style.width = Math.round(w * scale * 10) / 10 + 'px';
  svgEl.style.height = Math.round(h * scale * 10) / 10 + 'px';
}
function syncBoardControls() {
  const id = currentBoardId();
  const boardDef = BOARDS[id];
  if ($('toolbox-board-select')) $('toolbox-board-select').value = id;
  if ($('board-type')) $('board-type').value = id;
  if ($('toolbox-board-icon')) {
    $('toolbox-board-icon').replaceChildren(createComponentIcon(id, 'toolbox-board'));
  }
  if ($('brand-subtitle')) $('brand-subtitle').textContent = boardDef.subtitle;
  document.title = boardDef.title;
}
function renderBoard() {
  const boardDef = currentBoard();
  syncActiveBoardPorts();
  board.dataset.board = boardDef.id;
  const boardSvg = cloneComponentSvg(boardDef.id, 'board');
  boardSvg.classList.add('board-svg');
  for (const pin of ports) {
    const pinEl = boardSvg.querySelector('#' + CSS.escape('pin-' + pin));
    if (!pinEl) continue;
    pinEl.dataset.source = pin;
    pinEl.setAttribute('role', 'button');
    pinEl.setAttribute('tabindex', '0');
    pinEl.setAttribute('aria-label', sourceName(pin));
    const hole = pinEl.querySelector('.pin-hole') || pinEl;
    hole.id = 'hole-' + pin;
    pinEl.addEventListener('click', (e) => { e.stopPropagation(); selectSource(pin); });
    pinEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSource(pin); }
    });
  }
  const handle = createResizeHandle(
    boardSvg,
    boardDef.id,
    () => project.boardScale || 1,
    (nextScale) => {
      project.boardScale = nextScale;
      applyBoardScale();
      if (selectedBoard) $('component-scale').value = Math.round(nextScale * 100);
    }
  );
  board.replaceChildren(boardSvg, handle);
  applyBoardScale();
  board.classList.toggle('is-selected', selectedBoard);
  syncBoardControls();
}

const PREFERRED_PIN_REMAP = {
  esp32_to_rp2040: { GPIO20: 'GPIO15', GPIO21: 'GPIO14' },
  rp2040_to_esp32: { GPIO15: 'GPIO20', GPIO14: 'GPIO21' }
};

function remapWiresForBoard(prevBoardId, nextBoardId) {
  const nextPorts = BOARDS[nextBoardId].pins;
  const nextPortSet = new Set(nextPorts);
  const usedGpios = new Set();
  for (const source of Object.values(project.wires)) {
    if (nextPortSet.has(source) && source.startsWith('GPIO')) {
      usedGpios.add(source);
    }
  }

  const prefMap = PREFERRED_PIN_REMAP[`${prevBoardId}_to_${nextBoardId}`] || {};
  const assigned = new Map();

  for (const [target, source] of Object.entries(project.wires)) {
    if (!source || source.includes(':') || nextPortSet.has(source)) continue;
    if (!source.startsWith('GPIO')) {
      delete project.wires[target];
      continue;
    }
    if (!assigned.has(source)) {
      const pref = prefMap[source];
      const replacement = (pref && nextPortSet.has(pref) && !usedGpios.has(pref))
        ? pref
        : nextPorts.find((p) => p.startsWith('GPIO') && !usedGpios.has(p)) || null;
      assigned.set(source, replacement);
      if (replacement) usedGpios.add(replacement);
    }
    const mapped = assigned.get(source);
    if (mapped) project.wires[target] = mapped;
    else delete project.wires[target];
  }
}

function setBoardType(nextType) {
  if (!BOARDS[nextType] || controller) return;
  const prevType = currentBoardId();
  if (nextType === prevType) {
    syncBoardControls();
    return;
  }
  halt();
  selected = null;
  clearWirePreview();
  remapWiresForBoard(prevType, nextType);
  project.boardType = nextType;
  settings.defaultBoard = nextType;
  saveSettings();
  syncActiveBoardPorts();
  renderBoard();
  fitCanvas();
  renderWires();
  if (selectedBoard) selectBoard(true);
  else if (selectedWire) selectWire(selectedWire);
  save();
}

async function fetchSvgInto(url, cache, key) {
  try {
    const res = await fetch(url);
    if (!res.ok) return;
    const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
    const root = doc.documentElement;
    if (root?.tagName.toLowerCase() === 'svg') cache.set(key, root);
  } catch {}
}
async function loadSvgTemplates() {
  const boardTypes = Object.keys(BOARDS);
  const compTypes = [...boardTypes, ...Object.keys(deviceTypes)];
  const iconTypes = [...boardTypes, 'wire', ...Object.keys(deviceTypes)];
  await Promise.all([
    ...compTypes.map((type) => fetchSvgInto(`components/${type}.svg?v=5`, svgCache, type)),
    ...iconTypes.map((type) => fetchSvgInto(`icons/${type}.svg?v=2`, iconCache, type))
  ]);
  renderBoard();
  renderToolboxIcons();
  renderComponents();
  if (selectedWire) selectWire(selectedWire);
  else if (selectedBoard) selectBoard(true);
}

function compatibleSourcesFor(target) {
  const currentSource = project.wires[target];
  const baseWithoutCurrent = { ...project.wires };
  delete baseWithoutCurrent[target];

  const candidates = [...ports];
  for (const item of project.components) {
    if (item.type === 'strip') {
      for (const out of Object.keys(outputPins)) candidates.push(`${item.id}:${out}`);
    } else if (item.type === 'bus') {
      for (const pin of terminals(item)) candidates.push(`${item.id}:${pin}`);
    }
  }
  return candidates.filter((cand) => (
    cand === currentSource || isWireGraphValid({ ...baseWithoutCurrent, [target]: cand })
  ));
}
function createWireIcon(color) {
  const icon = createComponentIcon('wire', 'bar-wire');
  icon.style.setProperty('--wire', color);
  return icon;
}

const baseWidths = { esp32: 185, rp2040: 185, button: 84, led: 70, buzzer: 90, screen: 156, strip: 176, bus: 136 };
const baseHeights = { esp32: 375, rp2040: 392, button: 84, led: 92, buzzer: 90, screen: 108, strip: 54, bus: 60 };
function getBaseSize(svgEl, type) {
  if (svgCache.has(type)) {
    const raw = svgEl?.getAttribute('viewBox');
    if (raw) {
      const parts = raw.trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) return { w: parts[2], h: parts[3] };
    }
  }
  return { w: baseWidths[type] || 84, h: baseHeights[type] || 84 };
}
function applyComponentScale(card, item) {
  const svgEl = card?.querySelector('.component-svg');
  if (!svgEl) return;
  const scale = item.scale || 1;
  const { w, h } = getBaseSize(svgEl, item.type);
  svgEl.style.width = Math.round(w * scale * 10) / 10 + 'px';
  svgEl.style.height = Math.round(h * scale * 10) / 10 + 'px';
}

function syncWireSelectionClasses() {
  for (const line of $('wires').querySelectorAll('.wire-group')) {
    const target = line.dataset.wire;
    const source = project.wires[target] || '';
    const isConn = selectedComponent
      ? (target.startsWith(selectedComponent + ':') || source.startsWith(selectedComponent + ':'))
      : selectedBoard
        ? ports.includes(source)
        : false;
    line.classList.toggle('is-selected', target === selectedWire);
    line.classList.toggle('is-connected', isConn);
  }
}
function syncSelectionFlag() {
  $('schematic').classList.toggle(
    'has-selection',
    Boolean((selectedComponent && component(selectedComponent)) || (selectedWire && project.wires[selectedWire]) || selectedBoard)
  );
}

function selectBoard(active) {
  if (controller && active) return;
  selectedBoard = Boolean(active);
  if (selectedBoard) {
    selectedComponent = null;
    selectedWire = null;
    for (const card of $('parts').querySelectorAll('.device-card')) {
      card.classList.remove('is-selected');
      card.querySelector('.component-select')?.setAttribute('aria-pressed', 'false');
    }
  }
  board.classList.toggle('is-selected', selectedBoard);
  syncWireSelectionClasses();
  syncSelectionFlag();
  if (!selectedBoard) {
    if (!component(selectedComponent) && !selectedWire) $('component-settings').hidden = true;
    return;
  }
  $('component-settings').hidden = false;
  $('selection-icon').replaceChildren(createComponentIcon(currentBoardId(), 'bar-board'));
  $('board-type-field').hidden = false;
  $('board-type').value = currentBoardId();
  $('component-name-field').hidden = true;
  $('component-color-field').hidden = true;
  $('component-key-field').hidden = true;
  $('component-count-field').hidden = true;
  $('component-rails-field').hidden = true;
  $('component-pins-field').hidden = true;
  $('component-res-field').hidden = true;
  $('component-scale-field').hidden = false;
  $('wire-info').hidden = true;
  $('wire-source-field').hidden = true;
  $('delete-component').hidden = true;
  $('component-scale').value = Math.round((project.boardScale || 1) * 100);
}

function selectWire(target) {
  if (controller && target) return;
  const source = target ? project.wires[target] : null;
  selectedWire = source ? target : null;
  if (selectedWire) {
    selectedComponent = null;
    selectedBoard = false;
    board.classList.remove('is-selected');
    for (const card of $('parts').querySelectorAll('.device-card')) {
      card.classList.remove('is-selected');
      card.querySelector('.component-select')?.setAttribute('aria-pressed', 'false');
    }
  }
  syncWireSelectionClasses();
  syncSelectionFlag();
  if (!selectedWire) {
    if (!component(selectedComponent) && !selectedBoard) $('component-settings').hidden = true;
    return;
  }
  $('component-settings').hidden = false;
  $('selection-icon').replaceChildren(createWireIcon(wireColor(selectedWire, source)));
  $('board-type-field').hidden = true;
  $('component-name-field').hidden = true;
  $('component-color-field').hidden = true;
  $('component-key-field').hidden = true;
  $('component-count-field').hidden = true;
  $('component-rails-field').hidden = true;
  $('component-pins-field').hidden = true;
  $('component-res-field').hidden = true;
  $('component-scale-field').hidden = true;
  $('wire-info').hidden = false;
  $('wire-info').textContent = `Cable · ${sourceName(source)} → ${sourceName(selectedWire)}`;
  $('wire-source-field').hidden = false;
  $('delete-component').hidden = false;
  const select = $('wire-source-select');
  select.replaceChildren();
  for (const cand of compatibleSourcesFor(selectedWire)) {
    select.add(new Option(sourceName(cand), cand));
  }
  select.value = source;
}

function selectComponent(id) {
  if (controller && id) return;
  selectedComponent = id;
  const item = component(id);
  if (item) {
    selectedWire = null;
    selectedBoard = false;
    board.classList.remove('is-selected');
  }
  for (const card of $('parts').querySelectorAll('.device-card')) {
    const isSelected = card.dataset.component === id;
    card.classList.toggle('is-selected', isSelected);
    card.querySelector('.component-select').setAttribute('aria-pressed', String(isSelected));
  }
  syncWireSelectionClasses();
  syncSelectionFlag();
  if (!item) {
    if (!selectedWire && !selectedBoard) $('component-settings').hidden = true;
    return;
  }
  $('component-settings').hidden = false;
  $('selection-icon').replaceChildren(createComponentIcon(item.type, 'bar-' + item.id));
  $('board-type-field').hidden = true;
  $('component-name-field').hidden = false;
  $('component-color-field').hidden = !['button', 'led'].includes(item.type);
  $('component-key-field').hidden = item.type !== 'button';
  $('component-count-field').hidden = item.type !== 'strip';
  $('component-rails-field').hidden = item.type !== 'bus';
  $('component-pins-field').hidden = item.type !== 'bus';
  $('component-res-field').hidden = item.type !== 'screen';
  $('component-scale-field').hidden = false;
  $('wire-info').hidden = true;
  $('wire-source-field').hidden = true;
  $('delete-component').hidden = false;
  $('component-name').value = item.name;
  $('component-color').value = item.color || (item.type === 'button' ? '#de4855' : '#e0473c');
  $('component-key').value = formatKeyLabel(item.key || '');
  $('component-count').value = item.count || 4;
  $('component-rails').value = item.rails || 2;
  $('component-pins').value = item.pins || 6;
  $('component-res').value = item.resolution || '128x64';
  $('component-scale').value = Math.round((item.scale || 1) * 100);
}

function updateComponentName(card, item) {
  card.querySelector('.component-select').setAttribute('aria-label', 'Seleccionar ' + item.name);
  card.querySelector('.button-hit')?.setAttribute('aria-label', 'Pulsar ' + item.name);
  for (const pin of card.querySelectorAll('[data-source]')) {
    pin.setAttribute('aria-label', sourceName(pin.dataset.source));
  }
  const label = card.querySelector('.component-name');
  if (!label) return;
  label.textContent = item.name;
  label.removeAttribute('textLength');
  const width = Number(label.dataset.width);
  if (label.getComputedTextLength() > width) {
    label.setAttribute('textLength', width);
    label.setAttribute('lengthAdjust', 'spacingAndGlyphs');
  }
}

$('component-name').addEventListener('change', (event) => {
  const item = component(selectedComponent);
  const input = event.target;
  const name = input.value.trim();
  input.value = name || item.name;
  if (!name || name === item.name) return;
  item.name = name;
  updateComponentName($(`device-${item.id}`), item);
  blockEditor?.syncComponentFields();
  save();
});
$('component-color').addEventListener('input', (event) => {
  const item = component(selectedComponent);
  if (!item) return;
  item.color = event.target.value;
  const visual = $('output-' + item.id);
  if (visual) {
    visual.style.setProperty(item.type === 'button' ? '--button' : '--led-color', item.color);
  }
});
$('component-color').addEventListener('change', () => save());
$('component-key').addEventListener('keydown', (event) => {
  const item = component(selectedComponent);
  if (!item || item.type !== 'button') return;
  if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'].includes(event.key)) return;
  if (event.key === 'Escape') {
    event.stopPropagation();
    event.target.blur();
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  item.key = (event.key === 'Backspace' || event.key === 'Delete') ? '' : normalizeKey(event.key);
  event.target.value = formatKeyLabel(item.key);
  const keyLabel = $(`device-${item.id}`)?.querySelector('#button-key-label');
  if (keyLabel) keyLabel.textContent = formatKeyLabel(item.key, true);
  save();
});
$('component-count').addEventListener('change', (event) => {
  const item = component(selectedComponent);
  const input = event.target;
  if (!item || !input.reportValidity()) {
    if (item) input.value = item.count || 4;
    return;
  }
  if (input.valueAsNumber === (item.count || 4)) return;
  halt();
  item.count = input.valueAsNumber;
  project.lastStripCount = item.count;
  save();
  renderComponents();
});
function pruneOutOfBoundsBusWires(busItem) {
  const validPins = new Set(terminals(busItem).map((p) => `${busItem.id}:${p}`));
  for (const [t, s] of Object.entries(project.wires)) {
    if ((t.startsWith(busItem.id + ':') && !validPins.has(t)) ||
        (s.startsWith(busItem.id + ':') && !validPins.has(s))) {
      delete project.wires[t];
    }
  }
}
$('component-rails').addEventListener('change', (event) => {
  const item = component(selectedComponent);
  const input = event.target;
  if (!item || item.type !== 'bus' || !input.reportValidity()) {
    if (item) input.value = item.rails || 2;
    return;
  }
  if (input.valueAsNumber === (item.rails || 2)) return;
  halt();
  item.rails = input.valueAsNumber;
  project.lastBusRails = item.rails;
  pruneOutOfBoundsBusWires(item);
  save();
  renderComponents();
});
$('component-pins').addEventListener('change', (event) => {
  const item = component(selectedComponent);
  const input = event.target;
  if (!item || item.type !== 'bus' || !input.reportValidity()) {
    if (item) input.value = item.pins || 6;
    return;
  }
  if (input.valueAsNumber === (item.pins || 6)) return;
  halt();
  item.pins = input.valueAsNumber;
  project.lastBusPins = item.pins;
  pruneOutOfBoundsBusWires(item);
  save();
  renderComponents();
});
$('component-res').addEventListener('change', (event) => {
  const item = component(selectedComponent);
  if (!item || item.type !== 'screen') return;
  item.resolution = event.target.value;
  save();
  renderComponents();
});
$('toolbox-board-select')?.addEventListener('change', (event) => setBoardType(event.target.value));
$('board-type')?.addEventListener('change', (event) => setBoardType(event.target.value));
$('component-scale').addEventListener('change', (event) => {
  const item = component(selectedComponent);
  const input = event.target;
  if (!item && !selectedBoard) return;
  const currentScale = item ? (item.scale || 1) : (project.boardScale || 1);
  if (!input.reportValidity()) {
    input.value = Math.round(currentScale * 100);
    return;
  }
  const scale = Math.round(Math.min(3, Math.max(0.4, input.valueAsNumber / 100)) * 100) / 100;
  input.value = Math.round(scale * 100);
  if (item) {
    item.scale = scale;
    applyComponentScale($(`device-${item.id}`), item);
  } else {
    project.boardScale = scale;
    applyBoardScale();
  }
  fitCanvas();
  drawWires();
  save();
});
$('wire-source-select').addEventListener('change', (event) => {
  if (!selectedWire || !project.wires[selectedWire]) return;
  halt();
  project.wires[selectedWire] = event.target.value;
  save();
  renderWires();
  selectWire(selectedWire);
});
$('delete-component').addEventListener('click', () => {
  if (selectedComponent) removeComponent(selectedComponent);
  else if (selectedWire) {
    halt();
    delete project.wires[selectedWire];
    selectedWire = null;
    save();
    renderWires();
    selectWire(null);
  }
});

function renderComponents() {
  positionBoard();
  $('parts').replaceChildren();
  project.components.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'device-card device-' + item.type;
    card.id = 'device-' + item.id;
    card.dataset.component = item.id;
    const select = button('', () => { if (!controller) selectComponent(item.id); });
    select.className = 'component-select';
    card.append(select);
    let dragged = false;
    card.onclick = (event) => {
      if (controller) return;
      if (!dragged && !event.target.closest('.component-select')) selectComponent(item.id);
    };
    item.x ??= 260 + (index % 2) * 165;
    item.y ??= 20 + Math.floor(index / 2) * 140;
    function place() {
      card.style.left = item.x + 'px';
      card.style.top = item.y + 'px';
    }
    place();
    card.onpointerdown = (e) => {
      if (controller || e.button !== 0 || e.target.closest('button, .svg-pin, .resize-handle')) return;
      dragged = false;
      const startX = e.clientX, startY = e.clientY, origX = item.x, origY = item.y;
      const pid = e.pointerId;
      const onMove = (move) => {
        if (move.pointerId !== pid) return;
        if (!dragged) {
          if (Math.hypot(move.clientX - startX, move.clientY - startY) < 4) return;
          dragged = true;
          try { card.setPointerCapture(pid); } catch {}
        }
        const zoom = circuitView.zoom;
        item.x = Math.max(12, origX + (move.clientX - startX) / zoom);
        item.y = Math.max(8, origY + (move.clientY - startY) / zoom);
        place();
        fitCanvas();
        drawWires();
      };
      const onEnd = (end) => {
        if (end.pointerId !== pid) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        if (dragged) save();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    };

    const visual = cloneComponentSvg(item.type, item.id);
    visual.classList.add('component-svg', item.type + '-svg');

    if (item.type === 'button') {
      visual.id = 'output-' + item.id;
      visual.classList.add('device-visual', 'red');
      visual.style.setProperty('--button', item.color || '#de4855');
      const keyLabel = visual.querySelector('#button-key-label');
      if (keyLabel) keyLabel.textContent = formatKeyLabel(item.key || '', true);
      const hit = visual.querySelector('#button-hit') || visual;
      hit.setAttribute('role', 'button');
      hit.setAttribute('tabindex', '0');
      hit.setAttribute('aria-label', 'Pulsar ' + item.name);

      hit.addEventListener('pointerdown', (e) => {
        if (!controller || e.button !== 0) return;
        e.stopPropagation();
        visual.classList.add('is-pressed');
        blockEditor?.runtime.setButtonHeld(item.id, true);
        pressButton(item.id);
        const releasePointer = () => {
          visual.classList.remove('is-pressed');
          blockEditor?.runtime.setButtonHeld(item.id, false);
          releaseButton(item.id);
          window.removeEventListener('pointerup', releasePointer);
          window.removeEventListener('pointercancel', releasePointer);
        };
        window.addEventListener('pointerup', releasePointer);
        window.addEventListener('pointercancel', releasePointer);
      });

      hit.addEventListener('click', (e) => {
        if (dragged) return;
        e.stopPropagation();
        if (!controller) selectComponent(item.id);
      });

      hit.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!controller) {
            selectComponent(item.id);
          } else if (!e.repeat) {
            visual.classList.add('is-pressed');
            blockEditor?.runtime.setButtonHeld(item.id, true);
            pressButton(item.id);
          }
        }
      });
      hit.addEventListener('keyup', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          visual.classList.remove('is-pressed');
          blockEditor?.runtime.setButtonHeld(item.id, false);
          releaseButton(item.id);
        }
      });
    } else if (item.type === 'led') {
      visual.id = 'output-' + item.id;
      visual.classList.add('device-visual', 'led-object');
      visual.style.setProperty('--led-color', item.color || '#e0473c');
    } else if (item.type === 'buzzer') {
      visual.id = 'output-' + item.id;
      visual.classList.add('device-visual', 'buzzer-object');
    } else if (item.type === 'screen') {
      const is32 = item.resolution === '128x32';
      if (is32) {
        visual.setAttribute('viewBox', '0 0 156 82');
        visual.querySelector('#screen-shadow')?.setAttribute('height', '50');
        visual.querySelector('#screen-pcb')?.setAttribute('height', '50');
        visual.querySelector('#screen-hole-bl')?.setAttribute('cy', '46');
        visual.querySelector('#screen-hole-br')?.setAttribute('cy', '46');
        visual.querySelector('#screen-glass')?.setAttribute('height', '28');
        visual.querySelector('#screen-area')?.setAttribute('height', '28');
        visual.querySelector('#screen-pins')?.setAttribute('transform', 'translate(0, 66)');
        visual.querySelector('#screen-name')?.setAttribute('y', '49');
      }
      const fo = visual.querySelector('#screen-area');
      const textBox = document.createElement('div');
      textBox.id = 'output-' + item.id;
      textBox.className = 'device-visual screen-object' + (is32 ? ' res-128x32' : '');
      textBox.textContent = 'En espera';
      if (fo) fo.replaceChildren(textBox);
      else card.append(textBox);
    } else if (item.type === 'strip') {
      visual.id = 'output-' + item.id;
      visual.classList.add('device-visual');
      const count = item.count || 4;
      const pixelsSpan = Math.max(18, count * 23 - 5);
      const outX = 42 + pixelsSpan + 33;
      const totalW = outX + 14;
      visual.setAttribute('viewBox', `0 0 ${totalW} 54`);
      visual.querySelector('#strip-board')?.setAttribute('width', String(totalW - 8));
      visual.querySelector('#strip-outputs')?.setAttribute('transform', `translate(${outX}, 0)`);
      const nameEl = visual.querySelector('.component-name');
      if (nameEl) {
        nameEl.setAttribute('x', String(totalW / 2));
        nameEl.dataset.width = String(Math.max(40, totalW - 96));
      }
      const pixels = visual.querySelector('#strip-pixels');
      if (pixels) {
        for (let led = 0; led < count; led++) {
          pixels.append(svg('rect', {
            class: 'strip-pixel',
            x: led * 23,
            y: 0,
            width: 18,
            height: 14,
            rx: 2
          }));
        }
      }
    } else if (item.type === 'bus') {
      visual.id = 'output-' + item.id;
      visual.classList.add('device-visual', 'bus-object');
      const rails = item.rails || 2;
      const pins = item.pins || 6;
      const padX = 18;
      const pinStepX = 20;
      const topFirstRailY = 25;
      const railStepY = 20;
      const padBottom = 15;
      const totalW = Math.max(76, padX * 2 + (pins - 1) * pinStepX);
      const totalH = topFirstRailY + (rails - 1) * railStepY + padBottom;
      visual.setAttribute('viewBox', `0 0 ${totalW} ${totalH}`);
      visual.querySelector('#bus-shadow')?.setAttribute('width', String(totalW - 4));
      visual.querySelector('#bus-shadow')?.setAttribute('height', String(totalH - 6));
      visual.querySelector('#bus-body')?.setAttribute('width', String(totalW - 4));
      visual.querySelector('#bus-body')?.setAttribute('height', String(totalH - 6));
      const nameEl = visual.querySelector('.component-name');
      if (nameEl) {
        nameEl.setAttribute('x', String(totalW / 2));
        nameEl.dataset.width = String(Math.max(40, totalW - 20));
      }
      const railsGroup = visual.querySelector('#bus-rails');
      const pinsGroup = visual.querySelector('#bus-pins');
      for (let r = 0; r < rails; r++) {
        const cy = topFirstRailY + r * railStepY;
        railsGroup?.append(svg('line', {
          class: 'bus-rail-line',
          'data-rail': r,
          x1: padX,
          y1: cy,
          x2: padX + (pins - 1) * pinStepX,
          y2: cy
        }));
        for (let p = 0; p < pins; p++) {
          const cx = padX + p * pinStepX;
          pinsGroup?.append(svg('g', {
            id: `pin-R${r}P${p}`,
            class: 'svg-pin bus-pin',
            transform: `translate(${cx}, ${cy})`
          }, svg('circle', { class: 'pin-hole', cx: 0, cy: 0, r: 5 })));
        }
      }
    }

    for (const pin of terminals(item)) {
      const key = item.id + ':' + pin;
      const pinEl = visual.querySelector('#' + CSS.escape('pin-' + pin));
      if (!pinEl) continue;
      pinEl.dataset.source = key;
      pinEl.setAttribute('role', 'button');
      pinEl.setAttribute('tabindex', '0');
      pinEl.setAttribute('aria-label', item.name + ' ' + pin);
      const hole = pinEl.querySelector('.pin-hole') || pinEl;
      hole.id = 'hole-' + key;
      pinEl.addEventListener('click', (e) => { e.stopPropagation(); selectSource(key); });
      pinEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectSource(key); }
      });
    }

    const handle = createResizeHandle(
      visual,
      item.type,
      () => item.scale || 1,
      (nextScale) => {
        item.scale = nextScale;
        applyComponentScale(card, item);
        if (selectedComponent === item.id) $('component-scale').value = Math.round(nextScale * 100);
      }
    );

    card.append(visual, handle);
    applyComponentScale(card, item);
    $('parts').append(card);
    updateComponentName(card, item);
  });
  selectComponent(selectedComponent);
  fitCanvas();
  if (!project.components.length) {
    const hint = document.createElement('p');
    hint.className = 'empty-circuit';
    hint.textContent = 'Añade componentes desde la caja de herramientas.';
    $('parts').append(hint);
  }
  renderWires();
}

function fitCanvas() {
  const cards = [...$('parts').querySelectorAll('.device-card')];
  $('schematic').style.width = Math.max(
    620,
    board.offsetLeft + board.offsetWidth + 15,
    ...cards.map((card) => card.offsetLeft + card.offsetWidth + 15)
  ) + 'px';
  $('schematic').style.height = Math.max(
    510,
    board.offsetTop + board.offsetHeight + 15,
    ...cards.map((card) => card.offsetTop + card.offsetHeight + 15)
  ) + 'px';
}

renderBoard();
document.querySelectorAll('[data-add]').forEach((node) => node.addEventListener('click', () => addComponent(node.dataset.add)));
new ResizeObserver(drawWires).observe($('schematic'));

// ==================== EJECUCIÓN Y CONTROL ====================
function resetOutputs() {
  for (const item of project.components) {
    const output = $('output-' + item.id);
    if (!output) continue;
    output.classList.remove('on', 'is-pressed');
    if (item.type === 'screen') {
      output.style.whiteSpace = 'pre-wrap';
      output.textContent = 'En espera';
    }
    if (item.type === 'strip') {
      output.querySelectorAll('.strip-pixel').forEach((p) => {
        p.classList.remove('lit');
        p.style.removeProperty('--pixel-color');
      });
    }
  }
}

function updateRunState(running) {
  $('run').disabled = running;
  $('stop').disabled = !running;
  $('run-state').textContent = running ? 'Simulación en marcha' : 'Simulación lista';
  $('circuit-viewport')?.classList.toggle('is-running', running);
  document.querySelectorAll('#component-toolbox button[data-add]').forEach((b) => { b.disabled = running; });
  if ($('toolbox-board-select')) $('toolbox-board-select').disabled = running;
  if ($('board-type')) $('board-type').disabled = running;
  if (running) {
    selected = null;
    clearWirePreview();
    clearTrace();
    selectComponent(null);
    selectWire(null);
    selectBoard(false);
    renderWires();
  }
}

function halt() {
  if (!controller && !blockEditor?.runtime.isRunning) return;
  blockEditor?.runtime.stop();
  controller = null;
  resetOutputs();
  updateRunState(false);
}

function pressButton(deviceId) {
  if (!controller) return;
  blockEditor?.runtime.triggerButtonEvent(deviceId, 'press');
}

function releaseButton(deviceId) {
  if (!controller) return;
  blockEditor?.runtime.triggerButtonEvent(deviceId, 'release');
}

$('run').addEventListener('click', () => {
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
  } catch {}
  resetOutputs();
  updateRunState(true);
  blockEditor.runtime.start();
  controller = blockEditor.runtime.controller;
});

$('stop').addEventListener('click', () => {
  halt();
});

// Teclado físico asociado a botones del circuito
const settingsDialog = $('settings-dialog');
document.addEventListener('keydown', (e) => {
  if (settingsDialog?.open) return;
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest('input,select,textarea,[contenteditable="true"]')) return;
  const k = normalizeKey(e.key);
  let matched = false;
  for (const item of project.components) {
    if (item.type !== 'button') continue;
    const itemKey = item.key
      ? normalizeKey(item.key)
      : (project.game && /^key[0-3]$/.test(item.id) ? ['a', 's', 'd', 'f'][Number(item.id.slice(3))] : '');
    if (itemKey && itemKey === k) {
      matched = true;
      $('output-' + item.id)?.classList.add('is-pressed');
      blockEditor?.runtime.setButtonHeld(item.id, true);
      pressButton(item.id);
    }
  }
  if (matched && k === ' ') e.preventDefault();
});

document.addEventListener('keyup', (e) => {
  if (settingsDialog?.open) return;
  const k = normalizeKey(e.key);
  for (const item of project.components) {
    if (item.type !== 'button') continue;
    const itemKey = item.key
      ? normalizeKey(item.key)
      : (project.game && /^key[0-3]$/.test(item.id) ? ['a', 's', 'd', 'f'][Number(item.id.slice(3))] : '');
    if (itemKey && itemKey === k) {
      $('output-' + item.id)?.classList.remove('is-pressed');
      blockEditor?.runtime.setButtonHeld(item.id, false);
      releaseButton(item.id);
    }
  }
});

// ==================== EJEMPLO GRAND PIANO ====================
$('demo').addEventListener('click', () => {
  if (project.components.length && !window.confirm('¿Sustituir el circuito y los bloques actuales por el ejemplo Grand Piano?')) return;
  halt();
  const activeBoard = currentBoardId();
  project = empty();
  project.boardType = activeBoard;
  syncActiveBoardPorts();
  project.game = true;
  const keys = ['A', 'S', 'D', 'F'];
  project.components = keys.map((name, i) => ({
    id: 'key' + i,
    type: 'button',
    name,
    key: name.toLowerCase(),
    color: '#de4855',
    x: 30 + i * 148,
    y: 500
  }));
  for (let i = 0; i < 3; i++) {
    project.components.push({
      id: 'row' + i,
      type: 'strip',
      count: 4,
      name: 'Fila ' + (i + 1),
      x: 275,
      y: 35 + i * 140
    });
  }
  project.components.push(
    { id: 'score', type: 'screen', name: 'Marcador', x: 445, y: 60 },
    { id: 'pop', type: 'buzzer', name: 'Sonido', x: 445, y: 240 },
    { id: 'gnd_bus', type: 'bus', rails: 2, pins: 6, name: 'Bus GND', x: 275, y: 405 }
  );
  project.wires = { score: 'GPIO3', pop: 'GPIO2', row0: 'GPIO4', row1: 'row0', row2: 'row1' };
  keys.forEach((_, i) => {
    project.wires['key' + i] = 'GPIO' + (5 + i);
  });
  migrateWires();
  project.wires['gnd_bus:R0P0'] = 'GND';
  keys.forEach((_, i) => {
    project.wires['key' + i + ':GND'] = 'gnd_bus:R0P' + (i + 1);
  });
  for (let i = 1; i < 3; i++) {
    project.wires['row' + i + ':VCC'] = 'row' + (i - 1) + ':V+';
    project.wires['row' + i + ':GND'] = 'row' + (i - 1) + ':G−';
  }
  project.blocklyState = window.CircuitBlockEngine.createGrandPianoWorkspaceState(settings.indexBase);
  selected = null;
  selectedComponent = null;
  selectedWire = null;
  selectedBoard = false;
  renderBoard();
  renderComponents();
  blockEditor.loadState(project.blocklyState);
  save();
});

// ==================== DIÁLOGO DE CONFIGURACIÓN GLOBAL ====================
const POSITIONAL_INPUTS = new Set(['POS', 'LINE', 'COL']);

function shiftBlockNumber(numBlock, delta) {
  if (!numBlock || numBlock.type !== 'math_number') return;
  const current = Number(numBlock.getFieldValue('NUM')) || 0;
  numBlock.setFieldValue(String(current + delta), 'NUM');
}

function shiftWorkspacePositionIndices(delta) {
  if (!delta || !blockEditor) return;
  const ws = blockEditor.workspace;
  Blockly.Events.disable();
  try {
    for (const block of ws.getAllBlocks(false)) {
      for (const inputName of POSITIONAL_INPUTS) {
        const input = block.getInput(inputName);
        if (!input?.connection) continue;
        const target = input.connection.targetBlock();
        if (target?.type === 'math_number') {
          shiftBlockNumber(target, delta);
        } else if (target?.type === 'math_random_int') {
          shiftBlockNumber(target.getInputTargetBlock('FROM'), delta);
          shiftBlockNumber(target.getInputTargetBlock('TO'), delta);
        }
        const shadow = input.connection.getShadowState();
        if (shadow?.type === 'math_number' && shadow.fields && typeof shadow.fields.NUM === 'number') {
          input.connection.setShadowState({
            ...shadow,
            fields: { ...shadow.fields, NUM: shadow.fields.NUM + delta }
          });
        }
      }
    }
  } finally {
    Blockly.Events.enable();
  }
}

function renderSettingsControls() {
  const radios = settingsDialog.querySelectorAll('input[name="index-base"]');
  for (const r of radios) {
    r.checked = Number(r.value) === settings.indexBase;
  }

  const togglesBox = $('settings-block-toggles');
  togglesBox.replaceChildren();
  const disabledSet = new Set(settings.disabledBlocks || []);
  for (const blockDef of window.CircuitBlocks.CUSTOM_BLOCKS) {
    if (!blockDef.toggleLabel) continue;
    const row = document.createElement('label');
    row.className = 'settings-toggle-item';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !disabledSet.has(blockDef.id);
    cb.addEventListener('change', () => {
      const next = new Set(settings.disabledBlocks || []);
      if (cb.checked) next.delete(blockDef.id);
      else next.add(blockDef.id);
      settings.disabledBlocks = [...next];
      saveSettings();
      blockEditor?.refreshSettings();
    });
    const text = document.createElement('span');
    text.textContent = blockDef.toggleLabel;
    row.append(cb, text);
    togglesBox.append(row);
  }
}

for (const radio of settingsDialog.querySelectorAll('input[name="index-base"]')) {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    const nextBase = Number(radio.value);
    if (nextBase === settings.indexBase) return;
    const delta = nextBase - settings.indexBase;
    halt();
    settings.indexBase = nextBase;
    saveSettings();
    shiftWorkspacePositionIndices(delta);
    blockEditor?.refreshSettings();
    save();
  });
}

$('settings-btn').addEventListener('click', () => {
  renderSettingsControls();
  settingsDialog.showModal();
});

settingsDialog.addEventListener('close', () => {
  settingsDialog.returnValue = '';
});

// Fallback de light-dismiss para navegadores sin soporte nativo de `<dialog closedby="any">`
if (!('closedBy' in HTMLDialogElement.prototype)) {
  settingsDialog.addEventListener('click', (event) => {
    if (event.target !== settingsDialog) return;
    const rect = settingsDialog.getBoundingClientRect();
    const inside = (
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width
    );
    if (!inside) settingsDialog.close();
  });
}

// ==================== PAN/ZOOM DEL CIRCUITO Y DIVISOR ====================
function createPanZoom(viewport, content, { ignoreSelector = '', minZoom = 0.4, maxZoom = 2.5, scaleSpeed = 1.15, syncGrid = false, enabled = () => true } = {}) {
  const state = { x: 0, y: 0, zoom: 1 };
  const controls = document.createElement('div');
  controls.className = 'zoom-controls';
  const zoomReset = button('', () => {
    if (!enabled()) return;
    state.x = 0;
    state.y = 0;
    state.zoom = 1;
    apply();
  });
  const zoomIn = button('', () => { if (enabled()) zoomAroundCenter(state.zoom * scaleSpeed); });
  const zoomOut = button('', () => { if (enabled()) zoomAroundCenter(state.zoom / scaleSpeed); });
  zoomReset.className = 'zoom-btn zoom-reset';
  zoomIn.className = 'zoom-btn zoom-in';
  zoomOut.className = 'zoom-btn zoom-out';
  zoomReset.title = 'Restablecer vista';
  zoomReset.setAttribute('aria-label', 'Restablecer vista');
  zoomIn.title = 'Acercar';
  zoomIn.setAttribute('aria-label', 'Acercar');
  zoomOut.title = 'Alejar';
  zoomOut.setAttribute('aria-label', 'Alejar');
  controls.append(zoomReset, zoomIn, zoomOut);
  viewport.append(controls);

  function apply() {
    content.style.transformOrigin = '0 0';
    content.style.transform = `translate(${state.x}px, ${state.y}px) scale(${state.zoom})`;
    if (syncGrid) {
      const step = 18 * state.zoom;
      viewport.style.backgroundPosition = `${state.x}px ${state.y}px`;
      viewport.style.backgroundSize = `${step}px ${step}px`;
    }
  }
  function zoomAt(nextZoom, cx, cy) {
    const clamped = Math.min(maxZoom, Math.max(minZoom, nextZoom));
    const ratio = clamped / state.zoom;
    state.x = cx - (cx - state.x) * ratio;
    state.y = cy - (cy - state.y) * ratio;
    state.zoom = clamped;
    apply();
  }
  function zoomAroundCenter(nextZoom) {
    const rect = viewport.getBoundingClientRect();
    zoomAt(nextZoom, rect.width / 2, rect.height / 2);
  }

  let pinchAccum = 0;
  let pinchResetTimer = null;
  viewport.addEventListener('wheel', (e) => {
    if (!enabled()) return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      if (!e.deltaY) return;
      let steps = 0;
      if (e.deltaMode !== 0 || Math.abs(e.deltaY) >= 40) {
        pinchAccum = 0;
        steps = e.deltaY < 0 ? 1 : -1;
      } else {
        pinchAccum += e.deltaY;
        clearTimeout(pinchResetTimer);
        pinchResetTimer = setTimeout(() => { pinchAccum = 0; }, 160);
        while (Math.abs(pinchAccum) >= 40) {
          const dir = pinchAccum < 0 ? 1 : -1;
          steps += dir;
          pinchAccum += dir * 40;
        }
      }
      if (!steps) return;
      const rect = viewport.getBoundingClientRect();
      zoomAt(state.zoom * Math.pow(scaleSpeed, steps), e.clientX - rect.left, e.clientY - rect.top);
    } else {
      const mult = e.deltaMode === 1 ? 40 : 1;
      const dx = (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * mult;
      const dy = (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * mult;
      state.x -= dx;
      state.y -= dy;
      apply();
    }
  }, { passive: false });

  viewport.addEventListener('pointerdown', (e) => {
    if (!enabled()) return;
    const isMiddle = e.button === 1;
    const isPanTarget = e.button === 0 && (!ignoreSelector || !e.target.closest(ignoreSelector));
    if (!isMiddle && !isPanTarget) return;
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY, origX = state.x, origY = state.y;
    viewport.classList.add('panning');
    viewport.setPointerCapture(e.pointerId);
    const onMove = (move) => {
      state.x = origX + move.clientX - startX;
      state.y = origY + move.clientY - startY;
      apply();
    };
    const onStop = () => {
      viewport.classList.remove('panning');
      viewport.removeEventListener('pointermove', onMove);
      viewport.removeEventListener('lostpointercapture', onStop);
    };
    viewport.addEventListener('pointermove', onMove);
    viewport.addEventListener('lostpointercapture', onStop);
  });

  apply();
  return state;
}

function setupPanelResizer() {
  const resizer = $('panel-resizer');
  const workspace = document.querySelector('.workspace');
  if (!resizer || !workspace) return;
  const savedSplit = localStorage.getItem('circuit-lab-split');
  if (savedSplit) workspace.style.setProperty('--split-left', savedSplit);

  resizer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    workspace.classList.add('resizing');
    resizer.setPointerCapture(e.pointerId);
    const onMove = (move) => {
      const rect = workspace.getBoundingClientRect();
      const rw = resizer.offsetWidth || 10;
      const min = 240;
      const max = Math.max(min, rect.width - rw - 320);
      const px = Math.min(max, Math.max(min, move.clientX - rect.left - rw / 2));
      const pct = Math.round((px / (rect.width - rw)) * 1000) / 10 + '%';
      workspace.style.setProperty('--split-left', pct);
      drawWires();
      if (blockEditor) Blockly.svgResize(blockEditor.workspace);
    };
    const onStop = () => {
      workspace.classList.remove('resizing');
      const current = workspace.style.getPropertyValue('--split-left');
      if (current) localStorage.setItem('circuit-lab-split', current);
      resizer.removeEventListener('pointermove', onMove);
      resizer.removeEventListener('lostpointercapture', onStop);
    };
    resizer.addEventListener('pointermove', onMove);
    resizer.addEventListener('lostpointercapture', onStop);
  });
}

const circuitView = createPanZoom($('circuit-viewport'), $('schematic'), {
  ignoreSelector: 'button, input, select, .c3-board, .device-card, .zoom-controls',
  syncGrid: true,
  enabled: () => !controller
});
setupPanelResizer();

const circuitViewport = $('circuit-viewport');
circuitViewport.addEventListener('pointermove', (e) => {
  if (selected) updateWirePreview(e.clientX, e.clientY);
});
circuitViewport.addEventListener('pointerleave', clearWirePreview);
circuitViewport.addEventListener('click', (e) => {
  if (selected) return;
  if (!e.target.closest('.device-card, .c3-board, .wire-group, .zoom-controls')) {
    selectComponent(null);
    selectWire(null);
    selectBoard(false);
  }
});
document.addEventListener('pointerdown', (e) => {
  if (!selected) return;
  if (e.target.closest('[data-source]')) return;
  e.stopPropagation();
  selected = null;
  renderWires();
}, true);
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || settingsDialog?.open) return;
  if (selected) {
    selected = null;
    renderWires();
  } else if (selectedComponent || selectedWire || selectedBoard) {
    selectComponent(null);
    selectWire(null);
    selectBoard(false);
  }
});

// ==================== ARRANQUE ====================
blockEditor = window.CircuitBlockEngine.initBlockEditor($('blockly-area'), {
  getComponent: (id) => component(id),
  getComponentsByType: (type) => project.components.filter((c) => c.type === type),
  isConnected: (id) => connected(id),
  getSettings: () => settings,
  getAudio: () => audio,
  onWorkspaceChanged: () => save()
});

renderComponents();
blockEditor.loadState(project.blocklyState);
loadSvgTemplates();
