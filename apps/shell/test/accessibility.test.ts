/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SHELL = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(SHELL, '../..');
const SCANNED_DIRS = [join(SHELL, 'src/app'), join(SHELL, 'src/shell'), join(REPO, 'packages/design/src')];

const TOUCHABLE_TAGS = new Set(['Pressable', 'TouchableOpacity', 'TouchableHighlight']);
const ROLE_PROPS = new Set(['accessibilityRole', 'role']);
const LABEL_PROPS = new Set(['accessibilityLabel', 'aria-label']);

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...tsxFiles(full));
    else if (entry.endsWith('.tsx')) out.push(full);
  }
  return out;
}

/** The tag name of a JSX element, without any namespace (e.g. `RN.Pressable` -> `Pressable`). */
function tagName(opening: ts.JsxOpeningLikeElement, sf: ts.SourceFile): string {
  const text = opening.tagName.getText(sf);
  return text.split('.').pop() ?? text;
}

function hasProp(attributes: ts.JsxAttributes, names: Set<string>, sf: ts.SourceFile): boolean {
  return attributes.properties.some((prop) => ts.isJsxAttribute(prop) && names.has(prop.name.getText(sf)));
}

/** True when the element renders text itself, ignoring text owned by a nested touchable. */
function hasVisibleText(element: ts.JsxElement, sf: ts.SourceFile): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (ts.isJsxText(node) && node.text.trim() !== '') {
      found = true;
      return;
    }
    if (ts.isJsxElement(node) && TOUCHABLE_TAGS.has(tagName(node.openingElement, sf))) return;
    ts.forEachChild(node, visit);
  };
  for (const child of element.children) visit(child);
  return found;
}

interface Scan {
  touchables: number;
  findings: string[];
}

function scanFile(path: string, sf: ts.SourceFile): Scan {
  const findings: string[] = [];
  let touchables = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const opening = ts.isJsxElement(node) ? node.openingElement : node;
      const name = tagName(opening, sf);
      if (TOUCHABLE_TAGS.has(name)) {
        touchables += 1;
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        if (!hasProp(opening.attributes, ROLE_PROPS, sf)) {
          findings.push(`${path}:${line} <${name}> has no accessibilityRole`);
        }
        const labelled = hasProp(opening.attributes, LABEL_PROPS, sf)
          || (ts.isJsxElement(node) && hasVisibleText(node, sf));
        if (!labelled) findings.push(`${path}:${line} <${name}> has no accessibilityLabel or visible text`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { touchables, findings };
}

function scan(): Scan {
  const result: Scan = { touchables: 0, findings: [] };
  for (const dir of SCANNED_DIRS) {
    for (const file of tsxFiles(dir)) {
      const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const scanned = scanFile(relative(REPO, file), sf);
      result.touchables += scanned.touchables;
      result.findings.push(...scanned.findings);
    }
  }
  return result;
}

describe('accessibility: every touchable has a role and a label (PRD §4.3)', () => {
  it('gives each Pressable and touchable a role and a label', () => {
    const { findings } = scan();
    expect(findings).toEqual([]);
  });

  it('actually scans the touchables, so an empty result cannot pass by accident', () => {
    expect(scan().touchables).toBeGreaterThan(10);
  });
});
