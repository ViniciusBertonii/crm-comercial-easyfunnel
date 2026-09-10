import '@testing-library/jest-dom/vitest'

// O app fixa `TZ=America/Sao_Paulo` em `next.config.ts` (Fase 4), mas o Vitest roda fora do
// Next e herdava o fuso da máquina. Toda a lógica de "hoje/semana/mês" e os bucketBy* de
// relatório dependem do tempo local, então sem este pin um teste de data passa na máquina do
// dev (que está em São Paulo) e falha em CI/outra máquina — ou, pior, esconde um bug de fuso.
// Este projeto já teve 5 recorrências desse bug.
// `TZ_OVERRIDE` existe para o caso oposto: provar que uma conversão de fuso está CERTA e não
// apenas coincidente com o fuso fixado aqui. Rodando o arquivo com, por exemplo,
// `TZ_OVERRIDE=Asia/Tokyo npx vitest run <arquivo>`, um erro de conversão falha em vez de passar.
process.env.TZ = process.env.TZ_OVERRIDE ?? 'America/Sao_Paulo'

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
