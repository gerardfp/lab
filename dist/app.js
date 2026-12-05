'use strict';

const $ = (id) => document.getElementById(id);
const pinColumns = [
  ['GPIO5', 'GPIO6', 'GPIO7', 'GPIO8', 'GPIO9', 'GPIO10', 'GPIO20', 'GPIO21'],
  ['5V', 'GND', '3V3', 'GPIO4', 'GPIO3', 'GPIO2', 'GPIO1', 'GPIO0']
];
const ports = pinColumns.flat();
const deviceTypes = { button: 'Botón', strip: 'Tira LED', buzzer: 'Buzzer', screen: 'Pantalla' };
let events = { start: 'Al iniciar' };
let activeEvent = 'start';
const types = {
  timer: ['Cuenta atrás', {seconds:15}], row: ['Elegir columna al azar en', {row:0}],
  guard: ['Continuar si la tecla coincide', {lane:0}], points: ['Sumar puntos', {amount:1}],
  shift: ['Bajar las filas', {}],
  light: ['Tira LED', { target: '', value: 'on', color: '#ffb52e' }],
  screen: ['Mostrar texto', { target: '', value: '¡Hola!' }],
  sound: ['Tocar nota', { target: '', value: 'Do', duration: 300 }],
  wait: ['Esperar', { duration: 300 }]
};
const notes = { Do: 261.63, Re: 293.66, Mi: 329.63, Fa: 349.23, Sol: 392, La: 440, Si: 493.88 };
const empty = () => ({ components: [], wires: {}, program: { start: [] }, nextId: 1 });
let project = empty();
try {
  const saved = JSON.parse(localStorage.getItem('circuit-lab-v2'));
  if (saved?.components && saved?.program) project = saved;
  else {
    const old = JSON.parse(localStorage.getItem('piano-lab-v1'));
    if (old) {
      project.components = [
        { id: 'b1', type: 'button', name: 'Botón A' }, { id: 'b2', type: 'button', name: 'Botón B' },
        { id: 'b3', type: 'button', name: 'Botón C' }, { id: 'led1', type: 'strip', name: 'Tira LED A' },
        { id: 'led2', type: 'strip', name: 'Tira LED B' }, { id: 'display', type: 'screen', name: 'Pantalla A' },
        { id: 'speaker', type: 'buzzer', name: 'Buzzer A' }
      ];
      project.program = old.program;
      for (const list of Object.values(project.program)) for (const block of list) {
        if (block.type === 'screen') block.target = 'display';
        if (block.type === 'sound') block.target = 'speaker';
        if (block.type === 'light') block.color = '#ffb52e';
      }
      const oldPins = { E1: 'GPIO5', E2: 'GPIO6', E3: 'GPIO7', S1: 'GPIO4', S2: 'GPIO3', S3: 'GPIO2', S4: 'GPIO1' };
      for (const [id, pin] of Object.entries(old.wires)) project.wires[id] = oldPins[pin];
    }
  }
} catch {}
let selected = null;
let controller = null;
let audio = null;
function component(id) { return project.components.find((item) => item.id === id); }
function save() {
  try {
    localStorage.setItem('circuit-lab-v2', JSON.stringify(project));

  } catch { $('run-state').textContent = 'Guardado local no disponible'; }
}
function button(label, action) {
  const node = document.createElement('button');
  node.type = 'button';
  node.textContent = label;
  node.addEventListener('click', action);
  return node;
}
const pinSets = {button:['SIG','GND'], buzzer:['SIG','VCC','GND'], screen:['SDA','SCL','VCC','GND'], strip:['DIN','VCC','GND']};
function terminals(item) {
  const pins = pinSets[item.type];
  return item.type === 'strip' ? [...pins,'DOUT','V+','G−'] : pins;
}
function migrateWires() {
  const legacy = project.wires;
  project.wires = {};
  for (const [id, source] of Object.entries(legacy)) {
    if (id.includes(':')) { project.wires[id] = source; continue; }
    const item = component(id);
    if (!item) continue;
    project.wires[id + ':' + pinSets[item.type][0]] = ports.includes(source) ? source : source + ':DOUT';
    project.wires[id + ':GND'] = 'GND';
    if (item.type !== 'button') project.wires[id + ':VCC'] = item.type === 'screen' ? '3V3' : '5V';
    if (item.type === 'screen') project.wires[id + ':SCL'] = ports.find(pin => pin.startsWith('GPIO') && !Object.values(legacy).includes(pin));
  }
}
migrateWires();
function sourceName(key) {
  if (ports.includes(key)) return key.replace('GPIO','').replace('3V3','3V');
  const [id,pin] = key.split(':'); return component(id).name + ' ' + pin;
}
const outputPins = {DOUT:'DIN','V+':'VCC','G−':'GND'};
function isSource(key) { return ports.includes(key) || key.split(':')[1] in outputPins; }
function selectSource(key) {
  if (!selected || selected === key) { selected = selected === key ? null : key; }
  else {
    let source = selected, target = key;
    if (!isSource(source)) [source,target] = [target,source];
    const [id,pin] = target.split(':');
    const [up,out] = source.split(':');
    const compatible = ports.includes(source)
      ? pin === 'GND' ? source === 'GND' : pin === 'VCC' ? ['3V3','5V'].includes(source) : source.startsWith('GPIO')
      : component(id)?.type === 'strip' && outputPins[out] === pin;
    let valid = isSource(source) && !isSource(target) && compatible;
    const seen = new Set([id]);
    let cursor = source;
    while (valid && cursor.includes(':')) {
      const [parent, output] = cursor.split(':');
      if (seen.has(parent)) { valid = false; break; }
      seen.add(parent);
      cursor = project.wires[parent + ':' + outputPins[output]] || '';
    }
    if (valid) {
      halt();
      if (project.wires[target] === source) delete project.wires[target];
      else project.wires[target] = source;
      save();
    }
    selected = null;
  }
  renderWires();
}
function connected(id) {
  const item = component(id);
  if (!item) return false;
  return pinSets[item.type].every(pin => {
    let source = project.wires[id + ':' + pin];
    const seen = new Set();
    while (source && !ports.includes(source) && !seen.has(source)) {
      seen.add(source);
      const [parent,output] = source.split(':');
      source = project.wires[parent + ':' + outputPins[output]];
    }
    return ports.includes(source);
  });
}
const board = document.querySelector('.c3-board');
function positionBoard() {
  const pos = project.board || {x:35,y:80};
  board.style.left = pos.x + 'px'; board.style.top = pos.y + 'px';
}
board.onpointerdown = e => {
  if (e.target.closest('button')) return;
  const dx = e.clientX-board.offsetLeft, dy=e.clientY-board.offsetTop;
  board.setPointerCapture(e.pointerId);
  board.onpointermove = move => {
    project.board = {x:Math.max(0,move.clientX-dx),y:Math.max(30,move.clientY-dy)};
    positionBoard(); fitCanvas(); drawWires();
  };
  board.onlostpointercapture = () => { board.onpointermove=null; save(); };
};
function wireColor(id, source) {
  const pin = id.split(':')[1];
  if (pin === 'GND') return '#20252b';
  if (pin === 'VCC') {
    while (source?.includes(':')) source = project.wires[source.split(':')[0]+':VCC'];
    return source === '3V3' ? '#dc712b' : '#dc3545';
  }
  while (source?.includes(':')) source=project.wires[source.split(':')[0]+':DIN'];
  return ['#347bc5','#268358','#cb9b00','#8061b3','#168b9e'][Math.max(0,ports.indexOf(source))%5];
}
function clearTrace() {
  $('schematic').classList.remove('tracing');
  $('schematic').querySelectorAll('.traced').forEach(node=>node.classList.remove('traced'));
}
function drawWires() {
  clearTrace();
  const bounds = $('schematic').getBoundingClientRect();
  const lines = [];
  for (const [id, source] of Object.entries(project.wires)) {
    const origin = $('hole-' + source);
    const destination = $('hole-' + id);
    if (!origin || !destination) continue;
    const start = origin.getBoundingClientRect();
    const end = destination.getBoundingClientRect();
    const x = end.left + end.width / 2 - start.left - start.width / 2;
    const y = end.top + end.height / 2 - start.top - start.height / 2;
    const line = document.createElement('i');
    Object.assign(line.style, {
      left: start.left + start.width / 2 - bounds.left + 'px',
      top: start.top + start.height / 2 - bounds.top - 2 + 'px',
      width: Math.hypot(x, y) + 'px',
      transform: 'rotate(' + Math.atan2(y, x) + 'rad)'
    });
    line.style.setProperty('--wire', wireColor(id,source));
    line.onpointerenter = () => {
      clearTrace();
      $('schematic').classList.add('tracing');
      for (const hole of [origin,destination]) {
        hole.closest('.device-card,.c3-board')?.classList.add('traced');
        hole.classList.add('traced');
      }
      line.classList.add('traced');
    };
    line.onpointerleave = clearTrace;
    lines.push(line);
  }
  $('wires').replaceChildren(...lines);
}
function renderWires() {
  document.querySelectorAll('[data-source]').forEach((node) => {
    node.classList.toggle('selected', selected === node.dataset.source);
    node.setAttribute('aria-pressed', String(selected === node.dataset.source));
  });
  drawWires();
}
function removeComponent(id) {
  halt();
  project.components = project.components.filter((item) => item.id !== id);
  for (const [target, source] of Object.entries(project.wires)) if ([target,source].some(key => key.startsWith(id + ':'))) delete project.wires[target];
  delete project.program[id];
  for (const list of Object.values(project.program)) {
    for (let index = list.length - 1; index >= 0; index--) if (list[index].target === id) list.splice(index, 1);
  }
  selected = null;
  save(); renderComponents(); refreshEvents();
}
function addComponent(type) {
  halt();
  const id = 'c' + project.nextId++;
  const count = project.components.filter((item) => item.type === type).length + 1;
  if (type === 'strip' && !$('strip-size').reportValidity()) return;
  project.components.push({ id, type, count: Number($('strip-size').value), name: deviceTypes[type] + ' ' + count });
  if (type === 'button') project.program[id] = [];
  save(); renderComponents(); refreshEvents();
}
function renderComponents() {
  positionBoard();
  $('parts').replaceChildren();
  project.components.forEach((item, index) => {
    const card = document.createElement('div');
    card.className = 'device-card device-' + item.type;
    item.x ??= 260 + (index % 2) * 165;
    item.y ??= 20 + Math.floor(index / 2) * 140;
    function place() {
      card.style.left = item.x + 'px'; card.style.top = item.y + 'px';
    }
    place();
    card.onpointerdown = e => {
      if (e.target.closest('button')) return;
      const x = e.clientX - item.x, y = e.clientY - item.y;
      card.setPointerCapture(e.pointerId);
      card.onpointermove = move => {
        item.x = Math.max(12, move.clientX - x); item.y = Math.max(8, move.clientY - y);
        place(); fitCanvas(); drawWires();
      };
      card.onlostpointercapture = () => { card.onpointermove = null; save(); };
    };
    const remove = button('×', () => removeComponent(item.id));
    remove.className = 'remove-component';
    remove.setAttribute('aria-label', 'Eliminar ' + item.name);
    card.append(remove);
    const visual = document.createElement('div');
    visual.className = 'device-visual';
    visual.id = 'output-' + item.id;
    if (item.type === 'button') {
      const push = button('', () => pressButton(item.id));
      push.className = 'pushbutton red';
      push.setAttribute('aria-label', 'Pulsar ' + item.name);
      push.append(document.createElement('span'));
      visual.append(push);
    }
    if (item.type === 'strip') {
      visual.classList.add('strip-object');
      for (let led = 0; led < (item.count || 8); led++) {
        const pixel = document.createElement('i');
        pixel.className = 'strip-pixel';
        visual.append(pixel);
      }
    }
    if (item.type === 'screen') { visual.classList.add('screen-object'); visual.textContent = 'En espera'; }
    if (item.type === 'buzzer') {
      visual.classList.add('buzzer-object');
      visual.textContent = '+';
    }
    const label = document.createElement('span');
    label.className = 'device-name';
    label.textContent = item.name;
    card.append(visual, label);
    const rim = document.createElement('div'); rim.className = 'rim';
    for (const pin of terminals(item)) {
      const key = item.id + ':' + pin;
      const jack = button(pin, () => selectSource(key));
      jack.dataset.source = key; jack.title = item.name + ' ' + pin;
      const hole = document.createElement('i'); hole.id = 'hole-' + key;
      jack.prepend(hole); rim.append(jack);
    }
    if (item.type === 'strip') {
      const strip = document.createElement('div');
      strip.className = 'strip-assembly';
      const input = document.createElement('div');
      const output = document.createElement('div');
      input.className = 'strip-end input-end';
      output.className = 'strip-end output-end';
      for (const jack of [...rim.children]) {
        const pin = jack.dataset.source.split(':')[1];
        const end = pin in outputPins ? output : input;
        if (pin === 'V+' || pin === 'G−') jack.lastChild.textContent = pin === 'V+' ? 'VCC' : 'GND';
        jack.setAttribute('aria-label', item.name + (end === input ? ' entrada ' : ' salida ') + jack.textContent);
        end.append(jack);
      }
      card.insertBefore(strip, visual);
      strip.append(input, visual, output);
    } else card.append(rim);
    $('parts').append(card);
  });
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
  $('schematic').style.width = Math.max(620,board.offsetLeft+board.offsetWidth+15,...project.components.map(i => (i.x || 0) + 175)) + 'px';
  $('schematic').style.height = Math.max(510,board.offsetTop+board.offsetHeight+15,...project.components.map(i => (i.y || 0) + 150)) + 'px';
}
pinColumns.forEach((column, side) => {
  const group = document.createElement('div');
  group.className = 'pin-column ' + (side ? 'right-pins' : 'left-pins');
  for (const pin of column) {
    const node = document.createElement('div');
    node.className = 'board-pin';
    const hole = button('', () => selectSource(pin));
    hole.id = 'hole-' + pin;
    hole.dataset.source = pin;
    hole.setAttribute('aria-label', sourceName(pin));
    const label = document.createElement('span');
    label.textContent = sourceName(pin);
    node.append(hole, label);
    group.append(node);
  }
  $('ports').append(group);
});
document.querySelectorAll('[data-add]').forEach((node) => node.addEventListener('click', () => addComponent(node.dataset.add)));
new ResizeObserver(drawWires).observe($('schematic'));
function refreshEvents() {
  events = { start: 'Al iniciar' };
  for (const item of project.components) if (item.type === 'button') {
    events[item.id] = 'Al pulsar ' + item.name;
    project.program[item.id] ??= [];
  }
  const previous = activeEvent;
  $('event').replaceChildren();
  options($('event'), events);
  $('event').value = Object.hasOwn(events, previous) ? previous : 'start';
  activeEvent = $('event').value;
  renderBlocks();
}
function targetChoices(type) {
  const deviceType = { light: 'strip', screen: 'screen', sound: 'buzzer' }[type];
  return Object.fromEntries(project.components.filter((item) => item.type === deviceType).map((item) => [item.id, item.name]));
}
function options(select, choices) {
  for (const [value, label] of Object.entries(choices)) select.add(new Option(label, value));
}

