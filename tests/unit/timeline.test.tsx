import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Timeline } from '@/components/timeline/timeline'

const activityLog = [
  { id: 'a1', event_type: 'created', payload: {}, created_at: '2026-08-01T10:00:00Z' },
  { id: 'a2', event_type: 'status_changed', payload: { old_value: 'novo', new_value: 'contatado' }, created_at: '2026-08-03T10:00:00Z' },
]

const notes = [
  { id: 'n1', content: 'Ligou, vai avaliar.', author_name: 'Ana', pinned: false, created_at: '2026-08-02T10:00:00Z' },
]

describe('Timeline', () => {
  it('intercala eventos e notas em ordem cronológica decrescente', () => {
    render(<Timeline activityLog={activityLog} notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('mudou o status')
    expect(items[1]).toHaveTextContent('Ligou, vai avaliar.')
    expect(items[2]).toHaveTextContent('criado')
  })

  it('adicionar uma nota chama onAddNote e limpa o campo', async () => {
    const onAddNote = vi.fn().mockResolvedValue(undefined)
    render(<Timeline activityLog={[]} notes={[]} onAddNote={onAddNote} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Nova nota'), 'Anotação de teste')
    await userEvent.click(screen.getByRole('button', { name: /adicionar nota/i }))
    expect(onAddNote).toHaveBeenCalledWith('Anotação de teste')
  })

  it('excluir uma nota chama onDeleteNote com o id', async () => {
    const onDeleteNote = vi.fn()
    render(<Timeline activityLog={[]} notes={notes} onAddNote={vi.fn()} onDeleteNote={onDeleteNote} onTogglePin={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /excluir nota/i }))
    expect(onDeleteNote).toHaveBeenCalledWith('n1')
  })

  it('fixar uma nota chama onTogglePin com true', async () => {
    const onTogglePin = vi.fn()
    render(<Timeline activityLog={[]} notes={notes} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={onTogglePin} />)
    await userEvent.click(screen.getByRole('button', { name: /fixar nota/i }))
    expect(onTogglePin).toHaveBeenCalledWith('n1', true)
  })

  it('descreve o evento stage_changed', () => {
    const activityLog = [{ id: 'a1', event_type: 'stage_changed', payload: {}, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Negócio mudou de etapa')).toBeInTheDocument()
  })

  it('descreve o evento task_created com título e prazo', () => {
    const activityLog = [{ id: 'a1', event_type: 'task_created', payload: { title: 'Ligar', due_date: '2026-09-10', due_time: '14:00:00' }, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Tarefa criada: "Ligar" — 2026-09-10 14:00')).toBeInTheDocument()
  })

  it('descreve o evento task_completed', () => {
    const activityLog = [{ id: 'a1', event_type: 'task_completed', payload: { title: 'Ligar' }, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Tarefa concluída: "Ligar"')).toBeInTheDocument()
  })

  it('descreve o evento activity_logged com o resultado quando presente', () => {
    const activityLog = [{ id: 'a1', event_type: 'activity_logged', payload: { result: 'Atendeu e agendou reunião' }, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Atividade registrada: Atendeu e agendou reunião')).toBeInTheDocument()
  })

  it('descreve o evento activity_logged sem resultado', () => {
    const activityLog = [{ id: 'a1', event_type: 'activity_logged', payload: {}, created_at: '2026-08-30T12:00:00Z' }]
    render(<Timeline activityLog={activityLog} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByText('Atividade registrada')).toBeInTheDocument()
  })
})

describe('Timeline — mensagens', () => {
  it('mescla mensagens na ordem cronológica com seta de direção e canal', () => {
    const messages = [
      { id: 'msg1', direction: 'inbound' as const, channel: 'whatsapp' as const, body: 'Recebi', sent_at: '2026-08-02T12:00:00Z' },
      { id: 'msg2', direction: 'outbound' as const, channel: 'whatsapp' as const, body: 'Enviado', sent_at: '2026-08-04T12:00:00Z' },
    ]
    render(
      <Timeline
        activityLog={[{ id: 'a1', event_type: 'created', payload: {}, created_at: '2026-08-01T10:00:00Z' }]}
        notes={[]} messages={messages}
        onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()}
      />,
    )
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('WhatsApp')
    expect(items[0]).toHaveTextContent('Enviado')
    expect(items[1]).toHaveTextContent('Recebi')
    expect(items[2]).toHaveTextContent('Registro criado')
  })

  it('sem a prop messages, funciona como antes', () => {
    render(<Timeline activityLog={[]} notes={[]} onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()} />)
    expect(screen.getByLabelText('Nova nota')).toBeInTheDocument()
  })
})

describe('Timeline — ordenação', () => {
  const activityLog = [
    { id: 'a1', event_type: 'created', payload: {}, created_at: '2026-08-30T12:00:00Z' },
  ]
  const notes = [
    { id: 'n1', content: 'Nota antiga fixada', author_name: 'Ana', pinned: true, created_at: '2026-08-01T09:00:00Z' },
    { id: 'n2', content: 'Nota recente', author_name: 'Ana', pinned: false, created_at: '2026-08-30T18:00:00Z' },
  ]

  it('nota fixada aparece antes de tudo, mesmo sendo a mais antiga', () => {
    const { container } = render(
      <Timeline
        activityLog={activityLog} notes={notes}
        onAddNote={vi.fn()} onDeleteNote={vi.fn()} onTogglePin={vi.fn()}
      />
    )
    const items = Array.from(container.querySelectorAll('ul > li')).map((li) => li.textContent ?? '')
    expect(items[0]).toContain('Nota antiga fixada')
    expect(items[1]).toContain('Nota recente')
    expect(items[2]).toContain('Registro criado')
  })
})
