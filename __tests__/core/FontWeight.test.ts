/**
 * Which font weights load as bold. Without a medium face, a browser draws 500 as
 * 400 (CSS font matching), so only 600 and up looks bold, and only those are
 * made bold.
 */

import { HTMLEditor } from '../../src/core/HTMLEditor';

describe('font weight', () => {
  let container: HTMLElement;
  let editor: HTMLEditor;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    editor = new HTMLEditor(container, {});
  });

  afterEach(() => {
    editor.destroy();
    container.remove();
  });

  const isBold = (html: string): boolean => {
    editor.setContent(html);
    return /<strong>/.test(editor.getContent());
  };

  it.each(['500', '400', 'normal', '100'])('does not make font-weight %s bold', (weight) => {
    expect(isBold(`<p><span style="font-weight: ${weight}">x</span></p>`)).toBe(false);
  });

  it.each(['inherit', 'unset', 'bolder', '700'])('keeps bold text bold inside it with font-weight %s', (weight) => {
    editor.setContent(`<p><b>Hello <span style="font-weight: ${weight}">world</span></b></p>`);
    const host = document.createElement('div');
    host.innerHTML = editor.getContent();
    const bold = Array.from(host.querySelectorAll('strong')).map((el) => el.textContent).join('');
    expect(bold).toBe('Hello world');
  });

  it.each(['600', '700', '900', 'bold', 'bolder', '550', '1000'])('makes font-weight %s bold', (weight) => {
    expect(isBold(`<p><span style="font-weight: ${weight}">x</span></p>`)).toBe(true);
  });

  it('makes <b> and <strong> bold', () => {
    expect(isBold('<p><b>x</b></p>')).toBe(true);
    expect(isBold('<p><strong>x</strong></p>')).toBe(true);
    expect(isBold('<p><b style="font-weight: 700">x</b></p>')).toBe(true);
  });

  it.each(['b', 'strong'])('does not make a <%s> in font-weight 500 or normal bold', (tag) => {
    expect(isBold(`<p><${tag} style="font-weight: 500">x</${tag}></p>`)).toBe(false);
    expect(isBold(`<p><${tag} style="font-weight: normal">x</${tag}></p>`)).toBe(false);
  });

  it.each(['normal', '500', '400', 'lighter'])('lets font-weight %s inside bold text be not bold', (weight) => {
    editor.setContent(`<p><strong>Jane <span style="font-weight: ${weight}">Doe</span></strong></p>`);
    const out = editor.getContent();
    expect(out).toContain('<strong>Jane </strong>');
    expect(out).not.toMatch(/<strong>[^<]*Doe/);
  });

  it('nests bold among the other text marks as before', () => {
    editor.setContent(
      '<p><strong><em>x</em></strong> <strong><s>y</s></strong> <strong><span style="color: #ff0000">z</span></strong></p>'
    );
    const out = editor.getContent();
    expect(out).toContain('<strong><em>x</em></strong>');
    expect(out).toContain('<strong><s>y</s></strong>');
    expect(out).toMatch(/<span style="color: rgb\(255, 0, 0\);?"><strong>z<\/strong><\/span>/);
  });

  it('does not make a pasted font-weight 500 bold', () => {
    editor.setContent('<p>x</p>');
    editor.getTipTap()!.view.pasteHTML('<span style="font-weight: 500">y</span>');
    expect(editor.getContent()).not.toContain('<strong>');
  });

  it('still toggles bold from the command and the keyboard shortcut', () => {
    editor.setContent('<p>word</p>');
    editor.getTipTap()!.commands.setTextSelection({ from: 1, to: 5 });
    editor.execCommand('bold');
    expect(editor.getContent()).toContain('<strong>word</strong>');
    editor.getTipTap()!.commands.setTextSelection({ from: 1, to: 5 });
    editor.getTipTap()!.view.dom.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', ctrlKey: true, bubbles: true, cancelable: true })
    );
    expect(editor.getContent()).not.toContain('<strong>');
  });
});
