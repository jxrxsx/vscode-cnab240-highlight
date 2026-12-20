'use strict';

const vscode = require('vscode');
const { analyzeDocument, fieldAt, isCnab240Text } = require('./src/layouts');
const { validateField, DEFAULT_BLACKLIST, DEFAULT_MAX_FUTURE_DAYS } = require('./src/validate');

const CONFIG_SECTION = 'cnab240';
const LANGUAGE_ID = 'cnab240';
const LINE_LENGTH = 240;

// Cores pastel (RGB). A transparência é aplicada conforme o tema e a configuração.
const PALETTE_RGB = [
  '255, 179, 193', // rosa
  '255, 209, 163', // pêssego
  '253, 246, 178', // amarelo
  '205, 239, 166', // lima
  '166, 231, 205', // menta
  '166, 216, 240', // azul claro
  '185, 199, 250', // azul lavanda
  '216, 191, 245', // lilás
  '244, 187, 224', // magenta claro
  '231, 213, 183', // areia
  '153, 226, 217', // água
  '203, 213, 225', // cinza azulado
];

const CACHE = new Map(); // uri -> { version, model }
const STYLE_VALUES = ['fill', 'outline', 'both'];
const ERROR_RGB = '220, 38, 38';

let paletteTypes = [];
let fillerType = null;
let errorType = null;
let statusItem = null;
const timers = { refresh: null, status: null };

function getConfig() {
  return vscode.workspace.getConfiguration(CONFIG_SECTION);
}

function isLightTheme() {
  const kind = vscode.window.activeColorTheme.kind;
  return kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight;
}

