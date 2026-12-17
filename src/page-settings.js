import { PRESETS, validateSettings } from './settings.js';
import { DEFAULT_PAGE_NUMBER_FORMAT } from './page-numbers.js';

const OPTIONAL_TEXT_FIELDS = [
    ['page-header', 'page-header-text', ''],
    ['page-footer', 'page-footer-text', ''],
    ['page-numbers', 'page-number-format', DEFAULT_PAGE_NUMBER_FORMAT],
];

const SAVED_FIELDS = [
    'preset',
    'orientation',
    'width',
    'height',
    'margin',
    'min-scale',
    'max-scale',
    'smart',
    'scale-mode',
    'table-min-rows',
    ...OPTIONAL_TEXT_FIELDS.flatMap(([toggle, input]) => [toggle, input]),
];

/** Bind page controls without coupling them to rendering or document storage. */
export function createPageSettings(document) {
    const $ = (id) => document.getElementById(id);
    const syncTextFields = () => {
        for (const [toggle, input] of OPTIONAL_TEXT_FIELDS) {
            $(input).disabled = !$(toggle).checked;
        }
    };

    function read() {
        const scaleMode = $('scale-mode').value;
        return validateSettings({
            width: $('width').valueAsNumber,
            height: $('height').valueAsNumber,
            margin: $('margin').valueAsNumber,
            minScale: scaleMode === 'auto' ? 90 : $('min-scale').valueAsNumber,
            maxScale: scaleMode === 'auto' ? 100 : $('max-scale').valueAsNumber,
            scaleMode,
            smart: $('smart').checked,
            minTableRows: $('table-min-rows').valueAsNumber,
            pageHeader: $('page-header').checked ? $('page-header-text').value : '',
            pageFooter: $('page-footer').checked ? $('page-footer-text').value : '',
            pageNumbers: $('page-numbers').checked,
            pageNumberFormat: $('page-number-format').value,
        });
    }

    function restore(settings) {
        $('table-min-rows').value = settings?.['table-min-rows'] ?? 3;
        for (const [toggle, input, defaultText] of OPTIONAL_TEXT_FIELDS) {
            $(toggle).checked = false;
            $(input).value = defaultText;
        }
        for (const [id, value] of Object.entries(settings || {})) {
            if (SAVED_FIELDS.includes(id)) {
                if ($(id).type === 'checkbox') {
                    $(id).checked = value;
                } else {
                    $(id).value = value;
                }
            }
        }
        syncTextFields();
    }

    function initialize(schedule) {
        for (const id of [
            'width',
            'height',
            'margin',
            'min-scale',
            'max-scale',
            'smart',
            'scale-mode',
            'table-min-rows',
            ...OPTIONAL_TEXT_FIELDS.flatMap(([toggle, input]) => [toggle, input]),
        ]) {
            $(id).addEventListener('input', () => {
                syncTextFields();
                if (['width', 'height'].includes(id)) {
                    $('preset').value = 'Custom';
                }
                if (['min-scale', 'max-scale'].includes(id)) {
                    $('scale-mode').value = 'manual';
                }
                schedule();
            });
        }
        $('preset').addEventListener('change', () => {
            const dimensions = PRESETS[$('preset').value];
            if (dimensions) {
                const [w, h] =
                    $('orientation').value === 'landscape' ? [...dimensions].reverse() : dimensions;
                $('width').value = w;
                $('height').value = h;
            }
            schedule();
        });
        $('orientation').addEventListener('change', () => {
            const w = $('width').value;
            $('width').value = $('height').value;
            $('height').value = w;
            schedule();
        });
    }

    return {
        read,
        restore,
        initialize,
        capture: () =>
            Object.fromEntries(
                SAVED_FIELDS.map((id) => [
                    id,
                    $(id).type === 'checkbox' ? $(id).checked : $(id).value,
                ]),
            ),
    };
}
