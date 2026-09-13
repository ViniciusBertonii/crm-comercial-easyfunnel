import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'

const PILULA_OU_RAIO_GRANDE = /\brounded-(full|xl|2xl|3xl|4xl|\[)/

describe('primitivos na pele da Fase V', () => {
  it('botão principal usa destaque e nenhum raio grande', () => {
    render(<Button>Salvar</Button>)
    const cls = screen.getByRole('button', { name: 'Salvar' }).className
    expect(cls).toContain('bg-destaque')
    expect(cls).toContain('text-sobre-destaque')
    expect(cls).not.toMatch(PILULA_OU_RAIO_GRANDE)
  })

  it('botão secundário é contorno em linha-forte', () => {
    render(<Button variant="outline">Cancelar</Button>)
    const cls = screen.getByRole('button', { name: 'Cancelar' }).className
    expect(cls).toContain('border-linha-forte')
    expect(cls).not.toContain('bg-destaque')
  })

  it('botão de perigo usa alerta', () => {
    render(<Button variant="destructive">Excluir</Button>)
    expect(screen.getByRole('button', { name: 'Excluir' }).className).toContain('text-alerta')
  })

  it('campo usa superficie e linha-forte, sem raio grande', () => {
    render(<Input aria-label="Nome" />)
    const cls = screen.getByLabelText('Nome').className
    expect(cls).toContain('bg-superficie')
    expect(cls).toContain('border-linha-forte')
    expect(cls).not.toMatch(PILULA_OU_RAIO_GRANDE)
  })

  it('avatar é quadrado', () => {
    const { container } = render(<Avatar><AvatarFallback>MA</AvatarFallback></Avatar>)
    expect(container.innerHTML).not.toContain('rounded-full')
  })
})
