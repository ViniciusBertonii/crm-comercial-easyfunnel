import {
  Home, Users, Building2, Handshake, Filter, CheckSquare,
  Calendar, MessagesSquare, BarChart3, Target, Workflow, Package, Settings, Contact,
  type LucideIcon,
} from 'lucide-react'
import type { NavCounters } from '@/server/nav-counters'

export type NavCounterKey = keyof NavCounters
export type NavItem = { label: string; href: string; icon: LucideIcon; counter?: NavCounterKey }
export type NavGroup = { label: string; items: NavItem[] }

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Vendas',
    items: [
      { label: 'Início', href: '/', icon: Home },
      { label: 'Leads', href: '/leads', icon: Contact, counter: 'openLeads' },
      { label: 'Contatos', href: '/contacts', icon: Users },
      { label: 'Empresas', href: '/companies', icon: Building2 },
      { label: 'Negócios', href: '/deals', icon: Handshake },
      { label: 'Pipeline', href: '/pipeline', icon: Filter, counter: 'openDeals' },
    ],
  },
  {
    label: 'Atendimento',
    items: [
      { label: 'Conversas', href: '/conversations', icon: MessagesSquare, counter: 'unreadConversations' },
      { label: 'Tarefas', href: '/tasks', icon: CheckSquare, counter: 'tasksToday' },
      { label: 'Agenda', href: '/calendar', icon: Calendar },
    ],
  },
  {
    label: 'Gestão',
    items: [
      { label: 'Relatórios', href: '/reports', icon: BarChart3 },
      { label: 'Metas', href: '/goals', icon: Target },
      { label: 'Automações', href: '/automations', icon: Workflow },
      { label: 'Produtos', href: '/products', icon: Package },
    ],
  },
]

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((group) => group.items)

export const SETTINGS_ITEM: NavItem = { label: 'Configurações', href: '/settings', icon: Settings }
