// app/api/bookings/route.ts
import { NextResponse } from 'next/server';
import { getCalendar, CALENDAR_ID, TZ } from '@lib/googleCalendar';
import { assertEnv } from '@lib/assertEnv';
import { adminDb } from '@lib/firebaseAdmin';
import { addMinutes, fetchBusyIntervals, overlaps } from '@lib/availability';

import { signCancelToken } from '@lib/token';
import { randomUUID, randomBytes } from 'crypto';
import { findService } from '@lib/serviceCatalog';
import { paymentHash } from '@lib/squarePayments';
import { Resend } from 'resend';
import { validateBookingContact } from '@lib/contactDetails';
import { isChristmasStartAllowed } from '@lib/bookingSchedule';
import { bookingIdentity } from '@lib/bookingIdentity';
import { calendarMutation } from '@lib/calendarMutation';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      summary,
      description,
      startISO,
      attendeeEmail: rawAttendeeEmail,
      barberName,
      customerName: rawCustomerName,
      customerPhone: rawCustomerPhone,
      holdId,
      date,
      noteText,
      // NEW: payment metadata (may be missing for older clients)
      paymentMethod,
    } = body as {
      summary?: string;
      description?: string;
      startISO?: string;
      attendeeEmail?: string | null;
      barberName?: string | null;
      customerName?: string | null;
      customerPhone?: string | null;
      holdId?: string | null;
      date?: string;
      noteText?: string | null;
      paymentMethod?: 'pay_now' | 'pay_later';
      paymentStatus?: 'unpaid' | 'paid' | 'partially_paid' | 'refunded';
    };

    if (!summary || !startISO || !date) {
      return NextResponse.json({ error: 'summary, date and startISO are required' }, { status: 400 });
    }

    const service = findService(summary);
    if (!service) return NextResponse.json({error: 'Please select a current service.'}, {status: 400});
    const paymentToken = randomBytes(32).toString('hex');

    const validation = validateBookingContact({
      name: rawCustomerName, phone: rawCustomerPhone, email: rawAttendeeEmail,
    });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error, message: validation.error }, { status: 400 });
    }
    const { name: customerName, phone: customerPhone, email: attendeeEmail } = validation.contact;

    if (!isChristmasStartAllowed(date, startISO)) {
      const error = 'Please choose a Christmas appointment start between 11:00 and 17:15 UK time.';
      return NextResponse.json({ error, message: error }, { status: 400 });
    }

    const bookingOwnerUid = await bookingIdentity(req, false);
    assertEnv('GOOGLE_CALENDAR_ID');

  const resend =
  process.env.RESEND_API_KEY
    ? new Resend(process.env.RESEND_API_KEY)
    : null;

