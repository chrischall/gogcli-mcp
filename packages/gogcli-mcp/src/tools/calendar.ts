import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { viewParam, resolveView } from '@chrischall/mcp-utils';
import { accountParam, runOrDiagnose, registerRunTool, pageTokenParam, pageAliasParam, resolvePageToken } from './utils.js';
import { annotateTruncatedList } from '../pagination.js';
import { pos } from '../argv.js';
import type { GogArg } from '../runner.js';
import { CONFIRM_FALLBACK_DESCRIPTION, confirmTokenParam, flagValue, gatedElsewhere, lastFlagValue, refusedInRun, requireDispatchConfirmation, resultText } from '../dispatch-confirmation.js';

// gog's spellings (internal/cmd/calendar.go; aliases per `gog schema` 0.41.0).
// The run tool cannot tell whether an event has guests, so it refuses these
// outright; the dedicated tools ask only when someone else would see the
// change. Move, delete, delete-calendar and out-of-office joined in the fleet
// audit of 2026-09-24 (SEC-4 #933, SEC-6): --send-updates on a move emails
// every guest, out-of-office auto-declines conflicting invitations by default,
// and delete's --scope defaults to the whole recurring series.
const ASKS = (tool: string) => `Use ${tool}, which asks the user to confirm.`;
const CALENDAR_REFUSED: Record<string, { does: string; instead: string }> = {
  create: { does: 'can change what guests see', instead: ASKS('gog_calendar_create') },
  add: { does: 'can change what guests see', instead: ASKS('gog_calendar_create') },
  new: { does: 'can change what guests see', instead: ASKS('gog_calendar_create') },
  update: { does: 'can change what guests see', instead: ASKS('gog_calendar_update') },
  edit: { does: 'can change what guests see', instead: ASKS('gog_calendar_update') },
  set: { does: 'can change what guests see', instead: ASKS('gog_calendar_update') },
  respond: { does: 'can change what guests see', instead: ASKS('gog_calendar_respond') },
  rsvp: { does: 'can change what guests see', instead: ASKS('gog_calendar_respond') },
  reply: { does: 'can change what guests see', instead: ASKS('gog_calendar_respond') },
  move: { does: "moves an event off guests' calendars (and can email them)", instead: ASKS('gog_calendar_move') },
  transfer: { does: "moves an event off guests' calendars (and can email them)", instead: ASKS('gog_calendar_move') },
  delete: { does: "removes an event from every guest's calendar (the whole series by default)", instead: ASKS('gog_calendar_delete') },
  del: { does: "removes an event from every guest's calendar (the whole series by default)", instead: ASKS('gog_calendar_delete') },
  rm: { does: "removes an event from every guest's calendar (the whole series by default)", instead: ASKS('gog_calendar_delete') },
  remove: { does: "removes an event from every guest's calendar (the whole series by default)", instead: ASKS('gog_calendar_delete') },
  'delete-calendar': { does: 'deletes a calendar and every event on it', instead: ASKS('gog_calendar_delete_calendar') },
  'out-of-office': { does: 'auto-declines invitations and notifies their organizers', instead: ASKS('gog_calendar_out_of_office') },
  ooo: { does: 'auto-declines invitations and notifies their organizers', instead: ASKS('gog_calendar_out_of_office') },
};

