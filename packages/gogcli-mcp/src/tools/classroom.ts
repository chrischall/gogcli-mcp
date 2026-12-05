import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { accountParam, runOrDiagnose, registerRunTool, pageTokenParam, pageAliasParam, resolvePageToken} from './utils.js';
import { pos } from '../argv.js';
import type { GogArg } from '../runner.js';
import { bodyPreview, CONFIRM_FALLBACK_DESCRIPTION, confirmTokenParam, flagValue, flagValues, gatedElsewhere, hasCommandWord, refusedInRun, requireDispatchConfirmation, resultText } from '../dispatch-confirmation.js';

// gog's spellings (internal/cmd/classroom*.go; aliases per `gog schema` 0.41.0),
// each alias mapped to the resource it names.
const CLASSROOM_CREATE_WORDS = new Set(['create', 'add', 'new']);
const CLASSROOM_DELETE_WORDS = new Set(['delete', 'rm', 'del', 'remove']);
const CLASSROOM_UPDATE_WORDS = new Set(['update', 'edit', 'set']);
const CLASSROOM_RETURN_WORDS = new Set(['return', 'send']);
const CLASSROOM_ASSIGNEE_WORDS = new Set(['assignees', 'assign']);
const CLASSROOM_JOIN_WORDS = new Set(['join', 'enroll']);
const CLASSROOM_LEAVE_WORDS = new Set(['leave', 'unenroll']);
type ClassroomGroup = 'courses' | 'announcements' | 'invitations' | 'coursework' | 'materials' | 'students' | 'teachers' | 'submissions' | 'guardian-invitations' | 'guardians';
const CLASSROOM_GROUPS: Record<string, ClassroomGroup> = {
  courses: 'courses', course: 'courses',
  announcements: 'announcements', announcement: 'announcements', ann: 'announcements',
  invitations: 'invitations', invitation: 'invitations', invites: 'invitations',
  coursework: 'coursework', work: 'coursework',
  materials: 'materials', material: 'materials',
  students: 'students', student: 'students',
  teachers: 'teachers', teacher: 'teachers',
  submissions: 'submissions', submission: 'submissions',
  'guardian-invitations': 'guardian-invitations', 'guardian-invites': 'guardian-invitations',
  guardians: 'guardians', guardian: 'guardians',
};

// One definition of "reaches students", shared by gog_classroom_run's vet and
// the dedicated tools in gogcli-mcp-classroom (exported through lib.js), so the
// refusal and the gate cannot drift. Pass `undefined` for a value not sent.

/** True when a create reaches students: anything but an unscheduled DRAFT (gog's default state is PUBLISHED). */
export function classroomCreatePublishes(state: string | undefined, scheduled: string | undefined): boolean {
  return state?.toUpperCase() !== 'DRAFT' || scheduled !== undefined;
}

/**
 * True when an update publishes existing work to students: state PUBLISHED
 * publishes now; a schedule publishes then (a scheduled item is a draft that
 * publishes itself). A text edit or a return to DRAFT is neither.
 */
export function classroomUpdatePublishes(state: string | undefined, scheduled: string | undefined): boolean {
  return state?.toUpperCase() === 'PUBLISHED' || scheduled !== undefined;
}

/** True when an assignees change shows an item to more students: ALL_STUDENTS or an added student. Removing students only narrows it. */
export function classroomAssigneesWiden(mode: string | undefined, addStudents: readonly string[] | undefined): boolean {
  return mode?.toUpperCase() === 'ALL_STUDENTS' || (addStudents?.length ?? 0) > 0;
}

/**
 * Every value forwarded for `--name`, or `[undefined]` when it is absent. gog
 * reads the LAST of a repeated flag, so a refusing vet asks whether ANY
 * combination of the forwarded values reaches students.
 */
function occurrences(args: readonly string[], name: string): Array<string | undefined> {
  const values = flagValues(args, name);
  return values.length > 0 ? values : [undefined];
}

function anyCombination(args: readonly string[], test: (state: string | undefined, scheduled: string | undefined) => boolean): boolean {
  const schedules = occurrences(args, 'scheduled');
  return occurrences(args, 'state').some((state) => schedules.some((scheduled) => test(state, scheduled)));
}

