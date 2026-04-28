import { Resend } from 'resend'
import logger from '../lib/logger.js'
import type { Booking, Tenant } from '../types/index.js'

const resend = new Resend(process.env['RESEND_API_KEY'])
const FROM_EMAIL = process.env['RESEND_FROM_EMAIL'] ?? 'noreply@appointmentai.fi'

function formatDateFinnish(date: Date): string {
  return date.toLocaleDateString('fi-FI', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Helsinki',
  })
}

function formatDateEnglish(date: Date): string {
  return date.toLocaleDateString('en-GB', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Helsinki',
  })
}

export async function sendBookingConfirmation(
  booking: Booking,
  tenant: Tenant,
  language: 'fi' | 'en',
): Promise<void> {
  if (!booking.customerName) return

  const customerEmail = booking.customerPhone
    ? `${booking.customerPhone.replace(/[^0-9]/g, '')}@caller.appointmentai.fi`
    : null

  if (!customerEmail) {
    logger.warn({ bookingId: booking.id }, 'No customer email/phone, skipping confirmation')
    return
  }

  const startDate = new Date(booking.startsAt)

  const subject =
    language === 'fi'
      ? `Ajanvarausvahvistus — ${tenant.name}`
      : `Booking Confirmation — ${tenant.name}`

  const html =
    language === 'fi'
      ? `
        <h2>Ajanvaraus vahvistettu</h2>
        <p>Hei ${booking.customerName},</p>
        <p>Ajanvarauksesi on vahvistettu:</p>
        <ul>
          <li><strong>Palvelu:</strong> ${booking.serviceType}</li>
          <li><strong>Aika:</strong> ${formatDateFinnish(startDate)}</li>
          <li><strong>Paikka:</strong> ${tenant.name}</li>
        </ul>
        <p>Jos haluat peruuttaa tai muuttaa aikaasi, ota yhteyttä suoraan salonkiin.</p>
        <p>Terveisin,<br>${tenant.name}</p>
      `
      : `
        <h2>Booking Confirmed</h2>
        <p>Hi ${booking.customerName},</p>
        <p>Your appointment has been confirmed:</p>
        <ul>
          <li><strong>Service:</strong> ${booking.serviceType}</li>
          <li><strong>Time:</strong> ${formatDateEnglish(startDate)}</li>
          <li><strong>Location:</strong> ${tenant.name}</li>
        </ul>
        <p>To cancel or reschedule, please contact the salon directly.</p>
        <p>Best regards,<br>${tenant.name}</p>
      `

  const { error } = await resend.emails.send({
    from: `${tenant.name} <${FROM_EMAIL}>`,
    to: customerEmail,
    subject,
    html,
  })

  if (error) {
    logger.error({ bookingId: booking.id, error }, 'Failed to send confirmation email')
    return
  }

  logger.info({ bookingId: booking.id, language }, 'Booking confirmation email sent')
}
