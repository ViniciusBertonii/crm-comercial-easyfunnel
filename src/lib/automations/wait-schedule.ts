import { DateTime } from 'luxon'

// Os 4 modos de espera de um passo `wait` (ver `esperaSchema` em `steps.ts`).
// Esta fase (Task 2) resolve `duration` e `specific_date`. `recurring` e
// `appointment` entram nas Tasks 3 e 4, no mesmo arquivo — a estrutura de
// `switch` abaixo já está pronta para os novos `case`s.
export type WaitResolution =
  | { kind: 'time'; resumeAt: string }
  | { kind: 'exit' }
  | { kind: 'continue' }

export type WaitOptions = {
  now: string
  timezone: string
  appointmentStartsAt?: string | null
}

// `now` vem por parâmetro de propósito: é o que torna virada de mês, de ano e
// fuso testáveis sem mexer no relógio do processo.
export function resolveWaitUntil(attributes: Record<string, unknown>, options: WaitOptions): WaitResolution {
  const agora = DateTime.fromISO(options.now, { zone: options.timezone })
  if (!agora.isValid) throw new Error(`"now" inválido: ${options.now}`)

  switch (attributes.mode) {
    case 'duration': {
      const valor = Number(attributes.value)
      const unidade = String(attributes.unit)
      const alvo = agora.plus({ [unidade]: valor })
      return { kind: 'time', resumeAt: alvo.toUTC().toISO()! }
    }
    case 'specific_date': {
      const alvo = DateTime.fromISO(String(attributes.date), { zone: options.timezone })
      if (!alvo.isValid) throw new Error(`Data inválida no passo de espera: ${String(attributes.date)}`)
      if (alvo <= agora) return attributes.ifPassed === 'exit' ? { kind: 'exit' } : { kind: 'continue' }
      return { kind: 'time', resumeAt: alvo.toUTC().toISO()! }
    }
    default:
      throw new Error(`Modo de espera não suportado nesta fase: ${String(attributes.mode)}`)
  }
}
