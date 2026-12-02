/**
 * FontSize Extension
 * Adds font-size support with pt/px values.
 *
 * This is the INLINE (mark-based) font-size: the toolbar font-size dropdown
 * applies it to the current selection, producing a <span style="font-size:…">.
 * That allows different sizes within a single paragraph
 * (e.g. "this is A BIG font, and this is a small font").
 *
 * The *default* base font-size that gets inlined on every block element is
 * handled separately by the BlockFontStyle extension.
 */

import { Extension } from '@tiptap/core';
import '@tiptap/extension-text-style';
import { CSS_FONT_SIZE, matchesValue } from '../utils/cssValues';

export interface FontSizeOptions {
  types: string[];
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      /**
       * Set the font size
       */
      setFontSize: (size: string) => ReturnType;
      /**
       * Unset the font size
       */
      unsetFontSize: () => ReturnType;
    };
  }
}

export const FontSize = Extension.create<FontSizeOptions>({
  name: 'fontSize',

  addOptions() {
    return {
      types: ['textStyle'],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: element => {
              const size = element.style.fontSize?.replace(/['"]+/g, '');
              return size && CSS_FONT_SIZE.test(size) ? size : null;
            },
            renderHTML: attributes => {
              // Checked on the way out too: a value set by a command has not
              // been through parseHTML.
              if (!matchesValue(attributes.fontSize, CSS_FONT_SIZE)) {
                return {};
              }

              return {
                style: `font-size: ${attributes.fontSize}`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }) => {
          return chain()
            .setMark('textStyle', { fontSize })
            .run();
        },
      unsetFontSize:
        () =>
        ({ chain }) => {
          return chain()
            .setMark('textStyle', { fontSize: null })
            .removeEmptyTextStyle()
            .run();
        },
    };
  },
});