function escapeMarkdown(text) {
  return String(text == null ? '' : text).replace(/([\\`*_{}\[\]<>|])/g, '\\$1');
}

function escapeInlineCode(text) {
  return String(text == null ? '' : text).replace(/`/g, "'");
}

function truncate(text, max) {
  const s = String(text == null ? '' : text).trim();
  return s.length > max ? s.slice(0, max) + '…' : s;
}

/** Converte um valor numérico com decimais para texto pt-BR (ex.: 000000001500000 -> 1.500,00). */
function formatNumeric(value, decimals) {
  if (decimals == null) return null;
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return null;
  const padded = digits.padStart(decimals + 1, '0');
  const intPart = (padded.slice(0, padded.length - decimals) || '0').replace(/^0+(?=\d)/, '');
  const decPart = padded.slice(padded.length - decimals);
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return decimals > 0 ? grouped + ',' + decPart : grouped;
}

function normalizeStyle(value) {
  return STYLE_VALUES.includes(value) ? value : 'fill';
}

/** Opções de decoração para uma cor, conforme o estilo (fill, outline ou both). */
function fieldDecoration(style, rgb, fillAlpha, borderAlpha) {
  const border = `1px solid rgba(${rgb}, ${borderAlpha})`;
  if (style === 'outline') return { border, borderRadius: '3px' };
  if (style === 'both') return { backgroundColor: `rgba(${rgb}, ${fillAlpha})`, border, borderRadius: '3px' };
  return { backgroundColor: `rgba(${rgb}, ${fillAlpha})`, borderRadius: '2px' };
}

function disposeDecorationTypes() {
  for (const t of paletteTypes) t.dispose();
  if (fillerType) fillerType.dispose();
  if (errorType) errorType.dispose();
  paletteTypes = [];
  fillerType = null;
  errorType = null;
}

function buildDecorationTypes() {
  disposeDecorationTypes();

  const cfg = getConfig();
  const style = normalizeStyle(cfg.get('style', 'fill'));
  const intensity = Math.min(0.95, Math.max(0.05, Number(cfg.get('intensity', 0.45)) || 0.45));
  const light = isLightTheme();
  const alpha = light ? intensity : Math.min(0.9, intensity * 0.8);
  const fillerAlpha = light ? Math.min(0.45, intensity * 0.42) : Math.min(0.55, intensity * 0.5);
  const borderAlpha = light ? 0.85 : 0.95;
  const fillerBorderAlpha = light ? 0.6 : 0.8;

  paletteTypes = PALETTE_RGB.map((rgb) =>
    vscode.window.createTextEditorDecorationType(fieldDecoration(style, rgb, alpha, borderAlpha))
  );
  fillerType = vscode.window.createTextEditorDecorationType(
    fieldDecoration(style, '148, 163, 184', fillerAlpha, fillerBorderAlpha)
  );
  // Erro de preenchimento: sempre vermelho, em qualquer estilo.
  errorType = vscode.window.createTextEditorDecorationType({
    backgroundColor: `rgba(${ERROR_RGB}, ${light ? 0.3 : 0.42})`,
    border: `1px solid rgba(${ERROR_RGB}, 0.95)`,
    borderRadius: '2px',
  });
}

function getValidationOptions(cfg) {
  return {
    checkFieldTypes: cfg.get('checkFieldTypes', true),
    checkBlacklist: cfg.get('checkBlacklist', true),
    blacklist: cfg.get('blacklist', DEFAULT_BLACKLIST),
    checkDates: cfg.get('checkDates', true),
    checkFutureDates: cfg.get('checkFutureDates', true),
    maxFutureDays: cfg.get('maxFutureDays', DEFAULT_MAX_FUTURE_DAYS),
  };
}

function isTargetDocument(doc) {
  if (!doc) return false;
  const scheme = doc.uri.scheme;
  if (scheme === 'output' || scheme === 'debugconsole' || scheme === 'git' || scheme === 'vscode-terminal') {
    return false;
  }
  if (doc.languageId === LANGUAGE_ID) return true;
  const cfg = getConfig();
  if (!cfg.get('autoDetect', true)) return false;
  if (doc.languageId !== 'plaintext') return false;
  if (doc.lineCount === 0) return false;
  const parts = [];
  for (let i = 0; i < Math.min(doc.lineCount, 12); i++) {
    const t = doc.lineAt(i).text;
    if (t.trim()) parts.push(t);
    if (parts.length >= 8) break;
  }
  return parts.length > 0 && isCnab240Text(parts.join('\n'));
}

function getModel(doc) {
  const key = doc.uri.toString();
  const cached = CACHE.get(key);
  if (cached && cached.version === doc.version) return cached.model;
  let model;
  try {
    model = analyzeDocument(doc.getText());
  } catch (err) {
    model = { family: 'febraban', layoutName: '', records: [] };
  }
  CACHE.set(key, { version: doc.version, model });
  return model;
}

function hoverFor(rec, f, issues) {
  const md = new vscode.MarkdownString();
  const label = f.label || '(campo sem nome no manual)';
  const posCount = f.to - f.from + 1;
  const posText = f.from === f.to ? `Posição **${f.from}**` : `Posições **${f.from}–${f.to}** (${posCount} posições)`;

  md.appendMarkdown(`**${escapeMarkdown(label)}**${f.code ? ` · \`${escapeInlineCode(f.code)}\`` : ''}\n\n`);
  md.appendMarkdown(`${posText}`);
  if (f.type) md.appendMarkdown(` · ${escapeMarkdown(f.type)}`);
  if (f.decimals != null) md.appendMarkdown(` · ${f.decimals} casas decimais`);
  md.appendMarkdown('\n\n');

  const value = String(f.value == null ? '' : f.value);
  const trimmed = truncate(value, 160);
  if (trimmed) {
    md.appendMarkdown(`Valor: \`${escapeInlineCode(trimmed)}\``);
  } else {
    md.appendMarkdown('Valor: _em branco_');
  }

  const numeric = f.decimals != null ? formatNumeric(value, f.decimals) : null;
  if (numeric && value.trim()) md.appendMarkdown(` · interpretado: **${numeric}**`);

  if (issues && issues.length) {
    md.appendMarkdown('\n\n**Erro de preenchimento:**');
    for (const issue of issues) md.appendMarkdown(`\n- ${escapeMarkdown(issue)}`);
  }

  const manualParts = [rec.layoutName || 'CNAB 240'];
  if (rec.section) manualParts.push(`seção ${rec.section}`);
  if (rec.sectionName) manualParts.push(rec.sectionName);
  md.appendMarkdown(`\n\nLayout: ${escapeMarkdown(manualParts.join(' · '))}`);
  if (rec.layoutTitle) md.appendMarkdown(`\n\n_${escapeMarkdown(rec.layoutTitle)}_`);
  if (f.default) md.appendMarkdown(`\n\nDomínio / observação: ${escapeMarkdown(truncate(f.default, 140))}`);

  return md;
}

function clearDecorations(editor) {
  if (!editor) return;
  for (const t of paletteTypes) editor.setDecorations(t, []);
  if (fillerType) editor.setDecorations(fillerType, []);
  if (errorType) editor.setDecorations(errorType, []);
}

