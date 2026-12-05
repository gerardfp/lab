'use strict';

/**
 * Puente Blockly (renderizador Zelos estilo MakeCode) + Motor de ejecución asíncrono.
 * Lee el catálogo declarativo de `window.CircuitBlocks` (`blocks.js`).
 */
(function () {
  const {
    NOTE_FREQUENCIES,
    LED_PRESET_COLORS,
    BLOCK_CATEGORIES,
    CUSTOM_BLOCKS,
    buildStandardCategoryContents
  } = window.CircuitBlocks;

  const CUSTOM_BLOCK_MAP = new Map(CUSTOM_BLOCKS.map((b) => [b.id, b]));

  const BUILTIN_CATEGORY_SVGS = {
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
    logic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v12"/><circle cx="6" cy="18" r="3"/><path d="M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"/><path d="M18 9a9 9 0 0 1-9 9"/></svg>',
    loops: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    variables: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/></svg>',
    math: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
    text: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>'
  };

  function applySpanishMakeCodePhrasing() {
    if (!window.Blockly?.Msg) return;
    const M = Blockly.Msg;
    M.CONTROLS_IF_MSG_IF = 'si';
    M.CONTROLS_IF_MSG_THEN = 'entonces';
    M.CONTROLS_IF_MSG_ELSE = 'si no';
    M.CONTROLS_IF_MSG_ELSEIF = 'si no, si';
    M.VARIABLES_SET = 'fijar %1 a %2';
    M.MATH_CHANGE_TITLE = 'cambiar %1 por %2';
    M.MATH_RANDOM_INT_TITLE = 'azar entre %1 y %2';
    M.CONTROLS_WHILEUNTIL_OPERATOR_WHILE = 'mientras';
    M.CONTROLS_FOR_TITLE = 'para %1 desde %2 hasta %3 paso %4';
    M.NEW_VARIABLE = 'Crear variable...';
    M.NEW_VARIABLE_TITLE = 'Nombre de la nueva variable:';
    M.RENAME_VARIABLE = 'Renombrar variable...';
    M.DELETE_VARIABLE = 'Eliminar la variable «%1»';
  }

  /**
   * Campo personalizado de selección de color con paleta rápida tipo MakeCode + selector libre.
   */
  class FieldColorSwatch extends Blockly.Field {
    constructor(value = '#ffb52e', validator) {
      super(value, validator);
      this.SERIALIZABLE = true;
      this.CURSOR = 'pointer';
    }

    static fromJson(options) {
      return new FieldColorSwatch(options.colour || options.value || '#ffb52e');
    }

    doClassValidation_(newValue) {
      if (typeof newValue !== 'string') return null;
      const trimmed = newValue.trim();
      return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toLowerCase() : null;
    }

    initView() {
      this.createBorderRect_();
      this.syncSwatch_();
    }

    syncSwatch_() {
      const w = 34;
      const h = 20;
      if (this.borderRect_) {
        this.borderRect_.setAttribute('width', String(w));
        this.borderRect_.setAttribute('height', String(h));
        this.borderRect_.setAttribute('rx', '10');
        this.borderRect_.setAttribute('ry', '10');
        this.borderRect_.style.fill = this.getValue() || '#ffb52e';
        this.borderRect_.style.stroke = 'rgba(15, 23, 42, 0.28)';
        this.borderRect_.style.strokeWidth = '1.5';
      }
      this.size_.width = w;
      this.size_.height = h;
    }

    render_() {
      this.syncSwatch_();
    }

    showEditor_() {
      const contentDiv = Blockly.DropDownDiv.getContentDiv();
      contentDiv.replaceChildren();

      const wrap = document.createElement('div');
      wrap.className = 'cl-color-popover';

      const grid = document.createElement('div');
      grid.className = 'cl-color-grid';
      for (const hex of LED_PRESET_COLORS) {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'cl-color-swatch' + (hex.toLowerCase() === this.getValue() ? ' is-active' : '');
        swatch.style.setProperty('--swatch', hex);
        swatch.setAttribute('aria-label', 'Color ' + hex);
        swatch.addEventListener('click', () => {
          this.setValue(hex);
          Blockly.DropDownDiv.hideIfOwner(this);
        });
        grid.append(swatch);
      }

      const customRow = document.createElement('label');
      customRow.className = 'cl-color-custom';
      customRow.textContent = 'Otro color';
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.value = this.getValue() || '#ffb52e';
      picker.addEventListener('input', () => {
        this.setValue(picker.value);
      });
      customRow.append(picker);

      wrap.append(grid, customRow);
      contentDiv.append(wrap);

      Blockly.DropDownDiv.setColour('#ffffff', '#cbd5e1');
      Blockly.DropDownDiv.showPositionedByField(this, () => {});
    }
  }

  /**
   * Categoría lateral con estilo MakeCode (icono de componente o lenguaje + píldora coloreada).
   */
  class MakeCodeCategory extends Blockly.ToolboxCategory {
    createDom_() {
      const dom = super.createDom_();
      dom.style.setProperty('--cat-color', this.colour_);
      return dom;
    }

    createIconDom_() {
      const iconWrap = document.createElement('span');
      iconWrap.className = 'cl-cat-icon';
      const def = BLOCK_CATEGORIES.find((c) => c.name === this.name_);
      if (def?.iconSvg) {
        const img = document.createElement('img');
        img.src = def.iconSvg;
        img.alt = '';
        img.draggable = false;
        iconWrap.append(img);
      } else if (def?.icon && BUILTIN_CATEGORY_SVGS[def.icon]) {
        iconWrap.innerHTML = BUILTIN_CATEGORY_SVGS[def.icon];
      } else {
        const dot = document.createElement('span');
        dot.className = 'cl-cat-dot';
        iconWrap.append(dot);
      }
      return iconWrap;
    }

    addColourBorder_() {
      // Gestionado mediante CSS con `--cat-color` para aspecto tipo MakeCode.
    }

    setSelected(isSelected) {
      super.setSelected(isSelected);
      if (this.rowDiv_) {
        this.rowDiv_.classList.toggle('is-selected', Boolean(isSelected));
      }
    }
  }

  function createMakeCodeTheme() {
    const categoryStyles = {};
    const blockStyles = {
      logic_blocks:    { colourPrimary: '#0891b2', colourSecondary: '#0e7490', colourTertiary: '#155e75' },
      loop_blocks:     { colourPrimary: '#16a34a', colourSecondary: '#15803d', colourTertiary: '#166534' },
      math_blocks:     { colourPrimary: '#7c3aed', colourSecondary: '#6d28d9', colourTertiary: '#5b21b6' },
      text_blocks:     { colourPrimary: '#d97706', colourSecondary: '#b45309', colourTertiary: '#92400e' },
      variable_blocks: { colourPrimary: '#e11d48', colourSecondary: '#be123c', colourTertiary: '#9f1239' }
    };

    for (const cat of BLOCK_CATEGORIES) {
      if (cat.separator) continue;
      categoryStyles[cat.id + '_cat'] = { colour: cat.color };
      blockStyles[cat.id + '_blocks'] = { colourPrimary: cat.color };
    }

    return Blockly.Theme.defineTheme('circuitLabMakeCode', {
      base: Blockly.Themes.Zelos,
      blockStyles,
      categoryStyles,
      componentStyles: {
        workspaceBackgroundColour: '#edf1f8',
        toolboxBackgroundColour: '#f8fafd',
        toolboxForegroundColour: '#243348',
        flyoutBackgroundColour: '#f1f5fb',
        flyoutForegroundColour: '#243348',
        flyoutOpacity: 0.97,
        scrollbarColour: '#cbd5e1',
        scrollbarOpacity: 0.75
      },
      fontStyle: {
        family: 'system-ui, -apple-system, sans-serif',
        weight: '600',
        size: 12
      },
      startHats: true
    });
  }

  const EMPTY_COMPONENT_NAMES = {
    button: 'Sin botón',
    led: 'Sin LED',
    strip: 'Sin tira LED',
    screen: 'Sin pantalla',
    buzzer: 'Sin buzzer'
  };

  /**
   * Registra todos los bloques declarados en `CUSTOM_BLOCKS` dentro de Blockly.
   */
  function registerDeclarativeBlocks(getComponentsByType) {
    for (const def of CUSTOM_BLOCKS) {
      const argsList = def.args || [];
      Blockly.Blocks[def.id] = {
        init() {
          this.setStyle(def.category + '_blocks');
          if (def.tooltip) this.setTooltip(def.tooltip);
          this.setInputsInline(true);

          if (def.kind === 'hat') {
            this.hat = 'cap';
            this.setNextStatement(true, null);
          } else if (def.kind === 'statement') {
            this.setPreviousStatement(true, null);
            this.setNextStatement(true, null);
          } else if (def.kind === 'boolean') {
            this.setOutput(true, 'Boolean');
          } else if (def.kind === 'value') {
            this.setOutput(true, def.output || null);
          }

          // Parsear tokens `%1`, `%2`, ... en `def.label`
          const parts = def.label.split(/(%\d+)/g).filter(Boolean);
          let pendingDummy = null;
          const ensureDummy = () => {
            if (!pendingDummy) pendingDummy = this.appendDummyInput();
            return pendingDummy;
          };

          for (const part of parts) {
            const match = /^%(\d+)$/.exec(part);
            if (!match) {
              const text = part.trim();
              if (text) ensureDummy().appendField(text);
              continue;
            }
            const arg = argsList[Number(match[1]) - 1];
            if (!arg) continue;

            if (arg.type === 'component') {
              const dropdown = new Blockly.FieldDropdown(() => {
                const items = getComponentsByType(arg.componentType);
                if (!items.length) return [[EMPTY_COMPONENT_NAMES[arg.componentType] || 'Sin componente', '']];
                return items.map((item) => [item.name, item.id]);
              });
              dropdown.componentType_ = arg.componentType;
              ensureDummy().appendField(dropdown, arg.name);
            } else if (arg.type === 'dropdown') {
              const dropdown = new Blockly.FieldDropdown(arg.options);
              ensureDummy().appendField(dropdown, arg.name);
              if (arg.default) dropdown.setValue(arg.default);
            } else if (arg.type === 'color_field') {
              ensureDummy().appendField(new FieldColorSwatch(arg.default || '#ffb52e'), arg.name);
            } else {
              pendingDummy = null;
              const input = this.appendValueInput(arg.name);
              if (arg.type === 'number') input.setCheck('Number');
              else if (arg.type === 'color') input.setCheck(['Colour', 'String']);
              // 'text' y 'any' aceptan cualquier valor (números, textos, booleanos) estilo MakeCode
            }
          }

          if (!this.inputList.length) {
            this.appendDummyInput();
          }
        }
      };
    }
  }

  function buildBlockToolboxItem(def, settings) {
    const indexBase = settings.indexBase ?? 1;
    const item = { kind: 'block', type: def.id };
    const inputs = {};
    for (const arg of def.args || []) {
      if (arg.type === 'number') {
        const val = arg.default === 'indexBase'
          ? indexBase
          : arg.default === 'stripMax'
            ? indexBase + 3
            : (arg.default ?? 0);
        inputs[arg.name] = { shadow: { type: 'math_number', fields: { NUM: val } } };
      } else if (arg.type === 'text') {
        inputs[arg.name] = { shadow: { type: 'text', fields: { TEXT: arg.default ?? '' } } };
      } else if (arg.type === 'color') {
        inputs[arg.name] = { shadow: { type: 'color_picker', fields: { COLOR: arg.default || '#ffb52e' } } };
      } else if (arg.type === 'any') {
        if (arg.defaultNumber !== undefined) {
          inputs[arg.name] = { shadow: { type: 'math_number', fields: { NUM: arg.defaultNumber } } };
        } else {
          inputs[arg.name] = { shadow: { type: 'text', fields: { TEXT: arg.defaultText ?? '' } } };
        }
      }
    }
    if (Object.keys(inputs).length) item.inputs = inputs;
    return item;
  }

  function buildToolboxJson(settings) {
    const disabled = new Set(settings.disabledBlocks || []);
    const indexBase = settings.indexBase ?? 1;
    const contents = [];

    for (const cat of BLOCK_CATEGORIES) {
      if (cat.separator) {
        contents.push({ kind: 'sep' });
        continue;
      }
      if (cat.custom === 'VARIABLE') {
        contents.push({
          kind: 'category',
          name: cat.name,
          categorystyle: cat.id + '_cat',
          custom: 'VARIABLE'
        });
        continue;
      }

      const catBlocks = [
        ...buildStandardCategoryContents(cat.id, indexBase),
        ...CUSTOM_BLOCKS
          .filter((b) => b.category === cat.id && !disabled.has(b.id))
          .map((b) => buildBlockToolboxItem(b, settings))
      ];

      if (catBlocks.length) {
        contents.push({
          kind: 'category',
          name: cat.name,
          categorystyle: cat.id + '_cat',
          contents: catBlocks
        });
      }
    }

    return { kind: 'categoryToolbox', contents };
  }

  /**
   * Señales internas para control de flujo en bucles (`salir del bucle` / `continuar`).
   */
  class LoopBreakSignal {
    constructor(mode) { this.mode = mode; }
  }

  /**
   * Motor de ejecución asíncrono concurrente estilo MakeCode.
   */
  class CircuitRuntime {
    constructor(workspace, host) {
      this.workspace = workspace;
      this.host = host; // { getComponent, isConnected, getSettings, getAudio }
      this.controller = null;
      this.vars = new Map();
      this.leds = new Map();
      this.strips = new Map();
      this.screens = new Map();
      this.activeOscillators = new Map();
      this.pressedButtons = new Set();
      this.busyHats = new Set();
      this.syncOps = 0;
    }

    get isRunning() {
      return Boolean(this.controller && !this.controller.signal.aborted);
    }

    get indexBase() {
      return this.host.getSettings().indexBase ?? 1;
    }

    start() {
      this.stop();
      this.controller = new AbortController();
      const { signal } = this.controller;

      this.vars.clear();
      this.leds.clear();
      this.strips.clear();
      this.screens.clear();
      this.busyHats.clear();
      this.syncOps = 0;

      // Inicializar todas las variables del proyecto a 0
      for (const v of this.workspace.getVariableMap().getAllVariables()) {
        this.vars.set(v.getId(), 0);
      }

      const topBlocks = this.workspace.getTopBlocks(true);
      const startHats = topBlocks.filter((b) => b.type === 'event_start');
      const foreverHats = topBlocks.filter((b) => b.type === 'event_forever');
      const everyHats = topBlocks.filter((b) => b.type === 'event_every');

      // 1. Arrancar primero `al iniciar` (su prefijo síncrono inicializa variables antes de los bucles/eventos)
      for (const hat of startHats) {
        this.runStack(hat.getNextBlock(), signal).catch(() => {});
      }

      // 2. Arrancar `para siempre`
      for (const hat of foreverHats) {
        this.runForeverLoop(hat, signal).catch(() => {});
      }

      // 3. Arrancar `cada X ms`
      for (const hat of everyHats) {
        this.runEveryLoop(hat, signal).catch(() => {});
      }
    }

    stop() {
      if (this.controller) {
        this.controller.abort();
        this.controller = null;
      }
      for (const set of this.activeOscillators.values()) {
        for (const osc of set) {
          try { osc.stop(); } catch {}
        }
      }
      this.activeOscillators.clear();
      this.busyHats.clear();
      this.pressedButtons.clear();
    }

    setButtonHeld(buttonId, held) {
      if (held) this.pressedButtons.add(buttonId);
      else this.pressedButtons.delete(buttonId);
    }

    triggerButtonEvent(buttonId, phase) {
      if (!this.isRunning) return;
      if (!this.host.isConnected(buttonId)) return;
      const { signal } = this.controller;
      const hatType = phase === 'release' ? 'button_on_release' : 'button_on_press';
      const hats = this.workspace.getTopBlocks(true).filter(
        (b) => b.type === hatType && b.getFieldValue('BUTTON') === buttonId
      );

      for (const hat of hats) {
        // No reentrante por sombrero (igual que MakeCode `onButtonPressed`)
        if (this.busyHats.has(hat.id)) continue;
        this.busyHats.add(hat.id);
        this.runStack(hat.getNextBlock(), signal)
          .catch(() => {})
          .finally(() => { this.busyHats.delete(hat.id); });
      }
    }

    async runForeverLoop(hat, signal) {
      // Ceder un micro-turno inicial tras `al iniciar`
      await this.pauseMs(20, signal);
      while (!signal.aborted) {
        await this.runStack(hat.getNextBlock(), signal);
        await this.pauseMs(25, signal);
      }
    }

    async runEveryLoop(hat, signal) {
      while (!signal.aborted) {
        const rawMs = Number(await this.evalInput(hat, 'MS', signal));
        const interval = Math.max(25, Number.isFinite(rawMs) ? Math.round(rawMs) : 1000);
        await this.pauseMs(interval, signal);
        if (signal.aborted) return;
        await this.runStack(hat.getNextBlock(), signal);
      }
    }

    pauseMs(duration, signal) {
      const ms = Math.max(0, Number(duration) || 0);
      return new Promise((resolve) => {
        if (signal.aborted) { resolve(); return; }
        const finish = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', finish);
          resolve();
        };
        const timer = setTimeout(finish, ms);
        signal.addEventListener('abort', finish, { once: true });
      });
    }

    async wait(ms) {
      if (!this.controller) return;
      this.syncOps = 0;
      await this.pauseMs(ms, this.controller.signal);
    }

    async guardSyncLoop(signal) {
      this.syncOps += 1;
      if (this.syncOps >= 60) {
        this.syncOps = 0;
        await this.pauseMs(16, signal);
      }
    }

    // ==================== PRIMITIVAS DE HARDWARE ====================

    isButtonPressed(buttonId) {
      if (!buttonId || !this.host.isConnected(buttonId)) return false;
      return this.pressedButtons.has(buttonId);
    }

    setLed(ledId, on) {
      if (!ledId || !this.host.isConnected(ledId)) return;
      const state = Boolean(on);
      this.leds.set(ledId, state);
      const el = document.getElementById('output-' + ledId);
      el?.classList.toggle('on', state);
    }

    toggleLed(ledId) {
      if (!ledId || !this.host.isConnected(ledId)) return;
      this.setLed(ledId, !this.leds.get(ledId));
    }

    isLedOn(ledId) {
      if (!ledId || !this.host.isConnected(ledId)) return false;
      return Boolean(this.leds.get(ledId));
    }

    ensureStripBuffer(stripId) {
      const comp = this.host.getComponent(stripId);
      if (!comp || comp.type !== 'strip') return null;
      const count = comp.count || 4;
      let buf = this.strips.get(stripId);
      if (!buf || buf.length !== count) {
        buf = Array(count).fill(null);
        this.strips.set(stripId, buf);
      }
      return buf;
    }

    renderStripDom(stripId) {
      const buf = this.ensureStripBuffer(stripId);
      const el = document.getElementById('output-' + stripId);
      if (!buf || !el) return;
      const connected = this.host.isConnected(stripId);
      el.classList.remove('on');
      const rects = el.querySelectorAll('.strip-pixel');
      rects.forEach((rect, idx) => {
        const color = connected ? buf[idx] : null;
        rect.classList.toggle('lit', Boolean(color));
        if (color) rect.style.setProperty('--pixel-color', color);
        else rect.style.removeProperty('--pixel-color');
      });
    }

    toZeroBased(pos) {
      return Math.round(Number(pos)) - this.indexBase;
    }

    normalizeColor(color) {
      if (!color || typeof color !== 'string') return null;
      const c = color.trim();
      if (!c || c === 'off' || c === 'apagado') return null;
      return c;
    }

    setSingleStripPixel(stripId, pos, color) {
      if (!stripId || !this.host.isConnected(stripId)) return;
      const buf = this.ensureStripBuffer(stripId);
      if (!buf) return;
      buf.fill(null);
      const idx = this.toZeroBased(pos);
      const cleanColor = this.normalizeColor(color);
      if (cleanColor && idx >= 0 && idx < buf.length) {
        buf[idx] = cleanColor;
      }
      this.renderStripDom(stripId);
    }

    setStripPixel(stripId, pos, color) {
      if (!stripId || !this.host.isConnected(stripId)) return;
      const buf = this.ensureStripBuffer(stripId);
      if (!buf) return;
      const idx = this.toZeroBased(pos);
      if (idx >= 0 && idx < buf.length) {
        buf[idx] = this.normalizeColor(color);
        this.renderStripDom(stripId);
      }
    }

    fillStrip(stripId, color) {
      if (!stripId || !this.host.isConnected(stripId)) return;
      const buf = this.ensureStripBuffer(stripId);
      if (!buf) return;
      buf.fill(this.normalizeColor(color));
      this.renderStripDom(stripId);
    }

    clearStrip(stripId) {
      if (!stripId || !this.host.isConnected(stripId)) return;
      const buf = this.ensureStripBuffer(stripId);
      if (!buf) return;
      buf.fill(null);
      this.renderStripDom(stripId);
    }

    isStripPixelOn(stripId, pos) {
      if (!stripId || !this.host.isConnected(stripId)) return false;
      const buf = this.ensureStripBuffer(stripId);
      if (!buf) return false;
      const idx = this.toZeroBased(pos);
      return Boolean(idx >= 0 && idx < buf.length && buf[idx]);
    }

    getFirstLitPixel(stripId) {
      const notFound = this.indexBase - 1; // 0 en base 1, -1 en base 0
      if (!stripId || !this.host.isConnected(stripId)) return notFound;
      const buf = this.ensureStripBuffer(stripId);
      if (!buf) return notFound;
      const idx = buf.findIndex(Boolean);
      return idx === -1 ? notFound : idx + this.indexBase;
    }

    getStripPixelColor(stripId, pos) {
      if (!stripId || !this.host.isConnected(stripId)) return '';
      const buf = this.ensureStripBuffer(stripId);
      if (!buf) return '';
      const idx = this.toZeroBased(pos);
      return (idx >= 0 && idx < buf.length && buf[idx]) ? buf[idx] : '';
    }

    getStripLength(stripId) {
      const comp = this.host.getComponent(stripId);
      return comp?.type === 'strip' ? (comp.count || 4) : 0;
    }

    ensureScreenBuffer(screenId) {
      const comp = this.host.getComponent(screenId);
      if (!comp || comp.type !== 'screen') return null;
      const maxLines = comp.resolution === '128x32' ? 2 : 4;
      let state = this.screens.get(screenId);
      if (!state) {
        state = { mode: 'grid', text: '', lines: Array(maxLines).fill('') };
        this.screens.set(screenId, state);
      }
      while (state.lines.length < maxLines) state.lines.push('');
      return state;
    }

    renderScreenDom(screenId) {
      const el = document.getElementById('output-' + screenId);
      const state = this.screens.get(screenId);
      if (!el || !state) return;
      if (state.mode === 'text') {
        el.style.whiteSpace = 'pre-wrap';
        el.textContent = state.text;
      } else {
        el.style.whiteSpace = 'pre';
        el.textContent = state.lines.join('\n');
      }
    }

    showScreenText(screenId, value) {
      if (!screenId || !this.host.isConnected(screenId)) return;
      const state = this.ensureScreenBuffer(screenId);
      if (!state) return;
      const text = String(value ?? '');
      state.mode = 'text';
      state.text = text;
      state.lines = text.split('\n');
      this.renderScreenDom(screenId);
    }

    showScreenLine(screenId, line, value) {
      if (!screenId || !this.host.isConnected(screenId)) return;
      const state = this.ensureScreenBuffer(screenId);
      if (!state) return;
      const row = this.toZeroBased(line);
      if (row < 0 || row >= 8) return;
      while (state.lines.length <= row) state.lines.push('');
      state.mode = 'grid';
      state.lines[row] = String(value ?? '');
      this.renderScreenDom(screenId);
    }

    showScreenColumn(screenId, col, value) {
      this.showScreenAt(screenId, this.indexBase, col, value);
    }

    showScreenAt(screenId, line, col, value) {
      if (!screenId || !this.host.isConnected(screenId)) return;
      const state = this.ensureScreenBuffer(screenId);
      if (!state) return;
      const row = this.toZeroBased(line);
      const startCol = Math.max(0, this.toZeroBased(col));
      if (row < 0 || row >= 8 || startCol > 40) return;
      while (state.lines.length <= row) state.lines.push('');
      state.mode = 'grid';
      const insert = String(value ?? '');
      const current = state.lines[row].padEnd(startCol, ' ');
      state.lines[row] = current.slice(0, startCol) + insert + current.slice(startCol + insert.length);
      this.renderScreenDom(screenId);
    }

    clearScreen(screenId) {
      if (!screenId || !this.host.isConnected(screenId)) return;
      const state = this.ensureScreenBuffer(screenId);
      if (!state) return;
      state.mode = 'grid';
      state.text = '';
      state.lines.fill('');
      this.renderScreenDom(screenId);
    }

    async playNote(buzzerId, noteName, durationMs) {
      const freq = NOTE_FREQUENCIES[noteName] || 261.63;
      await this.playFreq(buzzerId, freq, durationMs);
    }

    async playFreq(buzzerId, freqHz, durationMs) {
      if (!buzzerId || !this.host.isConnected(buzzerId) || !this.controller) return;
      const { signal } = this.controller;
      const ms = Math.min(10000, Math.max(15, Math.round(Number(durationMs) || 150)));
      const hz = Math.min(8000, Math.max(40, Number(freqHz) || 440));
      const output = document.getElementById('output-' + buzzerId);
      output?.classList.add('on');

      const audio = this.host.getAudio();
      let oscillator = null;
      let set = this.activeOscillators.get(buzzerId);
      if (!set) {
        set = new Set();
        this.activeOscillators.set(buzzerId, set);
      }

      if (audio?.state === 'running') {
        const gain = audio.createGain();
        gain.gain.value = 0.08;
        oscillator = audio.createOscillator();
        oscillator.type = 'triangle';
        oscillator.frequency.value = hz;
        oscillator.connect(gain).connect(audio.destination);
        set.add(oscillator);
        oscillator.addEventListener('ended', () => {
          set.delete(oscillator);
          oscillator.disconnect();
          gain.disconnect();
          if (!set.size && !signal.aborted) output?.classList.remove('on');
        }, { once: true });
        oscillator.start();
      }

      this.syncOps = 0;
      await this.pauseMs(ms, signal);
      try { oscillator?.stop(); } catch {}
      if (!set.size && !signal.aborted) output?.classList.remove('on');
    }

    stopBuzzer(buzzerId) {
      const set = this.activeOscillators.get(buzzerId);
      if (set) {
        for (const osc of set) {
          try { osc.stop(); } catch {}
        }
        set.clear();
      }
      document.getElementById('output-' + buzzerId)?.classList.remove('on');
    }

    // ==================== INTÉRPRETE DE ÁRBOL DE BLOQUES ====================

    async evalInput(block, inputName, signal) {
      const target = block.getInputTargetBlock(inputName);
      if (!target) return undefined;
      return this.evalExpr(target, signal);
    }

    async evalExpr(block, signal) {
      if (!block || signal.aborted) return 0;

      const custom = CUSTOM_BLOCK_MAP.get(block.type);
      if (custom && (custom.kind === 'value' || custom.kind === 'boolean')) {
        const args = await this.resolveCustomArgs(block, custom, signal);
        return custom.eval ? await custom.eval(args, this) : 0;
      }

      switch (block.type) {
        case 'math_number':
          return Number(block.getFieldValue('NUM')) || 0;

        case 'text':
          return String(block.getFieldValue('TEXT') ?? '');

        case 'logic_boolean':
          return block.getFieldValue('BOOL') === 'TRUE';

        case 'variables_get': {
          const id = block.getFieldValue('VAR');
          return this.vars.has(id) ? this.vars.get(id) : 0;
        }

        case 'logic_negate':
          return !(await this.evalInput(block, 'BOOL', signal));

        case 'logic_operation': {
          const op = block.getFieldValue('OP');
          const a = Boolean(await this.evalInput(block, 'A', signal));
          if (op === 'AND') return a ? Boolean(await this.evalInput(block, 'B', signal)) : false;
          return a ? true : Boolean(await this.evalInput(block, 'B', signal));
        }

        case 'logic_compare': {
          const op = block.getFieldValue('OP');
          const a = await this.evalInput(block, 'A', signal);
          const b = await this.evalInput(block, 'B', signal);
          const bothNum = a !== '' && b !== '' && !Number.isNaN(Number(a)) && !Number.isNaN(Number(b));
          const lhs = bothNum ? Number(a) : String(a ?? '');
          const rhs = bothNum ? Number(b) : String(b ?? '');
          switch (op) {
            case 'EQ':  return lhs === rhs;
            case 'NEQ': return lhs !== rhs;
            case 'LT':  return lhs < rhs;
            case 'LTE': return lhs <= rhs;
            case 'GT':  return lhs > rhs;
            case 'GTE': return lhs >= rhs;
            default:    return false;
          }
        }

        case 'math_arithmetic': {
          const op = block.getFieldValue('OP');
          const a = Number(await this.evalInput(block, 'A', signal)) || 0;
          const b = Number(await this.evalInput(block, 'B', signal)) || 0;
          switch (op) {
            case 'ADD':      return a + b;
            case 'MINUS':    return a - b;
            case 'MULTIPLY': return a * b;
            case 'DIVIDE':   return b === 0 ? 0 : a / b;
            case 'POWER':    return Math.pow(a, b);
            default:         return 0;
          }
        }

        case 'math_modulo': {
          const a = Number(await this.evalInput(block, 'DIVIDEND', signal)) || 0;
          const b = Number(await this.evalInput(block, 'DIVISOR', signal)) || 0;
          return b === 0 ? 0 : a % b;
        }

        case 'math_random_int': {
          let low = Math.ceil(Number(await this.evalInput(block, 'FROM', signal)) || 0);
          let high = Math.floor(Number(await this.evalInput(block, 'TO', signal)) || 0);
          if (low > high) [low, high] = [high, low];
          return Math.floor(Math.random() * (high - low + 1)) + low;
        }

        case 'text_join': {
          const parts = [];
          for (const input of block.inputList) {
            if (input.name.startsWith('ADD')) {
              const v = await this.evalInput(block, input.name, signal);
              parts.push(String(v ?? ''));
            }
          }
          return parts.join('');
        }

        default:
          return 0;
      }
    }

    async resolveCustomArgs(block, def, signal) {
      const out = {};
      for (const arg of def.args || []) {
        if (arg.type === 'component' || arg.type === 'dropdown' || arg.type === 'color_field') {
          out[arg.name] = block.getFieldValue(arg.name);
        } else {
          out[arg.name] = await this.evalInput(block, arg.name, signal);
        }
      }
      return out;
    }

    async runStack(firstBlock, signal) {
      let current = firstBlock;
      while (current && !signal.aborted) {
        await this.execBlock(current, signal);
        current = current.getNextBlock();
      }
    }

    async execBlock(block, signal) {
      if (!block || signal.aborted) return;

      const custom = CUSTOM_BLOCK_MAP.get(block.type);
      if (custom && custom.kind === 'statement') {
        const args = await this.resolveCustomArgs(block, custom, signal);
        if (custom.run) await custom.run(args, this);
        return;
      }

      switch (block.type) {
        case 'variables_set': {
          const id = block.getFieldValue('VAR');
          const val = await this.evalInput(block, 'VALUE', signal);
          this.vars.set(id, val ?? 0);
          break;
        }

        case 'math_change': {
          const id = block.getFieldValue('VAR');
          const delta = Number(await this.evalInput(block, 'DELTA', signal)) || 0;
          const prev = Number(this.vars.get(id)) || 0;
          this.vars.set(id, prev + delta);
          break;
        }

        case 'controls_if': {
          let matched = false;
          for (let i = 0; block.getInput('IF' + i); i++) {
            if (Boolean(await this.evalInput(block, 'IF' + i, signal))) {
              matched = true;
              await this.runStack(block.getInputTargetBlock('DO' + i), signal);
              break;
            }
          }
          if (!matched && block.getInput('ELSE')) {
            await this.runStack(block.getInputTargetBlock('ELSE'), signal);
          }
          break;
        }

        case 'controls_repeat_ext': {
          const times = Math.max(0, Math.floor(Number(await this.evalInput(block, 'TIMES', signal)) || 0));
          for (let i = 0; i < times && !signal.aborted; i++) {
            await this.guardSyncLoop(signal);
            try {
              await this.runStack(block.getInputTargetBlock('DO'), signal);
            } catch (sig) {
              if (sig instanceof LoopBreakSignal) {
                if (sig.mode === 'BREAK') break;
                continue;
              }
              throw sig;
            }
          }
          break;
        }

        case 'controls_whileUntil': {
          const isUntil = block.getFieldValue('MODE') === 'UNTIL';
          while (!signal.aborted) {
            const cond = Boolean(await this.evalInput(block, 'BOOL', signal));
            if (isUntil ? cond : !cond) break;
            await this.guardSyncLoop(signal);
            try {
              await this.runStack(block.getInputTargetBlock('DO'), signal);
            } catch (sig) {
              if (sig instanceof LoopBreakSignal) {
                if (sig.mode === 'BREAK') break;
                continue;
              }
              throw sig;
            }
          }
          break;
        }

        case 'controls_for': {
          const varId = block.getFieldValue('VAR');
          const from = Number(await this.evalInput(block, 'FROM', signal)) || 0;
          const to = Number(await this.evalInput(block, 'TO', signal)) || 0;
          const step = Math.abs(Number(await this.evalInput(block, 'BY', signal)) || 1) || 1;
          const inc = from <= to ? step : -step;
          for (let v = from; (inc > 0 ? v <= to : v >= to) && !signal.aborted; v += inc) {
            this.vars.set(varId, v);
            await this.guardSyncLoop(signal);
            try {
              await this.runStack(block.getInputTargetBlock('DO'), signal);
            } catch (sig) {
              if (sig instanceof LoopBreakSignal) {
                if (sig.mode === 'BREAK') break;
                continue;
              }
              throw sig;
            }
          }
          break;
        }

        case 'controls_flow_statements': {
          const flow = block.getFieldValue('FLOW');
          throw new LoopBreakSignal(flow);
        }

        default:
          break;
      }
    }
  }

  // ==================== GENERADOR DEL EJEMPLO GRAND PIANO ====================

  function shadowNum(num) {
    return { shadow: { type: 'math_number', fields: { NUM: num } } };
  }

  function shadowText(text) {
    return { shadow: { type: 'text', fields: { TEXT: text } } };
  }

  function shadowColor(hex = '#ffb52e') {
    return { shadow: { type: 'color_picker', fields: { COLOR: hex } } };
  }

  function randomLedBlock(indexBase) {
    return {
      block: {
        type: 'math_random_int',
        inputs: {
          FROM: shadowNum(indexBase),
          TO: shadowNum(indexBase + 3)
        }
      },
      shadow: { type: 'math_number', fields: { NUM: indexBase } }
    };
  }

  function joinLabelVar(prefix, varId) {
    return {
      block: {
        type: 'text_join_2',
        inputs: {
          A: shadowText(prefix),
          B: {
            block: { type: 'variables_get', fields: { VAR: { id: varId } } },
            shadow: { type: 'math_number', fields: { NUM: 0 } }
          }
        }
      },
      shadow: { type: 'text', fields: { TEXT: prefix } }
    };
  }

  function chainStatements(list) {
    for (let i = 0; i < list.length - 1; i++) {
      list[i].next = { block: list[i + 1] };
    }
    return list[0];
  }

  /**
   * Construye el estado serializado de Blockly para el juego Grand Piano
   * usando nuestras nuevas abstracciones estilo MakeCode (adaptado a `indexBase` 1 o 0).
   */
  function createGrandPianoWorkspaceState(indexBase = 1) {
    const line1 = indexBase;
    const line2 = indexBase + 1;
    const notesByCol = ['Do', 'Re', 'Mi', 'Fa'];

    const startHat = chainStatements([
      { type: 'event_start', x: 26, y: 24 },
      {
        type: 'variables_set',
        fields: { VAR: { id: 'var_puntos' } },
        inputs: { VALUE: shadowNum(0) }
      },
      {
        type: 'variables_set',
        fields: { VAR: { id: 'var_tiempo' } },
        inputs: { VALUE: shadowNum(15) }
      },
      {
        type: 'strip_single_led',
        fields: { STRIP: 'row0' },
        inputs: { POS: randomLedBlock(indexBase), COLOR: shadowColor('#ffb52e') }
      },
      {
        type: 'strip_single_led',
        fields: { STRIP: 'row1' },
        inputs: { POS: randomLedBlock(indexBase), COLOR: shadowColor('#ffb52e') }
      },
      {
        type: 'strip_single_led',
        fields: { STRIP: 'row2' },
        inputs: { POS: randomLedBlock(indexBase), COLOR: shadowColor('#ffb52e') }
      },
      {
        type: 'screen_clear',
        fields: { SCREEN: 'score' }
      },
      {
        type: 'screen_line',
        fields: { SCREEN: 'score' },
        inputs: { LINE: shadowNum(line1), TEXT: joinLabelVar('Tiempo: ', 'var_tiempo') }
      },
      {
        type: 'screen_line',
        fields: { SCREEN: 'score' },
        inputs: { LINE: shadowNum(line2), TEXT: joinLabelVar('Puntos: ', 'var_puntos') }
      }
    ]);

    const timerHat = chainStatements([
      { type: 'event_every', x: 26, y: 380, inputs: { MS: shadowNum(1000) } },
      {
        type: 'controls_if',
        inputs: {
          IF0: {
            block: {
              type: 'logic_compare',
              fields: { OP: 'GT' },
              inputs: {
                A: { block: { type: 'variables_get', fields: { VAR: { id: 'var_tiempo' } } }, ...shadowNum(0) },
                B: shadowNum(0)
              }
            }
          },
          DO0: {
            block: chainStatements([
              {
                type: 'math_change',
                fields: { VAR: { id: 'var_tiempo' } },
                inputs: { DELTA: shadowNum(-1) }
              },
              {
                type: 'controls_if',
                extraState: { hasElse: true },
                inputs: {
                  IF0: {
                    block: {
                      type: 'logic_compare',
                      fields: { OP: 'GT' },
                      inputs: {
                        A: { block: { type: 'variables_get', fields: { VAR: { id: 'var_tiempo' } } }, ...shadowNum(0) },
                        B: shadowNum(0)
                      }
                    }
                  },
                  DO0: {
                    block: {
                      type: 'screen_line',
                      fields: { SCREEN: 'score' },
                      inputs: { LINE: shadowNum(line1), TEXT: joinLabelVar('Tiempo: ', 'var_tiempo') }
                    }
                  },
                  ELSE: {
                    block: chainStatements([
                      {
                        type: 'screen_line',
                        fields: { SCREEN: 'score' },
                        inputs: { LINE: shadowNum(line1), TEXT: shadowText('¡Fin!') }
                      },
                      { type: 'strip_clear', fields: { STRIP: 'row0' } },
                      { type: 'strip_clear', fields: { STRIP: 'row1' } },
                      { type: 'strip_clear', fields: { STRIP: 'row2' } }
                    ])
                  }
                }
              }
            ])
          }
        }
      }
    ]);

    const keyHats = [0, 1, 2, 3].map((colIdx) => {
      const colPos = indexBase + colIdx;
      const gx = 520 + (colIdx % 2) * 530;
      const gy = 24 + Math.floor(colIdx / 2) * 410;
      return chainStatements([
        {
          type: 'button_on_press',
          x: gx,
          y: gy,
          fields: { BUTTON: 'key' + colIdx }
        },
        {
          type: 'controls_if',
          inputs: {
            IF0: {
              block: {
                type: 'logic_compare',
                fields: { OP: 'GT' },
                inputs: {
                  A: { block: { type: 'variables_get', fields: { VAR: { id: 'var_tiempo' } } }, ...shadowNum(0) },
                  B: shadowNum(0)
                }
              }
            },
            DO0: {
              block: {
                type: 'controls_if',
                extraState: { hasElse: true },
                inputs: {
                  IF0: {
                    block: {
                      type: 'strip_is_led_on',
                      fields: { STRIP: 'row2' },
                      inputs: { POS: shadowNum(colPos) }
                    }
                  },
                  DO0: {
                    block: chainStatements([
                      {
                        type: 'math_change',
                        fields: { VAR: { id: 'var_puntos' } },
                        inputs: { DELTA: shadowNum(1) }
                      },
                      {
                        type: 'screen_line',
                        fields: { SCREEN: 'score' },
                        inputs: { LINE: shadowNum(line2), TEXT: joinLabelVar('Puntos: ', 'var_puntos') }
                      },
                      {
                        type: 'strip_single_led',
                        fields: { STRIP: 'row2' },
                        inputs: {
                          POS: {
                            block: { type: 'strip_get_lit_led', fields: { STRIP: 'row1' } },
                            ...shadowNum(indexBase)
                          },
                          COLOR: shadowColor('#ffb52e')
                        }
                      },
                      {
                        type: 'strip_single_led',
                        fields: { STRIP: 'row1' },
                        inputs: {
                          POS: {
                            block: { type: 'strip_get_lit_led', fields: { STRIP: 'row0' } },
                            ...shadowNum(indexBase)
                          },
                          COLOR: shadowColor('#ffb52e')
                        }
                      },
                      {
                        type: 'strip_single_led',
                        fields: { STRIP: 'row0' },
                        inputs: { POS: randomLedBlock(indexBase), COLOR: shadowColor('#ffb52e') }
                      },
                      {
                        type: 'buzzer_note',
                        fields: { BUZZER: 'pop', NOTE: notesByCol[colIdx] },
                        inputs: { MS: shadowNum(90) }
                      }
                    ])
                  },
                  ELSE: {
                    block: chainStatements([
                      {
                        type: 'buzzer_note',
                        fields: { BUZZER: 'pop', NOTE: 'Do grave' },
                        inputs: { MS: shadowNum(200) }
                      },
                      {
                        type: 'basic_wait',
                        inputs: { MS: shadowNum(800) }
                      }
                    ])
                  }
                }
              }
            }
          }
        }
      ]);
    });

    return {
      variables: [
        { name: 'puntos', id: 'var_puntos' },
        { name: 'tiempo', id: 'var_tiempo' }
      ],
      blocks: {
        languageVersion: 0,
        blocks: [startHat, timerHat, ...keyHats]
      }
    };
  }

  function createStarterWorkspaceState() {
    return {
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: 'event_start', x: 36, y: 32 }
        ]
      }
    };
  }

  // ==================== INICIALIZACIÓN PÚBLICA DEL EDITOR ====================

  let primitivesRegistered = false;

  function initBlockEditor(containerEl, host) {
    applySpanishMakeCodePhrasing();

    if (!primitivesRegistered) {
      Blockly.fieldRegistry.register('field_color_swatch', FieldColorSwatch);
      Blockly.registry.register(
        Blockly.registry.Type.TOOLBOX_ITEM,
        Blockly.ToolboxCategory.registrationName,
        MakeCodeCategory,
        true
      );
      primitivesRegistered = true;
    }

    registerDeclarativeBlocks((type) => host.getComponentsByType(type));

    const theme = createMakeCodeTheme();
    const workspace = Blockly.inject(containerEl, {
      renderer: 'zelos',
      theme,
      toolbox: buildToolboxJson(host.getSettings()),
      media: 'vendor/media/',
      sounds: false,
      trashcan: true,
      move: {
        scrollbars: true,
        drag: true,
        wheel: true
      },
      zoom: {
        controls: true,
        wheel: true,
        startScale: 0.88,
        maxScale: 2.5,
        minScale: 0.4,
        scaleSpeed: 1.15
      },
      grid: {
        spacing: 22,
        length: 2,
        colour: '#d5deec',
        snap: true
      }
    });

    // Hacer que cada paso de Ctrl/Cmd + rueda equivalga exactamente a 1 clic en +/-
    let pinchAccum = 0;
    let pinchResetTimer = null;
    containerEl.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();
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
      if (!steps || e.target.closest('.blocklyToolboxDiv')) return;
      const svgEl = workspace.getParentSvg?.();
      const ctm = workspace.getInverseScreenCTM?.();
      if (svgEl && ctm && Blockly.browserEvents?.mouseToSvg) {
        const pt = Blockly.browserEvents.mouseToSvg(e, svgEl, ctm);
        workspace.zoom(pt.x, pt.y, steps);
      } else {
        workspace.zoomCenter(steps);
      }
    }, { passive: false, capture: true });

    const runtime = new CircuitRuntime(workspace, host);

    let suppressSave = false;
    workspace.addChangeListener((ev) => {
      if (suppressSave || ev.isUiEvent) return;
      host.onWorkspaceChanged();
    });

    new ResizeObserver(() => {
      Blockly.svgResize(workspace);
    }).observe(containerEl);

    function loadState(state) {
      suppressSave = true;
      Blockly.Events.disable();
      try {
        workspace.clear();
        if (state && state.blocks) {
          Blockly.serialization.workspaces.load(state, workspace);
        } else {
          Blockly.serialization.workspaces.load(createStarterWorkspaceState(), workspace);
        }
      } catch (err) {
        console.warn('No se pudo cargar el estado de bloques, iniciando vacío:', err);
        workspace.clear();
        Blockly.serialization.workspaces.load(createStarterWorkspaceState(), workspace);
      } finally {
        Blockly.Events.enable();
        suppressSave = false;
      }
      syncComponentFields();
    }

    function saveState() {
      return Blockly.serialization.workspaces.save(workspace);
    }

    function refreshSettings() {
      workspace.updateToolbox(buildToolboxJson(host.getSettings()));
    }

    /**
     * Sincroniza todos los desplegables de componentes del lienzo cuando se añaden,
     * renombran o eliminan componentes en el circuito.
     */
    function syncComponentFields() {
      suppressSave = true;
      Blockly.Events.disable();
      try {
        for (const block of workspace.getAllBlocks(false)) {
          let dirty = false;
          for (const input of block.inputList) {
            for (const field of input.fieldRow) {
              if (!field.componentType_) continue;
              const items = host.getComponentsByType(field.componentType_);
              const validIds = new Set(items.map((c) => c.id));
              const current = field.getValue();
              const nextVal = validIds.has(current) ? current : (items[0]?.id || '');
              field.getOptions(false);
              field.setValue(nextVal);
              dirty = true;
            }
          }
          if (dirty && block.rendered) block.render();
        }
      } finally {
        Blockly.Events.enable();
        suppressSave = false;
      }
    }

    return {
      workspace,
      runtime,
      loadState,
      saveState,
      refreshSettings,
      syncComponentFields
    };
  }

  window.CircuitBlockEngine = {
    initBlockEditor,
    createGrandPianoWorkspaceState,
    createStarterWorkspaceState
  };
})();
