/** Keep the preview and sticky panels aligned with the workspace geometry. */
export function initializeWorkspaceLayout(document, window) {
    const $ = (id) => document.getElementById(id);
    // Anchor the desktop preview to its grid column independently of page scrolling.
    const previewColumn = $('preview-column');
    function positionPreview() {
        const bounds = previewColumn.getBoundingClientRect();
        const root = document.documentElement.style;
        root.setProperty('--preview-top', `${bounds.top + window.scrollY}px`);
        root.setProperty('--preview-left', `${bounds.left}px`);
        root.setProperty('--preview-width', `${bounds.width}px`);
    }
    const previewLayout = new ResizeObserver(positionPreview);
    previewLayout.observe(previewColumn);
    previewLayout.observe(document.querySelector('.workspace'));
    previewLayout.observe(document.querySelector('.app-header'));
    window.addEventListener('resize', positionPreview);
    positionPreview();

    // Keep sticky content below the header as its height changes on smaller screens.
    new ResizeObserver(([entry]) => {
        document.documentElement.style.setProperty(
            '--header-height',
            entry.target.getBoundingClientRect().height + 'px',
        );
    }).observe(document.querySelector('.app-header'));
}
