/**
 * LineHeight Extension
 * Adds line-height support
 */

import { Extension } from '@tiptap/core';
import { CSS_LINE_HEIGHT, matchesValue } from '../utils/cssValues';

export interface LineHeightOptions {
  types: string[];
  defaultLineHeight: string;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    lineHeight: {
      /**
       * Set the line height
       */
      setLineHeight: (lineHeight: string) => ReturnType;
      /**
       * Unset the line height
       */
      unsetLineHeight: () => ReturnType;
    };
  }
}

export const LineHeight = Extension.create<LineHeightOptions>({
  name: 'lineHeight',

  addOptions() {
    return {
      types: ['paragraph', 'heading'],
      defaultLineHeight: '1.2',
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          lineHeight: {
            default: this.options.defaultLineHeight,
            parseHTML: element => {
              const value = element.style.lineHeight;
              return value && CSS_LINE_HEIGHT.test(value) ? value : this.options.defaultLineHeight;
            },
            renderHTML: attributes => {
              // Checked on the way out too: a value set by a command has not
              // been through parseHTML.
              if (attributes.lineHeight === this.options.defaultLineHeight || !matchesValue(attributes.lineHeight, CSS_LINE_HEIGHT)) {
                return {};
              }

              return {
                style: `line-height: ${attributes.lineHeight}`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setLineHeight:
        (lineHeight: string) =>
        ({ commands }) => {
          return this.options.types.every(type =>
            commands.updateAttributes(type, { lineHeight })
          );
        },
      unsetLineHeight:
        () =>
        ({ commands }) => {
          return this.options.types.every(type =>
            commands.resetAttributes(type, 'lineHeight')
          );
        },
    };
  },
});
