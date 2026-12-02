/**
 * A link keeps its color, decoration, font and size, with values checked. A
 * style inside the link cannot do this for it: a span inside a link cannot take
 * away the link's underline.
 */

import { HTMLEditor } from '../../src/core/HTMLEditor';

describe('link style', () => {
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

  /** The output's first link. */
  function link(): HTMLAnchorElement {
    const host = document.createElement('div');
    host.innerHTML = editor.getContent();
    const a = host.querySelector('a');
    if (!a) throw new Error(`no link in ${host.innerHTML}`);
    return a;
  }

  const STYLED = '<p><a href="https://example.com" style="color: #bec200; text-decoration: none; font-size: 14px">Example</a></p>';

  it('keeps its color, decoration and size', () => {
    editor.setContent(STYLED);
    const style = link().style;
    expect(style.color).toBe('rgb(190, 194, 0)');
    expect(style.textDecoration).toBe('none');
    expect(style.fontSize).toBe('14px');
  });

  it('keeps its font', () => {
    editor.setContent('<p><a href="https://example.com" style="font-family: Verdana">x</a></p>');
    expect(link().style.fontFamily).toBe('Verdana');
  });

  it('makes its weight, style and decoration the bold, italic, underline and strikethrough marks', () => {
    editor.setContent(
      '<p><a href="https://example.com" style="font-weight: bold; font-style: italic; text-decoration: underline line-through">x</a></p>'
    );
    const a = link();
    expect(a.style.fontWeight).toBe('');
    expect(a.style.fontStyle).toBe('');
    expect(a.style.textDecoration).toBe('');
    expect(a.querySelector('strong')).not.toBeNull();
    expect(a.querySelector('em')).not.toBeNull();
    expect(a.querySelector('u')).not.toBeNull();
    expect(a.querySelector('s')).not.toBeNull();
  });

  it('can be made not bold or italic', () => {
    editor.setContent('<p><a href="https://example.com" style="font-weight: bold; font-style: italic">x</a></p>');
    editor.getTipTap()!.commands.selectAll();
    editor.execCommand('bold');
    editor.execCommand('italic');
    const a = link();
    expect(a.querySelector('strong, em')).toBeNull();
    expect(a.getAttribute('style') ?? '').not.toMatch(/font-weight|font-style/);
  });

  it('keeps them through a paste', () => {
    editor.setContent('<p>x</p>');
    editor.getTipTap()!.view.pasteHTML(STYLED);
    expect(link().style.textDecoration).toBe('none');
    expect(link().style.color).toBe('rgb(190, 194, 0)');
  });

  it('keeps them when the address is changed', () => {
    editor.setContent(STYLED);
    const tiptap = editor.getTipTap()!;
    let from = -1;
    tiptap.state.doc.descendants((node, pos) => {
      if (from < 0 && node.isText) from = pos;
    });
    tiptap.chain().setTextSelection({ from, to: from + 'Example'.length }).setLink({ href: 'https://example.test/' }).run();
    const a = link();
    expect(a.getAttribute('href')).toBe('https://example.test/');
    expect(a.style.textDecoration).toBe('none');
    expect(a.style.color).toBe('rgb(190, 194, 0)');
  });

  it('drops properties and values that are not allowlisted', () => {
    editor.setContent(
      `<p><a href="https://example.com" style="position: fixed; background: url(https://example.test/x.png); color: var(--x); font-family: 'a;b'">x</a></p>`
    );
    const a = link();
    expect(a.getAttribute('style') ?? '').toBe('');
  });

  it('writes no style on a link without one', () => {
    editor.setContent('<p><a href="https://example.com">x</a></p>');
    expect(link().hasAttribute('style')).toBe(false);
  });
});
