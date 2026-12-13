const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
export const formatVnd = value => vnd.format(value);

export function printTableDocument(title, content) {
    const frame = document.createElement('iframe');
    frame.title = title;
    Object.assign(frame.style, { position: 'fixed', width: '1px', height: '1px', border: 0, opacity: 0 });
    document.body.append(frame);
    const doc = frame.contentDocument;
    doc.title = title;
    doc.body.style.cssText = 'font: 16px Arial; padding: 32px; white-space: pre-wrap';
    const heading = doc.createElement('h1');
    heading.textContent = title;
    doc.body.append(heading, content);
    frame.contentWindow.addEventListener('afterprint', () => frame.remove(), { once: true });
    frame.contentWindow.focus();
    frame.contentWindow.print();
}
