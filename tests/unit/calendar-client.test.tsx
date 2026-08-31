// tests/unit/calendar-client.test.tsx
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CalendarClient } from '@/app/(app)/calendar/calendar-client'

const createTask = vi.fn()
const updateTask = vi.fn()
vi.mock('@/server/tasks.actions', () => ({
  createTask: (...args: unknown[]) => createTask(...args),
  updateTask: (...args: unknown[]) => updateTask(...args),
}))
const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: routerRefresh, push: vi.fn() }) }))

const baseProps = {
  organizationId: 'org-1',
  events: [{ id: 'ev-1', taskId: 'task-1', title: 'Reunião com Ana', type: 'meeting' as const, startsAt: '2026-09-10T14:00:00' }],
  tasksById: { 'task-1': { title: 'Reunião com Ana', type: 'meeting' as const, priority: 'medium' as const, owner_id: null } },
  owners: [{ id: 'user-1', name: 'Ana' }],
  initialReferenceDate: '2026-09-01',
}

describe('CalendarClient', () => {
  // Achado 5 da revisão final da Fase 3: desde essa correção, o componente roda um `useEffect`
  // que substitui `referenceDate` pelo "hoje" real do relógio do navegador assim que monta (ver
  // teste dedicado mais abaixo). Sem fixar o relógio do sistema aqui, esse efeito rodaria com a
  // data real da máquina que executa a suíte — quase sempre diferente de "2026-09-01" — e
  // quebraria todos os testes abaixo que dependem do calendário mostrar setembro/2026. Fixamos o
  // relógio exatamente em `initialReferenceDate` para que o efeito seja um no-op nesses testes.
  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 8, 1, 12, 0, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('clicar num slot vazio e submeter cria uma tarefa com a data/hora do slot', async () => {
    createTask.mockResolvedValue({ ok: true, data: { id: 'task-2' } })
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    await userEvent.type(screen.getByLabelText('Título'), 'Novo evento')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Novo evento', due_date: '2026-09-15', due_time: '09:00',
    })))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('clicar num evento existente abre a tarefa de origem para edição', async () => {
    updateTask.mockResolvedValue({ ok: true, data: {} })
    render(<CalendarClient {...baseProps} />)
    // getByText com string exata falha aqui: o botão do evento no `<CalendarView>` (Task 15)
    // concatena horário + título em nós de texto irmãos ("14:00 Reunião com Ana"), então o
    // texto do nó nunca é exatamente "Reunião com Ana" — confirmado empiricamente rodando
    // `screen.debug()` sobre o botão do evento. Regex casa por substring dentro do texto
    // combinado sem exigir mudança na implementação do CalendarView.
    await userEvent.click(screen.getByText(/Reunião com Ana/))
    expect(screen.getByLabelText('Título')).toHaveValue('Reunião com Ana')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(updateTask).toHaveBeenCalledWith('task-1', expect.objectContaining({ title: 'Reunião com Ana' })))
  })

  it('alterna entre visualizações dia/semana/mês', async () => {
    render(<CalendarClient {...baseProps} />)
    expect(screen.getByRole('button', { name: 'Mês', pressed: true })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Dia' }))
    expect(screen.getByRole('button', { name: 'Dia', pressed: true })).toBeInTheDocument()
  })

  it('clicar em dois slots vazios diferentes em sequência mostra os dados do alvo mais recente, não do primeiro', async () => {
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    expect(screen.getByLabelText('Título')).toHaveValue('')
    // Fecha o diálogo (botão "Close" do Radix Dialog) antes de clicar no próximo slot — clicar
    // direto em um elemento por trás do overlay não é possível nem na app real nem no teste
    // (Radix aplica pointer-events: none no restante da árvore enquanto o Dialog está aberto).
    // O ponto do teste não é o clique atravessar o overlay, é confirmar que fechar e reabrir o
    // `<TaskFormDialog>` para um alvo diferente não deixa o formulário preso ao estado interno
    // inicializado no primeiro clique (mesmo bug da Task 14, sem a prop `key` o componente
    // nunca desmonta entre um fechamento e outro).
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    await userEvent.click(screen.getByLabelText('2026-09-20'))
    await userEvent.type(screen.getByLabelText('Título'), 'Evento do dia 20')
    await userEvent.click(screen.getByRole('button', { name: /salvar tarefa/i }))
    await waitFor(() => expect(createTask).toHaveBeenCalledWith('org-1', expect.objectContaining({
      title: 'Evento do dia 20', due_date: '2026-09-20', due_time: '09:00',
    })))
  })

  it('clicar em um slot vazio e depois em um evento existente mostra os dados do evento, não os do slot anterior', async () => {
    render(<CalendarClient {...baseProps} />)
    await userEvent.click(screen.getByLabelText('2026-09-15'))
    expect(screen.getByLabelText('Título')).toHaveValue('')
    await userEvent.click(screen.getByRole('button', { name: /close/i }))
    // getByText com string exata falha aqui: o botão do evento no `<CalendarView>` (Task 15)
    // concatena horário + título em nós de texto irmãos ("14:00 Reunião com Ana"), então o
    // texto do nó nunca é exatamente "Reunião com Ana" — confirmado empiricamente rodando
    // `screen.debug()` sobre o botão do evento. Regex casa por substring dentro do texto
    // combinado sem exigir mudança na implementação do CalendarView.
    await userEvent.click(screen.getByText(/Reunião com Ana/))
    await waitFor(() => expect(screen.getByLabelText('Título')).toHaveValue('Reunião com Ana'))
  })

  // Achado 5 da revisão final da Fase 3: `calendar/page.tsx` calcula `initialReferenceDate` com
  // `new Date()` num Server Component, que roda em UTC em produção — depois de ~21h no horário de
  // Brasília o servidor já "virou o dia" e a Agenda abriria no mês/dia errado até a virada real.
  // Reproduz exatamente o cenário da Task 1 (mesmo padrão de `tests/unit/dates.test.ts`): 22h
  // locais em America/Sao_Paulo (UTC-3) já é 01h UTC do dia seguinte, então um servidor UTC
  // calcularia "hoje" como 2026-09-01 — o valor propositalmente errado que simulamos via
  // `initialReferenceDate`, enquanto o relógio do "navegador" (mockado abaixo) ainda marca
  // 2026-08-31. Confirma que o componente se autocorrige para o dia local certo assim que monta.
  it('corrige sozinho o "hoje" para o dia local real quando o servidor (UTC) calculou o dia seguinte', async () => {
    const originalTz = process.env.TZ
    process.env.TZ = 'America/Sao_Paulo'
    try {
      vi.setSystemTime(new Date(2026, 7, 31, 22, 0, 0)) // 31/08/2026 22:00 local
      render(<CalendarClient {...baseProps} initialReferenceDate="2026-09-01" />)

      // A visão padrão é "Mês". Antes da correção, o grid mostraria setembro/2026 (a data errada
      // vinda do servidor) e a célula de 31/08 apareceria só como preenchimento do mês anterior
      // (`opacity-40`). Depois que o `useEffect` corrige `referenceDate` para 2026-08-31 (o "hoje"
      // real), o grid passa a mostrar agosto/2026 e essa mesma célula vira parte do mês corrente.
      await waitFor(() => expect(screen.getByLabelText('2026-08-31')).not.toHaveClass('opacity-40'))
    } finally {
      process.env.TZ = originalTz
    }
  })
})
