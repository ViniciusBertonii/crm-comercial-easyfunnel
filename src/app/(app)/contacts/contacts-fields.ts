// src/app/(app)/contacts/contacts-fields.ts
//
// Extraído de `contacts-list-client.tsx` (Client Component) porque a página (Server Component)
// precisa desses valores em runtime, não só do componente para renderizar. Num Server Component,
// importar um valor exportado de um módulo `'use client'` não devolve o valor real: devolve uma
// referência de cliente (útil só para JSX), então `SORTABLE_FIELDS.includes(...)` quebrava com
// "sortableFields.includes is not a function". Ver node_modules/next/dist/docs/01-app/02-guides/
// server-and-client-boundary.md — "A Server Component that imports a Client Component receives a
// client reference instead of the function." Este arquivo não tem `'use client'`, então cruza a
// fronteira normalmente para os dois lados (página e componente).
import type { ColumnConfig } from '@/components/entity-table/entity-table'
import type { FilterableField } from '@/components/entity-table/filter-builder'

export const BASE_COLUMNS: Omit<ColumnConfig, 'render'>[] = [
  { key: 'name', label: 'Nome', sortable: true },
  { key: 'email', label: 'E-mail', sortable: true },
  { key: 'phone', label: 'Telefone' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'position', label: 'Cargo' },
  { key: 'tags', label: 'Tags' },
]

export const FILTERABLE_FIELDS: FilterableField[] = [
  { key: 'name', label: 'Nome', type: 'text' },
  { key: 'email', label: 'E-mail', type: 'text' },
  { key: 'position', label: 'Cargo', type: 'text' },
]

/** Colunas que a tabela permite ordenar — usada também para validar o `sort` vindo da URL. */
export const SORTABLE_FIELDS = BASE_COLUMNS.filter((c) => c.sortable).map((c) => c.key)