function refresh(editor) {
  const active = editor || vscode.window.activeTextEditor;
  if (!active) return;

  const cfg = getConfig();
  const enabled = cfg.get('enabled', true);
  if (!enabled || !isTargetDocument(active.document)) {
    clearDecorations(active);
    updateStatus(active);
    return;
  }

  const doc = active.document;
  const model = getModel(doc);
  const dimFillers = cfg.get('dimFillers', true);
  const validationOn = cfg.get('validation', true);
  const valOpts = validationOn ? getValidationOptions(cfg) : null;
  const now = new Date();
  if (valOpts) valOpts.now = now;
  const buckets = paletteTypes.map(() => []);
  const fillers = [];
  const errors = [];

  for (const vr of active.visibleRanges) {
    const start = Math.max(0, vr.start.line - 1);
    const end = Math.min(model.records.length - 1, vr.end.line + 1);
    for (let ln = start; ln <= end; ln++) {
      const rec = model.records[ln];
      if (!rec || !rec.fields.length) continue;
      const text = doc.lineAt(ln).text;
      const len = text.length;
      if (len === 0) continue;
      rec.fields.forEach((f, idx) => {
        const from = f.from - 1;
        const to = Math.min(f.to, len);
        if (to <= from) return;
        const issues = valOpts ? validateField(f, valOpts) : [];
        const option = {
          range: new vscode.Range(ln, from, ln, to),
          hoverMessage: hoverFor(rec, f, issues),
        };
        if (issues.length) {
          errors.push(option);
        } else if (f.filler && dimFillers) {
          fillers.push(option);
        } else {
          buckets[idx % buckets.length].push(option);
        }
      });
    }
  }

  paletteTypes.forEach((t, i) => active.setDecorations(t, buckets[i]));
  if (fillerType) active.setDecorations(fillerType, fillers);
  if (errorType) active.setDecorations(errorType, errors);
  updateStatus(active);
}

function updateStatus(editor) {
  if (!statusItem) return;
  const ed = editor || vscode.window.activeTextEditor;
  const cfg = getConfig();
  if (!ed || !cfg.get('enabled', true) || !isTargetDocument(ed.document)) {
    statusItem.hide();
    return;
  }
  const pos = ed.selection && ed.selection.active;
  if (!pos) {
    statusItem.hide();
    return;
  }
  const model = getModel(ed.document);
  const rec = model.records[pos.line];
  if (!rec || !rec.fields.length) {
    statusItem.hide();
    return;
  }
  const f = fieldAt(model, pos.line, pos.character);
  if (!f) {
    statusItem.hide();
    return;
  }
  const validationOn = cfg.get('validation', true);
  const valOpts = validationOn ? getValidationOptions(cfg) : null;
  const issues = valOpts ? validateField(f, valOpts) : [];
  const label = f.label || 'Campo';
  const posText = f.from === f.to ? `pos ${f.from}` : `${f.from}–${f.to}`;
  statusItem.text = `${issues.length ? '$(error)' : '$(symbol-field)'} ${truncate(label, 48)} · ${posText}`;
  statusItem.tooltip = hoverFor(rec, f, issues);
  statusItem.show();
}

function scheduleRefresh(editor, delay) {
  if (timers.refresh) clearTimeout(timers.refresh);
  timers.refresh = setTimeout(() => {
    timers.refresh = null;
    refresh(editor || vscode.window.activeTextEditor);
  }, delay);
}

function scheduleStatus(editor) {
  if (timers.status) clearTimeout(timers.status);
  timers.status = setTimeout(() => {
    timers.status = null;
    updateStatus(editor || vscode.window.activeTextEditor);
  }, 40);
}

function refreshAllVisible() {
  for (const ed of vscode.window.visibleTextEditors) refresh(ed);
  updateStatus(vscode.window.activeTextEditor);
}

function activate(context) {
  buildDecorationTypes();
  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusItem.name = 'CNAB 240';
  context.subscriptions.push(statusItem);

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((ed) => {
      if (ed) scheduleRefresh(ed, 0);
    }),
    vscode.window.onDidChangeVisibleTextEditors(() => scheduleRefresh(undefined, 30)),
    vscode.window.onDidChangeTextEditorVisibleRanges((e) => scheduleRefresh(e.textEditor, 30)),
    vscode.window.onDidChangeTextEditorSelection((e) => {
      if (e.textEditor === vscode.window.activeTextEditor) scheduleStatus(e.textEditor);
    }),
    vscode.workspace.onDidChangeTextDocument((e) => {
      const ed = vscode.window.activeTextEditor;
      if (ed && e.document === ed.document) {
        CACHE.delete(e.document.uri.toString());
        scheduleRefresh(ed, 120);
      }
    }),
    vscode.workspace.onDidCloseTextDocument((d) => CACHE.delete(d.uri.toString())),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (!e.affectsConfiguration(CONFIG_SECTION)) return;
      buildDecorationTypes();
      refreshAllVisible();
      scheduleRefresh(undefined, 0);
    }),
    vscode.window.onDidChangeActiveColorTheme(() => {
      buildDecorationTypes();
      refreshAllVisible();
    }),
    vscode.commands.registerCommand('cnab240.toggle', async () => {
      const cfg = getConfig();
      const next = !cfg.get('enabled', true);
      await cfg.update('enabled', next, vscode.ConfigurationTarget.Global);
    }),
    {
      dispose() {
        if (timers.refresh) clearTimeout(timers.refresh);
        if (timers.status) clearTimeout(timers.status);
        disposeDecorationTypes();
        CACHE.clear();
      },
    }
  );

  refresh(vscode.window.activeTextEditor);
}

function deactivate() {
  disposeDecorationTypes();
  CACHE.clear();
}

module.exports = { activate, deactivate };
