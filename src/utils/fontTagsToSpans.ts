import { CSS_COLOR, legacyColor } from './cssValues';

/**
 * The obsolete `<font face size color>` element as a `<span style>`.
 *
 * Mail clients and older editors still write `<font>`, and browsers still
 * render it, but the editor's font, size and color marks read CSS from a
 * `<span style>`: with no rule for `<font>`, the element was dropped and its
 * text fell back to the editor's default font. TinyMCE makes the same
 * conversion on load.
 */

/** HTML's `<font size>` 1-7 as the CSS keywords browsers render them as. */
const FONT_SIZES = ['x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];

/**
 * A `size` attribute as a CSS keyword, or '' when it has no number, read as
 * browsers read it (HTML's rules for parsing a legacy font size): leading
 * digits, after an optional sign that makes them relative to 3, clamped to
 * 1-7, with anything after the digits ignored.
 */
function fontSize(value: string | null): string {
  const match = /^\s*([+-]?)(\d+)/.exec(value ?? '');
  if (!match) return '';
  const n = Number(match[2]);
  const size = match[1] === '+' ? 3 + n : match[1] === '-' ? 3 - n : n;
  return FONT_SIZES[Math.min(7, Math.max(1, size)) - 1];
}

/**
 * Replace each `<font>` in `root` with a `<span>` whose style carries its face,
 * size and color. A property the font's own style already sets wins over the
 * attribute. Values go through the CSSOM, which rejects invalid ones, so an
 * attribute cannot add a second property.
 */
export function fontTagsToSpans(root: ParentNode): void {
  // Document order, so an outer font is replaced before the ones inside it;
  // the inner elements move into the new span and are still found.
  for (const font of Array.from(root.querySelectorAll('font'))) {
    const span = font.ownerDocument.createElement('span');
    span.style.cssText = (font as HTMLElement).style.cssText;
    const face = font.getAttribute('face');
    if (face && !span.style.fontFamily) span.style.fontFamily = face;
    const size = fontSize(font.getAttribute('size'));
    if (size && !span.style.fontSize) span.style.fontSize = size;
    const color = legacyColor(font.getAttribute('color'));
    if (color && CSS_COLOR.test(color) && !span.style.color) span.style.color = color;
    span.append(...Array.from(font.childNodes));
    font.replaceWith(span);
  }
}