const publishesToStudents = (args: readonly string[]) => anyCombination(args, classroomUpdatePublishes);
const createsVisibleWork = (args: readonly string[]) => anyCombination(args, classroomCreatePublishes);
const widensAssignees = (args: readonly string[]) =>
  occurrences(args, 'mode').some((mode) => classroomAssigneesWiden(mode, flagValues(args, 'add-student')));

/** True when any forwarded `--user` names someone other than the caller (gog's default, and `me`, is the caller). */
function namesSomeoneElse(args: readonly string[]): boolean {
  return flagValues(args, 'user').some((user) => user.toLowerCase() !== 'me');
}

/**
 * gog_classroom_run must not post, publish, enrol, return or invite what the
 * dedicated tools would ask about (#400; SEC-3, fleet-audit #932; SEC-6).
 * Publishing through `update --state=PUBLISHED` was the two-step around the
 * create gate that closed for Gmail drafts, so the update words are vetted on
 * their flags. Deletes that destroy a course or coursework (and every
 * submission to it) go to the tools that ask first.
 */
export function vetClassroomRun(subcommand: string, args: readonly string[]): string | undefined {
  const sub = subcommand.toLowerCase();
  if (!Object.hasOwn(CLASSROOM_GROUPS, sub)) return undefined;
  const group = CLASSROOM_GROUPS[sub]!;
  const via = 'gog_classroom_run';
  const what = (word: string) => `gog classroom ${sub} ${word.toLowerCase()}`;
  const create = hasCommandWord(args, CLASSROOM_CREATE_WORDS);
  const update = hasCommandWord(args, CLASSROOM_UPDATE_WORDS);
  const remove = hasCommandWord(args, CLASSROOM_DELETE_WORDS);
  const widenedAssignees = (tool: string): string | undefined => {
    const word = hasCommandWord(args, CLASSROOM_ASSIGNEE_WORDS);
    return word && widensAssignees(args) ? gatedElsewhere(what(word), via, 'shows it to more students', tool) : undefined;
  };
  switch (group) {
    case 'courses': {
      if (remove) return gatedElsewhere(what(remove), via, 'deletes a course', 'gog_classroom_courses_delete');
      // `courses join|enroll --user=<someone>` makes the same Students/Teachers
      // create call as the gated roster adds (fleet-audit #1191); joining as
      // yourself (gog's default --user=me) reaches nobody else.
      const join = hasCommandWord(args, CLASSROOM_JOIN_WORDS);
      if (join && namesSomeoneElse(args)) {
        return flagValues(args, 'role').some((role) => role.toLowerCase() === 'teacher')
          ? gatedElsewhere(what(join), via, "gives someone a teacher's access to a class and its roster", 'gog_classroom_courses_join')
          : gatedElsewhere(what(join), via, 'enrols someone in a class', 'gog_classroom_courses_join');
      }
      // `courses leave|unenroll --user=<someone>` takes someone else out of it.
      const leave = hasCommandWord(args, CLASSROOM_LEAVE_WORDS);
      if (leave && namesSomeoneElse(args)) {
        return gatedElsewhere(what(leave), via, 'removes someone from a class', 'gog_classroom_courses_leave');
      }
      // `courses update --owner` hands the course to someone else (#1258).
      if (update && flagValue(args, 'owner') !== undefined) {
        return gatedElsewhere(what(update), via, 'transfers ownership of a course', 'gog_classroom_courses_update');
      }
      return undefined;
    }
    case 'announcements':
      if (create) return gatedElsewhere(what(create), via, 'posts to a class', 'gog_classroom_announcements_create');
      if (update && publishesToStudents(args)) return gatedElsewhere(what(update), via, 'publishes an announcement to a class', 'gog_classroom_announcements_update');
      return widenedAssignees('gog_classroom_announcements_assignees');
    case 'invitations':
      return create ? gatedElsewhere(what(create), via, 'invites someone to a class', 'gog_classroom_invitations_create') : undefined;
    case 'coursework':
      // An unscheduled DRAFT reaches nobody, and gog_classroom_coursework_create
      // does not ask about one either; publishing it later is the update below.
      if (create && createsVisibleWork(args)) return gatedElsewhere(what(create), via, 'posts coursework to a class', 'gog_classroom_coursework_create');
      if (remove) return gatedElsewhere(what(remove), via, 'deletes coursework and every submission to it', 'gog_classroom_coursework_delete');
      if (update && publishesToStudents(args)) return gatedElsewhere(what(update), via, 'publishes work to students', 'gog_classroom_coursework_update');
      return widenedAssignees('gog_classroom_coursework_assignees');
    case 'materials':
      if (create && createsVisibleWork(args)) return gatedElsewhere(what(create), via, 'publishes material to students', 'gog_classroom_materials_create');
      if (remove) return gatedElsewhere(what(remove), via, 'deletes course material for good', 'gog_classroom_materials_delete');
      if (update && publishesToStudents(args)) return gatedElsewhere(what(update), via, 'publishes material to students', 'gog_classroom_materials_update');
      return undefined;
    case 'students':
      return create ? gatedElsewhere(what(create), via, 'enrols someone in a class', 'gog_classroom_students_add') : undefined;
    case 'teachers':
      return create ? gatedElsewhere(what(create), via, "gives someone a teacher's access to a class and its roster", 'gog_classroom_teachers_add') : undefined;
    case 'submissions': {
      const word = hasCommandWord(args, CLASSROOM_RETURN_WORDS);
      return word ? gatedElsewhere(what(word), via, 'returns work to a student, who is notified', 'gog_classroom_submissions_return') : undefined;
    }
    case 'guardian-invitations':
      return create ? gatedElsewhere(what(create), via, 'emails a guardian invitation', 'gog_classroom_guardian_invitations_create') : undefined;
    case 'guardians':
      return remove ? gatedElsewhere(what(remove), via, "removes a guardian's access to a student's Classroom summaries", 'gog_classroom_guardians_delete') : undefined;
  }
}

