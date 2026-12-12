/** Imprime únicamente el informe seleccionado y conserva los estilos de Angular. */
export function printReport(source: HTMLElement): void {
  const copy = source.cloneNode(true) as HTMLElement;
  copy.classList.add('eco-print-copy');
  copy.setAttribute('inert', '');
  copy.querySelectorAll('button:not(.fee-month), .material-icons-outlined, .fee-copy-status').forEach(el => el.remove());
  document.body.append(copy);
  try {
    window.print();
  } finally {
    copy.remove();
  }
}
