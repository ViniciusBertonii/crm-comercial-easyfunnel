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

  const resultado = resolverPorModo(attributes, options, agora)

  // Ponto único de saída: a janela de horário comercial se aplica a qualquer
  // um dos 4 modos, então é empurrada aqui em vez de duplicada em cada `case`.
  if (resultado.kind !== 'time') return resultado
  const janela = (attributes as { businessWindow?: { weekdays: number[]; start: string; end: string } }).businessWindow
  if (!janela) return resultado
  return { kind: 'time', resumeAt: applyBusinessWindow(resultado.resumeAt, janela, options.timezone) }
}

function resolverPorModo(attributes: Record<string, unknown>, options: WaitOptions, agora: DateTime): WaitResolution {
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
    case 'recurring': {
      const [hora, minuto] = String(attributes.time).split(':').map(Number)
      const base = agora.set({ hour: hora, minute: minuto, second: 0, millisecond: 0 })
      const alvo = proximaOcorrencia(attributes, base, agora)
      return { kind: 'time', resumeAt: alvo.toUTC().toISO()! }
    }
    case 'appointment': {
      if (!options.appointmentStartsAt) return { kind: 'exit' }
      const inicio = DateTime.fromISO(options.appointmentStartsAt, { zone: options.timezone })
      if (!inicio.isValid) return { kind: 'exit' }
      const passo = { [String(attributes.offsetUnit)]: Number(attributes.offsetValue) }
      const alvo =
        attributes.offsetDirection === 'before' ? inicio.minus(passo)
        : attributes.offsetDirection === 'after' ? inicio.plus(passo)
        : inicio
      if (alvo <= agora) return { kind: 'continue' }
      return { kind: 'time', resumeAt: alvo.toUTC().toISO()! }
    }
    default:
      throw new Error(`Modo de espera não suportado nesta fase: ${String(attributes.mode)}`)
  }
}

// Empurra `resumeAtIso` para dentro da janela comercial (dias da semana e
// horário `start`–`end`, no fuso informado). Madrugada empurra para a
// abertura do mesmo dia; depois do expediente ou fora dos dias permitidos
// empurra para a abertura do próximo dia útil.
export function applyBusinessWindow(
  resumeAtIso: string,
  window: { weekdays: number[]; start: string; end: string },
  timezone: string,
): string {
  const [horaInicio, minutoInicio] = window.start.split(':').map(Number)
  const [horaFim, minutoFim] = window.end.split(':').map(Number)
  let instante = DateTime.fromISO(resumeAtIso, { zone: timezone })

  // No máximo 8 saltos: cobre o pior caso (cair num fim de semana longo) sem
  // risco de laço infinito por configuração absurda.
  for (let tentativa = 0; tentativa < 8; tentativa++) {
    const abertura = instante.set({ hour: horaInicio, minute: minutoInicio, second: 0, millisecond: 0 })
    const fechamento = instante.set({ hour: horaFim, minute: minutoFim, second: 0, millisecond: 0 })

    if (!window.weekdays.includes(instante.weekday)) {
      instante = instante.plus({ days: 1 }).set({ hour: horaInicio, minute: minutoInicio, second: 0, millisecond: 0 })
      continue
    }
    if (instante < abertura) return abertura.toUTC().toISO()!
    if (instante > fechamento) {
      instante = instante.plus({ days: 1 }).set({ hour: horaInicio, minute: minutoInicio, second: 0, millisecond: 0 })
      continue
    }
    return instante.toUTC().toISO()!
  }
  // Nunca deveria chegar aqui: o schema em `steps.ts` recusa `start >= end`
  // na gravação, então uma janela que ainda force 8 saltos sem resolver é
  // configuração impossível escapando da validação — melhor estourar alto
  // do que devolver um instante 9 dias à frente em silêncio.
  throw new Error('Não foi possível resolver a janela de horário comercial — configuração inválida.')
}

// Calcula a próxima ocorrência de uma espera `recurring`, sempre estritamente
// após `agora` (nunca retorna o próprio instante atual).
function proximaOcorrencia(attributes: Record<string, unknown>, base: DateTime, agora: DateTime): DateTime {
  if (attributes.frequency === 'weekly') {
    const dias = (attributes.weekdays as number[] | undefined) ?? []
    if (dias.length === 0) throw new Error('Espera semanal exige ao menos um dia da semana.')
    // Luxon: weekday 1 = segunda ... 7 = domingo, igual ao formato guardado.
    for (let adiante = 0; adiante <= 7; adiante++) {
      const candidato = base.plus({ days: adiante })
      if (dias.includes(candidato.weekday) && candidato > agora) return candidato
    }
    throw new Error('Não foi possível calcular a próxima ocorrência semanal.')
  }

  if (attributes.frequency === 'monthly') {
    for (let adiante = 0; adiante <= 12; adiante++) {
      const mes = base.plus({ months: adiante })
      const candidato = attributes.nthWeekday
        ? enesimoDiaDaSemana(mes, attributes.nthWeekday as { nth: string; weekday: number }, base)
        : // `Math.min` faz o dia 31 cair no último dia de meses curtos, em vez
          // de transbordar para o mês seguinte.
          mes.set({ day: Math.min(Number(attributes.monthDay), mes.daysInMonth!) })
      if (candidato > agora) return candidato
    }
    throw new Error('Não foi possível calcular a próxima ocorrência mensal.')
  }

  if (attributes.frequency === 'yearly') {
    for (let adiante = 0; adiante <= 1; adiante++) {
      const ano = base.plus({ years: adiante }).set({ month: Number(attributes.month) })
      const candidato = ano.set({ day: Math.min(Number(attributes.monthDay), ano.daysInMonth!) })
      if (candidato > agora) return candidato
    }
    throw new Error('Não foi possível calcular a próxima ocorrência anual.')
  }

  throw new Error(`Frequência desconhecida: ${String(attributes.frequency)}`)
}

// Resolve regras "enésimo dia da semana do mês" (ex.: 4ª segunda-feira) e
// "última" ocorrência, herdando o horário calculado em `base`.
function enesimoDiaDaSemana(mes: DateTime, regra: { nth: string; weekday: number }, base: DateTime): DateTime {
  const primeiro = mes.set({ day: 1 })
  const ultimo = mes.set({ day: mes.daysInMonth! })
  const comHorario = (d: DateTime) => d.set({ hour: base.hour, minute: base.minute, second: 0, millisecond: 0 })

  if (regra.nth === 'last') {
    for (let dia = ultimo.day; dia >= 1; dia--) {
      const candidato = mes.set({ day: dia })
      if (candidato.weekday === regra.weekday) return comHorario(candidato)
    }
    throw new Error('Mês sem o dia da semana pedido — impossível.')
  }

  const enesimo = Number(regra.nth)
  let encontrados = 0
  for (let dia = primeiro.day; dia <= ultimo.day; dia++) {
    const candidato = mes.set({ day: dia })
    if (candidato.weekday === regra.weekday) {
      encontrados++
      if (encontrados === enesimo) return comHorario(candidato)
    }
  }
  // Mês sem a 5ª ocorrência pedida: cai no último dia da semana equivalente.
  return enesimoDiaDaSemana(mes, { nth: 'last', weekday: regra.weekday }, base)
}
