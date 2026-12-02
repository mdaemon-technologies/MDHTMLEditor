/**
 * BlockFontStyle Extension Tests
 */

import { Editor } from '@tiptap/core';
import { Document } from '@tiptap/extension-document';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Heading } from '@tiptap/extension-heading';
import { Text } from '@tiptap/extension-text';
import { TextStyle } from '@tiptap/extension-text-style';
import { FontFamily } from '@tiptap/extension-font-family';
import { FontSize } from '../../src/extensions/FontSize';
import { BlockFontStyle } from '../../src/extensions/BlockFontStyle';

describe('BlockFontStyle Extension', () => {
  let editor: Editor;
  let element: HTMLElement;

  function createEditor(content: string): Editor {
    return new Editor({
      element,
      extensions: [
        Document,
        Paragraph,
        Heading,
        Text,
        TextStyle,
        FontFamily,
        FontSize,
        BlockFontStyle.configure({
          defaultFontFamily: 'arial, helvetica, sans-serif',
          defaultFontSize: '12pt',
        }),
      ],
      content,
    });
  }

  beforeEach(() => {
    element = document.createElement('div');
    document.body.appendChild(element);
  });

  afterEach(() => {
    editor?.destroy();
    element?.remove();
  });

  it('should have correct name', () => {
    editor = createEditor('<p>Hi</p>');
    const ext = editor.extensionManager.extensions.find(e => e.name === 'blockFontStyle');
    expect(ext?.name).toBe('blockFontStyle');
  });

  it('inlines the default font-family and font-size on a paragraph', () => {
    editor = createEditor('<p>Hello</p>');
    const html = editor.getHTML();
    expect(html).toContain('font-family: arial, helvetica, sans-serif');
    expect(html).toContain('font-size: 12pt');
  });

  it('inlines font-family on headings but not the default font-size', () => {
    editor = createEditor('<h1>Title</h1>');
    const html = editor.getHTML();
    expect(html).toContain('font-family: arial, helvetica, sans-serif');
    // headings keep their level-based sizing, no forced font-size
    expect(html).not.toContain('font-size: 12pt');
  });

  it('uses configured defaults', () => {
    editor = new Editor({
      element,
      extensions: [
        Document,
        Paragraph,
        Text,
        TextStyle,
        FontSize,
        BlockFontStyle.configure({
          defaultFontFamily: 'Courier New, monospace',
          defaultFontSize: '14pt',
        }),
      ],
      content: '<p>Hi</p>',
    });
    const html = editor.getHTML();
    expect(html).toContain('font-family: Courier New, monospace');
    expect(html).toContain('font-size: 14pt');
  });

  it('parses an explicit block font-size instead of the default', () => {
    editor = createEditor('<p style="font-size: 20pt">Big block</p>');
    const html = editor.getHTML();
    expect(html).toContain('font-size: 20pt');
    expect(html).not.toContain('font-size: 12pt');
  });

  describe('setBlockFontFamily / setBlockFontSize', () => {
    it('rewrites the block font of the paragraph holding the cursor', () => {
      editor = createEditor('<p>Hi</p>');
      editor.commands.setBlockFontFamily('Georgia');
      editor.commands.setBlockFontSize('18pt');

      const html = editor.getHTML();
      expect(html).toContain('font-family: Georgia');
      expect(html).toContain('font-size: 18pt');
      expect(html).not.toContain('<span');
    });

    it('applies to an empty paragraph, where an inline mark could not', () => {
      editor = createEditor('<p></p>');
      editor.commands.setBlockFontFamily('Georgia');

      // A stored mark would be gone by now; a block attribute is not.
      editor.commands.setTextSelection(0);
      editor.commands.insertContent('typed later');

      expect(editor.getHTML()).toContain('font-family: Georgia');
    });

    it('applies to every block the selection touches', () => {
      editor = createEditor('<p>one</p><p>two</p>');
      editor.commands.selectAll();
      editor.commands.setBlockFontSize('18pt');

      const html = editor.getHTML();
      expect(html.match(/font-size: 18pt/g)).toHaveLength(2);
      expect(html).not.toContain('font-size: 12pt');
    });

    it('does not put a block font-size on headings', () => {
      editor = createEditor('<h1>Title</h1>');
      const applied = editor.commands.setBlockFontSize('18pt');

      expect(applied).toBe(false);
      expect(editor.getHTML()).not.toContain('font-size: 18pt');
    });

    it('does set a block font-family on headings', () => {
      editor = createEditor('<h1>Title</h1>');
      editor.commands.setBlockFontFamily('Georgia');

      expect(editor.getHTML()).toContain('font-family: Georgia');
    });
  });

  describe('font-family values', () => {
    /** The first paragraph of `html` after a parse/serialize cycle, parsed. */
    function line(html: string): HTMLElement {
      editor = createEditor(html);
      const host = document.createElement('div');
      host.innerHTML = editor.getHTML();
      return host.querySelector('p') as HTMLElement;
    }

    it('cannot add a declaration through a quoted font name', () => {
      const p = line(`<p style='font-family: "a;position:fixed;top:0"'>x</p>`);
      expect(p.style.position).toBe('');
      expect(p.style.top).toBe('');
      expect(p.style.fontFamily).toBe('arial, helvetica, sans-serif');
    });

    it('does not write a font-family set by a command that is not a font list', () => {
      editor = createEditor('<p>x</p>');
      editor.commands.setTextSelection(1);
      editor.commands.setBlockFontFamily('a;position:fixed');
      const host = document.createElement('div');
      host.innerHTML = editor.getHTML();
      const p = host.querySelector('p') as HTMLElement;
      expect(p.style.position).toBe('');
      expect(p.style.fontFamily).toBe('');
    });

    it('quotes a name that needs quotes when it writes it', () => {
      editor = createEditor(`<p style="font-family: 'Wingdings 2', 'Font & Co', serif">x</p>`);
      const host = document.createElement('div');
      host.innerHTML = editor.getHTML();
      expect(host.querySelector('p')!.getAttribute('style')).toContain('font-family: "Wingdings 2", "Font & Co", serif');
    });

    it('does not write a font-size set by a command that is a variable or calculation', () => {
      editor = createEditor('<p>x</p>');
      editor.commands.setTextSelection(1);
      editor.commands.setBlockFontSize('var(--huge)');
      expect(editor.getHTML()).not.toContain('var(');
      editor.commands.setBlockFontSize('calc(1px + 1px)');
      expect(editor.getHTML()).not.toContain('calc(');
    });

    it('does not write a font-size set by a command that is not a size', () => {
      editor = createEditor('<p>x</p>');
      editor.commands.setTextSelection(1);
      editor.commands.setBlockFontSize('1px; position: fixed; top: 0');
      const host = document.createElement('div');
      host.innerHTML = editor.getHTML();
      const p = host.querySelector('p') as HTMLElement;
      expect(p.style.position).toBe('');
      expect(p.style.fontSize).toBe('');
    });

    it('still writes a font-size set by a command', () => {
      editor = createEditor('<p>x</p>');
      editor.commands.setTextSelection(1);
      editor.commands.setBlockFontSize('14pt');
      expect(editor.getHTML()).toContain('font-size: 14pt');
    });

    // Read from the block attribute: jsdom's CSS parser rejects some unquoted
    // names in the output that browsers accept (names in other scripts).
    it.each([
      ['"Times New Roman", serif', 'Times New Roman, serif'],
      ['"MS ゴシック", Verdana', 'MS ゴシック, Verdana'],
      ['Verdana, Geneva', 'Verdana, Geneva'],
    ])('keeps %s', (family, kept) => {
      editor = createEditor(`<p style='font-family: ${family}'>x</p>`);
      expect(editor.state.doc.firstChild!.attrs.blockFontFamily).toBe(kept);
    });
  });

  it('lets an inline span override the block default for part of a paragraph', () => {
    // "this is A BIG font, and this is a small font" — mixed sizes in one block
    editor = createEditor('<p>start</p>');
    editor.commands.setContent('<p>start</p>');
    editor.commands.selectAll();
    editor.commands.setFontSize('24pt');

    const html = editor.getHTML();
    // block default still present on the paragraph
    expect(html).toContain('font-size: 12pt');
    // inline override present as a span
    expect(html).toContain('font-size: 24pt');
    expect(html).toContain('<span');
  });
});
