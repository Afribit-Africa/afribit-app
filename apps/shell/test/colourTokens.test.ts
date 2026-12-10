/// <reference types="node" />
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

/**
 * True only when the whole string is a colour value. A string that merely contains
 * one, such as an issue reference in a sentence or a URL fragment (`/x#top`), is not.
 * A bare `#000` is a colour even though it looks like an issue number.
 */
function isColourLiteral(value: string): boolean {
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value)) return true;
  return /^(?:rgb|rgba|hsl|hsla)\([^)]*\)$/.test(value);
}

interface ColourFinding {
  line: number;
  text: string;
}

/** String literals in `source` whose whole value is a colour. Comments are not parsed. */
function findColourLiterals(fileName: string, source: string): ColourFinding[] {
  const scriptKind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, scriptKind);
  const findings: ColourFinding[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && isColourLiteral(node.text)) {
      findings.push({ line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1, text: node.text });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return findings;
}

// `features/chat/preview` is a design mock, not shipped UI.
const SKIP_DIRS = new Set(['node_modules', 'preview']);

function sourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...sourceFiles(join(dir, entry.name)));
    } else if (/\.tsx?$/.test(entry.name) && !/\.(?:test|spec)\.tsx?$/.test(entry.name)) {
      files.push(join(dir, entry.name));
    }
  }
  return files;
}

function scannedRoots(): string[] {
  const roots = [join(ROOT, 'apps', 'shell', 'src')];
  for (const entry of readdirSync(join(ROOT, 'features'), { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const src = join(ROOT, 'features', entry.name, 'src');
      if (existsSync(src)) roots.push(src);
    }
  }
  return roots;
}

function scan(): string[] {
  return scannedRoots().flatMap((dir) =>
    sourceFiles(dir).flatMap((file) =>
      findColourLiterals(relative(ROOT, file), readFileSync(file, 'utf8')).map(
        (finding) => `${relative(ROOT, file)}:${finding.line} ${finding.text}`,
      ),
    ),
  );
}

describe('shell colours come only from design tokens', () => {
  it('reads the shell and every feature', () => {
    const files = scannedRoots().flatMap(sourceFiles).map((file) => relative(ROOT, file));
    expect(files).toContain(join('apps', 'shell', 'src', 'release-policy.ts'));
    for (const id of ['ai', 'chat', 'diagnostics', 'wallet']) {
      expect(files.some((file) => file.startsWith(join('features', id, 'src'))), id).toBe(true);
    }
  });

  it('skips test files, node_modules and the preview folder', () => {
    const shell = sourceFiles(join(ROOT, 'apps', 'shell')).map((file) => relative(ROOT, file));
    expect(shell).toContain(join('apps', 'shell', 'src', 'release-policy.ts'));
    expect(shell.filter((file) => /\.(?:test|spec)\.tsx?$/.test(file) || file.includes('node_modules'))).toEqual([]);

    const chat = sourceFiles(join(ROOT, 'features', 'chat')).map((file) => relative(ROOT, file));
    expect(chat.filter((file) => file.includes('preview'))).toEqual([]);
    expect(chat.some((file) => file.startsWith(join('features', 'chat', 'src')))).toBe(true);
  });

  it('finds no colour literal, naming any file and line that has one', () => {
    const findings = scan();
    expect(findings, `hard-coded colours:\n${findings.join('\n')}`).toEqual([]);
  });
});

describe('isColourLiteral', () => {
  it.each(['#fff', '#FFF', '#abcd', '#123456', '#12345678', 'rgb(1, 2, 3)', 'rgba(1, 2, 3, 0.5)', 'hsl(120, 50%, 50%)', 'hsla(120, 50%, 50%, 0.5)', '#000', '#120', '#1200'])(
    'accepts the whole-string colour %s',
    (value) => expect(isColourLiteral(value)).toBe(true),
  );

  it.each(['/x#top', 'see #120', '#12345', 'white', 'transparent', 'rgb is a mode', '#'])(
    'rejects %s, which is not a whole-string colour',
    (value) => expect(isColourLiteral(value)).toBe(false),
  );
});

describe('findColourLiterals', () => {
  it('flags a whole-string colour and a colour in a style object', () => {
    const source = ["const ink = '#111312';", "const style = { backgroundColor: 'rgb(1, 2, 3)' };", 'const tint = `#fff`;'].join('\n');
    expect(findColourLiterals('sample.ts', source)).toEqual([
      { line: 1, text: '#111312' },
      { line: 2, text: 'rgb(1, 2, 3)' },
      { line: 3, text: '#fff' },
    ]);
  });

  it('ignores colours in comments, issue references and URL fragments', () => {
    const source = ['// #111312', '/* rgb(1, 2, 3) */', "const ref = 'fixes #120';", "const url = '/x#top';"].join('\n');
    expect(findColourLiterals('sample.ts', source)).toEqual([]);
  });
});
