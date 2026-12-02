/**
 * Lines in a signature or a table cell take their text style from the elements
 * around them.
 *
 * Every line carries its font inline (BlockFontStyle), so that a message keeps
 * it in any mail client. A line takes it from its own style or else the
 * editor's default, so a font set on the signature container, a table or a cell
 * was overridden on every line. The load pass now gives each line there the
 * text style it would inherit, one property at a time; where nothing sets a
 * property, the line still gets the default.
 */

import { HTMLEditor } from '../../src/core/HTMLEditor';

describe('text style of lines in signatures and table cells', () => {
  let container: HTMLElement;
  let editor: HTMLEditor;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    editor = new HTMLEditor(container, { forced_root_block: 'div', fontName: 'tahoma', fontSize: '10pt' });
  });

  afterEach(() => {
    editor.destroy();
    container.remove();
  });

  /** Load `html` and return the output, parsed. */
  function load(html: string): HTMLElement {
    editor.setContent(html);
    const host = document.createElement('div');
    host.innerHTML = editor.getContent();
    return host;
  }

  /** The line (a div that is not the signature) whose text is `text`. */
  function line(host: HTMLElement, text: string): HTMLElement {
    const lines = Array.from(host.querySelectorAll('div:not([id="signature"])')) as HTMLElement[];
    const found = lines.find((el) => el.textContent === text && !el.querySelector('div'));
    if (!found) throw new Error(`no line "${text}" in ${host.innerHTML}`);
    return found;
  }

  describe('in a signature', () => {
    it("takes the signature's font and size", () => {
      const host = load('<div id="signature" style="font-family: Arial; font-size: 9pt">Jane Doe<br>Example Corp</div>');
      const style = line(host, 'Jane DoeExample Corp').style;
      expect(style.fontFamily).toBe('Arial');
      expect(style.fontSize).toBe('9pt');
    });

    it('takes a family but keeps the default size when the signature sets no size', () => {
      const host = load('<div id="signature" style="font-family: Arial"><div>Jane Doe</div></div>');
      const style = line(host, 'Jane Doe').style;
      expect(style.fontFamily).toBe('Arial');
      expect(style.fontSize).toBe('10pt');
    });

    it('keeps the default font for a signature without one', () => {
      const host = load('<div id="signature">Jane Doe<br>Example Corp</div>');
      const style = line(host, 'Jane DoeExample Corp').style;
      expect(style.fontFamily).toBe('tahoma');
      expect(style.fontSize).toBe('10pt');
    });

    it("never overrides a line's own font", () => {
      const host = load('<div id="signature" style="font-family: Arial"><div style="font-family: Georgia">Jane Doe</div></div>');
      expect(line(host, 'Jane Doe').style.fontFamily).toBe('Georgia');
    });

    it('reports the font in effect to the toolbar', () => {
      editor.setContent('<div id="signature" style="font-family: Arial"><div>Jane Doe</div></div>');
      const tiptap = editor.getTipTap()!;
      let pos = -1;
      tiptap.state.doc.descendants((node, p) => {
        if (pos < 0 && node.isText) pos = p;
      });
      tiptap.commands.setTextSelection(pos + 1);
      expect(editor.getFontFamily()).toBe('Arial');
    });
  });

  describe('in a table', () => {
    it("takes the cell's font, size and line height, for text directly in the cell", () => {
      const host = load(
        '<table><tbody><tr><td style="font-family: Verdana; font-size: 8pt; line-height: 1.1"><span>Jane Doe</span></td></tr></tbody></table>'
      );
      const style = line(host, 'Jane Doe').style;
      expect(style.fontFamily).toBe('Verdana');
      expect(style.fontSize).toBe('8pt');
      expect(style.lineHeight).toBe('1.1');
    });

    it("takes the table's size and line height in a spacer cell", () => {
      const host = load(
        '<div id="signature"><table style="font-size: 1px; line-height: 0"><tbody>' +
          '<tr><td>&nbsp;</td></tr>' +
          '<tr><td style="font-size: 9pt">Jane Doe</td></tr></tbody></table></div>'
      );
      const spacer = line(host, String.fromCharCode(0xa0)).style;
      expect(spacer.fontSize).toBe('1px');
      expect(spacer.lineHeight).toBe('0');
      expect(line(host, 'Jane Doe').style.fontSize).toBe('9pt');
    });

    it("gives the cells that fill a short row the table's tiny size, not the default", () => {
      const host = load(
        '<div id="signature"><table style="font-family: Arial; font-size: 1px; line-height: 0"><tbody>' +
          '<tr><td>a</td><td>b</td><td>c</td></tr>' +
          '<tr><td style="padding-bottom: 12px">&nbsp;</td></tr></tbody></table></div>'
      );
      const lastRow = Array.from(host.querySelectorAll('tr'))[1];
      expect(lastRow.children).toHaveLength(3);
      for (const cell of Array.from(lastRow.children).slice(1)) {
        const style = (cell.firstElementChild as HTMLElement).style;
        expect(style.fontSize).toBe('1px');
        expect(style.lineHeight).toBe('0');
        expect(style.fontFamily).toBe('Arial');
      }
    });

    it('takes the font of a signature around the table', () => {
      const host = load('<div id="signature" style="font-family: Arial"><table><tbody><tr><td>Jane Doe</td></tr></tbody></table></div>');
      expect(line(host, 'Jane Doe').style.fontFamily).toBe('Arial');
    });

    it("makes the cell's weight and style the text's bold and italic", () => {
      const host = load('<table><tbody><tr><td style="font-weight: bold; font-style: italic">Jane Doe</td></tr></tbody></table>');
      expect(host.querySelector('td strong, td b')).not.toBeNull();
      expect(host.querySelector('td em, td i')).not.toBeNull();
    });

    it('works out a relative size from the absolute size it is relative to', () => {
      const host = load('<table style="font-size: 10pt"><tbody><tr><td style="font-size: 80%">a</td><td style="font-size: 1.5em">b</td></tr></tbody></table>');
      expect(line(host, 'a').style.fontSize).toBe('8pt');
      expect(line(host, 'b').style.fontSize).toBe('15pt');
    });

    it('works out a relative size from a size keyword', () => {
      const host = load('<table style="font-size: medium"><tbody><tr><td style="font-size: 50%">a</td></tr></tbody></table>');
      expect(line(host, 'a').style.fontSize).toBe('8px');
    });

    it('leaves the default size when a relative size has nothing absolute above it', () => {
      const host = load('<table><tbody><tr><td style="font-size: 80%">a</td><td style="font-size: smaller">b</td></tr></tbody></table>');
      expect(line(host, 'a').style.fontSize).toBe('10pt');
      expect(line(host, 'b').style.fontSize).toBe('10pt');
    });

    it('takes a unitless or absolute line height, but not one relative to another size', () => {
      const host = load(
        '<table><tbody><tr><td style="line-height: 1.3">a</td><td style="line-height: 14px">b</td><td style="line-height: 150%">c</td></tr></tbody></table>'
      );
      expect(line(host, 'a').style.lineHeight).toBe('1.3');
      expect(line(host, 'b').style.lineHeight).toBe('14px');
      expect(line(host, 'c').style.lineHeight).toBe('');
    });

    it('reaches lines inside a font element around lines in the cell', () => {
      const host = load('<table><tbody><tr><td style="font-size: 8pt"><font face="Verdana"><div>A</div><div>B</div></font></td></tr></tbody></table>');
      for (const text of ['A', 'B']) {
        const el = line(host, text);
        expect(el.style.fontSize).toBe('8pt');
        expect((el.querySelector('span') as HTMLElement).style.fontFamily).toBe('Verdana');
      }
    });

    it('reaches lines in a list or quote in the cell', () => {
      const host = load(
        '<table><tbody><tr><td style="font-family: Georgia"><ul><li><p>item</p></li></ul><blockquote><p>quoted</p></blockquote></td></tr></tbody></table>'
      );
      const lines = Array.from(host.querySelectorAll('li > *, blockquote > *')) as HTMLElement[];
      expect(lines.map((el) => el.textContent)).toEqual(['item', 'quoted']);
      for (const el of lines) expect(el.style.fontFamily).toBe('Georgia');
    });

    it('reaches text directly in a list item or quote in the cell', () => {
      const host = load(
        '<table><tbody><tr><td style="font-family: Georgia; font-size: 9pt"><ul><li>item</li></ul><blockquote>quoted</blockquote></td></tr></tbody></table>'
      );
      const lines = Array.from(host.querySelectorAll('li > *, blockquote > *')) as HTMLElement[];
      expect(lines.map((el) => el.textContent)).toEqual(['item', 'quoted']);
      for (const el of lines) {
        expect(el.style.fontFamily).toBe('Georgia');
        expect(el.style.fontSize).toBe('9pt');
      }
    });

    it("works out a line's own relative size from the size around it", () => {
      const host = load('<table><tbody><tr><td style="font-size: 10pt"><p style="font-size: 80%">x</p></td></tr></tbody></table>');
      expect(line(host, 'x').style.fontSize).toBe('8pt');
    });

    it('lets a lighter weight inside the bold cell be not bold', () => {
      const host = load('<table><tbody><tr><td style="font-weight: bold">Jane <span style="font-weight: 500">lead</span></td></tr></tbody></table>');
      const strong = host.querySelector('strong');
      expect(strong?.textContent).toBe('Jane ');
    });

    it('takes a rem size as it is, and works out a relative size from it', () => {
      const host = load(
        '<table style="font-size: 1rem"><tbody><tr><td style="font-size: 0.875rem">a</td><td style="font-size: 50%">b</td></tr></tbody></table>'
      );
      expect(line(host, 'a').style.fontSize).toBe('0.875rem');
      expect(line(host, 'b').style.fontSize).toBe('0.5rem');
    });

    it('reaches lines under a styled list or span in a cell without style of its own', () => {
      const host = load('<table><tbody><tr><td><ul style="font-family: Georgia"><li>Item</li></ul></td></tr></tbody></table>');
      const item = host.querySelector('li > *') as HTMLElement;
      expect(item.textContent).toBe('Item');
      expect(item.style.fontFamily).toBe('Georgia');
    });

    it('lets a nested table take its own cell first', () => {
      const host = load(
        '<table style="font-family: Arial"><tbody><tr><td><table><tbody><tr><td style="font-family: Verdana">inner</td></tr></tbody></table></td></tr></tbody></table>'
      );
      expect(line(host, 'inner').style.fontFamily).toBe('Verdana');
    });

    it('keeps the default font in a table without text style', () => {
      const host = load('<table><tbody><tr><td>Jane Doe</td></tr></tbody></table>');
      const style = line(host, 'Jane Doe').style;
      expect(style.fontFamily).toBe('tahoma');
      expect(style.fontSize).toBe('10pt');
    });

    it('cannot add a declaration through a quoted font name on a cell', () => {
      const host = load(`<table><tbody><tr><td style='font-family: "a;position:fixed"'>Jane Doe</td></tr></tbody></table>`);
      expect(line(host, 'Jane Doe').style.position).toBe('');
      expect(host.innerHTML).not.toContain('position');
    });
  });

  describe('elsewhere', () => {
    it('keeps the default font on a line outside a signature or table', () => {
      const host = load('<div>Hello</div><div id="signature" style="font-family: Arial">Jane Doe</div>');
      const style = line(host, 'Hello').style;
      expect(style.fontFamily).toBe('tahoma');
      expect(style.fontSize).toBe('10pt');
    });
  });
});
