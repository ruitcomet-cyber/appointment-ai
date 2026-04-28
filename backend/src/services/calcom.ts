import type { Slot, CalBooking } from '../types/index.js'
import logger from '../lib/logger.js'

const CAL_API_BASE = 'https://api.cal.com/v1'

async function calFetch<T>(
  path: string,
  apiKey: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${CAL_API_BASE}${path}${path.includes('?') ? '&' : '?'}apiKey=${apiKey}`
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  if (!res.ok) {
    const body = await res.text()
    throw new Error(`Cal.com API error ${res.status}: ${body}`)
  }

  return res.json() as Promise<T>
}

export async function checkAvailability(
  calApiKey: string,
  eventTypeId: string,
  date: string,
): Promise<Slot[]> {
  // Cal.com expects startTime and endTime as ISO strings for a day range
  const startTime = `${date}T00:00:00.000Z`
  const endTime = `${date}T23:59:59.000Z`

  const data = await calFetch<{ slots: Record<string, Array<{ time: string }>> }>(
    `/slots/available?eventTypeId=${eventTypeId}&startTime=${encodeURIComponent(startTime)}&endTime=${encodeURIComponent(endTime)}&timeZone=Europe/Helsinki`,
    calApiKey,
  )

  const daySlots = Object.values(data.slots).flat()

  return daySlots.map((s) => ({
    startTime: s.time,
    endTime: new Date(new Date(s.time).getTime() + 60 * 60 * 1000).toISOString(),
  }))
}

export async function createBooking(
  calApiKey: string,
  eventTypeId: string,
  startTime: string,
  customerName: string,
  customerPhone: string,
): Promise<CalBooking> {
  logger.info({ eventTypeId, startTime, customerName }, 'Creating Cal.com booking')

  return calFetch<CalBooking>(
    '/bookings',
    calApiKey,
    {
      method: 'POST',
      body: JSON.stringify({
        eventTypeId: parseInt(eventTypeId, 10),
        start: startTime,
        responses: {
          name: customerName,
          email: `${customerPhone.replace(/[^0-9]/g, '')}@caller.appointmentai.fi`,
          phone: customerPhone,
        },
        timeZone: 'Europe/Helsinki',
        language: 'en',
        metadata: { source: 'appointmentai-voice', customerPhone },
      }),
    },
  )
}

export async function cancelBooking(calApiKey: string, bookingUid: string): Promise<void> {
  logger.info({ bookingUid }, 'Cancelling Cal.com booking')

  await calFetch(
    `/bookings/${bookingUid}`,
    calApiKey,
    { method: 'DELETE' },
  )
}
