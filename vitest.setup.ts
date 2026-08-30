import '@testing-library/jest-dom/vitest'

// jsdom não implementa ResizeObserver; o primitivo `cmdk` (usado pelo
// CommandPalette) o utiliza incondicionalmente para medir a lista.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
}

// jsdom também não implementa scrollIntoView, usado pelo `cmdk` ao
// navegar entre itens com o teclado.
if (typeof Element.prototype.scrollIntoView === 'undefined') {
  Element.prototype.scrollIntoView = function scrollIntoView() {}
}
