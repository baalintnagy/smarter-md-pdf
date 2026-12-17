import assert from 'node:assert/strict';
import test from 'node:test';
import { createPageSettings } from '../src/page-settings.js';
import { DEFAULT_PAGE_NUMBER_FORMAT } from '../src/page-numbers.js';

function controls() {
    const fields = new Map();
    const document = {
        getElementById(id) {
            if (!fields.has(id)) {
                fields.set(id, {
                    type: ['smart', 'page-numbers', 'page-header', 'page-footer'].includes(id)
                        ? 'checkbox'
                        : 'number',
                    value: '',
                    checked: false,
                    listeners: {},
                    addEventListener(event, listener) {
                        this.listeners[event] = listener;
                    },
                });
            }
            return fields.get(id);
        },
    };
    return { settings: createPageSettings(document), field: (id) => document.getElementById(id) };
}

test('document settings round-trip checkbox values and ignore unrelated controls', () => {
    const { settings, field } = controls();
    settings.restore({ width: '210', height: '297', smart: true, markdown: 'ignored' });
    const saved = settings.capture();
    assert.equal(saved.width, '210');
    assert.equal(saved.height, '297');
    assert.equal(saved.smart, true);
    assert.equal(saved['page-numbers'], false);
    assert.equal(saved['table-min-rows'], 3);
    assert.equal(saved['page-number-format'], DEFAULT_PAGE_NUMBER_FORMAT);
    assert.equal(field('page-number-format').disabled, true);
    assert.equal(Object.hasOwn(saved, 'markdown'), false);
    assert.equal(field('markdown').value, '');

    settings.restore({ 'page-numbers': true, 'page-number-format': '{page}' });
    assert.equal(field('page-number-format').disabled, false);
    settings.restore();
    assert.equal(field('page-numbers').checked, false);
    assert.equal(field('page-number-format').value, DEFAULT_PAGE_NUMBER_FORMAT);
});

test('page control edits retain custom sizing, manual scale, and orientation behavior', () => {
    const { settings, field } = controls();
    let changes = 0;
    settings.initialize(() => changes++);
    field('preset').value = 'A4';
    field('orientation').value = 'landscape';
    field('preset').listeners.change();
    assert.equal(field('width').value, 297);
    assert.equal(field('height').value, 210);
    field('orientation').listeners.change();
    assert.equal(field('width').value, 210);
    assert.equal(field('height').value, 297);
    field('width').listeners.input();
    assert.equal(field('preset').value, 'Custom');
    field('min-scale').listeners.input();
    assert.equal(field('scale-mode').value, 'manual');
    field('page-numbers').checked = true;
    field('page-numbers').listeners.input();
    assert.equal(field('page-number-format').disabled, false);
    assert.equal(changes, 5);
});

test('automatic scale ignores manual bounds while manual scale validates them', () => {
    const { settings, field } = controls();
    for (const [id, value] of Object.entries({
        width: 210,
        height: 297,
        margin: 15,
        'min-scale': 40,
        'max-scale': 100,
        'table-min-rows': 3,
    })) {
        field(id).valueAsNumber = value;
    }
    field('scale-mode').value = 'auto';
    assert.equal(settings.read().minScale, 90);
    field('scale-mode').value = 'manual';
    assert.throws(() => settings.read(), /scale range/);
});

test('header and footer text is saved independently and reset for older documents', () => {
    const { settings, field } = controls();
    for (const [id, value] of Object.entries({
        width: 210,
        height: 297,
        margin: 0,
        'table-min-rows': 3,
    })) {
        field(id).valueAsNumber = value;
    }
    field('scale-mode').value = 'auto';
    const saved = {
        'page-header': true,
        'page-header-text': '**Report {page}**  \nInternal',
        'page-footer': false,
        'page-footer-text': 'Internal',
    };
    settings.restore(saved);
    assert.equal(settings.read().pageHeader, saved['page-header-text']);
    assert.equal(settings.read().pageFooter, '');
    assert.equal(field('page-header-text').disabled, false);
    assert.equal(field('page-footer-text').disabled, true);
    for (const [id, value] of Object.entries(saved)) {
        assert.equal(settings.capture()[id], value);
    }
    settings.restore({});
    assert.equal(settings.read().pageHeader, '');
    assert.equal(field('page-header-text').value, '');
    assert.equal(field('page-footer-text').value, '');
});