/** gog_calendar_run must not make the changes gog_calendar_create/update/respond would ask about. */
export function vetCalendarRun(subcommand: string, args: readonly string[]): string | undefined {
  const sub = subcommand.toLowerCase();
  const what = `gog calendar ${sub}`;
  const via = 'gog_calendar_run';
  if (Object.hasOwn(CALENDAR_REFUSED, sub)) {
    const { does, instead } = CALENDAR_REFUSED[sub]!;
    return refusedInRun(what, via, does, instead);
  }
  // `propose-time` alone generates a URL. With --decline (or --comment, which
  // implies it) it declines the event and notifies the organizer — exactly
  // what gog_calendar_respond asks about (SEC-4, fleet-audit #933).
  if (sub === 'propose-time' && (flagValue(args, 'decline') !== undefined || flagValue(args, 'comment') !== undefined)) {
    return gatedElsewhere(`${what} --decline`, via, 'declines the event and notifies the organizer', 'gog_calendar_respond');
  }
  // A Focus Time block auto-declines every conflicting invitation by default
  // (gog's --auto-decline defaults to all); gog_calendar_focus_time asks the
  // user first. One that declines nobody is a private block and passes; gog
  // takes the LAST of a repeated --auto-decline, so that is the one read.
  if ((sub === 'focus-time' || sub === 'focus') && lastFlagValue(args, 'auto-decline')?.toLowerCase() !== 'none') {
    return gatedElsewhere(what, via, 'auto-declines invitations and notifies their organizers (gog defaults --auto-decline to all)',
      'gog_calendar_focus_time');
  }
  return undefined;
}

// Reminder params, shared by create and update (gog >= 0.38.0 for
// --no-reminders). An event's reminders are one of THREE states, and the two
// params below have to spell all three because gog does:
//
//   reminders: ['popup:30m']  →  --reminder=popup:30m   custom overrides
//   noReminders: true         →  --no-reminders         no reminder at all
//   reminders: []             →  --reminder=            back to the calendar's defaults
//
// That last one is the subtle one and it only means anything on update: gog
// reads an EMPTY --reminder as "clear the overrides and use the calendar
// default" (openclaw/gogcli#1016), which is a different outcome from omitting
// the flag (leave whatever the event already has) and from --no-reminders
// (override the calendar with silence). An empty array is how a JSON caller
// says it, since there is no way to send a bare flag with no value.
// ============================================================================
// GUEST-VISIBLE CHANGES go through the dispatch rail. gog sends no invitation
// email here (its --send-updates defaults to none and these tools never pass
// it), but a guest still sees the event appear, move or change on their own
// calendar, and an organizer sees a response. A change nobody else can see — a
// guest-free event, or a reminder, which is per-user — is not gated.
// ============================================================================

/** The emails in an attendees flag value (`a@x.com;optional,b@y.com;resource`), resources excluded. */
export function parseAttendees(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(',')
    .map((entry) => entry.split(';'))
    .filter((parts) => !parts.slice(1).some((m) => m.trim().toLowerCase() === 'resource'))
    .map((parts) => parts[0]!.trim())
    .filter(Boolean);
}

type EventAttendee = { email?: unknown; self?: unknown; resource?: unknown };
type EventTime = { dateTime?: unknown; date?: unknown };

function timeOf(t: EventTime | undefined): string | undefined {
  const v = t?.dateTime ?? t?.date;
  return typeof v === 'string' ? v : undefined;
}

/** What a calendar dispatch's prompt shows about the event as it stands now. */
export function eventSnapshot(raw: string): {
  summary?: string;
  start?: string;
  end?: string;
  organizer?: string;
  guests: string[];
  recurring?: true;
  etag?: string;
} {
  let event: {
    summary?: unknown; start?: EventTime; end?: EventTime; etag?: unknown;
    organizer?: { email?: unknown }; attendees?: EventAttendee[];
    recurrence?: unknown; recurringEventId?: unknown;
  } | undefined;
  try {
    event = (JSON.parse(raw) as { event?: typeof event } | null)?.event;
  } catch {
    event = undefined;
  }
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return {
    summary: str(event?.summary),
    start: timeOf(event?.start),
    end: timeOf(event?.end),
    organizer: str(event?.organizer?.email),
    // Guests are the OTHER people: not this account's own attendee row, not rooms.
    guests: (Array.isArray(event?.attendees) ? event.attendees : [])
      .filter((a) => a.self !== true && a.resource !== true && typeof a.email === 'string')
      .map((a) => a.email as string),
    // A series, or one instance of one: gog's delete --scope defaults to all.
    ...((Array.isArray(event?.recurrence) && event.recurrence.length > 0) || typeof event?.recurringEventId === 'string'
      ? { recurring: true as const }
      : {}),
    etag: str(event?.etag),
  };
}

