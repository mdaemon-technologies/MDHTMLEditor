/**
 * BlockStyle: a line keeps its text color and its top and bottom margins, with
 * values checked.
 */

import { HTMLEditor } from '../../src/core/HTMLEditor';

describe('BlockStyle', () => {
  let container: HTMLElement;
  let editor: HTMLEditor;

  const create = (config = {}) => {
    editor = new HTMLEditor(container, { forced_root_block: 'div', fontName: 'tahoma', fontSize: '10pt', ...config });
    return editor;
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    editor?.destroy();
    container.remove();
  });

  /** The output's first line whose text is `text`. */
  function line(text: string): HTMLElement {
    const host = document.createElement('div');
    host.innerHTML = editor.getContent();
    const found = (Array.from(host.querySelectorAll('div, p, h1, h2')) as HTMLElement[]).find(
      (el) => el.textContent === text && !el.querySelector('div') && el.id !== 'signature'
    );
    if (!found) throw new Error(`no line "${text}" in ${host.innerHTML}`);
    return found;
  }

  const DISCLAIMER = '<p style="margin: 6pt 0 0; font-size: 7pt; color: #A6A6A6; font-style: italic">Disclaimer</p>';

  it('keeps a line color and its top and bottom margins', () => {
    create().setContent(DISCLAIMER);
    const style = line('Disclaimer').style;
    expect(style.color).toBe('rgb(166, 166, 166)');
    expect(style.marginTop).toBe('6pt');
    expect(style.marginBottom).toBe('0px');
  });

  it('still keeps the size and italic beside them', () => {
    create().setContent(DISCLAIMER);
    const el = line('Disclaimer');
    expect(el.style.fontSize).toBe('7pt');
    expect(el.querySelector('em')).not.toBeNull();
  });

  it('keeps them through a paste', () => {
    create().setContent('<p>x</p>');
    // Between two other lines: a single pasted line joins the line it is pasted into.
    editor.getTipTap()!.view.pasteHTML(`<p>before</p>${DISCLAIMER}<p>after</p>`);
    const style = line('Disclaimer').style;
    expect(style.color).toBe('rgb(166, 166, 166)');
    expect(style.marginTop).toBe('6pt');
  });

  it('keeps them on a heading', () => {
    create().setContent('<h2 style="color: red; margin-bottom: 2px">Title</h2>');
    const style = line('Title').style;
    expect(style.color).toBe('red');
    expect(style.marginBottom).toBe('2px');
  });

  it.each(['0cm', '0in', '0.5pc', '1rem'])('keeps a margin of %s, as Outlook writes them', (margin) => {
    create().setContent(`<p style="margin: ${margin}">x</p>`);
    expect(line('x').style.marginTop).toBe(margin);
  });

  it('drops values that are not allowlisted', () => {
    create().setContent('<p style="color: var(--x); margin-top: -4px; margin-bottom: calc(1px + 1px); position: fixed">x</p>');
    const style = line('x').style;
    expect(style.color).toBe('');
    expect(style.marginTop).toBe('');
    expect(style.marginBottom).toBe('');
    expect(style.position).toBe('');
  });

  it("leaves the left margin to the block indent", () => {
    create().setContent('<p style="margin-left: 40px; color: red">x</p>');
    const out = editor.getContent();
    expect(out.match(/margin-left/g)).toHaveLength(1);
  });

  it("gives the lines of a signature the signature's color", () => {
    create().setContent('<div id="signature" style="color: #333333">Jane Doe</div>');
    expect(line('Jane Doe').style.color).toBe('rgb(51, 51, 51)');
  });

  it("gives the lines of a dissolved wrapper the wrapper's color", () => {
    create().setContent('<div style="color: green"><div>a</div><div>b</div></div>');
    expect(line('a').style.color).toBe('green');
    expect(line('b').style.color).toBe('green');
  });

  describe('Remove color', () => {
    const selectAll = () => editor.getTipTap()!.commands.selectAll();

    it("clears a line's own color from execCommand('forecolor', '')", () => {
      create().setContent('<p style="color: #808080; margin-top: 4px">Disclaimer</p>');
      selectAll();
      editor.execCommand('forecolor', false, '');
      const style = line('Disclaimer').style;
      expect(style.color).toBe('');
      expect(style.marginTop).toBe('4px');
    });

    it("clears a line's own color from the color picker", () => {
      create({ toolbar: 'forecolor' }).setContent('<p style="color: #808080">Disclaimer</p>');
      selectAll();
      const remove = document.querySelector('[data-colorpicker="forecolor"] .md-toolbar-colorpicker-remove, .md-toolbar-colorpicker-remove');
      (remove as HTMLButtonElement).click();
      expect(line('Disclaimer').style.color).toBe('');
    });

    it('clears the color in every selected table cell', () => {
      create().setContent('<table><tbody><tr><td style="color: #888888">a</td><td style="color: #888888">b</td></tr></tbody></table>');
      const cells: number[] = [];
      editor.getTipTap()!.state.doc.descendants((node, pos) => {
        if (node.type.name === 'tableCell') cells.push(pos);
      });
      editor.getTipTap()!.commands.setCellSelection({ anchorCell: cells[0], headCell: cells[1] });
      editor.execCommand('forecolor', false, '');
      expect(line('a').style.color).toBe('');
      expect(line('b').style.color).toBe('');
    });

    it("clears a link's own color", () => {
      create().setContent('<p><a href="https://example.com" style="color: #bec200; text-decoration: none">x</a></p>');
      selectAll();
      editor.execCommand('forecolor', false, '');
      const host = document.createElement('div');
      host.innerHTML = editor.getContent();
      const a = host.querySelector('a') as HTMLElement;
      expect(a.style.color).toBe('');
      expect(a.style.textDecoration).toBe('none');
    });

    it('leaves lines outside the selection alone', () => {
      create().setContent('<p style="color: red">a</p><p style="color: blue">b</p>');
      editor.getTipTap()!.commands.setTextSelection({ from: 1, to: 2 });
      editor.execCommand('forecolor', false, 'none');
      expect(line('a').style.color).toBe('');
      expect(line('b').style.color).toBe('blue');
    });

    it('removes the color from the selected text only, keeping it on the rest of the line', () => {
      create().setContent('<p style="color: #808080">Confidential: do not forward</p>');
      editor.getTipTap()!.commands.setTextSelection({ from: 1, to: 1 + 'Confidential'.length });
      editor.execCommand('forecolor', false, '');
      const el = line('Confidential: do not forward');
      expect(el.style.color).toBe('');
      const span = el.querySelector('span') as HTMLElement;
      expect(span.textContent).toBe(': do not forward');
      expect(span.style.color).toBe('rgb(128, 128, 128)');
    });

    it('keeps the inline style of the rest of the line when it gives it the color', () => {
      create().setContent('<p style="color: #808080">a <span style="font-size: 14pt">big</span></p>');
      editor.getTipTap()!.commands.setTextSelection({ from: 1, to: 2 });
      editor.execCommand('forecolor', false, '');
      const spans = Array.from(line('a big').querySelectorAll('span')) as HTMLElement[];
      const span = spans.find((el) => el.textContent === 'big')!;
      expect(span.style.fontSize).toBe('14pt');
      expect(span.style.color).toBe('rgb(128, 128, 128)');
    });

    it('changes nothing with only a caret, as with an inline color', () => {
      create().setContent('<p style="color: red">a <a href="https://example.com" style="color: blue">link</a></p>');
      editor.getTipTap()!.commands.setTextSelection(4);
      editor.execCommand('forecolor', false, '');
      expect(line('a link').style.color).toBe('red');
      expect((line('a link').querySelector('a') as HTMLElement).style.color).toBe('blue');
    });
  });

  it('lets an inline color win over the line color', () => {
    create().setContent('<p style="color: green">a <span style="color: red">b</span></p>');
    const el = line('a b');
    expect(el.style.color).toBe('green');
    expect((el.querySelector('span') as HTMLElement).style.color).toBe('red');
  });
});
