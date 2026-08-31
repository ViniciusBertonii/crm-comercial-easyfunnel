'use client'

import { Fragment } from 'react'

export type CalendarEvent = { id: string; taskId: string; title: string; type: string; startsAt: string }
export type CalendarViewMode = 'day' | 'week' | 'month'

const HOURS = Array.from({ length: 14 }, (_, i) => i + 7) // 07h–20h

function addDays(dateISO: string, days: number): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  const date = new Date(year, month - 1, day + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function startOfWeek(dateISO: string): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  const weekday = new Date(year, month - 1, day).getDay() // 0 = domingo
  const diffToMonday = weekday === 0 ? -6 : 1 - weekday
  return addDays(dateISO, diffToMonday)
}

function startOfMonthGrid(dateISO: string): string {
  const [year, month] = dateISO.split('-').map(Number)
  return startOfWeek(`${year}-${String(month).padStart(2, '0')}-01`)
}

function formatDayLabel(dateISO: string): string {
  const [year, month, day] = dateISO.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
}

export function CalendarView({
  view, referenceDate, events, onSlotClick, onEventClick,
}: {
  view: CalendarViewMode
  referenceDate: string
  events: CalendarEvent[]
  onSlotClick: (dateISO: string, timeHHMM: string) => void
  onEventClick: (event: CalendarEvent) => void
}) {
  const days = view === 'day'
    ? [referenceDate]
    : view === 'week'
      ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(referenceDate), i))
      : Array.from({ length: 42 }, (_, i) => addDays(startOfMonthGrid(referenceDate), i))

  function eventsOn(dateISO: string) {
    return events.filter((event) => event.startsAt.slice(0, 10) === dateISO)
  }

  if (view === 'month') {
    const referenceMonth = Number(referenceDate.split('-')[1])
    return (
      <div className="grid grid-cols-7 gap-px rounded-lg border border-gray-200 bg-gray-200 text-sm">
        {days.map((dateISO) => {
          const inMonth = Number(dateISO.split('-')[1]) === referenceMonth
          return (
            <div
              key={dateISO}
              role="button"
              tabIndex={0}
              aria-label={dateISO}
              onClick={() => onSlotClick(dateISO, '09:00')}
              className={`min-h-24 cursor-pointer bg-white p-1 ${inMonth ? '' : 'opacity-40'}`}
            >
              <p className="text-xs text-gray-500">{Number(dateISO.split('-')[2])}</p>
              {eventsOn(dateISO).map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onEventClick(event) }}
                  className="mt-1 block w-full truncate rounded bg-accent-soft px-1 text-left text-[11px] text-accent"
                >
                  {event.startsAt.slice(11, 16)} {event.title}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-gray-200">
      <div className="grid" style={{ gridTemplateColumns: `4rem repeat(${days.length}, minmax(8rem, 1fr))` }}>
        <div className="border-b border-r border-gray-200 bg-gray-50" />
        {days.map((dateISO) => (
          <div key={dateISO} className="border-b border-r border-gray-200 bg-gray-50 p-2 text-center text-xs font-medium text-gray-700">
            {formatDayLabel(dateISO)}
          </div>
        ))}
        {HOURS.map((hour) => (
          <Fragment key={`row-${hour}`}>
            <div className="border-b border-r border-gray-200 p-1 text-right text-[11px] text-gray-400">{String(hour).padStart(2, '0')}h</div>
            {days.map((dateISO) => (
              <div
                key={`${dateISO}-${hour}`}
                role="button"
                tabIndex={0}
                aria-label={`${dateISO} ${hour}h`}
                onClick={() => onSlotClick(dateISO, `${String(hour).padStart(2, '0')}:00`)}
                className="min-h-10 cursor-pointer border-b border-r border-gray-100 p-1"
              >
                {eventsOn(dateISO).filter((event) => Number(event.startsAt.slice(11, 13)) === hour).map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onEventClick(event) }}
                    className="block w-full truncate rounded bg-accent-soft px-1 text-left text-[11px] text-accent"
                  >
                    {event.title}
                  </button>
                ))}
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  )
}