async function readEvent(calendarId: string, eventId: string, account: string | undefined) {
  const got = await runOrDiagnose(['calendar', 'event', pos(calendarId), pos(eventId)], { account });
  if (got.isError) return { error: got };
  return { event: eventSnapshot(resultText(got)) };
}

const CALENDAR_CONFIRM_LABEL = 'Confirm that this change, which other people will see, should be made now.';

const reminderParams = {
  reminders: z.array(z.string()).max(5).optional().describe(
    'Reminders as method:duration, e.g. ["popup:30m", "email:1d"]. Method is popup or email; duration accepts m/h/d '
    + '(max 40320 minutes = 4 weeks). Google allows at most 5. These REPLACE the event\'s reminders — on update, pass an '
    + 'EMPTY array to drop custom reminders and go back to the calendar\'s defaults. Cannot be combined with noReminders.',
  ),
  noReminders: z.boolean().optional().describe(
    'Give the event no reminders at all, overriding the calendar\'s defaults. Different from an empty reminders array, '
    + 'which RESTORES those defaults. Cannot be combined with reminders.',
  ),
};

// The one place the three states become argv. Kept together so create and
// update cannot drift apart on the empty-array case.
function pushReminderFlags(
  args: GogArg[],
  p: { reminders?: string[]; noReminders?: boolean },
): void {
  if (p.noReminders) {
    // gog's own flags are `xor:"reminders"`, so it would reject this too — but
    // only after a spawn, and with kong's wording rather than the tool's.
    if (p.reminders !== undefined) {
      throw new Error('reminders and noReminders are mutually exclusive: pass reminders to set custom ones, noReminders for none, or an empty reminders array to restore the calendar defaults.');
    }
    args.push('--no-reminders');
    return;
  }
  if (p.reminders === undefined) return;
  // Empty array → one empty --reminder, which is gog's "restore defaults".
  if (p.reminders.length === 0) {
    args.push('--reminder=');
    return;
  }
  for (const reminder of p.reminders) args.push(`--reminder=${reminder}`);
}


// The `compact` rung for gog_calendar_events, as a Google Calendar field mask.
//
// nextPageToken FIRST and always. This tool's own description tells a caller
// that a wide range is usually incomplete and to page until the cursor is gone;
// a mask of `items(...)` alone drops that cursor from the envelope, which would
// turn that instruction into a guarantee of the wrong answer. Verified live
// against gog 0.39.0.
//
// Chosen from the DATA over a 25-event window: description costs 5,951 bytes
// and attendees 3,145 — the two fat blobs `full` exists to return — while etag,
// kind, iCalUID, eventType, timezone, guestsCanInviteOthers and privateCopy are
// internal or single-valued across every row. Net: 21,260 -> 7,292 bytes, 66%
// smaller. status is kept despite being single-valued in that sample precisely
// because its whole value is flagging the rare cancelled event.
//
// gog's derived fields (startLocal, endDayOfWeek, ...) survive the mask, since
// gog computes them from start/end, which the mask keeps.
export const CALENDAR_EVENTS_COMPACT_FIELDS =
  'nextPageToken,items(id,summary,start,end,location,status,htmlLink)';

