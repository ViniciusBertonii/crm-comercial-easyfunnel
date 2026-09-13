import { ACTION_BACKGROUNDS, CLASS_MAP, CONTEXT_CLASSES, LEGACY_COLOR_PATTERN } from './map'

export type Unresolved = { line: number; className: string }
export type ConvertResult = { output: string; replaced: number; unresolved: Unresolved[] }

// Separadores de token: espaço, aspas, crase, chaves, parênteses, vírgula, ponto e vírgula, < e >.
// Colchetes e `=` NÃO separam, para `data-[state=open]:bg-gray-50` continuar sendo um token só.
const TOKEN = /[^\s'"`{}(),;<>]+/g

type Parts = { variants: string; important: string; base: string; opacity: string }

function split(token: string): Parts {
  const lastColon = token.lastIndexOf(':')
  const variants = lastColon === -1 ? '' : token.slice(0, lastColon + 1)
  let rest = lastColon === -1 ? token : token.slice(lastColon + 1)
  const important = rest.startsWith('!') ? '!' : ''
  if (important) rest = rest.slice(1)
  const slash = rest.lastIndexOf('/')
  const hasOpacity = slash !== -1 && /^\d{1,3}$/.test(rest.slice(slash + 1))
  return {
    variants,
    important,
    base: hasOpacity ? rest.slice(0, slash) : rest,
    opacity: hasOpacity ? rest.slice(slash) : '',
  }
}

function isLegacyColor(base: string): boolean {
  LEGACY_COLOR_PATTERN.lastIndex = 0
  const match = LEGACY_COLOR_PATTERN.exec(base)
  // reseta também depois: LEGACY_COLOR_PATTERN é `g` e compartilhado (exportado de map.ts),
  // então um `lastIndex` não-zero vazaria para a próxima string testada — inclusive para
  // fora deste módulo, como no teste que reusa o mesmo regex diretamente.
  LEGACY_COLOR_PATTERN.lastIndex = 0
  return match !== null && match[0] === base
}

export function convertSource(source: string): ConvertResult {
  let replaced = 0
  const unresolved: Unresolved[] = []

  const output = source.split('\n').map((line, index) => {
    const tokens = line.match(TOKEN) ?? []
    const hasActionBackground = tokens.some((token) => ACTION_BACKGROUNDS.includes(split(token).base))

    return line.replace(TOKEN, (token) => {
      const { variants, important, base, opacity } = split(token)
      const mapped = CLASS_MAP[base]
      if (mapped) {
        replaced++
        // a opacidade original prevalece sobre a que a tabela eventualmente traga (ex.: bg-alerta/10)
        const target = opacity ? mapped.replace(/\/\d{1,3}$/, '') + opacity : mapped
        return `${variants}${important}${target}`
      }
      const contextual = CONTEXT_CLASSES[base]
      if (contextual && hasActionBackground) {
        replaced++
        return `${variants}${important}${contextual.withBackground}${opacity}`
      }
      if (contextual || isLegacyColor(base)) {
        unresolved.push({ line: index + 1, className: token })
      }
      return token
    })
  }).join('\n')

  return { output, replaced, unresolved }
}
