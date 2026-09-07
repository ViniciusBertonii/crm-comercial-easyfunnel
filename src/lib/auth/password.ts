// Regras espelhadas da configuração de Auth do projeto no Supabase (mínimo de 8 caracteres
// com maiúscula, minúscula, dígito e símbolo). Validar aqui é redundante em segurança — quem
// manda é o servidor — mas não em produto: o erro do Supabase para senha recusada vem em
// inglês e genérico ("Password should contain at least one character of each..."), e o usuário
// ficava sem saber o que corrigir.
export const PASSWORD_MIN_LENGTH = 8

export const PASSWORD_RULES = [
  'Pelo menos 8 caracteres',
  'Uma letra maiúscula e uma minúscula',
  'Um número',
  'Um símbolo (por exemplo: ! @ # $ %)',
] as const

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`
  }
  if (!/[a-z]/.test(password)) return 'A senha precisa ter pelo menos uma letra minúscula.'
  if (!/[A-Z]/.test(password)) return 'A senha precisa ter pelo menos uma letra maiúscula.'
  if (!/[0-9]/.test(password)) return 'A senha precisa ter pelo menos um número.'
  if (!/[^a-zA-Z0-9]/.test(password)) return 'A senha precisa ter pelo menos um símbolo.'
  return null
}

/**
 * Traduz o erro do GoTrue ao trocar a senha. Casado pelo `code` quando ele existe (estável
 * entre versões) e pela mensagem em inglês só como resgate.
 */
export function describePasswordUpdateError(error: { code?: string; message?: string } | null): string {
  if (!error) return ''
  const code = error.code ?? ''
  const message = (error.message ?? '').toLowerCase()

  if (code === 'weak_password' || message.includes('password should')) {
    return 'Essa senha não atende às regras: ' + PASSWORD_RULES.join('; ').toLowerCase() + '.'
  }
  if (code === 'same_password' || message.includes('should be different')) {
    return 'A nova senha precisa ser diferente da anterior.'
  }
  // O Supabase recusa senhas que aparecem em vazamentos conhecidos (leaked password protection).
  if (message.includes('pwned') || message.includes('data breach') || message.includes('leaked')) {
    return 'Essa senha apareceu em vazamentos de dados conhecidos. Escolha outra.'
  }
  if (code === 'session_not_found' || code === 'session_expired' || message.includes('session')) {
    return 'Seu link expirou. Peça um novo link para definir a senha.'
  }
  if (code === 'over_request_rate_limit' || message.includes('rate limit')) {
    return 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.'
  }
  return 'Não foi possível salvar a senha. Tente novamente.'
}
