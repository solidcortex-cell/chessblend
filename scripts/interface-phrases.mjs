/**
 * Finds the English text people can read in the interface code. Used by
 * tests/translations.test.ts to list what has no translation yet.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const SRC = join(import.meta.dirname, '..', 'src');
const FOLDERS = /^(app|features|components|state)[\\/].*\.tsx?$/;
const LIBRARY = /^lib[\\/](botGame|labels|backup|boardThemes)\.ts$/;
/** Attributes and properties that never hold words. */
const CODE_KEYS = /^(className|d|fill|stroke\w*|id|key|look|size|type|role|viewBox|transform|style|points|href|rel|target|accept|kind|page|tab|tone|value|color|light|dark|w|b|shade|edge|mark|preserveAspectRatio|gradientUnits|clipPath|textAnchor|autoCapitalize|autoComplete|inputMode|download|easing|pages|cx|cy|font|name|resetKey|reason)$/;
const NAME_KEYS = /^(name)$/;

/** Samples, file names and engine text that stay as they are in every language. */
const AS_IS = /^(ChessBlend|Chess\.com|Lichess|DrNykterstein|\{\{0\}\}px|\{\{0\}\} \| ChessBlend|1\. e4 .*|chessblend-.*|\(prefers-.*|linear-gradient.*|[rnbqkpRNBQKP1-8]+\/.*|__\w+__|\.\.?\/.*|[a-z]+[A-Z]\w*|chessblend\..*|SAN|PGN|FEN)$/;

const tidy = (text) => text.replace(/\s+/g, ' ').trim();
const isWords = (text) => /[A-Za-z]{2}/.test(text) && !/^[a-z0-9_.:/#?%-]+$/.test(text) && !/^(\.\/|#|https?:|[a-z]+:)/.test(text) && !/^[\d.\sMLHVCSAZa-z,-]*$/.test(text.replace(/[A-Za-z]{2,}/g, '!'));

const keptAsIs = (element) => element.attributes.properties.some((a) => ts.isJsxAttribute(a) && a.name.getText() === 'translate');

function inKeptPart(node) {
  for (let p = node.parent; p; p = p.parent) if (ts.isJsxElement(p) && keptAsIs(p.openingElement)) return true;
  return false;
}

function isCode(node) {
  if (inKeptPart(node)) return true;
  for (let n = node, p = node.parent; p; n = p, p = p.parent) {
    if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isTypeNode(p) || ts.isLiteralTypeNode(p) || ts.isElementAccessExpression(p) || ts.isCaseClause(p) || ts.isThrowStatement(p)) return !ts.isThrowStatement(p);
    if (ts.isBinaryExpression(p) && /^[=!<>]/.test(p.operatorToken.getText()) && p.operatorToken.getText() !== '=') return true;
    if (ts.isJsxAttribute(p) || ts.isPropertyAssignment(p)) return CODE_KEYS.test(p.name.getText()) && !(ts.isPropertyAssignment(p) && NAME_KEYS.test(p.name.getText()));
    if (ts.isCallExpression(p) && p.expression !== n) {
      const called = p.expression.getText();
      if (/(^|\.)(cx|icon|querySelector\w*|getElementById|closest|includes|test|matchMedia|addEventListener|removeEventListener|getItem|setItem|createElement|split|replace|startsWith|endsWith|join|setAttribute|getAttribute|error|on|DOMException|animate|play|playSound|toLocaleDateString)$/.test(called)) return true;
    }
    if (ts.isJsxElement(p) || ts.isBlock(p)) return false;
  }
  return false;
}

/** Plain phrases, and templates written with {{0}} where a value goes. */
export function interfacePhrases() {
  const found = new Map();
  for (const name of readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((f) => FOLDERS.test(f) || LIBRARY.test(f))) {
    if (/icons|pieceShapes/.test(name)) continue;
    const file = ts.createSourceFile(name, readFileSync(join(SRC, name), 'utf8'), ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const add = (raw) => {
      const text = tidy(raw);
      if (isWords(text) && !AS_IS.test(text) && !found.has(text)) found.set(text, name.replaceAll('\\', '/'));
    };
    const visit = (node) => {
      if (ts.isJsxText(node) && !inKeptPart(node)) add(node.text.replace(/&amp;/g, '&'));
      else if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && !isCode(node)) add(node.text);
      else if (ts.isTemplateExpression(node) && !isCode(node)) add(node.head.text + node.templateSpans.map((span, i) => `{{${i}}}${span.literal.text}`).join(''));
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  return found;
}
