const template = (
    id,
    name,
    font,
    ink,
    heading,
    accent,
    tint,
    border,
    background = '#ffffff',
    tone = 'light',
) => ({
    id,
    name,
    tone,
    css: `/* ${name} — customize any document rule below. */
.document {
  font-family: ${font};
  text-align: justify;
  --doc-ink: ${ink};
  --doc-heading: ${heading};
  --doc-accent: ${accent};
  --doc-tint: ${tint};
  --doc-border: ${border};
}

.document table {
  text-align: left;
}

html[data-preview-mode='html'], .sheet, #html-preview {
  background: ${background};
}

/* Manual break: <div class="page-break"></div> */`,
});
export const CSS_TEMPLATES = Object.freeze([
    template(
        'grayscale',
        'Grayscale · modern sans',
        'Arial, Helvetica, sans-serif',
        '#333333',
        '#181818',
        '#555555',
        '#f3f3f3',
        '#d9d9d9',
    ),
    template(
        'editorial',
        'Editorial · grayscale serif',
        "Georgia, 'Times New Roman', serif",
        '#303030',
        '#111111',
        '#505050',
        '#f5f5f5',
        '#d6d6d6',
    ),
    template(
        'technical',
        'Technical · monochrome mono',
        "Consolas, 'Liberation Mono', monospace",
        '#303030',
        '#151515',
        '#555555',
        '#f2f2f2',
        '#d0d0d0',
    ),
    template(
        'ocean',
        'Ocean · blue serif',
        "Georgia, 'Times New Roman', serif",
        '#283a4b',
        '#153c62',
        '#28688a',
        '#edf5fa',
        '#c9dce9',
    ),
    template(
        'indigo',
        'Indigo · clean sans',
        "'Segoe UI', Arial, sans-serif",
        '#34374a',
        '#33366b',
        '#65589a',
        '#f1eff8',
        '#d9d5eb',
    ),
    template(
        'terracotta',
        'Terracotta · warm serif',
        'Cambria, Georgia, serif',
        '#463b34',
        '#6b3e2b',
        '#975b40',
        '#faf3ed',
        '#e4d4c8',
    ),
    template(
        'midnight',
        'Midnight · dark blue sans',
        "'Segoe UI', Arial, sans-serif",
        '#d5deeb',
        '#edf3ff',
        '#9ab7e5',
        '#1c2a40',
        '#3c4e68',
        '#121c2b',
        'dark',
    ),
    template(
        'charcoal',
        'Charcoal · dark neutral mono',
        "Consolas, 'Liberation Mono', monospace",
        '#dedede',
        '#fafafa',
        '#b7c9ba',
        '#2b2e2c',
        '#4b514d',
        '#1c1e1d',
        'dark',
    ),
    template(
        'ember',
        'Ember · dark warm serif',
        'Cambria, Georgia, serif',
        '#ebdacb',
        '#fff0de',
        '#edb18b',
        '#392c28',
        '#665047',
        '#241c19',
        'dark',
    ),
    template(
        'parchment',
        'Parchment · cream book serif',
        "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
        '#493f32',
        '#34291d',
        '#805522',
        '#eee4cf',
        '#cdbd9e',
        '#faf5e9',
    ),
    template(
        'botanical',
        'Botanical · soft green sans',
        "'Segoe UI', Arial, sans-serif",
        '#2e4438',
        '#193b2b',
        '#376b4d',
        '#e4eee3',
        '#b6ccb8',
        '#f4f8f1',
    ),
    template(
        'plum',
        'Plum · dark violet serif',
        "Georgia, 'Times New Roman', serif",
        '#e7ddeb',
        '#f8edf9',
        '#d4a5cf',
        '#35283f',
        '#614a6c',
        '#211a29',
        'dark',
    ),
    template(
        'forest',
        'Forest · dark green sans',
        "'Segoe UI', Arial, sans-serif",
        '#d5e5da',
        '#edf8ef',
        '#9bceac',
        '#20392d',
        '#3d6050',
        '#13271e',
        'dark',
    ),
    template(
        'terminal',
        'Terminal · dark amber monospace',
        "Consolas, 'Liberation Mono', monospace",
        '#e8d9b7',
        '#fff0c9',
        '#e5bc6b',
        '#332e22',
        '#60543b',
        '#211e17',
        'dark',
    ),
]);
export const DEFAULT_TEMPLATE = CSS_TEMPLATES[0];