/**
 * The course a Classroom dispatch reaches, for its confirmation prompt: a user
 * approving "post to 123456789" cannot tell which class that is. Read on every
 * call, so it is also the token fallback's phase-2 re-read. Unreadable output
 * names nothing rather than throwing.
 */
export async function readCourse(
  courseId: string,
  account: string | undefined,
  // A sub-package passes the runOrDiagnose it imported from lib.js, so its own
  // tests' mock of that seam covers this read too.
  runner: typeof runOrDiagnose = runOrDiagnose,
) {
  const got = await runner(['classroom', 'courses', 'get', pos(courseId)], { account });
  if (got.isError) return { error: got };
  let course: { name?: unknown; section?: unknown; ownerId?: unknown } | undefined;
  try {
    course = (JSON.parse(resultText(got)) as { course?: typeof course } | null)?.course;
  } catch {
    course = undefined;
  }
  return {
    course: {
      id: courseId,
      ...(typeof course?.name === 'string' ? { name: course.name } : {}),
      ...(typeof course?.section === 'string' ? { section: course.section } : {}),
    },
    // Kept out of `course` so every other prompt's view is unchanged; the
    // ownership-transfer prompt shows it as the current owner.
    ...(typeof course?.ownerId === 'string' ? { ownerId: course.ownerId } : {}),
  };
}

