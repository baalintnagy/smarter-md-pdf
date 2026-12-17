export function openColorPanel(picker, apply) {
    const original = picker.value;
    const panel = document.createElement('div');
    panel.className = 'color-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'CSS color picker');
    const canvas = document.createElement('canvas');
    canvas.width = 200;
    canvas.height = 140;
    canvas.setAttribute('aria-label', 'Color palette');
    const hue = document.createElement('input');
    hue.type = 'range';
    hue.min = '0';
    hue.max = '360';
    hue.setAttribute('aria-label', 'Color hue');
    const value = document.createElement('input');
    value.setAttribute('aria-label', 'Selected color');
    value.pattern = '#[0-9a-fA-F]{6}';
    value.required = true;
    value.value = original;
    const hint = document.createElement('small');
    hint.textContent = 'Double-click a color or click outside to apply.';
    const actions = document.createElement('div');
    actions.className = 'color-panel-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    const confirm = document.createElement('button');
    confirm.type = 'button';
    confirm.textContent = 'Apply';
    actions.append(cancel, confirm);
    panel.append(canvas, hue, value, hint, actions);
    document.body.append(panel);
    const rect = picker.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - 232))}px`;
    panel.style.top = `${Math.max(8, Math.min(rect.bottom + 6, innerHeight - panel.offsetHeight - 8))}px`;
    const context = canvas.getContext('2d');
    const rgb = original.match(/\w\w/g).map((part) => parseInt(part, 16) / 255);
    const max = Math.max(...rgb),
        min = Math.min(...rgb),
        delta = max - min;
    let h =
        delta === 0
            ? 0
            : max === rgb[0]
              ? ((rgb[1] - rgb[2]) / delta) % 6
              : max === rgb[1]
                ? (rgb[2] - rgb[0]) / delta + 2
                : (rgb[0] - rgb[1]) / delta + 4;
    h = (h * 60 + 360) % 360;
    let saturation = max === 0 ? 0 : delta / max;
    let brightness = max;
    hue.value = String(h);
    const draw = () => {
        context.fillStyle = `hsl(${hue.value} 100% 50%)`;
        context.fillRect(0, 0, 200, 140);
        const white = context.createLinearGradient(0, 0, 200, 0);
        white.addColorStop(0, '#fff');
        white.addColorStop(1, '#ffffff00');
        context.fillStyle = white;
        context.fillRect(0, 0, 200, 140);
        const black = context.createLinearGradient(0, 0, 0, 140);
        black.addColorStop(0, '#00000000');
        black.addColorStop(1, '#000');
        context.fillStyle = black;
        context.fillRect(0, 0, 200, 140);
    };
    const choose = () => {
        const channels = context.getImageData(
            Math.min(199, Math.round(saturation * 200)),
            Math.min(139, Math.round((1 - brightness) * 140)),
            1,
            1,
        ).data;
        const hexChannels = Array.from(channels.slice(0, 3), (channel) =>
            channel.toString(16).padStart(2, '0'),
        );
        value.value = `#${hexChannels.join('')}`;
        picker.value = value.value;
    };
    draw();
    hue.addEventListener('input', () => {
        draw();
        choose();
    });
    const pick = (event) => {
        const bounds = canvas.getBoundingClientRect();
        saturation = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
        brightness = 1 - Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
        choose();
    };
    canvas.addEventListener('pointerdown', (event) => {
        canvas.setPointerCapture(event.pointerId);
        pick(event);
    });
    canvas.addEventListener('pointermove', (event) => {
        if (canvas.hasPointerCapture(event.pointerId)) {
            pick(event);
        }
    });
    value.addEventListener('input', () => {
        if (/^#[\da-f]{6}$/i.test(value.value)) {
            picker.value = value.value;
        }
    });
    let closed = false;
    const close = (commit) => {
        if (closed) {
            return;
        }
        if (commit && !value.reportValidity()) {
            return;
        }
        closed = true;
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('keydown', keyboard, true);
        panel.remove();
        if (commit) {
            apply();
        } else {
            picker.value = original;
            picker.focus({ preventScroll: true });
        }
    };
    const outside = (event) => {
        if (!panel.contains(event.target) && event.target !== picker) {
            close(true);
        }
    };
    const keyboard = (event) => {
        if (event.key === 'Escape' || event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            close(event.key === 'Enter');
        }
    };
    panel.addEventListener('dblclick', () => close(true));
    cancel.addEventListener('click', () => close(false));
    confirm.addEventListener('click', () => close(true));
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', keyboard, true);
    value.focus();
    return () => close(false);
}
