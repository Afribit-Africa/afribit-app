/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { touchTarget } from '../src/tokens';

const DESIGN = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(DESIGN, 'src/components.tsx');
const sf = ts.createSourceFile(SOURCE, readFileSync(SOURCE, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const TOUCHABLE_TAGS = new Set(['Pressable', 'TouchableOpacity', 'TouchableHighlight']);
const LABELLED_BUTTONS = ['Button', 'ListRow', 'AppTile'];
const MIN_TOUCH = 44;
const NUMBERS: Record<string, number> = { touchTarget };

function tagName(opening: ts.JsxOpeningLikeElement): string {
  const text = opening.tagName.getText(sf);
  return text.split('.').pop() ?? text;
}

function openingOf(node: ts.JsxElement | ts.JsxSelfClosingElement): ts.JsxOpeningLikeElement {
  return ts.isJsxElement(node) ? node.openingElement : node;
}

function attribute(opening: ts.JsxOpeningLikeElement, name: string): ts.JsxAttribute | undefined {
  return opening.attributes.properties.find(
    (prop): prop is ts.JsxAttribute => ts.isJsxAttribute(prop) && prop.name.getText(sf) === name,
  );
}

function stringAttribute(opening: ts.JsxOpeningLikeElement, name: string): string | undefined {
  const prop = attribute(opening, name);
  return prop?.initializer && ts.isStringLiteral(prop.initializer) ? prop.initializer.text : undefined;
}

function numberValue(node: ts.Expression | undefined): number | undefined {
  if (!node) return undefined;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isIdentifier(node)) return NUMBERS[node.text];
  return undefined;
}

/** The StyleSheet.create entries, keyed by name, so `styles.button` can be resolved to its object. */
function styleSheet(): Map<string, ts.ObjectLiteralExpression> {
  const map = new Map<string, ts.ObjectLiteralExpression>();
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node)
      && node.name.getText(sf) === 'styles'
      && node.initializer
      && ts.isCallExpression(node.initializer)
    ) {
      const arg = node.initializer.arguments[0];
      if (arg && ts.isObjectLiteralExpression(arg)) {
        for (const prop of arg.properties) {
          if (ts.isPropertyAssignment(prop) && ts.isObjectLiteralExpression(prop.initializer)) {
            map.set(prop.name.getText(sf), prop.initializer);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return map;
}

const STYLES = styleSheet();

function styleObjects(node: ts.Node, out: ts.ObjectLiteralExpression[]): void {
  if (ts.isArrowFunction(node)) return styleObjects(node.body, out);
  if (ts.isParenthesizedExpression(node)) return styleObjects(node.expression, out);
  if (ts.isArrayLiteralExpression(node)) {
    for (const element of node.elements) styleObjects(element, out);
    return;
  }
  if (ts.isObjectLiteralExpression(node)) {
    out.push(node);
    return;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const object = STYLES.get(node.name.text);
    if (object) out.push(object);
    return;
  }
  if (ts.isBinaryExpression(node)) {
    styleObjects(node.left, out);
    styleObjects(node.right, out);
    return;
  }
  if (ts.isConditionalExpression(node)) {
    styleObjects(node.whenTrue, out);
    styleObjects(node.whenFalse, out);
  }
}

/** The largest dimension the element pins with minHeight or minWidth, in dp. */
function touchTargetOf(opening: ts.JsxOpeningLikeElement): number {
  const style = attribute(opening, 'style');
  const objects: ts.ObjectLiteralExpression[] = [];
  if (style?.initializer && ts.isJsxExpression(style.initializer) && style.initializer.expression) {
    styleObjects(style.initializer.expression, objects);
  }
  let largest = 0;
  for (const object of objects) {
    for (const prop of object.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const name = prop.name.getText(sf);
      if (name !== 'minHeight' && name !== 'minWidth') continue;
      const value = numberValue(prop.initializer);
      if (value !== undefined) largest = Math.max(largest, value);
    }
  }
  return largest;
}

function allTouchables(): ts.JsxOpeningLikeElement[] {
  const out: ts.JsxOpeningLikeElement[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = openingOf(node);
      if (TOUCHABLE_TAGS.has(tagName(opening))) out.push(opening);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return out;
}

/** The first touchable rendered inside the named component. */
function touchableOf(component: string): ts.JsxOpeningLikeElement {
  let found: ts.JsxOpeningLikeElement | undefined;
  const within = (node: ts.Node): void => {
    if (found) return;
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = openingOf(node);
      if (TOUCHABLE_TAGS.has(tagName(opening))) {
        found = opening;
        return;
      }
    }
    ts.forEachChild(node, within);
  };
  const visit = (node: ts.Node): void => {
    if (!found && ts.isFunctionDeclaration(node) && node.name?.text === component && node.body) within(node.body);
    if (!found) ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!found) throw new Error(`no touchable found in ${component}`);
  return found;
}

describe('design touchables: role and touch target (PRD §4.3)', () => {
  it('gives every touchable an accessibility role', () => {
    const missing = allTouchables().filter((opening) => !attribute(opening, 'accessibilityRole'));
    expect(missing.map((opening) => opening.getText(sf))).toEqual([]);
  });

  it(`pins every touchable to at least ${MIN_TOUCH}dp with minHeight or minWidth`, () => {
    const small = allTouchables()
      .filter((opening) => touchTargetOf(opening) < MIN_TOUCH)
      .map((opening) => `${opening.getText(sf)} -> ${touchTargetOf(opening)}dp`);
    expect(small).toEqual([]);
  });

  it('marks each labelled button as a button', () => {
    for (const component of LABELLED_BUTTONS) {
      expect(stringAttribute(touchableOf(component), 'accessibilityRole'), component).toBe('button');
    }
  });
});