/** JSON object under `key` in a gog result, or undefined for unreadable output. */
function nested(raw: string, key: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    const inner = parsed?.[key];
    return inner && typeof inner === 'object' ? inner as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
const num = (v: unknown) => (typeof v === 'number' ? v : undefined);

/** The coursework a Classroom dispatch touches, by title. Same contract as {@link readCourse}. */
export async function readCoursework(
  courseId: string,
  courseworkId: string,
  account: string | undefined,
  runner: typeof runOrDiagnose = runOrDiagnose,
) {
  const got = await runner(['classroom', 'coursework', 'get', pos(courseId), pos(courseworkId)], { account });
  if (got.isError) return { error: got };
  const work = nested(resultText(got), 'coursework');
  const title = str(work?.title);
  return { coursework: { id: courseworkId, ...(title !== undefined ? { title } : {}) } };
}

/** The Classroom items a publish-through-update reaches students with. */
export type ClassroomWorkKind = 'announcements' | 'coursework';

/** What {@link readClassroomWork} names about an item; each field only when gog returned it as a string. */
export interface ClassroomWork {
  id: string;
  text?: string;
  title?: string;
  description?: string;
  state?: string;
  updateTime?: string;
}

/**
 * The announcement or coursework a publish reaches students with, for its
 * confirmation prompt (the text, or the title and description: a user
 * approving "publish a1" cannot tell what a1 says) and as the token fallback's
 * revision (updateTime rotates on every edit, so an approval never publishes
 * text it did not name). Read on every call. gog 0.41.0 nests the payload
 * under `announcement` or `coursework` (internal/cmd/classroom_*.go; not the
 * API's `courseWork`); unreadable output names nothing rather than throwing.
 */
export async function readClassroomWork(
  kind: ClassroomWorkKind,
  courseId: string,
  itemId: string,
  account: string | undefined,
  // A sub-package passes the runOrDiagnose it imported from lib.js (see readCourse).
  runner: typeof runOrDiagnose = runOrDiagnose,
): Promise<{ error: Awaited<ReturnType<typeof runOrDiagnose>>; work?: undefined } | { error?: undefined; work: ClassroomWork }> {
  const got = await runner(['classroom', kind, 'get', pos(courseId), pos(itemId)], { account });
  if (got.isError) return { error: got };
  const item = nested(resultText(got), kind === 'announcements' ? 'announcement' : 'coursework');
  const work: ClassroomWork = { id: itemId };
  for (const key of ['text', 'title', 'description', 'state', 'updateTime'] as const) {
    const value = str(item?.[key]);
    if (value !== undefined) work[key] = value;
  }
  return { work };
}

/**
 * A submission as a return's prompt shows it — whose it is, its state and
 * grades — plus its `updateTime` apart, as the token fallback's revision: a
 * submission re-graded between the phases is DRAFT_CHANGED, not returned with a
 * grade the user never saw.
 */
export async function readSubmission(
  courseId: string,
  courseworkId: string,
  submissionId: string,
  account: string | undefined,
  runner: typeof runOrDiagnose = runOrDiagnose,
) {
  const got = await runner(['classroom', 'submissions', 'get', pos(courseId), pos(courseworkId), pos(submissionId)], { account });
  if (got.isError) return { error: got };
  const sub = nested(resultText(got), 'submission');
  const fields = {
    student: str(sub?.userId),
    state: str(sub?.state),
    draftGrade: num(sub?.draftGrade),
    assignedGrade: num(sub?.assignedGrade),
  };
  const updateTime = str(sub?.updateTime);
  return {
    submission: {
      id: submissionId,
      ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)),
    } as { id: string; student?: string; state?: string; draftGrade?: number; assignedGrade?: number },
    ...(updateTime !== undefined ? { updateTime } : {}),
  };
}

/**
 * A person on a course roster by name and email, for a prompt that would
 * otherwise show only a numeric user id. Best effort: an unreadable or failed
 * read falls back to the id the caller has.
 */
export async function studentLabel(
  courseId: string,
  userId: string,
  account: string | undefined,
  runner: typeof runOrDiagnose = runOrDiagnose,
): Promise<string> {
  const got = await runner(['classroom', 'students', 'get', pos(courseId), pos(userId)], { account });
  if (got.isError) return userId;
  const profile = nested(resultText(got), 'student')?.profile as { name?: { fullName?: unknown }; emailAddress?: unknown } | undefined;
  const name = str(profile?.name?.fullName);
  const email = str(profile?.emailAddress);
  if (name && email) return `${name} <${email}>`;
  return name ?? email ?? userId;
}

