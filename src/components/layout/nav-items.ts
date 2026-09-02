import {
  Home, Users, Building2, Handshake, KanbanSquare, CheckSquare,
  Calendar, MessagesSquare, BarChart3, Target, Workflow, Package, Settings, Contact,
  type LucideIcon,
} from 'lucide-react'

export type NavItem = { label: string; href: string; icon: LucideIcon }

export const NAV_ITEMS: NavItem[] = [
  { label: 'Início', href: '/', icon: Home },
  { label: 'Leads', href: '/leads', icon: Contact },
  { label: 'Contatos', href: '/contacts', icon: Users },
  { label: 'Empresas', href: '/companies', icon: Building2 },
  { label: 'Negócios', href: '/deals', icon: Handshake },
  { label: 'Pipeline', href: '/pipeline', icon: KanbanSquare },
  { label: 'Tarefas', href: '/tasks', icon: CheckSquare },
  { label: 'Agenda', href: '/calendar', icon: Calendar },
  { label: 'Conversas', href: '/conversations', icon: MessagesSquare },
  { label: 'Relatórios', href: '/reports', icon: BarChart3 },
  { label: 'Metas', href: '/goals', icon: Target },
  { label: 'Automações', href: '/automations', icon: Workflow },
  { label: 'Produtos', href: '/products', icon: Package },
]

export const SETTINGS_ITEM: NavItem = { label: 'Configurações', href: '/settings', icon: Settings }