// Normalise payment metadata – older clients may not send it
    const normalisedPaymentMethod: 'pay_now' | 'pay_later' =
      paymentMethod === 'pay_now' ? 'pay_now' : 'pay_later';

    // Payment status is server-controlled; only verified payment processing may mark it paid.
    const normalisedPaymentStatus = 'unpaid' as const;

    // Always 45 minutes
    const start = new Date(startISO);
    const end = addMinutes(start, 45);
    const endISO = end.toISOString();

    const creation = await calendarMutation(async assertOwnership => {
    // 1) Check conflicts now (calendar + active holds), but DO NOT self-conflict on your own hold
const busy = await fetchBusyIntervals(date);

// Normalize barber for holds (same casing used elsewhere)
const barber = (barberName || 'Ian').charAt(0).toUpperCase() + (barberName || 'Ian').slice(1).toLowerCase();

// If a holdId is provided, verify the hold and keep it OUT of the busy list
let selfHoldWindow: { start: Date; end: Date } | null = null;
const nowMs = Date.now();

if (holdId) {
  const snap = await adminDb.collection('holds').doc(holdId).get();
  const h = snap.exists ? (snap.data() as any) : null;

  // Validate hold is active
  const expMs =
    h?.expiresAt?.toMillis?.() ??
    (typeof h?.expiresAt === 'number' ? h.expiresAt : Date.parse(h?.expiresAt ?? ''));
  const isActive = !!expMs && expMs > nowMs;

  // Validate hold matches this selection (date/barber/start==startISO, end==start+45m)
  const holdStart = h?.startISO ? new Date(h.startISO) : null;
  const holdEnd   = h?.endISO ? new Date(h.endISO) : null;
  const matchesWindow =
    !!holdStart &&
    !!holdEnd &&
    Math.abs(holdStart.getTime() - start.getTime()) < 1000 && // same second
    Math.abs(holdEnd.getTime() - end.getTime()) < 1000 &&
    h?.date === date &&
    (h?.barber || 'Ian') === barber;

  if (!isActive || !matchesWindow) {
    return NextResponse.json({ error: 'Hold expired or mismatched. Please reselect the time.' }, { status: 409 });
  }

  selfHoldWindow = { start: holdStart!, end: holdEnd! };
}

// Add all OTHER active holds for the same date/barber to busy (exclude our own holdId)
const holdsSnap = await adminDb
  .collection('holds')
  .where('date', '==', date)
  .where('barber', '==', barber)
  .get();

for (const d of holdsSnap.docs) {
  const hd = d.data() as any;
  if (holdId && d.id === holdId) continue; // skip our own hold

  const expMs =
    hd?.expiresAt?.toMillis?.() ??
    (typeof hd?.expiresAt === 'number' ? hd.expiresAt : Date.parse(hd?.expiresAt ?? ''));
  if (!expMs || expMs <= nowMs) continue; // only active holds

  if (hd?.startISO && hd?.endISO) {
    busy.push({ start: new Date(hd.startISO), end: new Date(hd.endISO) });
  }
}

// Now check for conflicts (calendar busy + other active holds)
const conflict = busy.some(b => overlaps({ start, end }, b));
if (conflict) {
  return NextResponse.json({ error: 'Slot just taken. Please pick another time.' }, { status: 409 });
}
    const calendar = await getCalendar();

    const prettyDesc = [
      description ?? `Booked via Trimzi${barberName ? ` · Barber: ${barberName}` : ''}`,
      '',
      customerName ? `Customer: ${customerName}` : null,
      customerPhone ? `Phone: ${customerPhone}` : null,
      summary ? `Service: ${summary}` : null,
      `Payment method: ${normalisedPaymentMethod === 'pay_now' ? 'Pay online' : 'Pay on the day'}`,
      `Payment status: ${normalisedPaymentStatus}`,
      noteText ? '' : null,
      noteText ? `Note from customer: ${noteText}` : null,
    ].filter(Boolean).join('\n');

   // Build Google Calendar event (no attendees to avoid service account invite error)
const event = {
  summary: customerName ? `${summary} — ${customerName}` : summary,
  description: prettyDesc,
  start: { dateTime: start.toISOString(), timeZone: TZ },
  end:   { dateTime: endISO,             timeZone: TZ },
  reminders: { useDefault: true },
   extendedProperties: {
    private: {
      ...(process.env.STUDIO_TRIMZI_ONLINE_CAPTURE === 'yes' ? {
        studioOnlineHandoff: 'v1',
        studioOnlineStart: start.toISOString(),
        studioOnlineEnd: endISO,
      } : {}),
      ...(bookingOwnerUid ? {bookingOwnerUid, confirmationEmail: attendeeEmail, bookingBarber: barber, bookingService: summary} : {}),
      // Durable reminder enrolment for guests and registered customers. No extra service call.
      trimziReminder: 'v1',
      reminderEmail: attendeeEmail,
      reminderService: summary,
      reminderBarber: barber,
      reminderStartISO: start.toISOString(),
      reminderEnrolledAt: new Date().toISOString(),
      reminderScheduledAt: new Date().toISOString(),
      reminderRevision: randomUUID(),
      customerName: customerName || '',
      customerPhone: customerPhone || '',
      paymentMethod: normalisedPaymentMethod,
      paymentStatus: normalisedPaymentStatus,
      paymentValidation: 'v1',
      expectedAmountMinor: String(service.price * 100),
      expectedCurrency: 'GBP',
      paymentServiceName: service.name,
      paymentTokenHash: paymentHash(paymentToken),
    },
  },
  transparency: 'opaque',
} as const;

    await assertOwnership();
    const res = await calendar.events.insert({
      calendarId: CALENDAR_ID,
      requestBody: event,
      sendUpdates: 'none',
    });

    const eventId = typeof res.data.id === 'string' && res.data.id ? res.data.id : randomUUID();

    if (holdId) await adminDb.collection('holds').doc(holdId).delete().catch(() => {});

    return {res, eventId};
    });
    if (creation instanceof Response) return creation;
    const {res, eventId} = creation;

    // Send customer confirmation email via Resend

console.log('[Booking email] Configuration check:', {
  hasApiKey: Boolean(process.env.RESEND_API_KEY?.trim()),
  hasSender: Boolean(process.env.RESEND_FROM?.trim()),
  hasRecipient: Boolean(attendeeEmail?.trim()),
  hasCancelSecret: Boolean(process.env.CANCEL_TOKEN_SECRET?.trim()),
});