function field(block, key, label, choices) {
  const node = document.createElement(choices ? 'select' : 'input');
  node.setAttribute('aria-label', label);
  if (choices) options(node, choices);
  if (key === 'color') node.type = 'color';
  if (key === 'duration') {
    node.type = 'number';
    node.min = '50';
    node.max = '5000';
    node.step = '1';
  }
  if (block.type === 'screen') node.maxLength = 100;
  node.value = block[key];
  node.addEventListener('change', () => {
    halt();
    block[key] = key === 'duration' ? Math.min(5000, Math.max(50, Math.round(Number(node.value) || 50))) : node.value;
    node.value = block[key];
    save();
  });
  return node;
}

function sequence() { return project.program[$('event').value]; }

function renderBlocks() {
  const list = sequence();
  $('blocks').replaceChildren();
  const hat = document.createElement('div');
  hat.className = 'event-hat';
  hat.textContent = events[$('event').value];
  $('blocks').append(hat);
  if (!list.length) {
    const message = document.createElement('p');
    message.className = 'hint';
    message.textContent = 'Añade un bloque para empezar esta secuencia.';
    $('blocks').append(message);
  }
  list.forEach((block, index) => {
    const row = document.createElement('div');
    row.className = 'block ' + block.type;
    const label = document.createElement('span');
    label.textContent = types[block.type][0];
    row.append(label);
    if (block.type === 'timer') row.append(field(block,'seconds','Segundos',{5:'5 s',10:'10 s',15:'15 s',30:'30 s',60:'60 s'}));
    if (block.type === 'row') row.append(field(block,'row','Fila',{0:'Fila 1',1:'Fila 2',2:'Fila 3'}));
    if (block.type === 'points') row.append(field(block,'amount','Puntos',{1:'1',2:'2',3:'3',5:'5'}));
    if (block.type === 'guard') row.append(field(block,'lane','Tecla',{0:'A',1:'S',2:'D',3:'F'}));
    if (['light','screen','sound'].includes(block.type)) row.append(field(block, 'target', 'Componente', targetChoices(block.type)));
    if (block.type === 'light') row.append(field(block, 'value', 'Estado de la tira', { on: 'Encender', off: 'Apagar' }), field(block, 'color', 'Color de la tira'));
    if (block.type === 'screen') row.append(field(block, 'value', 'Texto para la pantalla'));
    if (block.type === 'sound') row.append(field(block, 'value', 'Nota musical', Object.fromEntries(Object.keys(notes).map((note) => [note, note]))));
    if ('duration' in block) row.append(field(block, 'duration', 'Duración en milisegundos'), 'ms');
    const tools = document.createElement('div');
    tools.className = 'block-tools';
    for (const [symbol, title, offset] of [['↑', 'Subir bloque', -1], ['↓', 'Bajar bloque', 1], ['×', 'Eliminar bloque', 0]]) {
      const control = button(symbol, () => {
        halt();
        list.splice(index, 1);
        if (offset) list.splice(index + offset, 0, block);
        save();
        renderBlocks();
      });
      control.setAttribute('aria-label', title);
      control.disabled = index + offset < 0 || index + offset >= list.length;
      tools.append(control);
    }
    row.append(tools);
    $('blocks').append(row);
  });
}