export function registerCalendarTools(server: McpServer): void {
  server.registerTool('gog_calendar_events', {
    description: 'List calendar events. Describe the window ONE way and one way only (gog >= 0.36.0 rejects the rest as ambiguous rather than silently discarding a flag): '
      + 'today on its own; or from + to; or from + days; or days on its own (a window of that many days starting today). today cannot be combined with from, to or days, and days cannot be combined with to. '
      + 'gog returns only 10 events by default, so a wide date range is USUALLY INCOMPLETE: raise max, or page with pageToken until the response carries no nextPageToken. '
      + 'A response carrying "truncated": true is an incomplete view — never conclude an event does not exist from one.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      calendarId: z.string().optional().describe('Calendar ID (default: primary calendar)'),
      from: z.string().optional().describe('Start time filter (RFC3339, date, or natural language)'),
      to: z.string().optional().describe('End time filter (RFC3339, date, or natural language). Mutually exclusive with today and with days.'),
      // gog >= 0.36.0 (openclaw/gogcli#981). Before that release --days sat in
      // a switch arm evaluated ahead of --from, so `--from 2026-09-25 --days 5`
      // silently threw --from away and answered for today instead — at exit 0,
      // in a well-formed table. It is only exposed here now that it means what
      // it says.
      days: z.number().int().positive().optional().describe('Window LENGTH in days (calendar days, DST-aware), measured from `from` when one is given and from today otherwise. Use from + days for "the week of the 25th"; days alone for "the next N days". Mutually exclusive with to and with today.'),
      today: z.boolean().optional().describe('Only show today\'s events. A complete window on its own — mutually exclusive with from, to and days.'),
      query: z.string().optional().describe('Free text search within events'),
      max: z.number().int().optional().describe('Max events to return. gog defaults to 10, which silently hides the rest — raise it, or page with pageToken.'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch events from ALL CALENDARS. NOTE: unlike the gmail search tools, this does NOT mean "all pages" — it widens the calendar set, not the page window. Use pageToken to reach later pages.'),
      eventTypes: z.array(z.enum(['default', 'birthday', 'focus-time', 'from-gmail', 'out-of-office', 'working-location'])).optional().describe('Filter to specific event types (repeatable)'),
      timezone: z.string().optional().describe('Display timezone for event times (IANA name, e.g. America/New_York, or "local" for the system timezone). Default: each event\'s timezone, then its calendar\'s timezone.'),
      view: viewParam(['compact', 'full'], {
        note: 'compact (the default) drops description and attendees — together two thirds of a '
          + 'listing\'s bytes — plus etag/iCalUID/kind. Ask for full when you need a body or a guest list.',
      }),
      account: accountParam,
    }),
  }, async ({ calendarId, from, to, days, today, query, max, pageToken, page, all, eventTypes, timezone, view, account }) => {
    const args: GogArg[] = ['calendar', 'events'];
    if (calendarId) args.push(pos(calendarId));
    if (from) args.push(`--from=${from}`);
    if (to) args.push(`--to=${to}`);
    if (days !== undefined) args.push(`--days=${days}`);
    if (today) args.push('--today');
    if (query) args.push(`--query=${query}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    if (eventTypes) for (const t of eventTypes) args.push(`--event-types=${t}`);
    if (timezone) args.push(`--timezone=${timezone}`);
    const rung = resolveView(view, ['compact', 'full']);
    const result = await runOrDiagnose(args, {
      account,
      fieldsMask: rung === 'compact' ? CALENDAR_EVENTS_COMPACT_FIELDS : undefined,
    });
    // No count probe here: unlike Gmail's list endpoints, the Calendar API has
    // no cheap way to count a range exactly, so the warning carries the fact of
    // truncation without inventing a total.
    return annotateTruncatedList(result, 'events');
  });

  server.registerTool('gog_calendar_get', {
    description: 'Get a specific calendar event by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      calendarId: z.string().describe('Calendar ID'),
      eventId: z.string().describe('Event ID'),
      timezone: z.string().optional().describe('Display timezone for event times (IANA name, e.g. America/New_York, or "local" for the system timezone). Default: the event\'s timezone, then its calendar\'s timezone.'),
      account: accountParam,
    }),
  }, async ({ calendarId, eventId, timezone, account }) => {
    const args: GogArg[] = ['calendar', 'event', pos(calendarId), pos(eventId)];
    if (timezone) args.push(`--timezone=${timezone}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_calendar_create', {
    description: 'Create a calendar event. Set withZoom=true to attach a Zoom meeting (requires Zoom S2S OAuth setup via gog_zoom_auth_setup; the join URL + meeting ID + passcode are appended to the event description — Google rejects native conference card writes from non-Workspace-Marketplace OAuth clients). '
      + 'With attendees, the event lands on other people\'s calendars (no invitation email is sent), so the MCP host is '
      + 'asked to show the user a confirmation prompt with the guests, time and details first; a guest-free event is '
      + 'created without asking.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      calendarId: z.string().describe('Calendar ID (use "primary" for the default calendar)'),
      summary: z.string().describe('Event title'),
      from: z.string().describe('Start time (RFC3339 or date for all-day events)'),
      to: z.string().describe('End time (RFC3339 or date for all-day events)'),
      description: z.string().optional().describe('Event description'),
      location: z.string().optional().describe('Event location'),
      attendees: z.string().optional().describe('Attendee emails, comma-separated. Per-attendee modifiers (gog >= 0.31.1 for ;resource): ;optional, ;resource (e.g. meeting rooms), ;comment=TEXT'),
      allDay: z.boolean().optional().describe('All-day event (use date-only in from/to)'),
      timezone: z.string().optional().describe('IANA timezone metadata applied to from/to (e.g. America/New_York). Sets both start and end timezone unless start/end timezone are overridden.'),
      withZoom: z.boolean().optional().describe('Create a Zoom video conference for this event (requires Zoom S2S OAuth setup)'),
      label: z.string().optional().describe('Event label (its color category in Google Calendar), by name or ID. Labels are defined per calendar, and Google\'s default ones have no name, so those need the ID (gog_calendar_labels in the calendar package lists them).'),
      ...reminderParams,
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ calendarId, summary, from, to, description, location, attendees, allDay, timezone, withZoom, label, reminders, noReminders, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['calendar', 'create', pos(calendarId), `--summary=${summary}`, `--from=${from}`, `--to=${to}`];
    if (description) args.push(`--description=${description}`);
    if (location) args.push(`--location=${location}`);
    if (attendees) args.push(`--attendees=${attendees}`);
    if (allDay) args.push('--all-day');
    if (timezone) args.push(`--timezone=${timezone}`);
    if (withZoom) args.push('--with-zoom');
    if (label) args.push(`--label=${label}`);
    pushReminderFlags(args, { reminders, noReminders });
    const guests = parseAttendees(attendees);
    if (guests.length > 0) {
      const event = { calendarId, summary, from, to, allDay: Boolean(allDay), timezone, location, description, guests, attendees, withZoom: Boolean(withZoom) };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'calendar.create',
        message: 'Review and confirm this event, which will appear on the guests\' calendars:',
        confirmationLabel: CALENDAR_CONFIRM_LABEL,
        details: event,
        unsupportedNote: 'Create it without attendees instead; the user can add the guests in Google Calendar.',
        fallback: {
          args: { calendarId, summary, from, to, description, location, attendees, allDay, timezone, withZoom, label, reminders, noReminders, account },
          tool: 'gog_calendar_create',
          account,
          confirmToken,
          subject: () => ({ target: calendarId, payload: event, preview: event }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_calendar_update', {
    description: 'Update an existing calendar event. Zoom: withZoom adds a Zoom meeting, regenerateZoom replaces the existing one, removeZoom strips it. removeMeet clears the event\'s Google Meet conference data (e.g. before attaching another provider). Conference flags are independent — use one per call. '
      + 'A change guests can see (time, title, place, description, attendees, attachments, conferencing) on an event '
      + 'that has guests — or gains them — reads the event and asks the MCP host to show the user a confirmation prompt '
      + 'with the event as it stands and the change; no invitation email is sent. Reminder- or label-only changes and guest-free '
      + 'events are updated without asking.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      calendarId: z.string().describe('Calendar ID'),
      eventId: z.string().describe('Event ID'),
      summary: z.string().optional().describe('New event title'),
      from: z.string().optional().describe('New start time (RFC3339)'),
      to: z.string().optional().describe('New end time (RFC3339)'),
      description: z.string().optional().describe('New description'),
      location: z.string().optional().describe('New location'),
      attendees: z.string().optional().describe('New attendee emails, comma-separated (replaces ALL existing; set empty to clear). Per-attendee modifiers: ;optional, ;resource, ;comment=TEXT'),
      addAttendees: z.string().optional().describe('Attendee emails to add, comma-separated (preserves existing attendees). Per-attendee modifiers: ;optional, ;resource, ;comment=TEXT'),
      attachments: z.array(z.string()).optional().describe('File attachment URLs (e.g. Drive links). Replaces ALL existing attachments; pass a single empty string to clear them.'),
      withZoom: z.boolean().optional().describe('Create a Zoom video conference for this event'),
      regenerateZoom: z.boolean().optional().describe('Replace the event\'s existing Zoom video conference'),
      removeZoom: z.boolean().optional().describe('Remove the event\'s Zoom video conference'),
      removeMeet: z.boolean().optional().describe('Remove the event\'s Google Meet video conference (clears conference data only)'),
      label: z.string().optional().describe('Event label (its color category in Google Calendar), by name or ID; an empty string clears it. Google\'s default labels have no name, so those need the ID (gog_calendar_labels in the calendar package lists them).'),
      ...reminderParams,
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ calendarId, eventId, summary, from, to, description, location, attendees, addAttendees, attachments, withZoom, regenerateZoom, removeZoom, removeMeet, label, reminders, noReminders, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['calendar', 'update', pos(calendarId), pos(eventId)];
    if (summary !== undefined) args.push(`--summary=${summary}`);
    if (from !== undefined) args.push(`--from=${from}`);
    if (to !== undefined) args.push(`--to=${to}`);
    if (description !== undefined) args.push(`--description=${description}`);
    if (location !== undefined) args.push(`--location=${location}`);
    if (attendees !== undefined) args.push(`--attendees=${attendees}`);
    if (addAttendees) args.push(`--add-attendee=${addAttendees}`);
    if (attachments) for (const a of attachments) args.push(`--attachment=${a}`);
    if (withZoom) args.push('--with-zoom');
    if (regenerateZoom) args.push('--regenerate-zoom');
    if (removeZoom) args.push('--remove-zoom');
    if (removeMeet) args.push('--remove-meet');
    if (label !== undefined) args.push(`--label=${label}`);
    pushReminderFlags(args, { reminders, noReminders });
    // Every field guests can see. Reminders are per-user and a label belongs to
    // this calendar, so neither is on it.
    const changes = Object.fromEntries(Object.entries({
      summary, from, to, description, location, attendees, addAttendees, attachments,
      withZoom, regenerateZoom, removeZoom, removeMeet,
    }).filter(([, v]) => v !== undefined && v !== false));
    if (Object.keys(changes).length > 0) {
      const read = await readEvent(calendarId, eventId, account);
      if (read.error) return read.error;
      const { etag, ...current } = read.event;
      const added = [...parseAttendees(attendees), ...parseAttendees(addAttendees)];
      if (current.guests.length > 0 || added.length > 0) {
        const view = { calendarId, eventId, current, changes };
        const confirmation = await requireDispatchConfirmation(ctx, {
          action: 'calendar.update',
          message: 'Review and confirm this change to an event other people are on:',
          confirmationLabel: CALENDAR_CONFIRM_LABEL,
          details: view,
          unsupportedNote: 'Ask the user to make this change in Google Calendar.',
          fallback: {
            args: { calendarId, eventId, summary, from, to, description, location, attendees, addAttendees, attachments, withZoom, regenerateZoom, removeZoom, removeMeet, label, reminders, noReminders, account },
            tool: 'gog_calendar_update',
            account,
            confirmToken,
            // The etag rotates on any edit, so an event changed elsewhere between
            // the two phases is DRAFT_CHANGED rather than edited over.
            subject: () => ({ target: `${calendarId}/${eventId}`, revision: etag, payload: view, preview: view }),
          },
        });
        if (confirmation) return confirmation;
      }
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_calendar_delete', {
    description: 'Delete a calendar event. It disappears from every guest\'s calendar too, and for a recurring event gog '
      + 'deletes the WHOLE series, so when the event has guests or recurs this reads it and asks the MCP host to show '
      + 'the user a confirmation prompt with the event as it stands; a guest-free, one-off event is deleted without asking.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      calendarId: z.string().describe('Calendar ID'),
      eventId: z.string().describe('Event ID'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ calendarId, eventId, account, confirmToken }, ctx) => {
    const read = await readEvent(calendarId, eventId, account);
    if (read.error) return read.error;
    const { etag, ...event } = read.event;
    if (event.guests.length > 0 || event.recurring) {
      const view = { calendarId, eventId, event, scope: event.recurring ? 'the whole recurring series' : 'this event' };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'calendar.delete',
        message: event.recurring
          ? 'Review and confirm deleting this ENTIRE recurring series:'
          : 'Review and confirm deleting this event from every guest\'s calendar:',
        confirmationLabel: 'Confirm that this event should be deleted now.',
        details: view,
        unsupportedNote: 'Ask the user to delete it from Google Calendar.',
        fallback: {
          args: { calendarId, eventId, account },
          tool: 'gog_calendar_delete',
          account,
          confirmToken,
          subject: () => ({ target: `${calendarId}/${eventId}`, revision: etag, payload: view, preview: view }),
        },
      });
      if (confirmation) return confirmation;
    }
    // gog gates this delete behind a confirmation; the runner injects
    // --no-input, so without --force it refuses at runtime.
    return runOrDiagnose(['calendar', 'delete', pos(calendarId), pos(eventId), '--force'], { account });
  });

  server.registerTool('gog_calendar_respond', {
    description: 'Respond to a calendar event invitation. The organizer sees the response, so this reads the event and '
      + 'asks the MCP host to show the user a confirmation prompt with the event, organizer, response and comment; '
      + 'nothing is recorded unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      calendarId: z.string().describe('Calendar ID'),
      eventId: z.string().describe('Event ID'),
      status: z.enum(['accepted', 'declined', 'tentative']).describe('Response status'),
      comment: z.string().optional().describe('Optional comment to include with response'),
      sendUpdates: z.enum(['all', 'externalOnly', 'none']).optional().describe('Who Google emails about the response: all guests, only guests outside Google Calendar (externalOnly), or none. The organizer sees the response on the event either way.'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ calendarId, eventId, status, comment, sendUpdates, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['calendar', 'respond', pos(calendarId), pos(eventId), `--status=${status}`];
    if (comment) args.push(`--comment=${comment}`);
    if (sendUpdates) args.push(`--send-updates=${sendUpdates}`);
    const read = await readEvent(calendarId, eventId, account);
    if (read.error) return read.error;
    const { etag, ...event } = read.event;
    const view = { calendarId, eventId, event, response: status, ...(comment ? { comment } : {}), ...(sendUpdates ? { sendUpdates } : {}) };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'calendar.respond',
      message: 'Review and confirm this response, which the organizer will see:',
      confirmationLabel: 'Confirm that this response should be recorded now.',
      details: view,
      unsupportedNote: 'Ask the user to respond from Google Calendar.',
      fallback: {
        args: { calendarId, eventId, status, comment, sendUpdates, account },
        tool: 'gog_calendar_respond',
        account,
        confirmToken,
        subject: () => ({ target: `${calendarId}/${eventId}`, revision: etag, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(args, { account });
  });

  registerRunTool(server, { service: 'calendar', examples: '"calendars", "freebusy"', vet: vetCalendarRun });
}
