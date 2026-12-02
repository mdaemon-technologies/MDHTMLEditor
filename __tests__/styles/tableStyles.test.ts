/**
 * Table style Tests
 * Compiles editor.scss and checks the rules the table features depend on:
 * without them a cell selection and the column resize handle are invisible,
 * and the table menus, toolbar and dialogs have no layout.
 */

import { compileString } from 'sass';
import * as fs from 'fs';
import * as path from 'path';
import { HTMLEditor } from '../../src/core/HTMLEditor';

const scssPath = path.resolve(__dirname, '../../src/styles/editor.scss');
const css = compileString(fs.readFileSync(scssPath, 'utf-8'), { loadPaths: [path.dirname(scssPath)] }).css;

/** The declarations of the first rule whose selector list matches `selector`. */
function rule(selector: RegExp): string {
  const match = new RegExp(`(?:^|\\})\\s*[^{}]*${selector.source}[^{}]*\\{([^}]*)\\}`, 'm').exec(css);
  return match ? match[1] : '';
}

describe('Table styles', () => {
  describe('in the editor', () => {
    it('highlights the cells of a cell selection', () => {
      const declarations = rule(/\.md-editor-body table \.selectedCell::after/);
      expect(declarations).toMatch(/content:\s*""/);
      expect(declarations).toMatch(/position:\s*absolute/);
      expect(declarations).toMatch(/background:\s*var\(--md-table-selection-color/);
      expect(declarations).toMatch(/pointer-events:\s*none/);
    });

    it('positions cells so the highlight and handle sit on them', () => {
      expect(rule(/\.md-editor-body table td,\s*\.md-editor-body table th/)).toMatch(/position:\s*relative/);
    });

    it('shows the column resize handle and its cursor', () => {
      const handle = rule(/\.md-editor-body table \.column-resize-handle/);
      expect(handle).toMatch(/position:\s*absolute/);
      expect(handle).toMatch(/width:\s*4px/);
      expect(handle).toMatch(/pointer-events:\s*none/);
      expect(rule(/\.md-editor-body\.resize-cursor/)).toMatch(/cursor:\s*col-resize/);
    });

    it('styles the caption', () => {
      expect(rule(/\.md-editor-body table caption/)).toMatch(/caption-side:\s*top/);
    });
  });

  describe('menus', () => {
    it('lets the submenus out of the table menu', () => {
      expect(css).toMatch(/\.md-table-menu\s*\{[^}]*overflow:\s*visible/);
      expect(rule(/\.md-table-submenu/)).toMatch(/position:\s*absolute/);
      expect(rule(/\.md-table-submenu/)).toMatch(/left:\s*100%/);
    });

    it('dims disabled items and lays out the size grid', () => {
      expect(rule(/\.md-toolbar-dropdown-item:disabled/)).toMatch(/opacity/);
      expect(rule(/\.md-table-grid-cells/)).toMatch(/grid-template-columns:\s*repeat\(10/);
      expect(rule(/\.md-table-grid-cell-active/)).toMatch(/background/);
    });

    it('marks a checked item', () => {
      expect(css).toMatch(/\.md-toolbar-dropdown-item\[aria-checked=["']?true["']?\]::before/);
    });
  });

  describe('table toolbar and dialogs', () => {
    it('floats the table toolbar', () => {
      expect(css).toMatch(/\.md-table-toolbar\s*\{[^}]*position:\s*fixed/);
      // Above the fullscreen editor (z-index 9999).
      expect(css).toMatch(/\.md-table-toolbar\s*\{[^}]*z-index:\s*10000/);
    });

    it("puts the table toolbar's menus above it, and flips a submenu that would run off screen", () => {
      expect(css).toMatch(/\.md-table-toolbar-menu\s*\{[^}]*z-index:\s*10001/);
      expect(css).toMatch(/\.md-table-submenu-left\s*\{[^}]*right:\s*100%/);
    });

    it('lays out the dialog tabs and fields, and shows an invalid field', () => {
      expect(css).toMatch(/\.md-table-dialog-tab\[aria-selected=["']?true["']?\]/);
      expect(css).toMatch(/\.md-table-dialog-panel\[hidden\]\s*\{[^}]*display:\s*none/);
      expect(css).toMatch(/\.md-table-dialog-input\[aria-invalid=["']?true["']?\]/);
    });

    it.each(['oxide-dark', 'confab', 'confab-dark'])('themes the table UI for the %s skin', (skin) => {
      expect(css).toMatch(new RegExp(`\\.md-editor-${skin} \\.md-table-toolbar`));
      expect(css).toMatch(new RegExp(`\\.md-editor-${skin} \\.md-table-submenu`));
      expect(css).toMatch(new RegExp(`\\.md-editor-${skin} \\.md-table-dialog-input`));
    });
  });
  describe('tables written for email', () => {
    // A table that states its own layout (cellpadding, cellspacing,
    // border="0"), and a table nested in a cell or in the signature, is drawn
    // in the editor as a mail client draws it, so that a signature or template
    // looks the same in the editor as in the sent message. The editor's own
    // look (full width, roomy cells, gridlines) is for the other tables.
    let container: HTMLElement;
    let editor: HTMLEditor;

    /** One rule of the compiled CSS: its selectors and declarations, in source order. */
    interface Rule {
      selectors: string[];
      declarations: Map<string, string>;
      order: number;
    }

    // Comments and @-statements removed, so each match is a rule.
    const plain = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[^{};]*;/g, '');
    const RULES: Rule[] = [...plain.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((match, order) => ({
      // Split on top-level commas only: `:is(a, b)` holds commas of its own.
      selectors: args(match[1]).map((sel) => sel.trim()),
      declarations: new Map(
        match[2]
          .split(';')
          .map((decl) => decl.split(/:(.*)/s).map((part) => part.trim()))
          .filter(([property, value]) => property && value)
          .map(([property, value]) => [property, value] as [string, string])
      ),
      order,
    }));

    /** The arguments of a functional pseudo-class, split on top-level commas. */
    function args(text: string): string[] {
      const out: string[] = [];
      let depth = 0;
      let current = '';
      for (const ch of text) {
        if (ch === '(') depth += 1;
        if (ch === ')') depth -= 1;
        if (ch === ',' && depth === 0) {
          out.push(current);
          current = '';
        } else current += ch;
      }
      return [...out, current];
    }

    /** Positive when specificity `a` outranks `b`, negative when `b` does, 0 on a tie. */
    const compare = (a: number[], b: number[]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

    /** A selector's specificity: `:where()` counts nothing, `:is()` / `:not()` their most specific argument. */
    function specificity(selector: string): number[] {
      const total = [0, 0, 0];
      const add = (s: number[]) => s.forEach((n, i) => (total[i] += n));
      let i = 0;
      while (i < selector.length) {
        const rest = selector.slice(i);
        const functional = /^:(where|is|not)\(/.exec(rest);
        if (functional) {
          let depth = 0;
          let j = i + functional[0].length - 1;
          for (; j < selector.length; j += 1) {
            if (selector[j] === '(') depth += 1;
            if (selector[j] === ')' && --depth === 0) break;
          }
          if (functional[1] !== 'where') {
            const inner = args(selector.slice(i + functional[0].length, j)).map((a) => specificity(a.trim()));
            add(inner.reduce((max, s) => (compare(s, max) > 0 ? s : max), [0, 0, 0]));
          }
          i = j + 1;
        } else if (rest.startsWith('[')) {
          total[1] += 1;
          i += rest.indexOf(']') + 1;
        } else if (/^::[\w-]+/.test(rest)) {
          total[2] += 1;
          i += /^::[\w-]+/.exec(rest)![0].length;
        } else if (/^[.:][\w-]+/.test(rest)) {
          total[1] += 1;
          i += /^[.:][\w-]+/.exec(rest)![0].length;
        } else if (/^#[\w-]+/.test(rest)) {
          total[0] += 1;
          i += /^#[\w-]+/.exec(rest)![0].length;
        } else if (/^[a-z][\w-]*/i.test(rest)) {
          total[2] += 1;
          i += /^[a-z][\w-]*/i.exec(rest)![0].length;
        } else i += 1;
      }
      return total;
    }

    /**
     * The value of `property` the compiled CSS gives `el` (or its `::before`):
     * the matching rule with the highest specificity, the later one on a tie,
     * or '' when no rule sets it. Inline styles are not counted.
     */
    function resolve(el: Element, property: string, pseudo = ''): string {
      let best: { spec: number[]; order: number; value: string } | null = null;
      for (const rule of RULES) {
        const value = rule.declarations.get(property);
        if (value === undefined) continue;
        for (const selector of rule.selectors) {
          // Only a selector naming a table or cell, or a universal one, can
          // reach the tables and cells resolved here; skipping the rest keeps
          // this fast.
          if (!/\b(table|td|th|col|img)\b|md-image|\*/.test(selector)) continue;
          const pseudoMatch = /::[\w-]+$/.exec(selector);
          if ((pseudoMatch?.[0] ?? '') !== pseudo) continue;
          const base = pseudo ? selector.slice(0, -pseudo.length) : selector;
          if (!el.matches(base)) continue;
          const spec = specificity(selector);
          if (!best || compare(spec, best.spec) > 0 || (compare(spec, best.spec) === 0 && rule.order > best.order)) {
            best = { spec, order: rule.order, value };
          }
        }
      }
      return best?.value ?? '';
    }

    /** The editor's innermost cell holding `text` (a cell around a nested table holds its text too). */
    const cell = (text: string) =>
      (Array.from(container.querySelectorAll('td, th')) as HTMLElement[]).filter((td) => td.textContent === text).pop()!;
    /** The editor's table holding the cell `text`. */
    const table = (text: string) => cell(text).closest('table')!;

    beforeAll(() => {
      container = document.createElement('div');
      document.body.appendChild(container);
      editor = new HTMLEditor(container, {});
      editor.setContent(
        '<table border="0" cellpadding="0" cellspacing="0"><tbody>' +
          '<tr><td>email</td><td style="border: none">noneBorder</td><td style="border: 0">zeroBorder</td><td style="border-right: 1px solid red">ownBorder</td></tr>' +
          '<tr style="text-align: center"><td>centered</td><th>head</th>' +
          '<td><table><tbody><tr><td>nested</td></tr></tbody></table></td><td>x</td></tr></tbody></table>' +
          '<p>x</p><table border="1"><tbody><tr><td>inserted</td><th>insertedHead</th></tr></tbody></table>' +
          '<p>y</p><table><tbody><tr><td>borderless</td></tr></tbody></table>' +
          '<p>z</p><table cellspacing="2"><tbody><tr><td>spacingOnly</td></tr></tbody></table>' +
          '<p>w</p><table border="00"><tbody><tr><td>zeros</td></tr></tbody></table>' +
          '<p>v</p><table border="0"><tbody><tr><td>borderZeroOnly</td></tr></tbody></table>' +
          '<p>u</p><table cellpadding="0" style="border: 1px solid #000000"><tbody><tr><td>ownTableBorder</td></tr></tbody></table>' +
          '<p>t</p><table cellspacing="4"><tbody><tr><td>spaced</td></tr></tbody></table>' +
          '<p>s</p><table cellpadding="0"><tbody><tr><td width="84"><img src="https://example.com/p.png" width="130" height="105" alt="photoEmail"></td><td>emailImg</td></tr></tbody></table>' +
          '<p>r</p><table border="1"><tbody><tr><td><img src="https://example.com/q.png" width="130" height="105" alt="photoInserted"></td><td>insertedImg</td></tr></tbody></table>' +
          '<p>q</p><table border="0" cellpadding="0"><tbody><tr><td><table border="1"><tbody><tr><td>insertedNested</td><td></td></tr></tbody></table></td></tr></tbody></table>' +
          '<div id="signature"><table><tbody><tr><td>signature</td>' +
          '<td width="84"><img src="https://example.com/s.png" width="130" height="105" alt="photoSignature"></td></tr></tbody></table>' +
          '<table border="1"><tbody><tr><td>insertedSignature</td><td></td></tr></tbody></table>' +
          '<p><img src="https://example.com/b.png" width="1200" height="100" alt="signatureBanner"></p></div>'
      );
    });

    afterAll(() => {
      editor.destroy();
      container.remove();
    });

    it('gives the editor look only to a table that states no layout of its own', () => {
      // border="0" alone doesn't count: a table set to Border 0 in Table
      // properties keeps the editor look, rather than reflowing.
      for (const text of ['inserted', 'borderless', 'borderZeroOnly', 'zeros']) {
        expect([text, resolve(table(text), 'width')]).toEqual([text, '100%']);
        expect([text, resolve(table(text), 'margin')]).toEqual([text, '1em 0']);
      }
      for (const text of ['email', 'spacingOnly']) {
        expect([text, resolve(table(text), 'width')]).toEqual([text, '']);
        expect([text, resolve(table(text), 'margin')]).toEqual([text, '']);
      }
    });

    it("gives cells the editor's padding only in such a table", () => {
      for (const text of ['inserted', 'borderless', 'borderZeroOnly', 'zeros']) {
        expect([text, resolve(cell(text), 'padding')]).toEqual([text, '8px']);
      }
      for (const text of ['email', 'spacingOnly']) {
        expect([text, resolve(cell(text), 'padding')]).toEqual([text, '']);
      }
    });

    it('draws a table nested in a cell, or in the signature, as in mail', () => {
      for (const text of ['nested', 'signature']) {
        expect([text, resolve(table(text), 'width')]).toEqual([text, 'revert']);
        expect([text, resolve(table(text), 'margin')]).toEqual([text, 'revert']);
        expect([text, resolve(table(text), 'border-collapse')]).toEqual([text, 'revert']);
        expect([text, resolve(cell(text), 'padding')]).toEqual([text, 'revert']);
      }
    });

    it("leaves an email table's cells their own alignment and header style", () => {
      expect(resolve(cell('centered'), 'text-align')).toBe('');
      expect(resolve(cell('head'), 'background')).toBe('');
      expect(resolve(cell('inserted'), 'text-align')).toBe('left');
      expect(resolve(cell('insertedHead'), 'background')).not.toBe('');
    });

    it('draws solid gridlines only for a table with a border', () => {
      expect(resolve(cell('inserted'), 'border-style')).toBe('solid');
      for (const text of ['email', 'borderless', 'zeros', 'borderZeroOnly']) {
        expect([text, resolve(cell(text), 'border-style')]).toEqual([text, '']);
      }
    });

    it('reads border="00" as no border', () => {
      expect(table('zeros').getAttribute('border')).toBe('0');
    });

    describe('widths in a table drawn as in mail', () => {
      /** The table's own columns. */
      const cols = (t: Element) =>
        Array.from(t.children).filter((child) => child.tagName === 'COLGROUP').flatMap((group) => Array.from(group.children));

      it("drops the editor's minimum column and table widths, so a 1px column stays 1px", () => {
        for (const text of ['email', 'nested', 'signature', 'emailImg']) {
          const t = table(text);
          expect([text, resolve(t, 'min-width')]).toEqual([text, '0 !important']);
          expect(cols(t).length).toBeGreaterThan(0);
          for (const col of cols(t)) expect([text, resolve(col, 'min-width')]).toEqual([text, '0 !important']);
        }
      });

      it("keeps them in a table with a border (an attribute, as the editor inserts, or its own style), also in a cell or the signature", () => {
        for (const text of ['inserted', 'insertedNested', 'insertedSignature', 'ownTableBorder']) {
          expect([text, resolve(table(text), 'min-width')]).toEqual([text, '']);
          for (const col of cols(table(text))) expect([text, resolve(col, 'min-width')]).toEqual([text, '']);
        }
      });

      it("isn't misled by a table cell of the page around the editor", () => {
        // A host page that lays the editor out in a table cell: the editor's
        // own top-level tables are still not nested tables.
        const host = document.createElement('table');
        host.innerHTML = '<tbody><tr><td></td></tr></tbody>';
        document.body.appendChild(host);
        const inner = document.createElement('div');
        host.querySelector('td')!.appendChild(inner);
        const hosted = new HTMLEditor(inner, {});
        try {
          hosted.setContent('<table border="0"><tbody><tr><td>hostedTop</td><td></td></tr></tbody></table>');
          const t = inner.querySelector('.md-editor-body table')!;
          expect(resolve(t, 'min-width')).toBe('');
          for (const col of cols(t)) expect(resolve(col, 'min-width')).toBe('');
        } finally {
          hosted.destroy();
          host.remove();
        }
      });

      it('lets an image in the signature be wider than its cell, as mail clients do', () => {
        const img = (alt: string) => container.querySelector(`img[alt="${alt}"]`)!;
        expect(resolve(img('photoSignature'), 'max-width')).toBe('none');
        const wrapper = img('photoSignature').closest('.md-image-resizable');
        expect(wrapper).not.toBeNull();
        expect(resolve(wrapper!, 'max-width')).toBe('none');
      });

      it('still fits an image elsewhere to its cell, so a wide image in a quoted newsletter does not overflow', () => {
        const img = (alt: string) => container.querySelector(`img[alt="${alt}"]`)!;
        expect(resolve(img('photoEmail'), 'max-width')).toBe('100%');
        expect(resolve(img('photoInserted'), 'max-width')).toBe('100%');
        // Not in a cell: nothing widens for it, so it still fits the editor.
        expect(resolve(img('signatureBanner'), 'max-width')).toBe('100%');
      });
    });

    describe('the dashed outline of a table without a border', () => {
      it('outlines the table, and each cell on its right and bottom only, so seams are single lines', () => {
        expect(resolve(table('email'), 'outline-style')).toBe('dashed');
        expect(resolve(table('borderless'), 'outline-style')).toBe('dashed');
        for (const text of ['email', 'borderless', 'nested']) {
          expect([text, resolve(cell(text), 'border-right-style', '::before')]).toEqual([text, 'dashed']);
          expect([text, resolve(cell(text), 'border-bottom-style', '::before')]).toEqual([text, 'dashed']);
          expect([text, resolve(cell(text), 'border-top-style', '::before')]).toEqual([text, '']);
          expect([text, resolve(cell(text), 'outline-style')]).toEqual([text, '']);
        }
      });

      it('takes no room', () => {
        expect(resolve(cell('email'), 'position', '::before')).toBe('absolute');
        expect(resolve(cell('email'), 'pointer-events', '::before')).toBe('none');
        expect(resolve(cell('email'), 'position')).toBe('relative');
      });

      it("is not drawn over a table's own visible border", () => {
        expect(resolve(table('ownTableBorder'), 'outline-style')).toBe('');
      });

      it('draws all four edges of each cell when the cells are spaced apart', () => {
        expect(resolve(cell('spaced'), 'border-top-style', '::before')).toBe('dashed');
        expect(resolve(cell('spaced'), 'border-left-style', '::before')).toBe('dashed');
        expect(resolve(cell('email'), 'border-top-style', '::before')).toBe('');
      });

      it('is drawn for a cell whose border is none or 0, but not over a border of its own', () => {
        expect(resolve(cell('noneBorder'), 'border-right-style', '::before')).toBe('dashed');
        expect(resolve(cell('zeroBorder'), 'border-right-style', '::before')).toBe('dashed');
        expect(resolve(cell('ownBorder'), 'border-right-style', '::before')).toBe('');
      });

      it('is not drawn for a table with a border', () => {
        expect(resolve(table('inserted'), 'outline-style')).toBe('');
        expect(resolve(cell('inserted'), 'border-right-style', '::before')).toBe('');
      });

      it('is not drawn in a read-only editor', () => {
        const wrapper = container.querySelector('.md-editor')!;
        wrapper.classList.add('md-editor-readonly');
        try {
          expect(resolve(table('email'), 'outline-style')).toBe('');
          expect(resolve(cell('email'), 'border-right-style', '::before')).toBe('');
        } finally {
          wrapper.classList.remove('md-editor-readonly');
        }
      });

      /** The outline's color: the skin's, or the editor's border color. */
      const AID_COLOR = 'var(--md-table-aid-color, #ccc)';

      it("has the editor's border color without a skin", () => {
        expect(resolve(table('email'), 'outline-color')).toBe(AID_COLOR);
        expect(resolve(cell('email'), 'border-color', '::before')).toBe(AID_COLOR);
      });

      it.each([
        ['oxide-dark', '#364049'],
        ['confab', 'var(--color-confab-gray-200, #e5e7eb)'],
        ['confab-dark', 'var(--color-dark-border, #333)'],
      ])('takes its color, and the gridlines theirs, from the %s skin', (skin, color) => {
        const wrapper = container.querySelector('.md-editor')!;
        wrapper.classList.add(`md-editor-${skin}`);
        try {
          // The outline's own color, not a cell's border color, which a cell
          // may set (white, say) without drawing a border.
          expect(resolve(table('email'), '--md-table-aid-color')).toBe(color);
          expect(resolve(table('email'), 'outline-color')).toBe(AID_COLOR);
          expect(resolve(cell('email'), 'border-color', '::before')).toBe(AID_COLOR);
          expect(resolve(cell('inserted'), 'border-color')).toBe(color);
          // An email table's header cells keep their own background in the skins too.
          expect(resolve(cell('head'), 'background')).toBe('');
          expect(resolve(cell('insertedHead'), 'background')).not.toBe('');
        } finally {
          wrapper.classList.remove(`md-editor-${skin}`);
        }
      });
    });
  });
});
