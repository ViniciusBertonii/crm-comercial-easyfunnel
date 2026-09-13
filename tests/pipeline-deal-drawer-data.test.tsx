import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { DealDrawerData } from '@/components/pipeline/deal-drawer-data'
import type { DealDetail } from '@/server/deal-detail'

/**
 * Cobre a seção "Campos personalizados" da coluna de dados (fix round 1 da Task 9): a
 * versão anterior mostrava só a contagem de campos configurados, sem os valores. Esses
 * testes provam a formatação por tipo e a regra "campo sem valor não aparece".
 */

const baseDeal = {
  id: 'd1', title: 'Contrato anual', value: 7000, stage_id: 's2', stage_name: 'Proposta',
  stage_entered_at: '2026-09-01T12:00:00.000Z',
  contact: null, company: { id: 'co1', name: 'Acme Ltda' },
  expected_close_date: '2026-10-10', probability: 60, source: 'Indicação', owner_id: null,
  created_at: '2026-08-01T12:00:00.000Z',
  tags: [],
}

function makeDetail(customFieldDefinitions: unknown[], customFieldValues: unknown[]): DealDetail {
  return {
    organizationId: 'org',
    deal: baseDeal,
    availableTags: [], availableCompanies: [], availableContacts: [], activityLog: [], notes: [],
    customFieldDefinitions,
    customFieldValues,
    openTasks: [],
    owners: [],
    timelineMessages: [],
  } as unknown as DealDetail
}

const now = new Date('2026-09-13T12:00:00.000Z')

describe('DealDrawerData — campos personalizados', () => {
  it('formata currency em reais', () => {
    const detail = makeDetail(
      [{ id: 'f1', name: 'Valor do contrato', field_type: 'currency', options: null }],
      [{ definition_id: 'f1', value: 12345.6 }],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByText('Valor do contrato')).toBeInTheDocument()
    expect(screen.getByText('R$ 12.345,60')).toBeInTheDocument()
  })

  it('formata date fatiando a string, sem trocar o dia (2026-01-01)', () => {
    const detail = makeDetail(
      [{ id: 'f2', name: 'Assinado em', field_type: 'date', options: null }],
      [{ definition_id: 'f2', value: '2026-01-01' }],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByText('01/01/2026')).toBeInTheDocument()
  })

  it('select mostra o rótulo da opção, não o valor cru', () => {
    const detail = makeDetail(
      [{
        id: 'f3', name: 'Segmento', field_type: 'select',
        options: [{ value: 'a', label: 'Varejo' }, { value: 'b', label: 'Indústria' }],
      }],
      [{ definition_id: 'f3', value: 'b' }],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByText('Indústria')).toBeInTheDocument()
    expect(screen.queryByText('b')).not.toBeInTheDocument()
  })

  it('checkbox aparece como Sim/Não', () => {
    const detail = makeDetail(
      [
        { id: 'f4', name: 'Contrato assinado', field_type: 'checkbox', options: null },
        { id: 'f5', name: 'Requer aprovação', field_type: 'checkbox', options: null },
      ],
      [
        { definition_id: 'f4', value: true },
        { definition_id: 'f5', value: false },
      ],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByText('Sim')).toBeInTheDocument()
    expect(screen.getByText('Não')).toBeInTheDocument()
  })

  it('campo sem valor não aparece', () => {
    const detail = makeDetail(
      [
        { id: 'f6', name: 'Com valor', field_type: 'text', options: null },
        { id: 'f7', name: 'Sem valor', field_type: 'text', options: null },
      ],
      [{ definition_id: 'f6', value: 'preenchido' }],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByText('Com valor')).toBeInTheDocument()
    expect(screen.queryByText('Sem valor')).not.toBeInTheDocument()
  })

  it('não mostra a seção quando nenhum campo tem valor', () => {
    const detail = makeDetail(
      [{ id: 'f8', name: 'Campo vazio', field_type: 'text', options: null }],
      [],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.queryByText('Campos personalizados')).not.toBeInTheDocument()
  })

  it('não mostra a seção quando a organização não tem definições de campo', () => {
    const detail = makeDetail([], [])
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.queryByText('Campos personalizados')).not.toBeInTheDocument()
  })

  it('multiselect junta os rótulos das opções escolhidas por vírgula', () => {
    const detail = makeDetail(
      [{
        id: 'f9', name: 'Interesses', field_type: 'multiselect',
        options: [{ value: 'x', label: 'Rede social' }, { value: 'y', label: 'E-mail' }, { value: 'z', label: 'SMS' }],
      }],
      [{ definition_id: 'f9', value: ['x', 'z'] }],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByText('Rede social, SMS')).toBeInTheDocument()
  })

  it('url e email viram link clicável com o texto do próprio valor', () => {
    const detail = makeDetail(
      [
        { id: 'f10', name: 'Site', field_type: 'url', options: null },
        { id: 'f11', name: 'E-mail alternativo', field_type: 'email', options: null },
      ],
      [
        { definition_id: 'f10', value: 'https://acme.com' },
        { definition_id: 'f11', value: 'contato@acme.com' },
      ],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByRole('link', { name: 'https://acme.com' })).toHaveAttribute('href', 'https://acme.com')
    expect(screen.getByRole('link', { name: 'contato@acme.com' })).toHaveAttribute('href', 'mailto:contato@acme.com')
  })

  it('datetime mostra data e hora a partir de um timestamptz de verdade', () => {
    const detail = makeDetail(
      [{ id: 'f12', name: 'Última reunião', field_type: 'datetime', options: null }],
      [{ definition_id: 'f12', value: '2026-03-05T14:30:00.000Z' }],
    )
    render(<DealDrawerData detail={detail} now={now} />)
    expect(screen.getByText('Última reunião')).toBeInTheDocument()
    // Não fixamos hora exata (depende do fuso local de quem roda o teste); só que a data e
    // a hora aparecem juntas, no formato pt-BR.
    expect(screen.getByText(/^\d{2}\/\d{2}\/2026 \d{2}:\d{2}$/)).toBeInTheDocument()
  })
})
