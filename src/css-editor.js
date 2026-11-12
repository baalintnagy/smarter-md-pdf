import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, drawSelection } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab, redo } from '@codemirror/commands';
import {
    HighlightStyle,
    syntaxHighlighting,
    bracketMatching,
    indentOnInput,
} from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { tags } from '@lezer/highlight';
import { colorPickers } from './css-color-pickers.js';

/** Real inline decorations; the textarea remains the app's stored source value. */
export class CSSEditor {
    constructor(textarea) {
        this.textarea = textarea;
        const wrapper = document.createElement('div');
        wrapper.className = 'code-editor css-code-editor';
        textarea.before(wrapper);
        wrapper.append(textarea);
        textarea.hidden = true;
        const language = new Compartment();
        this.view = new EditorView({
            parent: wrapper,
            doc: textarea.value,
            extensions: (this.extensions = [
                language.of([]),
                history(),
                keymap.of([
                    ...defaultKeymap,
                    ...historyKeymap,
                    { key: 'Mod-Shift-z', run: redo, preventDefault: true },
                    indentWithTab,
                ]),
                drawSelection(),
                bracketMatching(),
                indentOnInput(),
                EditorView.lineWrapping,
                EditorView.contentAttributes.of({
                    'aria-label': 'Document CSS',
                    spellcheck: 'false',
                }),
                syntaxHighlighting(
                    HighlightStyle.define([
                        { tag: tags.comment, class: 'syntax-comment' },
                        { tag: [tags.string, tags.attributeName], class: 'syntax-string' },
                        { tag: [tags.number, tags.color], class: 'syntax-number' },
                        {
                            tag: [tags.className, tags.propertyName, tags.tagName],
                            class: 'syntax-name',
                        },
                        { tag: tags.keyword, class: 'syntax-keyword' },
                    ]),
                ),
                EditorView.updateListener.of((update) => {
                    if (update.docChanged && !this.syncing) {
                        textarea.value = update.state.doc.toString();
                        textarea.dispatchEvent(new Event('input', { bubbles: true }));
                    }
                }),
            ]),
        });
        textarea.addEventListener('input', () => this.sync());
        document.querySelector('label[for="css"]').addEventListener('click', (event) => {
            event.preventDefault();
            this.view.focus();
        });
        languages
            .find((item) => item.name === 'CSS')
            .load()
            .then((support) => {
                this.extensions[0] = language.of([support, colorPickers]);
                this.view.dispatch({ effects: language.reconfigure([support, colorPickers]) });
                wrapper.dataset.ready = 'true';
            });
    }
    sync() {
        if (this.view.state.doc.toString() === this.textarea.value) {
            return;
        }
        this.syncing = true;
        try {
            this.view.setState(
                EditorState.create({
                    doc: this.textarea.value,
                    extensions: this.extensions,
                }),
            );
        } finally {
            this.syncing = false;
        }
    }
}