try {
  if (resend && process.env.RESEND_FROM && attendeeEmail) {
    const when = new Date(startISO).toLocaleString('en-GB', {
      timeZone: TZ,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const safeService = summary || 'TrimZi Booking';
    const safeBarber = barberName || 'Ian';

    const paymentMethodLabel =
      normalisedPaymentMethod === 'pay_now'
        ? 'Pay online'
        : 'Pay on the day';

    const cancelToken = signCancelToken({ eventId }, res.data.start?.dateTime);
    const cancelUrl = `${process.env.APP_BASE_URL || 'https://trimzi.co.uk'}/cancel?token=${cancelToken}`;

    const emailResult = await resend.emails.send({
      from: process.env.RESEND_FROM,
      to: attendeeEmail,
      subject: `Your TrimZi booking is confirmed — ${when}`,
      html: `
        <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;line-height:1.5;color:#2b2b2b">
          <h2>Booking confirmed 🎉</h2>
          <p>Hi${customerName ? ' ' + customerName : ''},</p>

          <ul>
            <li><strong>Service:</strong> ${safeService}</li>
            <li><strong>Barber:</strong> ${safeBarber}</li>
            <li><strong>When:</strong> ${when} (${TZ})</li>
            <li><strong>Payment:</strong> ${paymentMethodLabel}</li>
            ${customerPhone ? `<li><strong>Phone:</strong> ${customerPhone}</li>` : ''}
          </ul>

          <p>
            <a href="${cancelUrl}" style="color:#c00;font-weight:bold">
              Cancel this booking
            </a>
          </p>

          <p>— TrimZi</p>
        </div>
      `,
        });

    if (emailResult.error) {
      console.error('[Booking email] Resend rejected the request:', {
        name: emailResult.error.name,
        message: emailResult.error.message,
      });
    } else if (emailResult.data?.id) {
      console.log(
        '[Booking email] Resend accepted the email:',
        emailResult.data.id
      );
    } else {
      console.warn('[Booking email] No email ID or error returned.');
    }
  } else {
    console.warn('[Booking email] Sending skipped: missing API key, sender or recipient.');
  }
} catch (e) {
  console.error(
    '[Booking email] Failed before completion:',
    e instanceof Error ? e.message : 'Unknown error'
  );
}

// --- ClickSend SMS alert (owner notification) ---
try {
  if (
    process.env.CLICKSEND_USERNAME &&
    process.env.CLICKSEND_API_KEY &&
    process.env.ALERT_SMS_TO &&
    process.env.SMS_SENDER
  ) {
    // Build a short when-string for SMS
    const whenSms = new Date(startISO).toLocaleString('en-GB', {
      timeZone: TZ,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

    // Compose the SMS body
    const bodyText = `New booking: ${summary || 'Service'} with ${barberName || 'Ian'} at ${whenSms}.`
      + (customerName ? ` Customer: ${customerName}.` : '')
      + (customerPhone ? ` Phone: ${customerPhone}.` : '');

    const payload = {
      messages: [
        {
          source: 'trimzi-app',
          body: bodyText,
          to: process.env.ALERT_SMS_TO,     // e.g. +447900473307
          from: process.env.SMS_SENDER,     // e.g. +447900473307 (verified in ClickSend)
        },
      ],
    };

    const authB64 = Buffer
      .from(`${process.env.CLICKSEND_USERNAME}:${process.env.CLICKSEND_API_KEY}`)
      .toString('base64');

    await fetch('https://rest.clicksend.com/v3/sms/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${authB64}`,
      },
      body: JSON.stringify(payload),
    });
  }
} catch (e) {
  // Never fail the booking because SMS failed
  console.warn('ClickSend SMS failed:', e);
}

// Customer confirmation is independent of the owner alert and never fails a booking.
try {
  if (process.env.CLICKSEND_USERNAME && process.env.CLICKSEND_API_KEY && process.env.SMS_SENDER) {
    const appointment = new Date(startISO);
    const dateLabel = appointment.toLocaleDateString('en-GB', {
      timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short',
    });
    const timeLabel = appointment.toLocaleTimeString('en-GB', {
      timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit', hour12: true,
    }).replace(/\s/g, '').toLowerCase();
    const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();
    const customerText = `Hi ${oneLine(customerName)}, your TrimZi booking is confirmed: ${oneLine(summary || 'Appointment')}, ${dateLabel} at ${timeLabel}. Kelvinhair, 116 Queen Margaret Drive. See you then!`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const smsResponse = await fetch('https://rest.clicksend.com/v3/sms/send', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Basic ${Buffer.from(`${process.env.CLICKSEND_USERNAME}:${process.env.CLICKSEND_API_KEY}`).toString('base64')}`,
        },
        body: JSON.stringify({ messages: [{
          source: 'trimzi-app', body: customerText, to: customerPhone, from: process.env.SMS_SENDER,
        }] }),
      });
      if (!smsResponse.ok) {
        console.warn('[Customer SMS] Request rejected:', { httpStatus: smsResponse.status });
      } else {
        const result = await smsResponse.json();
        const message = result?.data?.messages?.[0];
        if (result?.response_code === 'SUCCESS' && message?.status === 'SUCCESS') {
          console.log('[Customer SMS] Accepted for sending:', {
            messageId: typeof message.message_id === 'string' ? message.message_id.slice(0, 80) : null,
            segments: Number.isFinite(Number(message.message_parts)) ? Number(message.message_parts) : null,
          });
        } else {
          console.warn('[Customer SMS] Provider did not confirm acceptance. No automatic retry.');
        }
      }
    } catch {
      // A network error/timeout may occur after provider acceptance: do not retry.
      console.warn('[Customer SMS] Send outcome unknown. No automatic retry.');
    } finally {
      clearTimeout(timeout);
    }
  } else {
    console.warn('[Customer SMS] Skipped: SMS configuration is incomplete.');
  }
} catch {
  console.warn('[Customer SMS] Could not prepare confirmation. Booking remains confirmed.');
}

    return NextResponse.json({ ok: true, eventId: eventId, paymentToken, htmlLink: res.data.htmlLink });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: err?.message ?? 'Unknown error' }, { status: err?.diaryStatus || 500 });
  }
}