function addBlock(type) {
  if (!Object.hasOwn(types, type)) return;
  halt();
  const choices = targetChoices(type);
  if (['light','screen','sound'].includes(type) && !Object.keys(choices).length) {
    return;
  }
  sequence().push({ type, ...types[type][1], ...(Object.keys(choices).length ? { target: Object.keys(choices)[0] } : {}) });
  save();
  renderBlocks();
}
$('event').addEventListener('change', () => { activeEvent = $('event').value; renderBlocks(); });
for (const [type, [label]] of Object.entries(types)) {

  const node = button(label, () => addBlock(type));
  node.className = 'block add ' + type;
  node.draggable = true;
  node.addEventListener('dragstart', (event) => event.dataTransfer.setData('text/plain', type));
  $('palette').append(node);
}
$('canvas').addEventListener('dragover', (event) => event.preventDefault());
$('canvas').addEventListener('drop', (event) => {
  event.preventDefault();
  addBlock(event.dataTransfer.getData('text/plain'));
});

function resetOutputs() {
  for (const item of project.components) {
    const output = $('output-' + item.id);
    output.classList.remove('on');
    if (item.type === 'screen') output.textContent = 'En espera';
  }
}
function updateRunState(running) {
  $('run').disabled = running;
  $('stop').disabled = !running;
  $('run-state').textContent = running ? 'Simulación en marcha' : 'Simulación lista';
}
function halt() {
  if (!controller) return;
  controller.abort();
  controller = null;
  resetOutputs();
  updateRunState(false);
}

