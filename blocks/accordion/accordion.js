function onKeydown(e, block) {
  const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(e.key)) return;
  const labels = [...block.querySelectorAll('.accordion-item-label')];
  const idx = labels.indexOf(e.currentTarget);
  let next = idx;
  if (e.key === 'ArrowDown') next = (idx + 1) % labels.length;
  if (e.key === 'ArrowUp') next = (idx - 1 + labels.length) % labels.length;
  if (e.key === 'Home') next = 0;
  if (e.key === 'End') next = labels.length - 1;
  e.preventDefault();
  labels[next].focus();
}

export default function decorate(block) {
  [...block.children].forEach((row) => {
    const [label, body] = row.children;
    if (!label || !body) {
      row.remove();
      return;
    }
    const summary = document.createElement('summary');
    summary.className = 'accordion-item-label';
    summary.append(...label.childNodes);
    summary.addEventListener('keydown', (e) => onKeydown(e, block));
    body.className = 'accordion-item-body';
    const details = document.createElement('details');
    details.className = 'accordion-item';
    details.append(summary, body);
    row.replaceWith(details);
  });
}
