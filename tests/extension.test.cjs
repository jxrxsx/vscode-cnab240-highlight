'use strict';

/**
 * Testa o extension.js com um módulo "vscode" simulado.
 * Não precisa do VS Code instalado: verifica registro de eventos, decorações,
 * hover, barra de status, auto-reload e o comando de ativar/desativar.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.resolve(__dirname, '..');

class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
}

class Range {
  constructor(startLine, startChar, endLine, endChar) {
    this.start = new Position(startLine, startChar);
    this.end = new Position(endLine, endChar);
  }
}

class MarkdownString {
  constructor() {
    this.value = '';
  }
  appendMarkdown(text) {
    this.value += text;
    return this;
  }
}

class Disposable {
  constructor(fn) {
    this._fn = fn;
  }
  dispose() {
    if (this._fn) this._fn();
  }
}

const state = {
  config: { enabled: true, autoDetect: true, intensity: 0.45, dimFillers: true },
  handlers: {},
  commands: {},
  createdTypes: [],
  editors: [],
  applied: [],
  status: null,
  activeEditor: null,
  visibleEditors: [],
  themeKind: 1,
};

function makeDoc(lines, languageId = 'cnab240', uriName = 'file:///doc.cnab') {
  const doc = {
    uri: { scheme: 'file', toString: () => uriName },
    languageId,
    version: 1,
    lines: [...lines],
    get lineCount() {
      return this.lines.length;
    },
    getText() {
      return this.lines.join('\r\n');
    },
    lineAt(i) {
      return { text: this.lines[Math.max(0, Math.min(i, this.lines.length - 1))] };
    },
  };
  return doc;
}

function makeEditor(doc, selection = { line: 0, character: 0 }) {
  const editor = {
    document: doc,
    visibleRanges: [{ start: new Position(0, 0), end: new Position(Math.max(0, doc.lineCount - 1), 0) }],
    selection: { active: new Position(selection.line, selection.character) },
    decorations: new Map(),
    setDecorations(type, ranges) {
      this.decorations.set(type, ranges);
      state.applied.push({ editor: this, type, ranges });
    },
    nonEmptyDecorations() {
      let n = 0;
      for (const ranges of this.decorations.values()) n += Array.isArray(ranges) ? ranges.length : 0;
      return n;
    },
    allOptions() {
      const out = [];
      for (const ranges of this.decorations.values()) if (Array.isArray(ranges)) out.push(...ranges);
      return out;
    },
  };
  state.editors.push(editor);
  return editor;
}

function register(name, fn) {
  state.handlers[name] = fn;
  return new Disposable();
}

const vscodeMock = {
  Position,
  Range,
  MarkdownString,
  ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  ConfigurationTarget: { Global: 1, Workspace: 2, WorkspaceFolder: 3 },
  window: {
    get activeColorTheme() {
      return { kind: state.themeKind };
    },
    get activeTextEditor() {
      return state.activeEditor;
    },
    get visibleTextEditors() {
      return state.visibleEditors;
    },
    createTextEditorDecorationType(options) {
      const type = {
        options,
        disposed: false,
        dispose() {
          this.disposed = true;
          // No VS Code real, descartar o tipo remove as decorações aplicadas.
          for (const ed of state.editors) ed.decorations.delete(this);
        },
      };
      state.createdTypes.push(type);
      return type;
    },
    createStatusBarItem() {
      state.status = {
        text: '',
        tooltip: null,
        name: '',
        visible: false,
        show() {
          this.visible = true;
        },
        hide() {
          this.visible = false;
        },
        dispose() {},
      };
      return state.status;
    },
    onDidChangeActiveTextEditor: (fn) => register('activeEditor', fn),
    onDidChangeVisibleTextEditors: (fn) => register('visibleEditors', fn),
    onDidChangeTextEditorVisibleRanges: (fn) => register('visibleRanges', fn),
    onDidChangeTextEditorSelection: (fn) => register('selection', fn),
    onDidChangeActiveColorTheme: (fn) => register('theme', fn),
  },
  workspace: {
    getConfiguration() {
      return {
        get(key, def) {
          return Object.prototype.hasOwnProperty.call(state.config, key) ? state.config[key] : def;
        },
        update(key, value) {
          state.config[key] = value;
          if (state.handlers.config) {
            state.handlers.config({ affectsConfiguration: (s) => s === 'cnab240' });
          }
          return Promise.resolve();
        },
      };
    },
    onDidChangeTextDocument: (fn) => register('changeDoc', fn),
    onDidCloseTextDocument: (fn) => register('closeDoc', fn),
    onDidChangeConfiguration: (fn) => register('config', fn),
  },
  commands: {
    registerCommand(name, fn) {
      state.commands[name] = fn;
      return new Disposable();
    },
  },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return vscodeMock;
  return originalLoad.call(this, request, parent, isMain);
};

const extension = require(path.join(ROOT, 'extension.js'));

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readSample(name) {
  return fs.readFileSync(path.join(ROOT, 'samples', name), 'latin1').replace(/\r\n/g, '\n').split('\n').filter((l, i, a) => !(i === a.length - 1 && l === ''));
}

test('extension: ativa, decora campos, monta hover, status e reage a edição', async () => {
  const sicrediLines = readSample('sicredi-pagfor-exemplo.rem');
  const doc = makeDoc(sicrediLines, 'cnab240', 'file:///sicredi.rem');
  const editor = makeEditor(doc, { line: 2, character: 43 }); // posição 44 (Nome do Favorecido)
  state.activeEditor = editor;
  state.visibleEditors = [editor];

  const context = { subscriptions: [] };
  extension.activate(context);

  // 12 cores + filler + erro
  assert.equal(state.createdTypes.length, 14);
  assert.ok(editor.nonEmptyDecorations() > 0);

  const options = editor.allOptions();
  const hoverNames = options.map((o) => o.hoverMessage && o.hoverMessage.value).filter(Boolean);
  assert.ok(hoverNames.some((h) => h.includes('**Nome do Favorecido**') && h.includes('44–73') && h.includes('ALEXANDRE JOSE LEICHTWEIS')));
  assert.ok(hoverNames.some((h) => h.includes('Banco Favorecido') && h.includes('21–23')));
  assert.ok(hoverNames.some((h) => h.includes('Sicredi Pagfor')));

  // Cobertura das posições: cada linha visível tem opções que cobrem 1..240.
  const lineRanges = options.filter((o) => o.range.start.line === 2).map((o) => [o.range.start.character + 1, o.range.end.character]).sort((a, b) => a[0] - b[0]);
  assert.equal(lineRanges[0][0], 1);
  assert.equal(lineRanges[lineRanges.length - 1][1], 240);
  for (let i = 1; i < lineRanges.length; i++) assert.equal(lineRanges[i][0], lineRanges[i - 1][1] + 1);

  // Barra de status no campo sob o cursor.
  assert.ok(state.status.visible);
  assert.match(state.status.text, /Nome do Favorecido/);
  assert.match(state.status.text, /44–73/);
  assert.match(state.status.tooltip.value, /44–73/);

  // Auto-reload: alterar o documento e disparar o evento reaplica as decorações.
  const appliedBefore = state.applied.length;
  doc.version = 2;
  doc.lines[2] = doc.lines[2].slice(0, 43) + 'NOVO NOME'.padEnd(30, ' ') + doc.lines[2].slice(73);
  state.handlers.changeDoc({ document: doc });
  await sleep(220);
  assert.ok(state.applied.length > appliedBefore, 'decorações não foram reaplicadas após edição');
  const updated = editor.allOptions().map((o) => o.hoverMessage && o.hoverMessage.value).filter(Boolean);
  assert.ok(updated.some((h) => h.includes('NOVO NOME')));

  // Comando de alternar: desliga e limpa as decorações.
  await state.commands['cnab240.toggle']();
  assert.equal(state.config.enabled, false);
  assert.equal(editor.nonEmptyDecorations(), 0);
  assert.equal(state.status.visible, false);

  // Liga de novo.
  await state.commands['cnab240.toggle']();
  assert.equal(state.config.enabled, true);
  assert.ok(editor.nonEmptyDecorations() > 0);

  // Troca de tema recria os tipos de decoração (descarta os antigos).
  const typesBefore = state.createdTypes.length;
  state.themeKind = 2;
  state.handlers.theme();
  assert.ok(state.createdTypes.length > typesBefore);
  assert.ok(state.createdTypes.slice(0, typesBefore).every((t) => t.disposed));
  assert.ok(editor.nonEmptyDecorations() > 0);

  for (const d of context.subscriptions) if (d && typeof d.dispose === 'function') d.dispose();
  extension.deactivate();
  state.activeEditor = null;
  state.visibleEditors = [];
});

test('extension: estilo contorno, validação ligada/desligada e erro em vermelho', async () => {
  const lines = readSample('sicredi-pagfor-exemplo.rem');
  // Corrompe o código do banco (posições 1-3) com uma letra.
  lines[2] = '74X' + lines[2].slice(3);
  const doc = makeDoc(lines, 'cnab240', 'file:///sicredi-erro.rem');
  const editor = makeEditor(doc, { line: 2, character: 0 });
  state.activeEditor = editor;
  state.visibleEditors = [editor];
  state.config.enabled = true;
  state.config.validation = true;
  state.config.style = 'outline';

  const context = { subscriptions: [] };
  const before = state.createdTypes.length;
  extension.activate(context);
  await sleep(20);

  // Estilo contorno: 12 cores + filler só com borda (sem fundo); o erro tem fundo vermelho.
  const created = state.createdTypes.slice(before);
  assert.equal(created.length, 14);
  assert.ok(created.slice(0, 13).every((t) => t.options.border && !t.options.backgroundColor));
  const errorType = created[13];
  assert.match(errorType.options.backgroundColor, /220, 38, 38/);
  assert.match(errorType.options.border, /220, 38, 38/);

  // Campo com erro recebe a decoração de erro, com posição exata e hover explicativo.
  const errorOptions = editor.decorations.get(errorType) || [];
  assert.equal(errorOptions.length, 1);
  assert.equal(errorOptions[0].range.start.line, 2);
  assert.equal(errorOptions[0].range.start.character, 0);
  assert.equal(errorOptions[0].range.end.character, 3);
  assert.match(errorOptions[0].hoverMessage.value, /Erro de preenchimento/);
  assert.match(errorOptions[0].hoverMessage.value, /não são dígitos/);

  // A posição 1-3 não aparece nas cores pastel; as demais continuam cobertas.
  const otherRanges = [];
  for (const [type, ranges] of editor.decorations) {
    if (type === errorType) continue;
    for (const o of ranges) if (o.range.start.line === 2) otherRanges.push([o.range.start.character + 1, o.range.end.character]);
  }
  assert.equal(otherRanges.some(([a, b]) => a <= 1 && b >= 3), false);
  const covered = [...otherRanges, ...errorOptions.map((o) => [o.range.start.character + 1, o.range.end.character])]
    .sort((a, b) => a[0] - b[0]);
  assert.equal(covered[0][0], 1);
  assert.equal(covered[covered.length - 1][1], 240);

  // Barra de status mostra o ícone de erro no campo sob o cursor.
  assert.match(state.status.text, /^\$\(error\)/);
  assert.match(state.status.tooltip.value, /Erro de preenchimento/);

  // Desligar a validação remove o realce vermelho e devolve a cor pastel ao campo.
  state.config.validation = false;
  state.handlers.config({ affectsConfiguration: (s) => s === 'cnab240' });
  await sleep(10);
  const errorTypeOff = state.createdTypes[state.createdTypes.length - 1];
  assert.equal((editor.decorations.get(errorTypeOff) || []).length, 0);
  const noErrorHovers = editor.allOptions().map((o) => o.hoverMessage && o.hoverMessage.value).filter(Boolean);
  assert.equal(noErrorHovers.some((h) => h.includes('Erro de preenchimento')), false);

  // Voltar para preenchimento: cores com fundo e sem borda.
  state.config.validation = true;
  state.config.style = 'fill';
  state.handlers.config({ affectsConfiguration: (s) => s === 'cnab240' });
  await sleep(10);
  const fillTypes = state.createdTypes.slice(-14, -1);
  assert.ok(fillTypes.every((t) => t.options.backgroundColor && !t.options.border));

  for (const d of context.subscriptions) if (d && typeof d.dispose === 'function') d.dispose();
  extension.deactivate();
  state.activeEditor = null;
  state.visibleEditors = [];
});

test('extension: FEBRABAN em arquivo .txt é detectado automaticamente; texto comum não é decorado', async () => {
  const febrabanLines = readSample('febraban-exemplo.txt');
  const txtDoc = makeDoc(febrabanLines, 'plaintext', 'file:///febraban.txt');
  const txtEditor = makeEditor(txtDoc, { line: 2, character: 43 });
  state.activeEditor = txtEditor;
  state.visibleEditors = [txtEditor];
  state.config.enabled = true;

  const context = { subscriptions: [] };
  extension.activate(context);
  await sleep(20);

  assert.ok(txtEditor.nonEmptyDecorations() > 0);
  const contents = txtEditor.allOptions().map((o) => o.hoverMessage && o.hoverMessage.value).filter(Boolean);
  assert.ok(contents.some((h) => h.includes('FEBRABAN V11.0')));
  assert.ok(contents.some((h) => h.includes('Nome do Favorecido') && h.includes('**') && h.includes('44–73')));
  assert.match(state.status.text, /Nome do Favorecido/);

  // Texto comum: nenhuma decoração.
  const plainDoc = makeDoc(['linha comum', 'outra linha'], 'plaintext', 'file:///notas.txt');
  const plainEditor = makeEditor(plainDoc);
  state.activeEditor = plainEditor;
  state.visibleEditors = [plainEditor];
  state.handlers.activeEditor(plainEditor);
  await sleep(30);
  assert.equal(plainEditor.nonEmptyDecorations(), 0);
  assert.equal(state.status.visible, false);

  // Linha CNAB com menos de 240 posições: realce de erro e hover explicativo.
  const brokenDoc = makeDoc(['74800000'], 'cnab240', 'file:///curto.rem');
  const brokenEditor = makeEditor(brokenDoc);
  state.activeEditor = brokenEditor;
  state.visibleEditors = [brokenEditor];
  state.handlers.activeEditor(brokenEditor);
  await sleep(30);
  const broken = brokenEditor.allOptions();
  assert.equal(broken.length, 1);
  assert.equal(broken[0].range.start.character, 0);
  assert.equal(broken[0].range.end.character, 8);
  assert.match(broken[0].hoverMessage.value, /8 posições/);
  assert.match(broken[0].hoverMessage.value, /240/);

  for (const d of context.subscriptions) if (d && typeof d.dispose === 'function') d.dispose();
  extension.deactivate();
  state.activeEditor = null;
  state.visibleEditors = [];
  Module._load = originalLoad;
});
