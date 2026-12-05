import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import {
  accountParam,
  runOrDiagnose,
  pos,
  readCourse,
  readCoursework,
  readClassroomWork,
  requireDispatchConfirmation,
  bodyPreview,
  CONFIRM_FALLBACK_DESCRIPTION,
  confirmTokenParam,
  classroomCreatePublishes,
  classroomUpdatePublishes,
  classroomAssigneesWiden,
  studentLabel,
  resultText,
  paginationParams,
  pushPaginationFlags,
} from '../../../gogcli-mcp/src/lib.js';
import type { GogArg } from '../../../gogcli-mcp/src/lib.js';

const courseState = z.enum(['ACTIVE', 'ARCHIVED', 'PROVISIONED', 'DECLINED', 'SUSPENDED']);
const workState = z.enum(['PUBLISHED', 'DRAFT']);
const workType = z.enum(['ASSIGNMENT', 'SHORT_ANSWER_QUESTION', 'MULTIPLE_CHOICE_QUESTION']);

// ============================================================================
// PUBLISHING THROUGH UPDATE is on the dispatch rail (SEC-3, fleet-audit #932).
// gog_classroom_announcements_create asks unless the state is DRAFT — the
// draft path is documented as the way through on a client that cannot be
// prompted — so create-as-DRAFT then update-to-PUBLISHED was the same two-step
// around a gate that closed for Gmail drafts. An update that publishes (state
// PUBLISHED, or a schedule: a scheduled item is a draft that publishes itself)
// reads the course and the item and asks, with the text or title the class
// will actually see; a text edit, a due date or a return to DRAFT does not.
// ============================================================================

/** When an update makes work visible to students, in the words the prompt uses; undefined when it does not. */
function publishesWhen(state: string | undefined, scheduled: string | undefined): string | undefined {
  if (scheduled) return `at ${scheduled}`;
  return state === 'PUBLISHED' ? 'immediately' : undefined;
}

const PUBLISH_DESCRIPTION = ' Publishing it (state PUBLISHED, or a scheduled time) reads the course and the item and asks the MCP host to '
  + 'show the user a confirmation prompt with the class and what students will see; nothing is published unless they '
  + 'accept. Other edits, and a return to DRAFT, need no confirmation.' + CONFIRM_FALLBACK_DESCRIPTION;

// Fields shared by courses_create and courses_update. `name` is required on
// create, optional on update — keep it out of this fragment so each tool can
// declare its own rule.
const courseSharedFields = {
  owner: z.string().optional().describe('Owner user ID (default "me" on create)'),
  section: z.string().optional().describe('Section'),
  descriptionHeading: z.string().optional().describe('Description heading'),
  description: z.string().optional().describe('Description'),
  room: z.string().optional().describe('Room'),
  state: courseState.optional().describe('Course state'),
};

// Fields shared by coursework_create and coursework_update.
const courseworkSharedFields = {
  description: z.string().optional().describe('Description'),
  type: workType.optional().describe('Work type (default: ASSIGNMENT)'),
  state: workState.optional().describe('State'),
  maxPoints: z.number().optional().describe('Max points'),
  due: z.string().optional().describe('Due datetime (combined date+time)'),
  dueDate: z.string().optional().describe('Due date (YYYY-MM-DD)'),
  dueTime: z.string().optional().describe('Due time (HH:MM)'),
  scheduled: z.string().optional().describe('Scheduled publish time'),
  topic: z.string().optional().describe('Topic ID'),
};