function pause(duration, signal) {
  return new Promise((resolve) => {
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    }
    const timer = setTimeout(finish, duration);
    signal.addEventListener('abort', finish, { once: true });
  });
}

async function tone(block, signal) {
  const output = $('output-' + block.target);
  output.classList.add('on');
  let oscillator;
  if (audio?.state === 'running') {
    const gain = audio.createGain();
    gain.gain.value = 0.08;
    oscillator = audio.createOscillator();
    oscillator.frequency.value = notes[block.value];
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start();
    oscillator.addEventListener('ended', () => { oscillator.disconnect(); gain.disconnect(); }, { once: true });
  }
  await pause(block.duration, signal);
  oscillator?.stop();
  if (!signal.aborted) output.classList.remove('on');
}

async function execute(event, signal) {

  for (const block of project.program[event]) {
    if (signal.aborted) return;
    const target = block.target;
    if (target && !connected(target)) {

      continue;
    }
    switch (block.type) {
      case 'timer': beginRound(signal,Number(block.seconds)); break;
      case 'row': round.rows[Number(block.row)] = Math.floor(Math.random()*4); displayRound(); break;
      case 'guard': if (!matchesLane(Number(block.lane))) return; break;
      case 'points': round.points += Number(block.amount); displayRound(); break;
      case 'shift': round.rows.pop(); round.rows.unshift(-1); displayRound(); break;
      case 'light':
        $('output-' + target).style.setProperty('--led-color', block.color || '#ffb52e');
        $('output-' + target).classList.toggle('on', block.value === 'on'); break;
      case 'screen': $('output-' + target).textContent = block.value; break;
      case 'sound': await tone(block, signal); break;
      case 'wait': await pause(block.duration, signal); break;
    }
  }
}

