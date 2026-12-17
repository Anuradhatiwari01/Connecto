import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf8');

const design = read('../../../../docs/DESIGN.md');
const tokensCss = read('./tokens.css');
const globalsCss = read('./globals.css');

/** Whitespace, case and trailing zeros do not matter: 0.30 and 0.3 are the same number. */
const normalize = (value: string) =>
  value
    .replace(/\s+/g, '')
    .replace(/;$/, '')
    .toLowerCase()
    .replace(/(\d+\.\d*?)0+(?=\D|$)/g, '$1')
    .replace(/(\d+)\.(?=\D|$)/g, '$1');

/** Every `--token: value;` in tokens.css, normalized. */
function declared(css: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const [, name, value] of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    found.set(name ?? '', normalize(value ?? ''));
  }
  return found;
}

/** The tokens DESIGN.md defines: its colour and radius tables, and the gradient and shadow code. */
function documented(): Map<string, string> {
  const section = design.slice(design.indexOf('## 3. Design tokens'), design.indexOf('### 3.6'));
  const found = new Map<string, string>();
  for (const [, name, value] of section.matchAll(
    /^\|\s*`(--[\w-]+)`\s*\|\s*`?([^|`]+?)`?\s*\|/gm,
  )) {
    found.set(name ?? '', normalize(value ?? ''));
  }
  for (const [name, value] of declared(section)) {
    found.set(name, value);
  }
  return found;
}

describe('design tokens', () => {
  const tokens = declared(tokensCss);
  const spec = documented();

  it('reads a meaningful number of tokens from DESIGN.md', () => {
    // Guards the parser: if the document is reformatted this fails instead of checking nothing.
    expect(spec.size).toBeGreaterThan(30);
    expect(spec.get('--purple-600')).toBe('#7b35c9');
    expect(spec.get('--shadow-pill')).toBe(normalize('0 8px 20px rgba(90, 40, 150, 0.18)'));
  });

  it('matches DESIGN.md for every token it defines', () => {
    for (const [name, value] of spec) {
      expect(tokens.get(name), `${name} is missing or differs from DESIGN.md`).toBe(value);
    }
  });

  it('maps the color tokens into Tailwind', () => {
    for (const name of ['purple-100', 'purple-600', 'purple-900', 'ink', 'ink-muted', 'danger']) {
      expect(globalsCss).toContain(`--color-${name}: var(--${name})`);
    }
  });

  it('uses the breakpoints from DESIGN.md section 11', () => {
    expect(globalsCss).toMatch(/--breakpoint-md:\s*768px/);
    expect(globalsCss).toMatch(/--breakpoint-lg:\s*1100px/);
    expect(globalsCss).toMatch(/--breakpoint-xl:\s*1440px/);
  });
});

describe('glass', () => {
  it('has a solid fallback for every glass utility', () => {
    const utilities = [...globalsCss.matchAll(/@utility (glass[\w-]*)/g)].map((m) => m[1]);
    expect(utilities.sort()).toEqual(['glass', 'glass-shell', 'glass-strong']);
    expect(globalsCss.match(/@supports not \(backdrop-filter: blur\(1px\)\)/g)).toHaveLength(
      utilities.length,
    );
  });

  it('is kept off the sidebar, which is solid purple', () => {
    for (const file of ['../components/shell/Sidebar.tsx', '../components/shell/NavItem.tsx']) {
      const withoutComments = read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(withoutComments, file).not.toMatch(/glass|backdrop/);
    }
  });

  it('respects reduced motion', () => {
    expect(globalsCss).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});

describe('contrast', () => {
  const luminance = (hex: string) => {
    const n = Number.parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };
  const color = (name: string) => {
    const value = declared(tokensCss).get(name);
    if (!value?.startsWith('#')) throw new Error(`${name} is not a hex color`);
    return value;
  };

  it('keeps white text on purple at AA (4.5:1), including both ends of the active nav item', () => {
    const stops = [
      ...(declared(tokensCss).get('--grad-nav-active') ?? '').matchAll(/#[0-9a-f]{6}/g),
    ];
    expect(stops).toHaveLength(2);
    for (const [stop] of stops) {
      expect(ratio('#ffffff', stop), `white on ${stop}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const name of ['--purple-600', '--purple-700', '--purple-800']) {
      expect(ratio('#ffffff', color(name)), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps body text readable on the light surfaces', () => {
    expect(ratio(color('--ink'), color('--purple-100'))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(color('--ink-muted'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
    // Page titles are 22px semibold, which WCAG counts as large text (3:1).
    expect(ratio(color('--purple-700'), color('--bg-lavender'))).toBeGreaterThanOrEqual(3);
  });
});
