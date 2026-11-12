import { Decoration, ViewPlugin, WidgetType } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { isolateHistory } from '@codemirror/commands';
import { openColorPanel } from './color-panel.js';

const excluded =
    /^(?:transparent|currentcolor|inherit|initial|unset|revert(?:-layer)?)$|\b(?:var|env)\(/i;
const hex = (value) => value.toString(16).padStart(2, '0');

class ColorWidget extends WidgetType {
    constructor(color) {
        super();
        this.color = color;
    }
    eq(other) {
        return this.color === other.color;
    }
    toDOM(view) {
        const picker = document.createElement('button');
        picker.type = 'button';
        picker.className = 'css-color-swatch';
        picker.style.backgroundColor = this.color;
        picker.title = `Change ${this.color}`;
        picker.setAttribute('aria-label', `Change CSS color ${this.color}`);
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const context = canvas.getContext('2d');
        context.fillStyle = this.color;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
        picker.addEventListener('click', () => {
            this.closePanel?.();
            picker.value = `#${hex(r)}${hex(g)}${hex(b)}`;
            this.closePanel = openColorPanel(picker, () => {
                const from = view.posAtDOM(picker);
                const to = from + this.color.length;
                if (view.state.doc.sliceString(from, to) !== this.color) {
                    return;
                }
                view.dispatch({
                    changes: { from, to, insert: picker.value + (alpha < 255 ? hex(alpha) : '') },
                    userEvent: 'input',
                    annotations: isolateHistory.of('full'),
                });
                view.focus();
            });
        });
        return picker;
    }
    destroy() {
        this.closePanel?.();
    }
    ignoreEvent() {
        return true;
    }
}

function colorDecorations(view) {
    const widgets = [];
    for (const { from, to } of view.visibleRanges) {
        syntaxTree(view.state).iterate({
            from,
            to,
            enter(node) {
                if (!['ColorLiteral', 'ValueName', 'CallExpression'].includes(node.name)) {
                    return;
                }
                const color = view.state.doc.sliceString(node.from, node.to);
                if (excluded.test(color) || !CSS.supports('color', color)) {
                    return;
                }
                widgets.push(
                    Decoration.widget({
                        widget: new ColorWidget(color),
                        side: -1,
                    }).range(node.from),
                );
                return false;
            },
        });
    }
    return Decoration.set(widgets, true);
}

export const colorPickers = ViewPlugin.fromClass(
    class {
        constructor(view) {
            this.decorations = colorDecorations(view);
        }
        update(update) {
            if (
                update.docChanged ||
                update.viewportChanged ||
                syntaxTree(update.startState) !== syntaxTree(update.state)
            ) {
                this.decorations = colorDecorations(update.view);
            }
        }
    },
    { decorations: (plugin) => plugin.decorations },
);
