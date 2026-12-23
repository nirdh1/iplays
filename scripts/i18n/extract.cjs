/**
 * Moves Hebrew UI text out of source files into src/i18n/locales/he.json.
 *
 *   node scripts/i18n/extract.cjs <file-or-dir> [...]
 *
 * Each Hebrew string literal, template literal and JSX text becomes a call to
 * `tx('<area>.<file>.<n>')` (interpolations become {{vN}} params). The Hebrew
 * text goes to he.json unchanged, so the screen looks the same.
 *
 * Left alone on purpose (data, not UI): import paths, object keys, type
 * literals, strings compared with ===/!==/case, arguments of includes /
 * startsWith / endsWith / indexOf / match / replace / split / test / eq, and
 * anything in a file that has `i18n-ignore-file` in it.
 * Re-running is safe: files already converted have no Hebrew left to move.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const ROOT = path.resolve(__dirname, '../..');
const HE_JSON = path.join(ROOT, 'src/i18n/locales/he.json');
const HEB = /[\u0590-\u05FF]/;
const DATA_CALLS = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'lastIndexOf', 'match', 'matchAll', 'replace', 'replaceAll', 'split', 'test', 'search', 'eq', 'neq', 'ilike', 'like', 'has', 'get', 'set', 'delete', 'getItem', 'setItem', 'log', 'warn', 'error', 'debug', 'info']);

function keyBase(file) {
  const rel = path.relative(path.join(ROOT, 'src'), file).replace(/\.(tsx?|jsx?)$/, '');
  return rel.split(path.sep).map((p) => p.replace(/[^A-Za-z0-9]/g, '_')).join('.');
}

function setDeep(obj, dotted, value) {
  const parts = dotted.split('.');
  let o = obj;
  for (const p of parts.slice(0, -1)) o = o[p] = o[p] && typeof o[p] === 'object' ? o[p] : {};
  o[parts.at(-1)] = value;
}

const ENTITIES = { nbsp: '\u00a0', quot: '"', amp: '&', lt: '<', gt: '>', apos: "'", rlm: '\u200f', lrm: '\u200e' };
function decodeEntities(t) {
  return t.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function jsxNormalize(text) {
  // React's JSX whitespace rule: drop lines that are only whitespace, trim each line, join with a space
  const lines = text.split(/\r?\n/);
  if (lines.length === 1) return text;
  return lines
    .map((l, i) => (i === 0 ? l.replace(/\s+$/, '') : i === lines.length - 1 ? l.replace(/^\s+/, '') : l.trim()))
    .filter((l) => l.length)
    .join(' ');
}

function isDataContext(node) {
  const p = node.parent;
  if (!p) return false;
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p)) return true;
  if (ts.isLiteralTypeNode(p)) return true;
  if ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p) || ts.isEnumMember(p)) && p.name === node) return true;
  if (ts.isElementAccessExpression(p) && p.argumentExpression === node) return true;
  if (ts.isCaseClause(p)) return true;
  if (ts.isBinaryExpression(p) && [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken].includes(p.operatorToken.kind)) return true;
  if (ts.isCallExpression(p) && p.arguments.includes(node)) {
    const callee = p.expression;
    const name = ts.isPropertyAccessExpression(callee) ? callee.name.text : ts.isIdentifier(callee) ? callee.text : '';
    if (DATA_CALLS.has(name) || name === 'tx' || name === 'RegExp') return true;
  }
  if (ts.isNewExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === 'RegExp') return true;
  if (ts.isJsxAttribute(p) && ['className', 'key', 'id', 'name', 'type', 'href', 'lang', 'dir'].includes(p.name.getText())) return true;
  // array of strings compared later via .includes(x) is common for keyword lists: [..].includes / new Set([...])
  if (ts.isArrayLiteralExpression(p)) {
    const gp = p.parent;
    if (gp && ts.isPropertyAccessExpression(gp) && DATA_CALLS.has(gp.name.text)) return true;
    if (gp && ts.isNewExpression(gp) && ts.isIdentifier(gp.expression) && gp.expression.text === 'Set') return true;
  }
  return false;
}

function processFile(file, he) {
  const src = fs.readFileSync(file, 'utf8');
  if (!HEB.test(src) || src.includes('i18n-ignore-file')) return 0;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const base = keyBase(file);
  const existing = new Map(); // text -> key (dedupe within file)
  let n = 0;
  // continue numbering after keys a previous run created
  const prev = base.split('.').reduce((o, p) => (o && o[p]) || undefined, he);
  if (prev && typeof prev === 'object') for (const [k, v] of Object.entries(prev)) {
    if (/^\d+$/.test(k)) { n = Math.max(n, +k + 1); if (typeof v === 'string') existing.set(v, `${base}.${k}`); }
  }
  const keyFor = (text) => {
    if (existing.has(text)) return existing.get(text);
    const k = `${base}.${n++}`;
    existing.set(text, k);
    setDeep(he, k, text);
    return k;
  };
  const edits = [];
  const q = (k) => `'${k}'`;

  function visit(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (HEB.test(node.text) && !isDataContext(node)) {
        const call = `tx(${q(keyFor(node.text))})`;
        const inJsxAttr = ts.isJsxAttribute(node.parent);
        edits.push([node.getStart(sf), node.getEnd(), inJsxAttr ? `{${call}}` : call]);
      }
      return;
    }
    if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
      if (parts.some((p) => HEB.test(p)) && !isDataContext(node)) {
        let text = node.head.text;
        const params = [];
        node.templateSpans.forEach((span, i) => {
          text += `{{v${i}}}` + span.literal.text;
          params.push(`v${i}: ${src.slice(span.expression.getStart(sf), span.expression.getEnd())}`);
        });
        edits.push([node.getStart(sf), node.getEnd(), `tx(${q(keyFor(text))}, { ${params.join(', ')} })`]);
        return; // expressions inside stay as they are
      }
    }
    if (ts.isJsxText(node) && HEB.test(node.text)) {
      const raw = node.text;
      const lead = raw.match(/^\s*/)[0];
      const trail = raw.match(/\s*$/)[0];
      const core = decodeEntities(jsxNormalize(raw.slice(lead.length, raw.length - trail.length)));
      // keep same-line spaces as JSX text so spacing between neighbours stays identical
      const keepLead = lead.includes('\n') ? lead : lead.length ? `{' '}` : '';
      const keepTrail = trail.includes('\n') ? trail : trail.length ? `{' '}` : '';
      edits.push([node.pos, node.end, `${keepLead}{tx(${q(keyFor(core))})}${keepTrail}`]);
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (!edits.length) return 0;
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  // import tx
  if (!/import \{[^}]*\btx\b[^}]*\} from '[^']*i18n'/.test(out)) {
    let rel = path.relative(path.dirname(file), path.join(ROOT, 'src/i18n')).split(path.sep).join('/');
    if (!rel.startsWith('.')) rel = './' + rel;
    const imp = `import { tx } from '${rel}';`;
    const osf = ts.createSourceFile(file, out, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const imports = osf.statements.filter((s) => ts.isImportDeclaration(s));
    const at = imports.length ? imports.at(-1).getEnd() : 0;
    out = imports.length ? out.slice(0, at) + '\n' + imp + out.slice(at) : imp + '\n' + out;
  }
  fs.writeFileSync(file, out);
  return edits.length;
}

function walk(p, acc) {
  const st = fs.statSync(p);
  if (st.isDirectory()) for (const c of fs.readdirSync(p)) walk(path.join(p, c), acc);
  else if (/\.(tsx?|jsx?)$/.test(p) && !/\.test\.ts$/.test(p) && !p.includes(`${path.sep}i18n${path.sep}`)) acc.push(p);
  return acc;
}

const he = JSON.parse(fs.readFileSync(HE_JSON, 'utf8'));
let total = 0;
for (const arg of process.argv.slice(2)) for (const f of walk(path.resolve(arg), [])) {
  const c = processFile(f, he);
  if (c) console.log(String(c).padStart(5), path.relative(ROOT, f));
  total += c;
}
fs.writeFileSync(HE_JSON, JSON.stringify(he, null, 2) + '\n');
console.log('total', total);
