/**
 * fontTagsToSpans: the obsolete <font face size color> element, still written by
 * mail clients and older editors, becomes a <span> whose style carries the same
 * font, size and color, so the editor's text style marks can keep them.
 */

import { fontTagsToSpans } from '../../src/utils/fontTagsToSpans';
import { HTMLEditor } from '../../src/core/HTMLEditor';

/** `html` with its <font> elements converted, as body HTML. */
function convert(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  fontTagsToSpans(doc.body);
  return doc.body.innerHTML;
}

/** The first <span> in `html`. */
function span(html: string): HTMLElement {
  const doc = new DOMParser().parseFromString(convert(html), 'text/html');
  return doc.querySelector('span') as HTMLElement;
}

describe('fontTagsToSpans', () => {
  it('turns face, size and color into the span style', () => {
    const style = span('<font face="Verdana" size="1" color="#808080">Tel.</font>').style;
    expect(style.fontFamily).toBe('Verdana');
    expect(style.fontSize).toBe('x-small');
    expect(style.color).toBe('rgb(128, 128, 128)');
  });

  it('leaves no font element behind and keeps the content', () => {
    const out = convert('<div><font face="Verdana">a <b>b</b></font></div>');
    expect(out).not.toContain('<font');
    expect(out).toContain('a <b>b</b>');
  });

  it.each([
    ['1', 'x-small'],
    ['2', 'small'],
    ['3', 'medium'],
    ['4', 'large'],
    ['5', 'x-large'],
    ['6', 'xx-large'],
    ['7', 'xxx-large'],
    ['+1', 'large'],
    ['-2', 'x-small'],
    ['+7', 'xxx-large'],
    ['-5', 'x-small'],
    // As browsers parse it: a sign is relative to 3, the value is clamped to
    // 1-7, and anything after the leading digits is ignored.
    ['+0', 'medium'],
    ['0', 'x-small'],
    ['9', 'xxx-large'],
    ['10', 'xxx-large'],
    ['2px', 'small'],
    [' 4 ', 'large'],
  ])('reads size="%s" as %s', (size, expected) => {
    expect(span(`<font size="${size}">x</font>`).style.fontSize).toBe(expected);
  });

  it.each(['big', '', '+', 'px2'])('ignores size="%s"', (size) => {
    expect(span(`<font size="${size}">x</font>`).style.fontSize).toBe('');
  });

  it('reads a color written without its #, as browsers do', () => {
    expect(span('<font color="ff0000">x</font>').style.color).toBe('rgb(255, 0, 0)');
  });

  it('ignores a color that is not a color', () => {
    expect(span('<font color="url(javascript:1)">x</font>').style.color).toBe('');
  });

  it("lets the font's own style win over its attributes", () => {
    const style = span('<font face="Verdana" size="1" style="font-family: Georgia; font-size: 14px">x</font>').style;
    expect(style.fontFamily).toBe('Georgia');
    expect(style.fontSize).toBe('14px');
  });

  it('converts nested fonts', () => {
    const out = convert('<font face="Verdana"><font color="#ff0000">x</font></font>');
    expect(out).not.toContain('<font');
    const doc = new DOMParser().parseFromString(out, 'text/html');
    const spans = doc.querySelectorAll('span');
    expect(spans).toHaveLength(2);
    expect((spans[0] as HTMLElement).style.fontFamily).toBe('Verdana');
    expect((spans[1] as HTMLElement).style.color).toBe('rgb(255, 0, 0)');
  });

  it('cannot add a second property through face', () => {
    const style = span('<font face="x;color:red">x</font>').style;
    expect(style.color).toBe('');
    expect(style.length).toBe(0);
  });

  it('leaves content without a font element alone', () => {
    expect(convert('<div><span style="color: red">x</span></div>')).toBe('<div><span style="color: red">x</span></div>');
  });
});

describe('<font> in the editor', () => {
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

  /** The output of `html` loaded with setContent(), parsed. */
  function load(html: string): Document {
    editor.setContent(html);
    return new DOMParser().parseFromString(editor.getContent(), 'text/html');
  }

  it('keeps the face, size and color of a font element', () => {
    const doc = load('<div><font face="Verdana" size="1" color="#808080">Tel.</font></div>');
    const style = (doc.querySelector('span') as HTMLElement).style;
    expect(style.fontFamily).toBe('Verdana');
    expect(style.fontSize).toBe('x-small');
    expect(style.color).toBe('rgb(128, 128, 128)');
  });

  it('keeps the font of a font element around whole lines', () => {
    const doc = load('<font face="Verdana"><div>one</div><div>two</div></font>');
    const spans = Array.from(doc.querySelectorAll('span')) as HTMLElement[];
    expect(spans.map((s) => s.textContent)).toEqual(['one', 'two']);
    for (const s of spans) expect(s.style.fontFamily).toBe('Verdana');
  });

  it('keeps it through insertContent() too', () => {
    editor.setContent('<div>a</div>');
    editor.insertContent('<font color="#ff0000">b</font>');
    expect(editor.getContent()).toMatch(/<span style="color: (#ff0000|rgb\(255, 0, 0\))[^"]*">b<\/span>/);
  });
});
