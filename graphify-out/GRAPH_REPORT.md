# Graph Report - CRM Comercial EasyFunnel  (2026-09-05)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 2171 nodes · 4786 edges · 169 communities (92 shown, 62 thin omitted)
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS · INFERRED: 6 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2cd04d21`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- lead-detail-client.tsx
- cn
- pipelines.actions.ts
- header.tsx
- goals.ts
- invitations.actions.ts
- deals-list-client.tsx
- automation-engine.ts
- deals.actions.ts
- dialog.tsx
- lib/reports/dashboard.ts
- contacts-list-client.tsx
- DealsListClient
- leads-list-client.tsx
- reports/layout.tsx
- teams.ts
- compilerOptions
- dependencies
- (app)/page.tsx
- server/reports/sellers.ts
- fetchAllRows
- server/conversations.ts
- filters.ts
- lib/conversations.ts
- chart.tsx
- server/reports/losses.ts
- devDependencies
- createClient
- calendar-client.tsx
- server/home.ts
- bulk-actions.actions.ts
- tasks-list-client.tsx
- organizations.ts
- components.json
- lib/reports/forecast.ts
- tasks.actions.ts
- node-config-dialog.tsx
- conversation-thread.tsx
- permissions.ts
- toCsv
- automation-graph.ts
- custom-fields-panel.tsx
- shared.ts
- server/reports/funnel.ts
- leads.actions.ts
- server/reports/pipeline.ts
- database.types.ts
- automations.ts
- automations-crud.test.ts
- lib/home.ts
- saved-views.actions.ts
- server/seed.ts
- companies.actions.ts
- conversations-shell.tsx
- Database
- custom-fields.actions.ts
- scripts
- automations.actions.ts
- notes.actions.ts
- sellers-view.tsx
- sources-view.tsx
- losses-view.tsx
- server/reports/forecast.ts
- leads-list-client.test.tsx
- checkDuplicates
- contacts.actions.ts
- tasks-list-client.test.tsx
- new-automation-client.tsx
- automations/page.tsx
- teams-client.test.tsx
- pipeline-view.tsx
- lead-detail-client.test.tsx
- forecast-view.tsx
- company-detail-client.test.tsx
- contact-detail-client.test.tsx
- contacts-list-client.test.tsx
- deal-detail-client.test.tsx
- middleware.ts
- automation-rpc-move-stage.test.ts
- integration/reports-pipeline.test.ts
- companies-list-client.test.tsx
- app/layout.tsx
- TaskFormDialog
- automation-jobs-enqueue.test.ts
- automations-schema.test.ts
- deal-stage-history-backfill.test.ts
- favorites.test.ts
- goals-schema.test.ts
- integration/home.test.ts
- integration/reports-dashboard.test.ts
- integration/reports-funnel.test.ts
- integration/reports-sources.test.ts
- role-visibility.test.ts
- teams-actions.test.ts
- teams-schema.test.ts
- conversation-side-panel.test.tsx
- deals-list-client.test.tsx
- ColumnManager
- activities.test.ts
- integration/activity-log.test.ts
- automation-rpc-create-alert.test.ts
- automation-rpc-create-deal.test.ts
- automation-rpc-create-task.test.ts
- automation-rpc-log-activity.test.ts
- automation-rpc-reassign.test.ts
- automation-rpc-tags.test.ts
- automation-rpc-update-field.test.ts
- calendar-events.test.ts
- companies.test.ts
- complete-task.test.ts
- integration/contacts.test.ts
- conversation-timeline.test.ts
- conversations-schema.test.ts
- convert-lead.test.ts
- cross-org-writes.test.ts
- custom-fields.test.ts
- deal-notes-and-activity.test.ts
- deal-stage-changed-payload.test.ts
- deal-stage-history.test.ts
- deal-tags.test.ts
- deals-stage-entered-at.test.ts
- integration/deals.test.ts
- leads.test.ts
- loss-reasons.test.ts
- messages-schema.test.ts
- move-deal-to-stage.test.ts
- notes.test.ts
- notifications-schema.test.ts
- notify-assigned-to-record.test.ts
- pipeline-stages-management.test.ts
- reschedule-task.test.ts
- rls-isolation.test.ts
- saved-views.test.ts
- tags.test.ts
- task-activity-timeline.test.ts
- tasks.test.ts
- daysInStageLabel
- tailwind.config.ts
- dotenv-cli
- eslint.config.mjs
- eslint-config-next
- next.config.ts
- react-dom
- @supabase/ssr
- @playwright/test
- @testing-library/react
- @types/react
- @vitejs/plugin-react
- vitest
- postcss.config.mjs
- core-schema.test.ts
- deal-entity-enums.test.ts
- pipelines.test.ts
- task-activity-event-types.test.ts

## God Nodes (most connected - your core abstractions)
1. `createClient()` - 167 edges
2. `cn()` - 78 edges
3. `Database` - 76 edges
4. `getLocalDateISO()` - 48 edges
5. `resolveReportFilters()` - 28 edges
6. `createOrganizationWithClient()` - 26 edges
7. `ActionResult` - 24 edges
8. `fetchAllRows()` - 23 edges
9. `toCsv()` - 23 edges
10. `ReportFilters` - 22 edges

## Surprising Connections (you probably didn't know these)
- `handleAttachTag()` --calls--> `attachTag()`  [EXTRACTED]
  src/app/(app)/leads/leads-list-client.tsx → src/server/tags.actions.ts
- `handleCreateTag()` --calls--> `createTag()`  [EXTRACTED]
  src/app/(app)/companies/companies-list-client.tsx → src/server/tags.actions.ts
- `handleCreateTag()` --calls--> `createTag()`  [EXTRACTED]
  src/app/(app)/contacts/contacts-list-client.tsx → src/server/tags.actions.ts
- `handleCreateTag()` --calls--> `createTag()`  [EXTRACTED]
  src/app/(app)/deals/deals-list-client.tsx → src/server/tags.actions.ts
- `handleCreateTag()` --calls--> `createTag()`  [EXTRACTED]
  src/app/(app)/leads/leads-list-client.tsx → src/server/tags.actions.ts

## Import Cycles
- None detected.

## Communities (169 total, 62 thin omitted)

### Community 0 - "lead-detail-client.tsx"
Cohesion: 0.07
Nodes (59): Company, CompanyDetailClient(), handleActivitySubmit(), handleCompleteTask(), handleCreateTagAndAttach(), CompanyOpenTask, ContactSummary, Tag (+51 more)

### Community 1 - "cn"
Cohesion: 0.05
Nodes (55): CommandPalette(), CREATE_ACTIONS, NAV_ITEMS, NavItem, SETTINGS_ITEM, Sidebar(), KpiCard(), Avatar() (+47 more)

### Community 2 - "pipelines.actions.ts"
Cohesion: 0.05
Nodes (56): DEFAULT_PROBABILITY, LossReason, Pipeline, SettingsPipelinesClient(), handleAddStage(), handleCreateLossReason(), handleCreatePipeline(), handleDeleteLossReason() (+48 more)

### Community 3 - "header.tsx"
Cohesion: 0.06
Nodes (47): AppLayout(), NotificationsPage(), CREATE_OPTIONS, Header(), handleMarkAllRead(), handleMarkRead(), handleNotificationClick(), handleQueryChange() (+39 more)

### Community 4 - "goals.ts"
Cohesion: 0.06
Nodes (50): GoalsPage(), currencyFormatter, formatDate(), formatGoalValue(), GoalCard(), integerFormatter, METRIC_LABELS, scopeLabel() (+42 more)

### Community 5 - "invitations.actions.ts"
Cohesion: 0.05
Nodes (39): AcceptInvitationPage(), run(), Status, LoginForm(), handleGoogleSignIn(), handleSubmit(), safeRedirect(), SignupForm() (+31 more)

### Community 6 - "deals-list-client.tsx"
Cohesion: 0.06
Nodes (29): BASE_COLUMNS, FILTERABLE_FIELDS, SORTABLE_FIELDS, Deal, DEFAULT_COLUMN_STATE, Owner, Pipeline, SavedView (+21 more)

### Community 7 - "automation-engine.ts"
Cohesion: 0.06
Nodes (24): POST(), createAdminClient(), ActionContext, AutomationJobRow, AutomationRecordType, AutomationRow, AutomationRunStatus, enqueueDealIdleJobs() (+16 more)

### Community 8 - "deals.actions.ts"
Cohesion: 0.07
Nodes (29): handleCreateSubmit(), handleSaveEdit(), PipelineKanbanClient(), handleMoveDeal(), handleToggleFavorite(), formatCurrency(), isOverdue(), KanbanBoard() (+21 more)

### Community 9 - "dialog.tsx"
Cohesion: 0.12
Nodes (19): TRIGGER_ORDER, TriggerPickerDialog(), BulkActionBar(), Owner, Tag, ACTIVITY_TYPE_LABELS, ActivityType, TaskCompleteDialog() (+11 more)

### Community 10 - "lib/reports/dashboard.ts"
Cohesion: 0.10
Nodes (31): CARDS, currencyFormatter, DashboardView(), integerFormatter, KpiKey, percentFormatter, asNumber(), computeDashboard() (+23 more)

### Community 11 - "contacts-list-client.tsx"
Cohesion: 0.08
Nodes (27): BASE_COLUMNS, FILTERABLE_FIELDS, SORTABLE_FIELDS, Company, DEFAULT_COLUMN_STATE, Owner, SavedView, Tag (+19 more)

### Community 12 - "DealsListClient"
Cohesion: 0.08
Nodes (30): CompaniesListClient(), applyFilter(), handleCreateSubmit(), handleCreateTag(), handleExportCsv(), handleSaveView(), ContactsListClient(), applyFilter() (+22 more)

### Community 13 - "leads-list-client.tsx"
Cohesion: 0.12
Nodes (23): CompaniesPage(), ContactsPage(), DealsPage(), BASE_COLUMNS, FILTERABLE_FIELDS, SORTABLE_FIELDS, Company, DEFAULT_COLUMN_STATE (+15 more)

### Community 14 - "reports/layout.tsx"
Cohesion: 0.11
Nodes (21): PipelinePage(), Option, ReportsLayout(), Option, PERIOD_OPTIONS, ReportFilters(), ReportTabs(), handleToggleFavorite() (+13 more)

### Community 15 - "teams.ts"
Cohesion: 0.12
Nodes (25): SettingsTeamsPage(), TeamFormDialog(), Member, memberLabel(), TeamMembersPanel(), DialogState, Member, Team (+17 more)

### Community 16 - "compilerOptions"
Cohesion: 0.07
Nodes (29): dom, dom.iterable, esnext, **/*.mts, .next/dev/types/**/*.ts, next-env.d.ts, .next/types/**/*.ts, node_modules (+21 more)

### Community 17 - "dependencies"
Cohesion: 0.07
Nodes (29): class-variance-authority, clsx, cmdk, lucide-react, next, dependencies, class-variance-authority, clsx (+21 more)

### Community 18 - "(app)/page.tsx"
Cohesion: 0.16
Nodes (17): AgendaPreviewCard(), TYPE_LABELS, DealsAttentionCard(), formatValue(), REASON_LABELS, HomeCard(), formatCurrency(), PersonalSummaryCard() (+9 more)

### Community 19 - "server/reports/sellers.ts"
Cohesion: 0.12
Nodes (20): asNumber(), computeSellers(), inPeriod(), round2(), SellersActivityRow, SellersDealRow, SellersResult, averageCycleDays() (+12 more)

### Community 20 - "fetchAllRows"
Cohesion: 0.12
Nodes (20): asNumber(), computeSources(), inPeriod(), normalizeSource(), round2(), SourcesDealRow, SourcesLeadRow, fetchAllRows() (+12 more)

### Community 21 - "server/conversations.ts"
Cohesion: 0.15
Nodes (16): ConversationThreadPage(), ConversationSidePanel(), SidePanelData, assignConversation(), setConversationStatus(), assignConversationWithClient(), ConversationRow, createConversationWithClient() (+8 more)

### Community 22 - "filters.ts"
Cohesion: 0.23
Nodes (17): ForecastReportPage(), FunnelReportPage(), LossesReportPage(), ReportsPage(), PipelineReportPage(), SellersReportPage(), SourcesReportPage(), EmptyReport() (+9 more)

### Community 23 - "lib/conversations.ts"
Cohesion: 0.15
Nodes (18): ChannelBadge(), ConversationList(), FILTERS, ConversationListItem(), ConversationListItemData, CHANNEL_ICONS, CHANNEL_LABELS, CHANNEL_ORDER (+10 more)

### Community 24 - "chart.tsx"
Cohesion: 0.17
Nodes (19): CHART_COLORS, ChartFrame(), formatNumberBR(), numberFormatterBR, FunnelChart(), GroupedBar(), StackedValueBar(), TimeSeries() (+11 more)

### Community 25 - "server/reports/losses.ts"
Cohesion: 0.12
Nodes (23): asNumber(), computeLosses(), groupByCount(), inPeriod(), localMonthKey(), LossesDealRow, monthLabel(), PT_MONTHS (+15 more)

### Community 26 - "devDependencies"
Cohesion: 0.08
Nodes (26): dotenv, eslint, jsdom, devDependencies, dotenv, eslint, jsdom, tailwindcss (+18 more)

### Community 27 - "createClient"
Cohesion: 0.17
Nodes (13): POST(), CalendarPage(), todayISO(), CompanyDetailPage(), ContactDetailPage(), DealDetailPage(), LeadDetailPage(), SettingsPage() (+5 more)

### Community 28 - "calendar-client.tsx"
Cohesion: 0.12
Nodes (19): CalendarClient(), shiftDate(), TaskSummary, toISO(), VIEW_LABELS, addDays(), CalendarEvent, CalendarView() (+11 more)

### Community 29 - "server/home.ts"
Cohesion: 0.13
Nodes (17): HomePage(), ActivityLogItem, describeActivity(), fetchAgenda(), fetchRecentActivity(), fetchRecentLeads(), fetchTasksToday(), getHomeDataWithClient() (+9 more)

### Community 30 - "bulk-actions.actions.ts"
Cohesion: 0.20
Nodes (13): bulkAddTagWithClient(), bulkDeleteWithClient(), bulkRemoveTagWithClient(), bulkUpdateOwnerWithClient(), EntityType, tableForEntity(), tagColumnForEntity(), tagJunctionForEntity() (+5 more)

### Community 31 - "tasks-list-client.tsx"
Cohesion: 0.12
Nodes (18): BUCKET_LABELS, BUCKET_ORDER, PRIORITY_LABELS, relatedLabel(), RelatedTo, TaskRow, TasksListClient(), handleComplete() (+10 more)

### Community 32 - "organizations.ts"
Cohesion: 0.13
Nodes (13): createOrganizationWithClient(), slugify(), admin, admin, addMember(), admin, createConfirmedUser(), signIn() (+5 more)

### Community 33 - "components.json"
Cohesion: 0.09
Nodes (21): aliases, components, hooks, lib, ui, utils, iconLibrary, menuAccent (+13 more)

### Community 34 - "lib/reports/forecast.ts"
Cohesion: 0.19
Nodes (19): asNumber(), buildByMonth(), buildByOwner(), computeForecast(), computeTotals(), dateColumnMonthKey(), ForecastDealRow, inPeriod() (+11 more)

### Community 35 - "tasks.actions.ts"
Cohesion: 0.18
Nodes (16): handleSubmit(), handleTaskSubmit(), handleTaskSubmit(), handleTaskSubmit(), handleTaskSubmit(), handleSubmit(), createTask(), deleteTask() (+8 more)

### Community 36 - "node-config-dialog.tsx"
Cohesion: 0.12
Nodes (12): NODE_TYPES, ACTION_ORDER, ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ORDER, DEFAULT_PARAMS_BY_ACTION_TYPE, NodeConfigDialog(), OPERATOR_ORDER, TASK_TYPE_LABELS (+4 more)

### Community 37 - "conversation-thread.tsx"
Cohesion: 0.13
Nodes (16): ConversationThread(), dedupById(), ThreadMessage, toThreadMessage(), MessageComposer(), formatRelativeTime(), logInboundMessage(), markConversationRead() (+8 more)

### Community 38 - "permissions.ts"
Cohesion: 0.15
Nodes (16): SettingsPermissionsPage(), NonAdminRole, PermissionsClient(), handleChange(), ROLE_LABELS, SCOPE_LABELS, SCOPE_ORDER, Setting (+8 more)

### Community 39 - "toCsv"
Cohesion: 0.18
Nodes (16): handleExportCsv(), handleExportCsv(), handleExportCsv(), FunnelView(), handleExportCsv(), integerFormatter, pct(), percentFormatter (+8 more)

### Community 40 - "automation-graph.ts"
Cohesion: 0.16
Nodes (14): addNode(), ActionNodeData, AUTOMATION_ACTION_LABELS, AUTOMATION_TRIGGER_LABELS, AutomationEdge, AutomationNodeType, CONDITION_OPERATOR_LABELS, ConditionNodeData (+6 more)

### Community 41 - "custom-fields-panel.tsx"
Cohesion: 0.12
Nodes (13): CustomFieldInput(), commit(), handleCreate(), Definition, FIELD_TYPE_LABELS, FieldType, isCleared(), NewDefinitionInput (+5 more)

### Community 42 - "shared.ts"
Cohesion: 0.26
Nodes (13): getLocalDateISO(), isBeforeLocalToday(), bucketByDay(), bucketByMonth(), bucketByWeek(), ddmm(), distribute(), localDateFromISO() (+5 more)

### Community 43 - "server/reports/funnel.ts"
Cohesion: 0.20
Nodes (12): computeFunnel(), FunnelEntryRow, FunnelStageRow, inPeriod(), round1(), conversionRate(), getFunnelReportWithClient(), HistoryJoinRow (+4 more)

### Community 44 - "leads.actions.ts"
Cohesion: 0.19
Nodes (11): handleSaveEdit(), Contact, createLead(), deleteLead(), Lead, updateLead(), createLeadWithClient(), deleteLeadWithClient() (+3 more)

### Community 45 - "server/reports/pipeline.ts"
Cohesion: 0.21
Nodes (12): asNumber(), computePipeline(), PipelineHistoryRow, PipelineOpenDealRow, round1(), getPipelineReportWithClient(), HistoryJoinRow, OpenDealJoinRow (+4 more)

### Community 46 - "database.types.ts"
Cohesion: 0.12
Nodes (12): CompositeTypes, Constants, DatabaseWithoutInternals, DefaultSchema, Enums, Json, Tables, TablesInsert (+4 more)

### Community 47 - "automations.ts"
Cohesion: 0.26
Nodes (10): AutomationDetailPage(), AutomationDetailClient(), AutomationHistoryTab(), RunPathStep, STATUS_LABELS, listAutomationRuns(), AutomationRunRow, CreateAutomationInput (+2 more)

### Community 48 - "automations-crud.test.ts"
Cohesion: 0.15
Nodes (10): AutomationEditor(), handleSave(), validateAutomationGraph(), updateAutomation(), assertValidGraph(), createAutomationWithClient(), updateAutomationWithClient(), admin (+2 more)

### Community 49 - "lib/home.ts"
Cohesion: 0.18
Nodes (12): AttentionReason, DealAttention, DealForAttention, evaluateDealAttention(), getLocalWeekRange(), PersonalStats, PersonalStatsInput, rankDealsNeedingAttention() (+4 more)

### Community 50 - "saved-views.actions.ts"
Cohesion: 0.22
Nodes (10): deleteSavedView(), SavedView, SavedViewState, updateSavedView(), createSavedViewWithClient(), deleteSavedViewWithClient(), listSavedViewsWithClient(), SavedViewState (+2 more)

### Community 51 - "server/seed.ts"
Cohesion: 0.18
Nodes (11): admin, DEAL_SOURCES, DEFAULT_STAGES, DEMO_TEAMS, DEMO_USERS, ensureFase7Demo(), EXTRA_CONTACTS, EXTRA_LOSS_REASON_LABELS (+3 more)

### Community 52 - "companies.actions.ts"
Cohesion: 0.22
Nodes (12): handleSaveEdit(), handleCreateCompany(), handleCreateCompany(), handleCreateCompany(), Company, createCompany(), deleteCompany(), updateCompany() (+4 more)

### Community 53 - "conversations-shell.tsx"
Cohesion: 0.19
Nodes (10): ConversationsShell(), ConversationsLayout(), ConversationListEntry, NewConversationDialog(), NewConversationSubject, InboxRole, createConversation(), listConversationsForInboxWithClient() (+2 more)

### Community 54 - "Database"
Cohesion: 0.22
Nodes (7): ActionResult, Activity, ActivityInput, createActivityWithClient(), Organization, Database, admin

### Community 55 - "custom-fields.actions.ts"
Cohesion: 0.23
Nodes (8): CustomFieldDefinition, createCustomFieldDefinitionWithClient(), CustomFieldDefinitionInput, deleteCustomFieldValueWithClient(), FieldType, listCustomFieldValuesWithClient(), upsertCustomFieldValueWithClient(), admin

### Community 56 - "scripts"
Cohesion: 0.15
Nodes (12): name, private, scripts, build, dev, lint, seed, start (+4 more)

### Community 57 - "automations.actions.ts"
Cohesion: 0.27
Nodes (8): AutomationCard(), handleToggle(), deleteAutomation(), toggleAutomationActive(), AutomationRow, deleteAutomationWithClient(), toggleAutomationActiveWithClient(), automation

### Community 58 - "notes.actions.ts"
Cohesion: 0.28
Nodes (8): Note, updateNote(), createNoteWithClient(), deleteNoteWithClient(), listNotesWithClient(), togglePinNoteWithClient(), updateNoteWithClient(), admin

### Community 59 - "sellers-view.tsx"
Cohesion: 0.17
Nodes (9): Column, COLUMNS, currencyFormatter, decimalFormatter, Row, SellersView(), SortDir, SortKey (+1 more)

### Community 60 - "sources-view.tsx"
Cohesion: 0.23
Nodes (10): brl(), COLUMNS, currencyFormatter, decimalFormatter, FragmentRow(), pct(), Row, SourcesView() (+2 more)

### Community 61 - "losses-view.tsx"
Cohesion: 0.22
Nodes (8): brl(), COLUMNS, currencyFormatter, LossesView(), handleExportCsv(), ReasonRow(), Row, LossesResult

### Community 62 - "server/reports/forecast.ts"
Cohesion: 0.31
Nodes (9): DealJoinRow, fetchOwnerNames(), getForecastReportWithClient(), scopedDeals(), toDealRow(), addMember(), admin, createConfirmedUser() (+1 more)

### Community 63 - "leads-list-client.test.tsx"
Cohesion: 0.18
Nodes (10): baseProps, bulkAddTag, bulkDelete, bulkRemoveTag, bulkUpdateOwner, checkDuplicates, createCompany, createLead (+2 more)

### Community 64 - "checkDuplicates"
Cohesion: 0.22
Nodes (6): handleCheckDuplicates(), handleCheckDuplicates(), DuplicateMatch, findDuplicatesWithClient(), checkDuplicates(), admin

### Community 65 - "contacts.actions.ts"
Cohesion: 0.33
Nodes (8): handleSaveEdit(), Contact, deleteContact(), updateContact(), ContactInput, createContactWithClient(), deleteContactWithClient(), updateContactWithClient()

### Community 66 - "tasks-list-client.test.tsx"
Cohesion: 0.20
Nodes (9): baseProps, completeTask, createTask, deleteTask, rescheduleTask, routerRefresh, routerReplace, searchParamsValue (+1 more)

### Community 67 - "new-automation-client.tsx"
Cohesion: 0.28
Nodes (7): NewAutomationPage(), EMPTY_GRAPH, NewAutomationClient(), handleCreate(), AutomationGraph, AutomationTriggerType, createAutomation()

### Community 68 - "automations/page.tsx"
Cohesion: 0.33
Nodes (5): AutomationsPage(), ProductsPage(), PlaceholderPage(), listAutomationsForOrgWithClient(), pages

### Community 69 - "teams-client.test.tsx"
Cohesion: 0.22
Nodes (7): addTeamMember, createTeam, deleteTeam, ORG_MEMBERS, removeTeamMember, renameTeam, TEAMS

### Community 70 - "pipeline-view.tsx"
Cohesion: 0.32
Nodes (7): brl(), currencyFormatter, decimalFormatter, integerFormatter, PipelineView(), handleExportCsv(), PipelineResult

### Community 71 - "lead-detail-client.test.tsx"
Cohesion: 0.25
Nodes (7): baseProps, completeTask, convertLeadToContact, createActivity, createTask, updateLead, updateTask

### Community 72 - "forecast-view.tsx"
Cohesion: 0.38
Nodes (6): brl(), currencyFormatter, ForecastView(), handleExportCsv(), integerFormatter, ForecastResult

### Community 73 - "company-detail-client.test.tsx"
Cohesion: 0.29
Nodes (6): baseProps, completeTask, createActivity, createTask, updateCompany, updateTask

### Community 74 - "contact-detail-client.test.tsx"
Cohesion: 0.29
Nodes (6): baseProps, completeTask, createActivity, createTask, updateContact, updateTask

### Community 75 - "contacts-list-client.test.tsx"
Cohesion: 0.29
Nodes (6): baseProps, checkDuplicates, createCompany, createContact, routerReplace, searchParamsValue

### Community 76 - "deal-detail-client.test.tsx"
Cohesion: 0.29
Nodes (6): baseProps, completeTask, createActivity, createTask, updateDeal, updateTask

### Community 77 - "middleware.ts"
Cohesion: 0.47
Nodes (4): config, isPublicPath(), middleware(), PUBLIC_PATHS

### Community 79 - "integration/reports-pipeline.test.ts"
Cohesion: 0.47
Nodes (4): addMember(), admin, createConfirmedUser(), signIn()

### Community 80 - "companies-list-client.test.tsx"
Cohesion: 0.33
Nodes (5): baseProps, createCompany, createSavedView, routerReplace, searchParamsValue

### Community 81 - "app/layout.tsx"
Cohesion: 0.40
Nodes (3): jetbrainsMono, manrope, metadata

### Community 86 - "favorites.test.ts"
Cohesion: 0.50
Nodes (3): admin, anon(), signIn()

### Community 87 - "goals-schema.test.ts"
Cohesion: 0.50
Nodes (3): admin, anon(), signIn()

### Community 88 - "integration/home.test.ts"
Cohesion: 0.60
Nodes (4): addMember(), admin, createConfirmedUser(), signIn()

### Community 89 - "integration/reports-dashboard.test.ts"
Cohesion: 0.60
Nodes (4): addMember(), admin, createConfirmedUser(), signIn()

### Community 90 - "integration/reports-funnel.test.ts"
Cohesion: 0.60
Nodes (4): addMember(), admin, createConfirmedUser(), signIn()

### Community 91 - "integration/reports-sources.test.ts"
Cohesion: 0.60
Nodes (4): addMember(), admin, createConfirmedUser(), signIn()

### Community 92 - "role-visibility.test.ts"
Cohesion: 0.50
Nodes (3): admin, anon(), signIn()

### Community 93 - "teams-actions.test.ts"
Cohesion: 0.50
Nodes (3): admin, anon(), signIn()

### Community 94 - "teams-schema.test.ts"
Cohesion: 0.50
Nodes (3): admin, anon(), signIn()

### Community 95 - "conversation-side-panel.test.tsx"
Cohesion: 0.40
Nodes (4): assignConversation, data, refresh, setConversationStatus

### Community 96 - "deals-list-client.test.tsx"
Cohesion: 0.40
Nodes (4): baseProps, createDeal, routerReplace, searchParamsValue

## Knowledge Gaps
- **612 isolated node(s):** `Company`, `CompanyOpenTask`, `ContactSummary`, `Tag`, `Contact` (+607 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 907 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **62 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `createClient()` connect `createClient` to `lead-detail-client.tsx`, `pipelines.actions.ts`, `header.tsx`, `goals.ts`, `invitations.actions.ts`, `deals.actions.ts`, `contacts-list-client.tsx`, `DealsListClient`, `leads-list-client.tsx`, `reports/layout.tsx`, `teams.ts`, `(app)/page.tsx`, `server/conversations.ts`, `filters.ts`, `server/home.ts`, `bulk-actions.actions.ts`, `tasks-list-client.tsx`, `tasks.actions.ts`, `conversation-thread.tsx`, `permissions.ts`, `leads.actions.ts`, `automations.ts`, `automations-crud.test.ts`, `saved-views.actions.ts`, `companies.actions.ts`, `conversations-shell.tsx`, `Database`, `custom-fields.actions.ts`, `automations.actions.ts`, `notes.actions.ts`, `checkDuplicates`, `contacts.actions.ts`, `new-automation-client.tsx`, `automations/page.tsx`?**
  _High betweenness centrality (0.164) - this node is a cross-community bridge._
- **Why does `Database` connect `Database` to `lead-detail-client.tsx`, `pipelines.actions.ts`, `header.tsx`, `goals.ts`, `invitations.actions.ts`, `automation-engine.ts`, `deals.actions.ts`, `lib/reports/dashboard.ts`, `reports/layout.tsx`, `teams.ts`, `server/reports/sellers.ts`, `fetchAllRows`, `server/conversations.ts`, `filters.ts`, `lib/conversations.ts`, `server/reports/losses.ts`, `createClient`, `server/home.ts`, `bulk-actions.actions.ts`, `organizations.ts`, `tasks.actions.ts`, `permissions.ts`, `server/reports/funnel.ts`, `leads.actions.ts`, `server/reports/pipeline.ts`, `database.types.ts`, `automations.ts`, `saved-views.actions.ts`, `server/seed.ts`, `companies.actions.ts`, `custom-fields.actions.ts`, `notes.actions.ts`, `server/reports/forecast.ts`, `checkDuplicates`, `contacts.actions.ts`, `integration/reports-pipeline.test.ts`, `favorites.test.ts`, `goals-schema.test.ts`, `integration/home.test.ts`, `integration/reports-dashboard.test.ts`, `integration/reports-funnel.test.ts`, `integration/reports-sources.test.ts`, `role-visibility.test.ts`, `teams-actions.test.ts`, `teams-schema.test.ts`?**
  _High betweenness centrality (0.104) - this node is a cross-community bridge._
- **Why does `cn()` connect `cn` to `header.tsx`, `deals-list-client.tsx`, `dialog.tsx`, `reports/layout.tsx`, `chart.tsx`, `sellers-view.tsx`, `sources-view.tsx`, `losses-view.tsx`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **What connects `Company`, `CompanyOpenTask`, `ContactSummary` to the rest of the system?**
  _612 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `lead-detail-client.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.06550632911392405 - nodes in this community are weakly interconnected._
- **Should `cn` be split into smaller, more focused modules?**
  _Cohesion score 0.05094905094905095 - nodes in this community are weakly interconnected._
- **Should `pipelines.actions.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.050078247261345854 - nodes in this community are weakly interconnected._