export function registerClassroomTools(server: McpServer): void {
  server.registerTool('gog_classroom_courses_list', {
    description: 'List Google Classroom courses.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      state: z.string().optional().describe('Comma-separated course states (ACTIVE, ARCHIVED, PROVISIONED, DECLINED, SUSPENDED)'),
      teacher: z.string().optional().describe('Filter by teacher user ID'),
      student: z.string().optional().describe('Filter by student user ID'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ state, teacher, student, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'courses', 'list'];
    if (state) args.push(`--state=${state}`);
    if (teacher) args.push(`--teacher=${teacher}`);
    if (student) args.push(`--student=${student}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_courses_get', {
    description: 'Get a single Google Classroom course by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      account: accountParam,
    }),
  }, async ({ courseId, account }) => {
    return runOrDiagnose(['classroom', 'courses', 'get', pos(courseId)], { account });
  });

  server.registerTool('gog_classroom_students_list', {
    description: 'List students enrolled in a Google Classroom course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ courseId, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'students', 'list', pos(courseId)];
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_students_get', {
    description: 'Get a specific student enrolled in a course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      userId: z.string().describe('Student user ID'),
      account: accountParam,
    }),
  }, async ({ courseId, userId, account }) => {
    return runOrDiagnose(['classroom', 'students', 'get', pos(courseId), pos(userId)], { account });
  });

  server.registerTool('gog_classroom_teachers_list', {
    description: 'List teachers in a Google Classroom course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ courseId, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'teachers', 'list', pos(courseId)];
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_teachers_get', {
    description: 'Get a specific teacher in a course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      userId: z.string().describe('Teacher user ID'),
      account: accountParam,
    }),
  }, async ({ courseId, userId, account }) => {
    return runOrDiagnose(['classroom', 'teachers', 'get', pos(courseId), pos(userId)], { account });
  });

  server.registerTool('gog_classroom_roster', {
    description: 'List the full roster (students and/or teachers) of a Google Classroom course. Omit both flags to return both groups.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      students: z.boolean().optional().describe('Include students only'),
      teachers: z.boolean().optional().describe('Include teachers only'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ courseId, students, teachers, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'roster', pos(courseId)];
    if (students) args.push('--students');
    if (teachers) args.push('--teachers');
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_coursework_list', {
    description: 'List coursework (assignments, questions, materials) for a course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      state: z.string().optional().describe('Filter by coursework state (PUBLISHED, DRAFT, DELETED)'),
      topic: z.string().optional().describe('Filter by topic ID'),
      orderBy: z.string().optional().describe('Sort order (e.g. "updateTime desc")'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      scanPages: z.number().optional().describe('Max pages to scan when filtering'),
      account: accountParam,
    }),
  }, async ({ courseId, state, topic, orderBy, max, pageToken, page, all, scanPages, account }) => {
    const args: GogArg[] = ['classroom', 'coursework', 'list', pos(courseId)];
    if (state) args.push(`--state=${state}`);
    if (topic) args.push(`--topic=${topic}`);
    if (orderBy) args.push(`--order-by=${orderBy}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    if (scanPages !== undefined) args.push(`--scan-pages=${scanPages}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_coursework_get', {
    description: 'Get a single coursework item by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      account: accountParam,
    }),
  }, async ({ courseId, courseworkId, account }) => {
    return runOrDiagnose(['classroom', 'coursework', 'get', pos(courseId), pos(courseworkId)], { account });
  });

  server.registerTool('gog_classroom_submissions_list', {
    description: 'List student submissions for a coursework item.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      state: z.string().optional().describe('Filter by submission state'),
      late: z.enum(['late', 'not-late']).optional().describe('Filter by late status'),
      user: z.string().optional().describe('Filter by student user ID'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ courseId, courseworkId, state, late, user, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'submissions', 'list', pos(courseId), pos(courseworkId)];
    if (state) args.push(`--state=${state}`);
    if (late) args.push(`--late=${late}`);
    if (user) args.push(`--user=${user}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_submissions_get', {
    description: 'Get a single submission by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      submissionId: z.string().describe('Submission ID'),
      account: accountParam,
    }),
  }, async ({ courseId, courseworkId, submissionId, account }) => {
    return runOrDiagnose(['classroom', 'submissions', 'get', pos(courseId), pos(courseworkId), pos(submissionId)], { account });
  });

  server.registerTool('gog_classroom_submissions_grade', {
    description: 'Grade a student submission. Set draft and/or assigned grade values.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      submissionId: z.string().describe('Submission ID'),
      draft: z.string().optional().describe('Draft grade value'),
      assigned: z.string().optional().describe('Assigned (final) grade value'),
      account: accountParam,
    }),
  }, async ({ courseId, courseworkId, submissionId, draft, assigned, account }) => {
    const args: GogArg[] = ['classroom', 'submissions', 'grade', pos(courseId), pos(courseworkId), pos(submissionId)];
    if (draft) args.push(`--draft=${draft}`);
    if (assigned) args.push(`--assigned=${assigned}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_submissions_return', {
    description: 'Return a graded submission to the student, who is notified and sees the grade. Reads the course, the '
      + 'coursework and the submission and asks the MCP host to show the user a confirmation prompt with the class, the '
      + 'assignment, the student and the grade being returned; nothing is returned unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      submissionId: z.string().describe('Submission ID'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, courseworkId, submissionId, account, confirmToken }, ctx) => {
    const course = await readCourse(courseId, account);
    if (course.error) return course.error;
    const work = await readCoursework(courseId, courseworkId, account);
    if (work.error) return work.error;
    const sub = await readSubmission(courseId, courseworkId, submissionId, account);
    if (sub.error) return sub.error;
    const submission = sub.submission.student
      ? { ...sub.submission, student: await studentLabel(courseId, sub.submission.student, account) }
      : sub.submission;
    const view = { course: course.course, coursework: work.coursework, submission };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.submission-return',
      message: 'Review and confirm returning this work — the student is notified and sees the grade:',
      confirmationLabel: 'Confirm that this submission should be returned to the student now.',
      details: view,
      unsupportedNote: 'Ask the user to return it from Classroom.',
      fallback: {
        args: { courseId, courseworkId, submissionId, account },
        tool: 'gog_classroom_submissions_return',
        account,
        confirmToken,
        subject: () => ({ target: `${courseId}/${courseworkId}/${submissionId}`, revision: sub.updateTime, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'submissions', 'return', pos(courseId), pos(courseworkId), pos(submissionId)], { account });
  });

  server.registerTool('gog_classroom_submissions_turn_in', {
    description: 'Turn in a student submission (student action).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      submissionId: z.string().describe('Submission ID'),
      account: accountParam,
    }),
  }, async ({ courseId, courseworkId, submissionId, account }) => {
    return runOrDiagnose(['classroom', 'submissions', 'turn-in', pos(courseId), pos(courseworkId), pos(submissionId)], { account });
  });

  server.registerTool('gog_classroom_submissions_reclaim', {
    description: 'Reclaim a turned-in submission (student action to edit a submission).',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      submissionId: z.string().describe('Submission ID'),
      account: accountParam,
    }),
  }, async ({ courseId, courseworkId, submissionId, account }) => {
    return runOrDiagnose(['classroom', 'submissions', 'reclaim', pos(courseId), pos(courseworkId), pos(submissionId)], { account });
  });

  server.registerTool('gog_classroom_announcements_list', {
    description: 'List announcements in a Google Classroom course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      state: z.string().optional().describe('Filter by announcement state'),
      orderBy: z.string().optional().describe('Sort order'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ courseId, state, orderBy, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'announcements', 'list', pos(courseId)];
    if (state) args.push(`--state=${state}`);
    if (orderBy) args.push(`--order-by=${orderBy}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_announcements_get', {
    description: 'Get a single announcement by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      announcementId: z.string().describe('Announcement ID'),
      account: accountParam,
    }),
  }, async ({ courseId, announcementId, account }) => {
    return runOrDiagnose(['classroom', 'announcements', 'get', pos(courseId), pos(announcementId)], { account });
  });

  server.registerTool('gog_classroom_announcements_create', {
    description: 'Create an announcement in a Google Classroom course. Unless state is DRAFT with no scheduled time '
      + '(which students cannot see; a scheduled draft publishes itself), this reads the course and asks the MCP host to '
      + 'show the user a confirmation prompt with the class, the full text and when it publishes; nothing is posted '
      + 'unless they accept. To stage one without asking, pass state DRAFT and no scheduled time.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      text: z.string().describe('Announcement text'),
      state: z.enum(['PUBLISHED', 'DRAFT']).optional().describe('State (an unscheduled DRAFT is visible only to teachers and needs no confirmation)'),
      scheduled: z.string().optional().describe('Scheduled publish time (asks the user to confirm, even for a DRAFT)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, text, state, scheduled, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'announcements', 'create', pos(courseId), `--text=${text}`];
    if (state) args.push(`--state=${state}`);
    if (scheduled) args.push(`--scheduled=${scheduled}`);
    // An unscheduled draft reaches nobody until a teacher publishes it: it is
    // this tool's own staging twin, so it needs no confirmation. A scheduled
    // one publishes itself.
    if (state !== 'DRAFT' || scheduled) {
      const read = await readCourse(courseId, account);
      if (read.error) return read.error;
      const publishes = scheduled ? `at ${scheduled}` : 'immediately';
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.announcement-create',
        message: 'Review and confirm this Classroom announcement:',
        confirmationLabel: 'Confirm that this announcement should be posted to the class.',
        details: { course: read.course, publishes, textPreview: bodyPreview(text) },
        unsupportedNote: 'Create it with state DRAFT instead; the user can review and post it from Classroom.',
        fallback: {
          args: { courseId, text, state, scheduled, account },
          tool: 'gog_classroom_announcements_create',
          account,
          confirmToken,
          subject: () => {
            const view = { course: read.course, publishes, text };
            return { target: courseId, payload: view, preview: view };
          },
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_topics_list', {
    description: 'List topics in a Google Classroom course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ courseId, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'topics', 'list', pos(courseId)];
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_topics_get', {
    description: 'Get a single topic by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      topicId: z.string().describe('Topic ID'),
      account: accountParam,
    }),
  }, async ({ courseId, topicId, account }) => {
    return runOrDiagnose(['classroom', 'topics', 'get', pos(courseId), pos(topicId)], { account });
  });

  server.registerTool('gog_classroom_invitations_list', {
    description: 'List Google Classroom invitations.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      course: z.string().optional().describe('Filter by course ID'),
      user: z.string().optional().describe('Filter by user ID'),
      max: z.number().optional().describe('Max results per page'),
      pageToken: pageTokenParam,
      page: pageAliasParam,
      all: z.boolean().optional().describe('Fetch all pages'),
      account: accountParam,
    }),
  }, async ({ course, user, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'invitations', 'list'];
    if (course) args.push(`--course=${course}`);
    if (user) args.push(`--user=${user}`);
    if (max !== undefined) args.push(`--max=${max}`);
    const token = resolvePageToken({ pageToken, page });
    if (token) args.push(`--page=${token}`);
    if (all) args.push('--all');
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_invitations_get', {
    description: 'Get a single invitation by ID.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      invitationId: z.string().describe('Invitation ID'),
      account: accountParam,
    }),
  }, async ({ invitationId, account }) => {
    return runOrDiagnose(['classroom', 'invitations', 'get', pos(invitationId)], { account });
  });

  server.registerTool('gog_classroom_invitations_accept', {
    description: 'Accept a Google Classroom invitation.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      invitationId: z.string().describe('Invitation ID'),
      account: accountParam,
    }),
  }, async ({ invitationId, account }) => {
    return runOrDiagnose(['classroom', 'invitations', 'accept', pos(invitationId)], { account });
  });

  server.registerTool('gog_classroom_profile_get', {
    description: 'Get a Google Classroom user profile. Omit userId to fetch the authenticated user.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      userId: z.string().optional().describe('User ID (omit for self)'),
      account: accountParam,
    }),
  }, async ({ userId, account }) => {
    const args: GogArg[] = ['classroom', 'profile', 'get'];
    if (userId) args.push(pos(userId));
    return runOrDiagnose(args, { account });
  });

  registerRunTool(server, {
    service: 'classroom',
    examples: '"guardians", "materials", "guardian-invitations"',
    vet: vetClassroomRun,
    note: 'Covers anything not wrapped by the dedicated tools (guardians, guardian-invitations, materials, coursework assignees, announcement assignees, etc.).',
  });
}