export function registerExtraClassroomTools(server: McpServer): void {
  server.registerTool('gog_classroom_courses_create', {
    description: 'Create a new Google Classroom course.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      name: z.string().describe('Course name'),
      ...courseSharedFields,
      account: accountParam,
    }),
  }, async ({ name, owner, section, descriptionHeading, description, room, state, account }) => {
    const args: GogArg[] = ['classroom', 'courses', 'create', `--name=${name}`];
    if (owner) args.push(`--owner=${owner}`);
    if (section) args.push(`--section=${section}`);
    if (descriptionHeading) args.push(`--description-heading=${descriptionHeading}`);
    if (description) args.push(`--description=${description}`);
    if (room) args.push(`--room=${room}`);
    if (state) args.push(`--state=${state}`);
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_courses_update', {
    description: 'Update an existing Google Classroom course. Setting owner transfers ownership of the course to that '
      + 'user — an access grant like inviting an OWNER — so the tool reads the course and asks the MCP host to show the '
      + 'user a confirmation prompt naming it and the new owner first; nothing changes unless they accept. Updates '
      + 'that leave the owner alone run without a prompt.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      name: z.string().optional().describe('Course name'),
      ...courseSharedFields,
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, name, owner, section, descriptionHeading, description, room, state, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'courses', 'update', pos(courseId)];
    if (name) args.push(`--name=${name}`);
    if (owner) args.push(`--owner=${owner}`);
    if (section) args.push(`--section=${section}`);
    if (descriptionHeading) args.push(`--description-heading=${descriptionHeading}`);
    if (description) args.push(`--description=${description}`);
    if (room) args.push(`--room=${room}`);
    if (state) args.push(`--state=${state}`);
    if (owner) {
      // fleet-audit #1258: the other route to the same grant
      // (invitations_create role OWNER) already asks.
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const changes = Object.fromEntries(Object.entries({ name, section, descriptionHeading, description, room, state })
        .filter(([, v]) => v));
      const view = {
        course: read.course,
        ...(read.ownerId ? { currentOwner: read.ownerId } : {}),
        newOwner: owner,
        grants: 'ownership of the course: full control of it, its roster and its coursework',
        ...(Object.keys(changes).length > 0 ? { alsoChanges: changes } : {}),
      };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.course-owner-transfer',
        message: 'Review and confirm transferring OWNERSHIP of this course:',
        confirmationLabel: 'Confirm that ownership of this course should be transferred now.',
        details: view,
        unsupportedNote: 'Leave owner unset to update the course, or ask the user to transfer ownership from Classroom.',
        fallback: {
          args: { courseId, name, owner, section, descriptionHeading, description, room, state, account },
          tool: 'gog_classroom_courses_update',
          account,
          confirmToken,
          subject: () => ({ target: courseId, payload: view, preview: view }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_courses_delete', {
    description: 'Delete a Google Classroom course — its coursework, submissions and grades go with it, for good. Reads '
      + 'the course and asks the MCP host to show the user a confirmation prompt naming it first; nothing is deleted '
      + 'unless they accept. gog_classroom_courses_archive is the reversible alternative.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, account, confirmToken }, ctx) => {
    const read = await readCourse(courseId, account, runOrDiagnose);
    if (read.error) return read.error;
    const view = { course: read.course, deletes: 'the course with all of its coursework, submissions and grades, for good' };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.course-delete',
      message: 'Review and confirm PERMANENTLY deleting this course:',
      confirmationLabel: 'Confirm that this course should be deleted now.',
      details: view,
      unsupportedNote: 'Archive it with gog_classroom_courses_archive instead, or ask the user to delete it from Classroom.',
      fallback: {
        args: { courseId, account },
        tool: 'gog_classroom_courses_delete',
        account,
        confirmToken,
        subject: () => ({ target: courseId, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'courses', 'delete', pos(courseId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_classroom_courses_archive', {
    description: 'Archive a Google Classroom course.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      account: accountParam,
    }),
  }, async ({ courseId, account }) => {
    return runOrDiagnose(['classroom', 'courses', 'archive', pos(courseId)], { account });
  });

  server.registerTool('gog_classroom_courses_unarchive', {
    description: 'Unarchive a Google Classroom course (restore to ACTIVE).',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      account: accountParam,
    }),
  }, async ({ courseId, account }) => {
    return runOrDiagnose(['classroom', 'courses', 'unarchive', pos(courseId)], { account });
  });

  server.registerTool('gog_classroom_students_add', {
    description: 'Add a student to a Google Classroom course. Adding someone else gives them the class stream and '
      + 'materials, so this reads the course and asks the MCP host to show the user a confirmation prompt with the class '
      + 'and the student first; enrolling yourself ("me") does not ask.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      userId: z.string().describe('Student user ID or email (or "me")'),
      enrollmentCode: z.string().optional().describe('Enrollment code (required if adding self via code)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, userId, enrollmentCode, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'students', 'add', pos(courseId), pos(userId)];
    if (enrollmentCode) args.push(`--enrollment-code=${enrollmentCode}`);
    if (userId.toLowerCase() !== 'me') {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const view = { course: read.course, student: userId };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.student-add',
        message: 'Review and confirm adding this student to the class:',
        confirmationLabel: 'Confirm that this person should be added to the class now.',
        details: view,
        unsupportedNote: 'Ask the user to add them from Classroom, or invite them with gog_classroom_invitations_create.',
        fallback: {
          args: { courseId, userId, enrollmentCode, account },
          tool: 'gog_classroom_students_add',
          account,
          confirmToken,
          subject: () => ({ target: `${courseId}/${userId}`, payload: view, preview: view }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_students_remove', {
    description: 'Remove a student from a Google Classroom course.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      userId: z.string().describe('Student user ID'),
      account: accountParam,
    }),
  }, async ({ courseId, userId, account }) => {
    return runOrDiagnose(['classroom', 'students', 'remove', pos(courseId), pos(userId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_classroom_teachers_add', {
    description: 'Add a teacher to a Google Classroom course. A co-teacher sees every student\'s work and grades, so '
      + 'this reads the course and asks the MCP host to show the user a confirmation prompt with the class and the '
      + 'teacher first; nothing changes unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      userId: z.string().describe('Teacher user ID or email'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, userId, account, confirmToken }, ctx) => {
    const read = await readCourse(courseId, account, runOrDiagnose);
    if (read.error) return read.error;
    const view = { course: read.course, teacher: userId, grants: 'teacher access: every student\'s work, grades and roster' };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.teacher-add',
      message: 'Review and confirm giving this person teacher access to the class:',
      confirmationLabel: 'Confirm that this person should become a teacher of the class now.',
      details: view,
      unsupportedNote: 'Ask the user to add them from Classroom, or invite them with gog_classroom_invitations_create.',
      fallback: {
        args: { courseId, userId, account },
        tool: 'gog_classroom_teachers_add',
        account,
        confirmToken,
        subject: () => ({ target: `${courseId}/${userId}`, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'teachers', 'add', pos(courseId), pos(userId)], { account });
  });

  server.registerTool('gog_classroom_teachers_remove', {
    description: 'Remove a teacher from a Google Classroom course.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      userId: z.string().describe('Teacher user ID'),
      account: accountParam,
    }),
  }, async ({ courseId, userId, account }) => {
    return runOrDiagnose(['classroom', 'teachers', 'remove', pos(courseId), pos(userId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_classroom_coursework_create', {
    description: 'Create a new coursework item (assignment, question, etc.) in a course. Unless state is DRAFT with no '
      + 'scheduled time (which students cannot see; a scheduled draft publishes itself), the class is notified, so this '
      + 'reads the course and asks the MCP host to show the user a confirmation prompt with the class, the title, the '
      + 'text, the due date and when it publishes; nothing is posted unless they accept. To stage one without asking, '
      + 'pass state DRAFT and no scheduled time.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      title: z.string().describe('Coursework title'),
      ...courseworkSharedFields,
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, title, description, type, state, maxPoints, due, dueDate, dueTime, scheduled, topic, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'coursework', 'create', pos(courseId), `--title=${title}`];
    if (description) args.push(`--description=${description}`);
    if (type) args.push(`--type=${type}`);
    if (state) args.push(`--state=${state}`);
    if (maxPoints !== undefined) args.push(`--max-points=${maxPoints}`);
    if (due) args.push(`--due=${due}`);
    if (dueDate) args.push(`--due-date=${dueDate}`);
    if (dueTime) args.push(`--due-time=${dueTime}`);
    if (scheduled) args.push(`--scheduled=${scheduled}`);
    if (topic) args.push(`--topic=${topic}`);
    // An unscheduled draft reaches nobody until a teacher publishes it; a
    // scheduled one publishes itself.
    if (state !== 'DRAFT' || scheduled) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const work = {
        course: read.course,
        title,
        type: type ?? 'ASSIGNMENT',
        publishes: scheduled ? `at ${scheduled}` : 'immediately',
        due: due ?? ([dueDate, dueTime].filter(Boolean).join(' ') || undefined),
        maxPoints,
      };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.coursework-create',
        message: 'Review and confirm posting this coursework to the class:',
        confirmationLabel: 'Confirm that this coursework should be posted to the class.',
        details: { ...work, descriptionPreview: bodyPreview(description) },
        unsupportedNote: 'Create it with state DRAFT instead; the user can review and post it from Classroom.',
        fallback: {
          args: { courseId, title, description, type, state, maxPoints, due, dueDate, dueTime, scheduled, topic, account },
          tool: 'gog_classroom_coursework_create',
          account,
          confirmToken,
          subject: () => {
            const view = { ...work, description };
            return { target: courseId, payload: view, preview: view };
          },
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_coursework_update', {
    description: 'Update an existing coursework item.' + PUBLISH_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      title: z.string().optional().describe('New title'),
      ...courseworkSharedFields,
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, courseworkId, title, description, type, state, maxPoints, due, dueDate, dueTime, scheduled, topic, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'coursework', 'update', pos(courseId), pos(courseworkId)];
    if (title) args.push(`--title=${title}`);
    if (description) args.push(`--description=${description}`);
    if (type) args.push(`--type=${type}`);
    if (state) args.push(`--state=${state}`);
    if (maxPoints !== undefined) args.push(`--max-points=${maxPoints}`);
    if (due) args.push(`--due=${due}`);
    if (dueDate) args.push(`--due-date=${dueDate}`);
    if (dueTime) args.push(`--due-time=${dueTime}`);
    if (scheduled) args.push(`--scheduled=${scheduled}`);
    if (topic) args.push(`--topic=${topic}`);
    const publishes = publishesWhen(state, scheduled);
    if (publishes) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const current = await readClassroomWork('coursework', courseId, courseworkId, account, runOrDiagnose);
      if (current.error) return current.error;
      // What the class will see: the new title/description when this call
      // replaces them, else what the draft says now. `||`, not `??`: an empty
      // string is never sent (the argv guards above are truthy checks), so gog
      // keeps the current value and the prompt must show that one.
      const published = description || current.work.description;
      const publishedTitle = title || current.work.title;
      const view = {
        course: read.course,
        coursework: { id: courseworkId, title: publishedTitle, state: current.work.state },
        publishes,
        descriptionPreview: bodyPreview(published),
      };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.coursework-publish',
        message: 'Review and confirm publishing this Classroom coursework to students:',
        confirmationLabel: 'Confirm that this coursework should be published to the class.',
        details: view,
        unsupportedNote: 'Leave it as a DRAFT; the user can review and publish it from Classroom.',
        fallback: {
          args: { courseId, courseworkId, title, description, type, state, maxPoints, due, dueDate, dueTime, scheduled, topic, account },
          tool: 'gog_classroom_coursework_update',
          account,
          confirmToken,
          subject: () => ({
            target: `${courseId}/${courseworkId}`,
            revision: current.work.updateTime,
            payload: { course: read.course, courseworkId, title: publishedTitle, description: published, type, state, maxPoints, due, dueDate, dueTime, scheduled, topic },
            preview: view,
          }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_coursework_delete', {
    description: 'Delete a coursework item — every student submission to it goes too, for good. Reads the course and '
      + 'the coursework and asks the MCP host to show the user a confirmation prompt naming both first; nothing is '
      + 'deleted unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      courseworkId: z.string().describe('Coursework ID'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, courseworkId, account, confirmToken }, ctx) => {
    const course = await readCourse(courseId, account, runOrDiagnose);
    if (course.error) return course.error;
    const work = await readCoursework(courseId, courseworkId, account, runOrDiagnose);
    if (work.error) return work.error;
    const view = { course: course.course, coursework: work.coursework, deletes: 'the coursework and every student submission to it, for good' };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.coursework-delete',
      message: 'Review and confirm PERMANENTLY deleting this coursework and its submissions:',
      confirmationLabel: 'Confirm that this coursework should be deleted now.',
      details: view,
      unsupportedNote: 'Ask the user to delete it from Classroom.',
      fallback: {
        args: { courseId, courseworkId, account },
        tool: 'gog_classroom_coursework_delete',
        account,
        confirmToken,
        subject: () => ({ target: `${courseId}/${courseworkId}`, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'coursework', 'delete', pos(courseId), pos(courseworkId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_classroom_announcements_update', {
    description: 'Update an existing announcement.' + PUBLISH_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      announcementId: z.string().describe('Announcement ID'),
      text: z.string().optional().describe('New text'),
      state: workState.optional().describe('State (PUBLISHED asks the user to confirm; DRAFT does not)'),
      scheduled: z.string().optional().describe('Scheduled publish time (asks the user to confirm)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, announcementId, text, state, scheduled, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'announcements', 'update', pos(courseId), pos(announcementId)];
    if (text) args.push(`--text=${text}`);
    if (state) args.push(`--state=${state}`);
    if (scheduled) args.push(`--scheduled=${scheduled}`);
    const publishes = publishesWhen(state, scheduled);
    if (publishes) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const current = await readClassroomWork('announcements', courseId, announcementId, account, runOrDiagnose);
      if (current.error) return current.error;
      // The text the class will see: the new one when this call replaces it,
      // else what the draft says now. `||`, not `??`: an empty --text is never
      // sent, so gog keeps the current text.
      const published = text || current.work.text;
      const view = {
        course: read.course,
        announcement: { id: announcementId, state: current.work.state },
        publishes,
        textPreview: bodyPreview(published),
      };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.announcement-publish',
        message: 'Review and confirm publishing this Classroom announcement to the class:',
        confirmationLabel: 'Confirm that this announcement should be published to the class.',
        details: view,
        unsupportedNote: 'Leave it as a DRAFT; the user can review and publish it from Classroom.',
        fallback: {
          args: { courseId, announcementId, text, state, scheduled, account },
          tool: 'gog_classroom_announcements_update',
          account,
          confirmToken,
          subject: () => ({
            target: `${courseId}/${announcementId}`,
            revision: current.work.updateTime,
            payload: { course: read.course, announcementId, text: published, state, scheduled },
            preview: view,
          }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_announcements_delete', {
    description: 'Delete an announcement.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      announcementId: z.string().describe('Announcement ID'),
      account: accountParam,
    }),
  }, async ({ courseId, announcementId, account }) => {
    return runOrDiagnose(['classroom', 'announcements', 'delete', pos(courseId), pos(announcementId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_classroom_topics_create', {
    description: 'Create a topic in a Google Classroom course.',
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      name: z.string().describe('Topic name'),
      account: accountParam,
    }),
  }, async ({ courseId, name, account }) => {
    return runOrDiagnose(['classroom', 'topics', 'create', pos(courseId), `--name=${name}`], { account });
  });

  server.registerTool('gog_classroom_topics_update', {
    description: 'Rename an existing topic.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      topicId: z.string().describe('Topic ID'),
      name: z.string().describe('New topic name'),
      account: accountParam,
    }),
  }, async ({ courseId, topicId, name, account }) => {
    return runOrDiagnose(['classroom', 'topics', 'update', pos(courseId), pos(topicId), `--name=${name}`], { account });
  });

  server.registerTool('gog_classroom_topics_delete', {
    description: 'Delete a topic.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      topicId: z.string().describe('Topic ID'),
      account: accountParam,
    }),
  }, async ({ courseId, topicId, account }) => {
    return runOrDiagnose(['classroom', 'topics', 'delete', pos(courseId), pos(topicId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_classroom_invitations_create', {
    description: 'Create an invitation to a Google Classroom course — Classroom emails the invitee. Reads the course '
      + 'and asks the MCP host to show the user a confirmation prompt with the class, the invitee and the role; '
      + 'nothing is sent unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      userId: z.string().describe('User ID to invite'),
      role: z.enum(['STUDENT', 'TEACHER', 'OWNER']).describe('Role for the invited user'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, userId, role, account, confirmToken }, ctx) => {
    const read = await readCourse(courseId, account, runOrDiagnose);
    if (read.error) return read.error;
    const invitation = { course: read.course, invitee: userId, role };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.invitation-create',
      message: role === 'OWNER'
        ? 'Review and confirm this Classroom invitation — it offers OWNERSHIP of the course:'
        : 'Review and confirm this Classroom invitation:',
      confirmationLabel: 'Confirm that this invitation should be sent now.',
      details: invitation,
      unsupportedNote: 'Ask the user to invite them from Classroom.',
      fallback: {
        args: { courseId, userId, role, account },
        tool: 'gog_classroom_invitations_create',
        account,
        confirmToken,
        subject: () => ({ target: `${courseId}/${userId}`, payload: invitation, preview: invitation }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'invitations', 'create', pos(courseId), pos(userId), `--role=${role}`], { account });
  });

  server.registerTool('gog_classroom_invitations_delete', {
    description: 'Delete (revoke) a Google Classroom invitation.',
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      invitationId: z.string().describe('Invitation ID'),
      account: accountParam,
    }),
  }, async ({ invitationId, account }) => {
    return runOrDiagnose(['classroom', 'invitations', 'delete', pos(invitationId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  registerGuardianTools(server);
  registerMaterialTools(server);
  registerCourseMembershipTools(server);
  registerAssigneeTools(server);
}

// ============================================================================
// Guardians, guardian invitations, materials, courses join/leave/url and
// assignees. Every write here that reaches someone — a guardian invitation
// email, a published material, a roster change for someone other than the
// caller, an item shown to more students — or that destroys teacher content
// for good goes through requireDispatchConfirmation with a fresh read, the
// same rail gog_classroom_run's vet points at (vetClassroomRun in the base
// package shares the publish/widen predicates through lib.js).
// ============================================================================

/** JSON object under `key` in a gog result, or undefined for unreadable output. */
function nested(raw: string, key: string): Record<string, unknown> | undefined {
  try {
    const value = (JSON.parse(raw) as Record<string, unknown> | null)?.[key];
    return value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
  } catch {
    return undefined;
  }
}

const str = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

/** "Name <email>", either alone, or undefined when the profile names neither. */
function personLabel(profile: unknown): string | undefined {
  const p = profile as { name?: { fullName?: unknown }; emailAddress?: unknown } | undefined;
  const name = str(p?.name?.fullName);
  const email = str(p?.emailAddress);
  if (name && email) return `${name} <${email}>`;
  return name ?? email;
}

/** Whose Classroom this is, for a guardian prompt; falls back to the id the caller has (a failed read never blocks the prompt). */
async function userLabel(userId: string, account: string | undefined): Promise<string> {
  const got = await runOrDiagnose(['classroom', 'profile', 'get', pos(userId)], { account });
  if (got.isError) return userId;
  return personLabel(nested(resultText(got), 'profile')) ?? userId;
}

/** A material as its publish/delete prompt names it, plus `updateTime` as the token fallback's revision. Read on every call. */
async function readMaterial(courseId: string, materialId: string, account: string | undefined) {
  const got = await runOrDiagnose(['classroom', 'materials', 'get', pos(courseId), pos(materialId)], { account });
  if (got.isError) return { error: got };
  const item = nested(resultText(got), 'material');
  const material: { id: string; title?: string; description?: string; state?: string; updateTime?: string } = { id: materialId };
  for (const key of ['title', 'description', 'state', 'updateTime'] as const) {
    const value = str(item?.[key]);
    if (value !== undefined) material[key] = value;
  }
  return { material };
}

const classroomRole = z.enum(['student', 'teacher']);

const STUDENT_ID = z.string().describe('Student user ID, email, or "me"');

function registerGuardianTools(server: McpServer): void {
  server.registerTool('gog_classroom_guardians_list', {
    description: "List a student's guardians (people who receive the student's Classroom email summaries).",
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      studentId: STUDENT_ID,
      email: z.string().optional().describe('Only guardians invited at this email address'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ studentId, email, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'guardians', 'list', pos(studentId)];
    if (email) args.push(`--email=${email}`);
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_guardians_get', {
    description: 'Get one guardian of a student.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      studentId: STUDENT_ID,
      guardianId: z.string().describe('Guardian ID'),
      account: accountParam,
    }),
  }, async ({ studentId, guardianId, account }) => {
    return runOrDiagnose(['classroom', 'guardians', 'get', pos(studentId), pos(guardianId)], { account });
  });

  server.registerTool('gog_classroom_guardians_delete', {
    description: "Remove a guardian from a student: they stop receiving the student's Classroom email summaries. Reads "
      + 'the guardian and the student and asks the MCP host to show the user a confirmation prompt naming both first; '
      + 'nothing is removed unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      studentId: STUDENT_ID,
      guardianId: z.string().describe('Guardian ID'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ studentId, guardianId, account, confirmToken }, ctx) => {
    const got = await runOrDiagnose(['classroom', 'guardians', 'get', pos(studentId), pos(guardianId)], { account });
    if (got.isError) return got;
    const guardian = nested(resultText(got), 'guardian');
    const view = {
      student: await userLabel(studentId, account),
      guardian: personLabel(guardian?.guardianProfile) ?? str(guardian?.invitedEmailAddress) ?? guardianId,
      removes: "the guardian's access to the student's Classroom email summaries",
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.guardian-delete',
      message: 'Review and confirm removing this guardian from the student:',
      confirmationLabel: 'Confirm that this guardian should be removed now.',
      details: view,
      unsupportedNote: 'Ask the user to remove the guardian from Classroom.',
      fallback: {
        args: { studentId, guardianId, account },
        tool: 'gog_classroom_guardians_delete',
        account,
        confirmToken,
        subject: () => ({ target: `${studentId}/${guardianId}`, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'guardians', 'delete', pos(studentId), pos(guardianId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });

  server.registerTool('gog_classroom_guardian_invitations_list', {
    description: 'List the guardian invitations sent for a student.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      studentId: STUDENT_ID,
      email: z.string().optional().describe('Only invitations sent to this email address'),
      states: z.array(z.enum(['PENDING', 'COMPLETE'])).optional().describe('Only invitations in these states'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ studentId, email, states, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'guardian-invitations', 'list', pos(studentId)];
    if (email) args.push(`--email=${email}`);
    if (states?.length) args.push(`--state=${states.join(',')}`);
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_guardian_invitations_get', {
    description: 'Get one guardian invitation for a student.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      studentId: STUDENT_ID,
      invitationId: z.string().describe('Guardian invitation ID'),
      account: accountParam,
    }),
  }, async ({ studentId, invitationId, account }) => {
    return runOrDiagnose(['classroom', 'guardian-invitations', 'get', pos(studentId), pos(invitationId)], { account });
  });

  server.registerTool('gog_classroom_guardian_invitations_create', {
    description: "Invite a guardian for a student — Classroom emails the address an invitation to receive the student's "
      + 'Classroom summaries. Reads the student and asks the MCP host to show the user a confirmation prompt with the '
      + 'student and the address; nothing is sent unless they accept.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: false, openWorldHint: true },
    inputSchema: z.object({
      studentId: STUDENT_ID,
      email: z.string().describe('Guardian email address to invite'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ studentId, email, account, confirmToken }, ctx) => {
    const view = {
      student: await userLabel(studentId, account),
      guardianEmail: email,
      sends: "an email inviting this address to receive the student's Classroom summaries",
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.guardian-invitation-create',
      message: 'Review and confirm this guardian invitation:',
      confirmationLabel: 'Confirm that this guardian invitation should be sent now.',
      details: view,
      unsupportedNote: 'Ask the user to invite the guardian from Classroom.',
      fallback: {
        args: { studentId, email, account },
        tool: 'gog_classroom_guardian_invitations_create',
        account,
        confirmToken,
        subject: () => ({ target: `${studentId}/${email}`, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'guardian-invitations', 'create', pos(studentId), `--email=${email}`], { account });
  });
}

function registerMaterialTools(server: McpServer): void {
  const materialFields = {
    description: z.string().optional().describe('Description'),
    state: workState.optional().describe('State (default PUBLISHED on create; PUBLISHED asks the user to confirm)'),
    scheduled: z.string().optional().describe('Scheduled publish time, RFC3339 (asks the user to confirm)'),
    topic: z.string().optional().describe('Topic ID'),
  };

  server.registerTool('gog_classroom_materials_list', {
    description: 'List coursework materials (posts with resources and no grade) in a course.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      states: z.array(z.enum(['PUBLISHED', 'DRAFT', 'DELETED'])).optional().describe('Only materials in these states'),
      topic: z.string().optional().describe('Only materials in this topic ID'),
      orderBy: z.string().optional().describe('Sort order, e.g. "updateTime desc"'),
      scanPages: z.number().int().optional().describe('Pages to scan when filtering by topic (gog default 3)'),
      ...paginationParams,
      account: accountParam,
    }),
  }, async ({ courseId, states, topic, orderBy, scanPages, max, pageToken, page, all, account }) => {
    const args: GogArg[] = ['classroom', 'materials', 'list', pos(courseId)];
    if (states?.length) args.push(`--state=${states.join(',')}`);
    if (topic) args.push(`--topic=${topic}`);
    if (orderBy) args.push(`--order-by=${orderBy}`);
    if (scanPages !== undefined) args.push(`--scan-pages=${scanPages}`);
    pushPaginationFlags(args, { max, pageToken, page, all });
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_materials_get', {
    description: 'Get one coursework material.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      materialId: z.string().describe('Material ID'),
      account: accountParam,
    }),
  }, async ({ courseId, materialId, account }) => {
    return runOrDiagnose(['classroom', 'materials', 'get', pos(courseId), pos(materialId)], { account });
  });

  server.registerTool('gog_classroom_materials_create', {
    description: 'Create a coursework material in a course. Unless state is DRAFT with no scheduled time (which students '
      + 'cannot see; a scheduled draft publishes itself), the class sees it, so this reads the course and asks the MCP '
      + 'host to show the user a confirmation prompt with the class, the title, the text and when it publishes; nothing '
      + 'is posted unless they accept. To stage one without asking, pass state DRAFT and no scheduled time.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      title: z.string().describe('Material title'),
      ...materialFields,
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, title, description, state, scheduled, topic, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'materials', 'create', pos(courseId), `--title=${title}`];
    if (description) args.push(`--description=${description}`);
    if (state) args.push(`--state=${state}`);
    if (scheduled) args.push(`--scheduled=${scheduled}`);
    if (topic) args.push(`--topic=${topic}`);
    if (classroomCreatePublishes(state, scheduled || undefined)) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const material = { course: read.course, title, publishes: scheduled ? `at ${scheduled}` : 'immediately' };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.material-create',
        message: 'Review and confirm posting this material to the class:',
        confirmationLabel: 'Confirm that this material should be posted to the class.',
        details: { ...material, descriptionPreview: bodyPreview(description) },
        unsupportedNote: 'Create it with state DRAFT instead; the user can review and post it from Classroom.',
        fallback: {
          args: { courseId, title, description, state, scheduled, topic, account },
          tool: 'gog_classroom_materials_create',
          account,
          confirmToken,
          subject: () => {
            const view = { ...material, description };
            return { target: courseId, payload: view, preview: view };
          },
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_materials_update', {
    description: 'Update a coursework material.' + PUBLISH_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      materialId: z.string().describe('Material ID'),
      title: z.string().optional().describe('New title'),
      ...materialFields,
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, materialId, title, description, state, scheduled, topic, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'materials', 'update', pos(courseId), pos(materialId)];
    if (title) args.push(`--title=${title}`);
    if (description) args.push(`--description=${description}`);
    if (state) args.push(`--state=${state}`);
    if (scheduled) args.push(`--scheduled=${scheduled}`);
    if (topic) args.push(`--topic=${topic}`);
    if (classroomUpdatePublishes(state, scheduled || undefined)) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const current = await readMaterial(courseId, materialId, account);
      if (current.error) return current.error;
      // What the class will see: the new title/description when this call
      // replaces them, else what the draft says now (`||`: an empty string is
      // never sent, so gog keeps the current value).
      const published = description || current.material.description;
      const publishedTitle = title || current.material.title;
      const view = {
        course: read.course,
        material: { id: materialId, title: publishedTitle, state: current.material.state },
        publishes: publishesWhen(state, scheduled),
        descriptionPreview: bodyPreview(published),
      };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.material-publish',
        message: 'Review and confirm publishing this Classroom material to students:',
        confirmationLabel: 'Confirm that this material should be published to the class.',
        details: view,
        unsupportedNote: 'Leave it as a DRAFT; the user can review and publish it from Classroom.',
        fallback: {
          args: { courseId, materialId, title, description, state, scheduled, topic, account },
          tool: 'gog_classroom_materials_update',
          account,
          confirmToken,
          subject: () => ({
            target: `${courseId}/${materialId}`,
            revision: current.material.updateTime,
            payload: { course: read.course, materialId, title: publishedTitle, description: published, state, scheduled, topic },
            preview: view,
          }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_materials_delete', {
    description: 'Delete a coursework material, for good. Reads the course and the material and asks the MCP host to '
      + 'show the user a confirmation prompt naming both first; nothing is deleted unless they accept.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID'),
      materialId: z.string().describe('Material ID'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, materialId, account, confirmToken }, ctx) => {
    const course = await readCourse(courseId, account, runOrDiagnose);
    if (course.error) return course.error;
    const current = await readMaterial(courseId, materialId, account);
    if (current.error) return current.error;
    const view = {
      course: course.course,
      material: { id: materialId, title: current.material.title },
      deletes: 'the material, for good',
    };
    const confirmation = await requireDispatchConfirmation(ctx, {
      action: 'classroom.material-delete',
      message: 'Review and confirm PERMANENTLY deleting this material:',
      confirmationLabel: 'Confirm that this material should be deleted now.',
      details: view,
      unsupportedNote: 'Ask the user to delete it from Classroom.',
      fallback: {
        args: { courseId, materialId, account },
        tool: 'gog_classroom_materials_delete',
        account,
        confirmToken,
        subject: () => ({ target: `${courseId}/${materialId}`, revision: current.material.updateTime, payload: view, preview: view }),
      },
    });
    if (confirmation) return confirmation;
    return runOrDiagnose(['classroom', 'materials', 'delete', pos(courseId), pos(materialId), '--force'], { account }); // gog gates this op; without --force the runner's --no-input makes it refuse
  });
}

/** True when a join/leave `--user` names someone other than the caller (gog's default is "me"). */
const someoneElse = (user: string | undefined): user is string => user !== undefined && user.toLowerCase() !== 'me';

function registerCourseMembershipTools(server: McpServer): void {
  server.registerTool('gog_classroom_courses_join', {
    description: 'Join a course as a student or teacher — yourself by default. Joining as someone else (user set to '
      + 'another person) puts them on the roster, so this reads the course and asks the MCP host to show the user a '
      + 'confirmation prompt with the class, the person and the role first; joining yourself does not ask.'
      + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID or alias'),
      role: classroomRole.optional().describe('Role to join as (gog default: student)'),
      user: z.string().optional().describe('User ID or email to join (default "me")'),
      enrollmentCode: z.string().optional().describe('Enrollment code (student joins only)'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, role, user, enrollmentCode, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'courses', 'join', pos(courseId)];
    if (role) args.push(`--role=${role}`);
    if (user) args.push(`--user=${user}`);
    if (enrollmentCode) args.push(`--enrollment-code=${enrollmentCode}`);
    if (someoneElse(user)) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const joinRole = role ?? 'student';
      const view = {
        course: read.course,
        user,
        role: joinRole,
        grants: joinRole === 'teacher'
          ? "teacher access: every student's work, grades and roster"
          : 'a place on the class roster: its stream and materials',
      };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.course-join',
        message: 'Review and confirm adding this person to the class:',
        confirmationLabel: 'Confirm that this person should be added to the class now.',
        details: view,
        unsupportedNote: 'Ask the user to add them from Classroom, or invite them with gog_classroom_invitations_create.',
        fallback: {
          args: { courseId, role, user, enrollmentCode, account },
          tool: 'gog_classroom_courses_join',
          account,
          confirmToken,
          subject: () => ({ target: `${courseId}/${user}`, payload: view, preview: view }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_courses_leave', {
    description: 'Leave a course as a student or teacher — yourself by default. Removing someone else (user set to '
      + 'another person) reads the course and asks the MCP host to show the user a confirmation prompt with the class, '
      + 'the person and the role first; leaving yourself does not ask.' + CONFIRM_FALLBACK_DESCRIPTION,
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseId: z.string().describe('Course ID or alias'),
      role: classroomRole.optional().describe('Role to remove (gog default: student)'),
      user: z.string().optional().describe('User ID or email to remove (default "me")'),
      account: accountParam,
      confirmToken: confirmTokenParam,
    }),
  }, async ({ courseId, role, user, account, confirmToken }, ctx) => {
    const args: GogArg[] = ['classroom', 'courses', 'leave', pos(courseId)];
    if (role) args.push(`--role=${role}`);
    if (user) args.push(`--user=${user}`);
    args.push('--force'); // gog gates this op; without --force the runner's --no-input makes it refuse
    if (someoneElse(user)) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const view = { course: read.course, user, role: role ?? 'student', removes: 'this person from the class' };
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: 'classroom.course-leave',
        message: 'Review and confirm removing this person from the class:',
        confirmationLabel: 'Confirm that this person should be removed from the class now.',
        details: view,
        unsupportedNote: 'Ask the user to remove them from Classroom.',
        fallback: {
          args: { courseId, role, user, account },
          tool: 'gog_classroom_courses_leave',
          account,
          confirmToken,
          subject: () => ({ target: `${courseId}/${user}`, payload: view, preview: view }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  });

  server.registerTool('gog_classroom_courses_url', {
    description: 'Get the Classroom web URL of one or more courses.',
    annotations: { readOnlyHint: true, openWorldHint: true },
    inputSchema: z.object({
      courseIds: z.array(z.string()).min(1).describe('Course IDs or aliases'),
      account: accountParam,
    }),
  }, async ({ courseIds, account }) => {
    return runOrDiagnose(['classroom', 'courses', 'url', ...courseIds.map(pos)], { account });
  });
}

function registerAssigneeTools(server: McpServer): void {
  const assigneeFields = {
    courseId: z.string().describe('Course ID'),
    mode: z.enum(['ALL_STUDENTS', 'INDIVIDUAL_STUDENTS']).optional()
      .describe('Assignee mode (ALL_STUDENTS asks the user to confirm; defaults to INDIVIDUAL_STUDENTS when students are added or removed)'),
    addStudents: z.array(z.string()).optional().describe('Student IDs to add (asks the user to confirm)'),
    removeStudents: z.array(z.string()).optional().describe('Student IDs to remove'),
    account: accountParam,
    confirmToken: confirmTokenParam,
  };
  const description = (item: string) => `Change which students ${item} is assigned to. Showing it to more students `
    + '(mode ALL_STUDENTS, or any added student) reads the course and the item and asks the MCP host to show the user '
    + 'a confirmation prompt with the class, the item and who is added first; removing students only narrows it and '
    + 'does not ask.' + CONFIRM_FALLBACK_DESCRIPTION;

  async function assign(
    kind: 'coursework' | 'announcements',
    itemId: string,
    input: { courseId: string; mode?: string; addStudents?: string[]; removeStudents?: string[]; account?: string; confirmToken?: string },
    ctx: Parameters<typeof requireDispatchConfirmation>[0],
  ) {
    const { courseId, mode, addStudents, removeStudents, account, confirmToken } = input;
    const args: GogArg[] = ['classroom', kind, 'assignees', pos(courseId), pos(itemId)];
    if (mode) args.push(`--mode=${mode}`);
    for (const id of addStudents ?? []) args.push(`--add-student=${id}`);
    for (const id of removeStudents ?? []) args.push(`--remove-student=${id}`);
    if (classroomAssigneesWiden(mode, addStudents)) {
      const read = await readCourse(courseId, account, runOrDiagnose);
      if (read.error) return read.error;
      const current = await readClassroomWork(kind, courseId, itemId, account, runOrDiagnose);
      if (current.error) return current.error;
      const item = kind === 'coursework'
        ? { coursework: { id: itemId, title: current.work.title, state: current.work.state } }
        : { announcement: { id: itemId, state: current.work.state }, textPreview: bodyPreview(current.work.text) };
      const added = await Promise.all((addStudents ?? []).map((id) => studentLabel(courseId, id, account, runOrDiagnose)));
      const view = {
        course: read.course,
        ...item,
        assigns: mode === 'ALL_STUDENTS' ? 'every student in the class' : 'the students already assigned, plus those added',
        ...(added.length > 0 ? { addStudents: added } : {}),
        ...(removeStudents?.length ? { removeStudents } : {}),
      };
      const tool = kind === 'coursework' ? 'gog_classroom_coursework_assignees' : 'gog_classroom_announcements_assignees';
      const confirmation = await requireDispatchConfirmation(ctx, {
        action: kind === 'coursework' ? 'classroom.coursework-assignees' : 'classroom.announcement-assignees',
        message: `Review and confirm showing this ${kind === 'coursework' ? 'coursework' : 'announcement'} to more students:`,
        confirmationLabel: 'Confirm that these students should be assigned it now.',
        details: view,
        unsupportedNote: 'Ask the user to change who it is assigned to from Classroom.',
        fallback: {
          args: { courseId, [kind === 'coursework' ? 'courseworkId' : 'announcementId']: itemId, mode, addStudents, removeStudents, account },
          tool,
          account,
          confirmToken,
          subject: () => ({ target: `${courseId}/${itemId}`, revision: current.work.updateTime, payload: view, preview: view }),
        },
      });
      if (confirmation) return confirmation;
    }
    return runOrDiagnose(args, { account });
  }

  server.registerTool('gog_classroom_coursework_assignees', {
    description: description('a coursework item'),
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({ ...assigneeFields, courseworkId: z.string().describe('Coursework ID') }),
  }, async ({ courseworkId, ...input }, ctx) => assign('coursework', courseworkId, input, ctx));

  server.registerTool('gog_classroom_announcements_assignees', {
    description: description('an announcement'),
    annotations: { destructiveHint: true, openWorldHint: true },
    inputSchema: z.object({ ...assigneeFields, announcementId: z.string().describe('Announcement ID') }),
  }, async ({ announcementId, ...input }, ctx) => assign('announcements', announcementId, input, ctx));
}
