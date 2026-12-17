import { HighlightedSource } from './code-highlighting.js';
import { EditorController } from './editor-controller.js';
import { initializeEditorZoom } from './panel-zoom.js';

export function initializeSnippetEditors(document, options) {
    const $ = (id) => document.getElementById(id);
    const editors = [
        ['header', 'Header'],
        ['footer', 'Footer'],
    ].map(([region, label]) => {
        const enabled = $(`page-${region}`);
        const panel = $(`${region}-editor`);
        const source = $(`page-${region}-text`);
        const root = $(`${region}-visual`);
        let editor;
        let highlighting;

        const updateVisibility = () => {
            panel.hidden = !enabled.checked;
            if (panel.hidden || editor) {
                return;
            }
            const tableControls = $('table-controls').cloneNode(true);
            tableControls.id = `${region}-table-controls`;
            tableControls.hidden = true;
            root.before(tableControls);
            highlighting = new HighlightedSource(source, 'markdown');
            editor = new EditorController({ ...options, source, root, prefix: `${region}-` });
            initializeEditorZoom(root, source, label);
        };
        enabled.addEventListener('input', updateVisibility);
        return () => {
            updateVisibility();
            editor?.setSource(source.value);
            highlighting?.sync();
        };
    });
    return () => {
        for (const restore of editors) {
            restore();
        }
    };
}
