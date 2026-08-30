// tests/unit/company-combobox.test.tsx
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CompanyCombobox } from '@/components/companies/company-combobox'

const availableCompanies = [
  { id: 'co1', name: 'Acme Ltda' },
  { id: 'co2', name: 'Beta Comercio' },
]

describe('CompanyCombobox', () => {
  it('sem empresa selecionada, o gatilho mostra o placeholder', () => {
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId={null}
        onSelect={vi.fn()}
        onCreateCompany={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: /selecionar empresa/i })).toHaveTextContent(/selecionar empresa/i)
  })

  it('com empresa selecionada, o gatilho mostra o nome dela', () => {
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId="co2"
        onSelect={vi.fn()}
        onCreateCompany={vi.fn()}
      />
    )
    expect(screen.getByRole('button', { name: /selecionar empresa/i })).toHaveTextContent('Beta Comercio')
  })

  it('escolher uma empresa da lista chama onSelect com o id dela', async () => {
    const onSelect = vi.fn()
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId={null}
        onSelect={onSelect}
        onCreateCompany={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.click(screen.getByRole('option', { name: 'Acme Ltda' }))
    expect(onSelect).toHaveBeenCalledWith('co1')
  })

  it('digitar filtra as empresas pelo nome', async () => {
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId={null}
        onSelect={vi.fn()}
        onCreateCompany={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar empresa...'), 'beta')
    expect(screen.getByRole('option', { name: 'Beta Comercio' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Acme Ltda' })).not.toBeInTheDocument()
  })

  it('digitar um nome sem correspondência oferece criar empresa e seleciona a criada', async () => {
    const onCreateCompany = vi.fn().mockResolvedValue({ id: 'co3', name: 'Nova Empresa' })
    const onSelect = vi.fn()
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId={null}
        onSelect={onSelect}
        onCreateCompany={onCreateCompany}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar empresa...'), 'Nova Empresa')
    await userEvent.click(screen.getByRole('option', { name: /criar empresa "nova empresa"/i }))
    expect(onCreateCompany).toHaveBeenCalledWith('Nova Empresa')
    expect(onSelect).toHaveBeenCalledWith('co3')
  })

  it('não oferece criar quando o texto digitado já é uma empresa existente', async () => {
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId={null}
        onSelect={vi.fn()}
        onCreateCompany={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar empresa...'), 'Acme Ltda')
    expect(screen.queryByRole('option', { name: /criar empresa/i })).not.toBeInTheDocument()
  })

  it('erro ao criar empresa mostra mensagem e não chama onSelect', async () => {
    const onCreateCompany = vi.fn().mockRejectedValue(new Error('falhou'))
    const onSelect = vi.fn()
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId={null}
        onSelect={onSelect}
        onCreateCompany={onCreateCompany}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /selecionar empresa/i }))
    await userEvent.type(screen.getByPlaceholderText('Buscar ou criar empresa...'), 'Nova Empresa')
    await userEvent.click(screen.getByRole('option', { name: /criar empresa "nova empresa"/i }))
    expect(await screen.findByText('Não foi possível criar a empresa.')).toBeInTheDocument()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('limpar a seleção chama onSelect com null', async () => {
    const onSelect = vi.fn()
    render(
      <CompanyCombobox
        availableCompanies={availableCompanies}
        selectedCompanyId="co1"
        onSelect={onSelect}
        onCreateCompany={vi.fn()}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: /remover empresa/i }))
    expect(onSelect).toHaveBeenCalledWith(null)
  })
})