let round;
function displayRound() {
  const seconds = Math.max(0, Math.ceil((round.end - Date.now())/1000));
  for (let row=0; row<3; row++) {
    const strip = $('output-row'+row);
    if (!strip) continue;
    [...strip.children].forEach((pixel,col) => pixel.classList.toggle('lit', Boolean(seconds && connected('row'+row) && round.rows[row] === col)));
  }
  if (connected('score')) $('output-score').textContent = (seconds ? seconds+' s' : 'Fin') + ' · '+round.points+' puntos';
  if (!seconds) clearInterval(round.timer);
}
function beginRound(signal,seconds) {
  if (round) clearInterval(round.timer);
  round.end = Date.now()+seconds*1000;
  displayRound(); round.timer=setInterval(displayRound,100);
  signal.addEventListener('abort',()=>{clearInterval(round.timer);document.querySelectorAll('.lit').forEach(p=>p.classList.remove('lit'));},{once:true});
}
function matchesLane(lane) {
  if (Date.now() >= round.end || round.locked[lane]>Date.now()) return false;
  if (round.rows[2] === lane) return true;
  round.locked[lane]=Date.now()+1000;
  return false;
}
function startBlocks() {
  return [{type:'timer',seconds:15}, ...[0,1,2].map(row=>({type:'row',row}))];
}
function keyBlocks(lane) {
  return [{type:'guard',lane},{type:'points',amount:1},{type:'shift'},{type:'row',row:0},
    {type:'sound',target:'pop',value:'Do',duration:70}];
}
for (const [event,blocks] of Object.entries(project.program)) {
  project.program[event]=blocks.flatMap(block=>block.type==='round' ? startBlocks() :
    block.type==='hit' ? keyBlocks(block.lane) : [block]);
}
document.addEventListener('keydown',e=>{
  if (!project.game || !controller || e.repeat || e.target.closest('input,select,textarea')) return;
  const lane=['a','s','d','f'].indexOf(e.key.toLowerCase());
  if (lane>=0 && component('key'+lane)) pressButton('key'+lane);
});
let queue = Promise.resolve();
$('run').addEventListener('click', () => {
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
  } catch {}
  round = {rows:[-1,-1,-1],points:0,end:0,locked:{}};
  controller = new AbortController();
  resetOutputs();
  updateRunState(true);
  queue = execute('start', controller.signal);
});
$('stop').addEventListener('click', () => { halt(); });
function pressButton(device) {
  if (!controller) return;
  if (!connected(device)) {
    return;
  }
  const { signal } = controller;
  queue = queue.then(() => { if (!signal.aborted) return execute(device, signal); });
}
$('demo').addEventListener('click', () => {
  if (project.components.length && !window.confirm('¿Sustituir el circuito y los bloques actuales por el ejemplo?')) return;
  halt();
  project = empty();
  project.game = true;
  const keys = ['A','S','D','F'];
  project.components = keys.map((name,i) => ({id:'key'+i,type:'button',name,x:30+i*148,y:490}));
  for (let i=0;i<3;i++) project.components.push({id:'row'+i,type:'strip',count:4,name:'Fila '+(i+1),x:275,y:35+i*140});
  project.components.push({id:'score',type:'screen',name:'Marcador',x:445,y:60},{id:'pop',type:'buzzer',name:'Sonido',x:445,y:240});
  project.wires = {score:'GPIO3',pop:'GPIO2',row0:'GPIO4',row1:'row0',row2:'row1'};
  keys.forEach((key,i) => {
    project.wires['key'+i] = 'GPIO'+(5+i);
    project.program['key'+i] = keyBlocks(i);
  });
  migrateWires();
  for(let i=1;i<3;i++) {
    project.wires['row'+i+':VCC']='row'+(i-1)+':V+';
    project.wires['row'+i+':GND']='row'+(i-1)+':G−';
  }
  project.program.start = startBlocks();
  selected = null;
  activeEvent = 'start';
  save(); renderComponents(); refreshEvents();
});
renderComponents();
refreshEvents();
