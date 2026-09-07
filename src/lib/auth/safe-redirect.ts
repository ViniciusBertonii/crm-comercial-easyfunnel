/**
 * Reduz um destino vindo da query string a um caminho interno seguro — qualquer coisa que
 * possa virar URL absoluta ou protocol-relative volta para a raiz.
 */
export function safeRedirect(value: string | null): string {
  if (!value) return '/'
  // Navegadores removem tab/CR/LF antes de resolver a URL, então "/\t/evil.com"
  // vira "//evil.com" (protocol-relative) depois da normalização — precisa
  // ser removido antes da checagem, não depois.
  const normalized = value.replace(/[\t\n\r]/g, '')
  if (!/^\/(?!\/|\\)/.test(normalized)) return '/'
  return normalized
}
