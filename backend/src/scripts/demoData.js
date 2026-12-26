"use strict";

const { randomUUID } = require("node:crypto");
const { notify, notifyDirectMessage } = require("../services/notifications");
const { ensureStatuses } = require("../services/tasks/shared");
const { startOfToday } = require("../utils/branchDay");

/*
 * Realistic content for the development seed: people in every kind of role, and rows for every
 * module in all their statuses. Only seed.js calls this, inside its transaction, after it wiped
 * the database.
 *
 * Computer Society, Robotics and Women in Engineering are filled completely; every other unit
 * gets a general channel and one event, so lists are long enough to page and filter. All dates
 * are relative to today, so there is always something overdue, due tomorrow and coming up.
 */

const DAY = 24 * 3600 * 1000;

/** The three complete units. `event` names feed the events, reports and announcements below. */
const UNITS = [
  {
    shortName: "IEEE CS",
    people: [
      ["society_faculty_advisor", "Dr. Meera Nair"],
      ["society_secretary", "Ananya Rao"],
      ["society_treasurer", "Rohan Mathew"],
      ["society_webmaster", "Karthik Iyer"],
      ["society_member", "Diya Sharma"],
      ["society_member", "Joel Thomas"],
      ["ieee_member", "Sneha Kulkarni"],
    ],
    project: ["Campus Navigation App", "IEEE Computer Society", 38000],
    events: [
      "Web Development Bootcamp",
      "Open Source Contribution Day",
      "CodeSprint Hackathon",
      "Cloud Computing Seminar",
      "Git and GitHub Workshop",
      "AI Ethics Panel",
      "Algorithms Contest",
      "Tech Quiz Night",
    ],
  },
  {
    shortName: "RAS",
    people: [
      ["society_faculty_advisor", "Dr. Suresh Menon"],
      ["society_secretary", "Farhan Ali"],
      ["society_treasurer", "Nisha Joseph"],
      ["society_webmaster", "Aditya Verma"],
      ["society_member", "Priya Das"],
      ["society_member", "Samuel George"],
      ["ieee_member", "Ishita Bose"],
    ],
    project: ["Warehouse Sorting Robot", "IEEE RAS SAC", 52000],
    events: [
      "Line Follower Workshop",
      "Industrial Automation Visit",
      "RoboSumo Championship",
      "ROS 2 Hands-on Seminar",
      "Drone Building Workshop",
      "Robotics Research Talks",
      "Maze Solver Contest",
      "Robot Showcase Evening",
    ],
  },
  {
    shortName: "WIE",
    people: [
      ["society_faculty_advisor", "Dr. Leena Paul"],
      ["society_secretary", "Tanvi Shetty"],
      ["society_treasurer", "Maria Fernandes"],
      ["society_webmaster", "Riya Kapoor"],
      ["society_member", "Aisha Khan"],
      ["society_member", "Neha Reddy"],
      ["ieee_member", "Vikram Pillai"],
    ],
    project: ["Girls Who Solder", "IEEE WIE", 21000],
    events: [
      "Resume Building Workshop",
      "School STEM Outreach",
      "Women in Tech Conference",
      "Leadership Seminar",
      "Arduino for Beginners",
      "Alumni Career Talk",
      "Idea Pitch Contest",
      "Mentor Meetup",
    ],
  },
];

// One event per status. [status, days from today, type, venue]
const EVENT_PLAN = [
  ["COMPLETED", -40, "Workshop", "Block 4, Lab 301"],
  ["ARCHIVED", -120, "Outreach", "Central Block, Hall 2"],
  ["REGISTRATION_OPEN", 1, "Competition", "Main Auditorium"],
  ["PUBLISHED", 9, "Seminar", "Seminar Hall 1"],
  ["ONGOING", 0, "Workshop", "Block 4, Lab 305"],
  ["PROPOSED", 25, "Conference", "Main Auditorium"],
  ["DRAFT", 40, "Competition", "To be decided"],
  ["CANCELLED", 5, "Social Event", "Student Lounge"],
];

// [title, status, priority, due in days]: the unit's shared tasks.
const SHARED_TASKS = [
  ["Design the poster", "To do", "HIGH", 1],
  ["Book the auditorium", "In progress", "URGENT", -1],
  ["Collect sponsor quotes", "In review", "MEDIUM", 6],
  ["Set up the registration form", "Done", "HIGH", -4],
  ["Write the volunteer brief", "To do", "LOW", null],
  ["Order name badges", "Cancelled", "LOW", 4],
];

// Each person's private list.
const PRIVATE_TASKS = [
  ["Send the attendance sheet", "To do", "HIGH", 1],
  ["Confirm the guest speaker", "In progress", "URGENT", -2],
  ["Prepare the monthly update", "On hold", "MEDIUM", 12],
  ["Renew IEEE membership", "Done", "MEDIUM", -10],
];

const REPORTS = [
  ["DRAFT", "general", "Monthly summary"],
  ["SUBMITTED", "activity", "Workshop activity report"],
  ["APPROVED", "financial", "Project expense statement"],
  ["REJECTED", "activity", "Outreach report"],
];

// [type, amount, category, description, status, days ago]
const TRANSACTIONS = [
  ["INCOME", 40000, "Grant", "Annual society grant", "APPROVED", 90],
  [
    "INCOME",
    12500,
    "Registration",
    "Workshop registration fees",
    "APPROVED",
    41,
  ],
  ["EXPENSE", 7800.5, "Printing", "Posters and certificates", "APPROVED", 38],
  ["EXPENSE", 15000, "Equipment", "Development boards", "PENDING", 3],
  ["EXPENSE", 22000, "Travel", "Conference travel", "REJECTED", 12],
];

const slug = (text) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** "Dr. Meera Nair" -> meera.nair@ieee.org */
const emailOf = (name) =>
  `${name
    .replace(/^Dr\. /, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, ".")}@ieee.org`;

/**
 * @param tx            the seed's transaction
 * @param societies     the created societies
 * @param roles         role rows by name
 * @param admin         the branch counselor's user row
 * @param chairs        the society chairs' user rows (with societyId)
 * @param passwordHash  shared by every person created here
 */
async function seedDemoData(
  tx,
  { societies, roles, admin, chairs, passwordHash, now = new Date() },
) {
  const today = startOfToday(now).getTime();
  /** A date as the forms store it: midnight UTC, `days` from today. */
  const date = (days) => new Date(today + days * DAY);
  const ago = (minutes) => new Date(now.getTime() - minutes * 60000);
  const society = (shortName) =>
    societies.find((s) => s.shortName === shortName);
  const chairOf = (societyId) => chairs.find((c) => c.societyId === societyId);

  // ---- people ----
  const users = [];
  const appointments = [];
  const person = (name, societyId) => {
    const user = {
      id: randomUUID(),
      name,
      email: emailOf(name),
      password: passwordHash,
      societyId,
    };
    users.push(user);
    return user;
  };
  const appoint = (user, role, societyId, extra = {}) =>
    appointments.push({
      userId: user.id,
      roleId: roles[role].id,
      societyId,
      status: "approved",
      termStart: date(-150),
      proposedById: admin.id,
      approvedById: admin.id,
      ...extra,
    });

  const branch = society("IEEE SB");
  for (const [role, name] of [
    ["sb_chair", "Arjun Krishnan"],
    ["sb_secretary", "Kavya Hegde"],
    ["sb_treasurer", "Daniel Abraham"],
    ["sb_webmaster", "Pooja Naik"],
  ])
    appoint(person(name, branch.id), role, branch.id);

  const units = UNITS.map((unit) => {
    const { id } = society(unit.shortName);
    const people = unit.people.map(([role, name]) => {
      const user = person(name, id);
      appoint(user, role, id);
      return user;
    });
    const [advisor, secretary, treasurer, webmaster, ...members] = people;
    return {
      ...unit,
      id,
      chair: chairOf(id),
      advisor,
      secretary,
      treasurer,
      webmaster,
      members,
    };
  });
  const [cs, ras, wie] = units;
  // Someone in two units, someone waiting for approval, and someone whose term is over.
  appoint(cs.secretary, "society_member", wie.id);
  const waiting = person("Harsh Gupta", cs.id);
  appoint(waiting, "society_joint_secretary", cs.id, {
    status: "pending",
    approvedById: null,
    proposedById: cs.chair.id,
  });
  const former = person("Lakshmi Prasad", ras.id);
  appoint(former, "society_secretary", ras.id, {
    status: "ended",
    termStart: date(-500),
    termEnd: date(-150),
  });
  await tx.user.createMany({ data: users });
  await tx.appointment.createMany({ data: appointments });

  // ---- every other unit: a channel and one event ----
  const rest = societies.filter((s) => !units.some((u) => u.id === s.id));
  await tx.channel.createMany({
    data: rest.map((s) => ({ name: "general", societyId: s.id })),
  });
  await tx.event.createMany({
    data: rest.map((s, i) => ({
      societyId: s.id,
      title: `${s.shortName} Introductory Session`,
      date: date(3 + i),
      time: "16:00",
      venue: `Seminar Hall ${(i % 3) + 1}`,
      eventType: "Seminar",
      status: ["PROPOSED", "APPROVED", "PUBLISHED", "PUBLISHED"][i % 4],
      participants: 40 + i,
      description: `Meet the ${s.name} team and hear the plans for this term.`,
    })),
  });

  // ---- the three complete units ----
  for (const [index, unit] of units.entries())
    await seedUnit(tx, unit, { index, date, ago });

  const orientationId = randomUUID();
  await tx.announcement.createMany({
    data: [
      {
        title: "Branch Annual Report Deadline",
        message:
          "Every society must submit its annual activity and finance reports by the end of the month.",
        date: ago(60 * 26),
        senderName: admin.name,
        createdById: admin.id,
        targetAudience: "LEADERSHIP",
      },
      {
        id: orientationId,
        title: "Branch Orientation",
        message:
          "New members are welcome in the main auditorium on Monday at 4 PM.",
        date: ago(60 * 5),
        senderName: admin.name,
        createdById: admin.id,
        targetAudience: "ALL",
      },
    ],
  });
  const everyone = [...users, ...chairs].map((u) => u.id);
  await notify(tx, {
    recipients: everyone,
    actorId: admin.id,
    type: "announcement",
    title: "New announcement",
    message: "Branch Orientation",
    link: `/announcements/${orientationId}`,
  });
  await notify(tx, {
    recipients: [admin.id],
    type: "appointment",
    title: "Appointment to approve",
    message: `${waiting.name} was proposed as Society Joint Secretary in IEEE CS`,
    link: "/officers",
    societyId: cs.id,
  });

  // Half of what each person got is read and older, so both filters show something.
  await tx.$executeRaw`
    UPDATE notifications n
    SET "isRead" = r.rn % 2 = 0, "createdAt" = n."createdAt" - r.rn * interval '7 hours'
    FROM (
      SELECT id, row_number() OVER (PARTITION BY "userId" ORDER BY type, id) AS rn
      FROM notifications
    ) r
    WHERE r.id = n.id`;

  return { people: users.length, units: units.map((u) => u.shortName) };
}

async function seedUnit(tx, unit, { index, date, ago }) {
  const { id: societyId, chair, advisor, secretary, treasurer } = unit;
  const { webmaster, members } = unit;
  const team = [chair, secretary, treasurer, webmaster, ...members];

  await tx.officeBearer.createMany({
    data: [
      [chair, "Chair"],
      [secretary, "Secretary"],
      [treasurer, "Treasurer"],
      [webmaster, "Webmaster"],
    ].map(([user, position], sortOrder) => ({
      societyId,
      name: user.name,
      email: user.email,
      position,
      termYear: date(0).getUTCFullYear(),
      sortOrder,
    })),
  });
  await tx.societyMember.createMany({
    data: team.map((user, i) => ({
      societyId,
      ieeeId: String(98000000 + index * 100 + i),
      name: user.name,
      email: user.email,
      grade: i % 3 === 0 ? "Graduate Student Member" : "Student Member",
      sortOrder: i,
    })),
  });
  const year = date(0).getUTCFullYear();
  await tx.societyTerm.createMany({
    data: [
      {
        societyId,
        academicYear: `${year - 1}-${year}`,
        chairId: chair.id,
        treasurerId: treasurer.id,
        allocatedBudget: 50000,
        openingBalance: 8000,
        closingBalance: 11200,
        status: "ARCHIVED_TERM",
        reportsSubmitted: true,
        balanceReconciled: true,
        assetsTransferred: true,
        handoverNotes: "Lab keys and the banner stand were handed over.",
      },
      {
        societyId,
        academicYear: `${year}-${year + 1}`,
        chairId: chair.id,
        treasurerId: treasurer.id,
        allocatedBudget: 60000,
        openingBalance: 11200,
      },
    ],
  });

  // ---- events ----
  const events = unit.events.map((title, i) => {
    const [status, days, eventType, venue] = EVENT_PLAN[i];
    const over = status === "COMPLETED" || status === "ARCHIVED";
    return {
      id: randomUUID(),
      societyId,
      title,
      date: date(days),
      time: i % 2 ? "14:00" : "10:00",
      venue,
      eventType,
      status,
      participants: over ? 64 + i : 80,
      description: `${title}, organised by the ${unit.shortName} team and open to all branches of study.`,
      participantType: "Students",
      organizerName: secretary.name,
      organizerDesignation: "Secretary",
      ...(over && {
        outcome: "Participants finished a working project by the end.",
        highlights: "Full house and a strong question round.",
        takeaways: "Start registration two weeks earlier next time.",
        followUpPlan: "A follow-up session next term.",
      }),
    };
  });
  await tx.event.createMany({ data: events });
  await tx.eventSpeaker.createMany({
    data: [events[0], events[3]].map((event) => ({
      eventId: event.id,
      name: advisor.name,
      designation: "Associate Professor",
      organization: "CHRIST (Deemed to be University)",
      presentationTitle: `Introduction to the ${event.title}`,
    })),
  });
  const [done, , tomorrow, next, ongoing, , , cancelled] = events;
  const registered = (event, people, status) =>
    people.map((user) => ({ eventId: event.id, userId: user.id, status }));
  await tx.eventRegistration.createMany({
    data: [
      ...registered(done, team.slice(1), "ATTENDED"),
      ...registered(tomorrow, team.slice(0, 6), "REGISTERED"),
      ...registered(tomorrow, team.slice(6), "WAITLISTED"),
      ...registered(next, members, "REGISTERED"),
      ...registered(ongoing, team.slice(2, 5), "REGISTERED"),
      ...registered(cancelled, members, "REGISTERED"),
    ],
  });
  await notify(tx, {
    recipients: members.map((m) => m.id),
    actorId: chair.id,
    type: "event",
    title: "Event cancelled",
    message: `"${cancelled.title}" was cancelled`,
    link: `/events/${cancelled.id}`,
    societyId,
  });
  await tx.calendarEvent.createMany({
    data: [
      ["Core team meeting", 2, "CONFIRMED"],
      ["Joint society planning", 16, "PROPOSED"],
      ["Budget review", -14, "COMPLETED"],
      ["Guest lecture", 7, "CANCELLED"],
    ].map(([title, days, status]) => ({
      societyId,
      title: `${unit.shortName}: ${title}`,
      date: date(days),
      time: "17:00",
      venue: "Room 212",
      description: `${title} for the ${unit.shortName} team.`,
      status,
    })),
  });

  // ---- projects and reports ----
  const [projectTitle, sanctioningBody, amountSanctioned] = unit.project;
  const project = await tx.project.create({
    data: {
      societyId,
      title: projectTitle,
      category: "TECHNICAL_PROJECT",
      sanctioningBody,
      amountSanctioned,
      startDate: date(-75),
      status: "ONGOING",
      description: `${projectTitle}: a student project run over two terms.`,
    },
  });
  await tx.project.createMany({
    data: [
      ["TRAVEL_GRANT", "PROPOSED", "Regional Congress Travel"],
      ["AWARD", "AWARDED", "Outstanding Student Unit Award"],
      ["TECHNICAL_PROJECT", "CANCELLED", "Shared Tool Library"],
    ].map(([category, status, title], i) => ({
      societyId,
      title: `${unit.shortName} ${title}`,
      category,
      status,
      sanctioningBody,
      amountSanctioned: 10000 + i * 5000,
      startDate: date(-30 * (i + 1)),
      description: `${title} for ${unit.shortName}.`,
    })),
  });
  const reports = REPORTS.map(([status, type, title], i) => ({
    id: randomUUID(),
    societyId,
    projectId: type === "financial" ? project.id : null,
    title: `${unit.shortName} ${title}`,
    description: `${title} prepared by the ${unit.shortName} secretary.`,
    type,
    status,
    outcome: "Goals for the period were met.",
    participants: 40 + i * 10,
    beneficiaries: 100 + i * 25,
    actualAmountSpent: type === "financial" ? 18250.75 : 0,
    createdById: secretary.id,
    approvedById: status === "APPROVED" ? advisor.id : null,
    approvedAt: status === "APPROVED" ? ago(60 * 40) : null,
  }));
  await tx.projectReport.createMany({ data: reports });
  await notify(tx, {
    recipients: [advisor.id, chair.id],
    actorId: secretary.id,
    type: "report",
    title: "Report to review",
    message: `"${reports[1].title}" was submitted`,
    link: `/reports/${reports[1].id}`,
    societyId,
  });
  await notify(tx, {
    recipients: [secretary.id],
    actorId: advisor.id,
    type: "report",
    title: "Report approved",
    message: `"${reports[2].title}" was approved`,
    link: `/reports/${reports[2].id}`,
    societyId,
  });

  // ---- finance ----
  await tx.transaction.createMany({
    data: TRANSACTIONS.map(
      ([type, amount, category, description, approvalStatus, days]) => {
        const decided = approvalStatus !== "PENDING";
        return {
          societyId,
          type,
          amount,
          category,
          description,
          approvalStatus,
          date: date(-days),
          createdById: treasurer.id,
          approvedById: approvalStatus === "APPROVED" ? advisor.id : null,
          decidedById: decided ? advisor.id : null,
          decidedAt: decided ? date(-days + 1) : null,
        };
      },
    ),
  });
  await notify(tx, {
    recipients: [treasurer.id],
    actorId: advisor.id,
    type: "finance",
    title: "Transaction rejected",
    message: "Conference travel was rejected",
    societyId,
  });

  // ---- tasks ----
  await ensureStatuses(tx, societyId);
  const statuses = await tx.taskStatusDef.findMany({ where: { societyId } });
  const statusNamed = (name) => statuses.find((s) => s.name === name);

  const eventList = await tx.taskList.create({
    data: { societyId, name: unit.events[2], position: 0 },
  });
  await tx.taskList.create({
    data: {
      societyId,
      name: project.title,
      projectId: project.id,
      position: 1,
    },
  });

  const row = ([title, status, priority, days], position, extra) => {
    const { id: statusId, category } = statusNamed(status);
    return {
      id: randomUUID(),
      societyId,
      title,
      statusId,
      priority,
      position,
      dueDate: days === null ? null : date(days),
      completedAt: category === "done" ? ago(60 * 24) : null,
      ...extra,
    };
  };
  const shared = SHARED_TASKS.map((task, i) =>
    row(task, i, {
      listId: eventList.id,
      description: `For ${unit.events[2]}.`,
      createdById: chair.id,
    }),
  );
  const [poster, hall, quotes, form] = shared;
  const sizes = row(["Pick the poster sizes", "Done", "LOW", null], 6, {
    listId: eventList.id,
    parentId: poster.id,
    createdById: webmaster.id,
  });
  const mine = [chair, secretary, members[0]].flatMap((user, u) =>
    PRIVATE_TASKS.map((task, i) =>
      row(task, 7 + u * PRIVATE_TASKS.length + i, {
        isPrivate: true,
        createdById: user.id,
      }),
    ),
  );
  await tx.task.createMany({ data: [...shared, sizes, ...mine] });
  await tx.taskAssignee.createMany({
    data: [
      [poster, webmaster],
      [poster, members[0]],
      [hall, secretary],
      [quotes, treasurer],
      [form, webmaster],
      [sizes, webmaster],
    ]
      .map(([task, user]) => ({ taskId: task.id, userId: user.id }))
      .concat(
        mine.map((task) => ({ taskId: task.id, userId: task.createdById })),
      ),
  });
  // The poster waits for the room.
  await tx.taskBlocker.create({
    data: { taskId: poster.id, blockerId: hall.id },
  });
  await tx.taskChecklistItem.createMany({
    data: ["Draft the layout", "Add sponsor logos", "Send to print"].map(
      (text, position) => ({
        taskId: poster.id,
        text,
        position,
        done: position === 0,
      }),
    ),
  });
  await tx.taskComment.create({
    data: {
      taskId: poster.id,
      authorId: chair.id,
      body: "Please keep last year's colours.",
    },
  });
  await tx.taskActivity.createMany({
    data: shared.map((task) => ({
      taskId: task.id,
      actorId: chair.id,
      text: "created the task",
    })),
  });
  await notify(tx, {
    recipients: [webmaster.id, members[0].id],
    actorId: chair.id,
    type: "assignment",
    title: "Task assigned to you",
    message: `${chair.name} assigned you "${poster.title}"`,
    link: `/tasks?task=${poster.id}`,
    societyId,
  });
  await tx.sprint.createMany({
    data: [
      ["Planning", "completed", -28, -15, 20, 20],
      ["Build", "active", -7, 7, 30, 12],
      ["Launch", "planned", 8, 21, 25, 0],
    ].map(([name, status, start, end, totalPoints, completedPoints]) => ({
      name,
      status,
      goal: `${name} phase for ${unit.events[2]}`,
      societyId,
      startDate: date(start),
      endDate: date(end),
      totalPoints,
      completedPoints,
    })),
  });
  await tx.milestone.createMany({
    data: [
      ["Venue confirmed", "achieved", -10],
      ["Registrations open", "in_progress", 1],
      ["Closing report", "pending", 30],
    ].map(([title, status, days]) => ({
      title,
      status,
      societyId,
      dueDate: date(days),
    })),
  });

  // ---- chat ----
  const [general, news, volunteers] = await tx.channel.createManyAndReturn({
    data: ["general", "announcements", "volunteers"].map((name) => ({
      name,
      societyId,
    })),
  });
  const say = (author, body, minutesAgo, where, extra = {}) => ({
    id: randomUUID(),
    body,
    plainText: body,
    authorId: author.id,
    societyId,
    createdAt: ago(minutesAgo),
    ...where,
    ...extra,
  });
  const inGeneral = { channelId: general.id };
  const question = say(
    secretary,
    `Who can help at the registration desk for ${tomorrow.title}?`,
    300,
    inGeneral,
    {
      replyCount: 2,
      lastReplyTime: ago(280),
      lastReplyAuthorId: members[1].id,
    },
  );
  const poll = say(chair, "When should we meet this week?", 120, inGeneral, {
    pollQuestion: "When should we meet this week?",
  });
  await tx.message.createMany({
    data: [
      say(chair, `Welcome to the ${unit.shortName} channel!`, 4000, inGeneral),
      say(webmaster, "The new website banner is live.", 1500, inGeneral),
      question,
      poll,
      say(members[2], "The practice session was great, thanks!", 45, inGeneral),
      say(
        chair,
        `${tomorrow.title} is tomorrow at 10:00. Be there by 9:30.`,
        200,
        {
          channelId: news.id,
        },
      ),
      say(treasurer, "Please send me your bills by Friday.", 2000, {
        channelId: news.id,
      }),
      say(webmaster, "Two more people are needed for the setup.", 500, {
        channelId: volunteers.id,
      }),
    ],
  });
  await tx.message.createMany({
    data: [
      say(members[0], "I can take the morning.", 290, inGeneral, {
        parentMessageId: question.id,
      }),
      say(members[1], "Afternoon works for me.", 280, inGeneral, {
        parentMessageId: question.id,
      }),
    ],
  });
  await notify(tx, {
    recipients: [secretary.id],
    actorId: members[0].id,
    type: "reply",
    title: "New reply",
    message: `${members[0].name} replied to your message in #general`,
    link: `/channels/${general.id}`,
    societyId,
  });
  const options = ["Wednesday 5 PM", "Friday 4 PM"].map((text, position) => ({
    id: randomUUID(),
    messageId: poll.id,
    text,
    position,
  }));
  await tx.pollOption.createMany({ data: options });
  await tx.pollVote.createMany({
    data: team.slice(1).map((user, i) => ({
      optionId: options[i % 3 === 0 ? 0 : 1].id,
      userId: user.id,
    })),
  });
  await tx.reaction.createMany({
    data: [secretary, treasurer, members[0]].map((user, i) => ({
      messageId: question.id,
      userId: user.id,
      value: i === 2 ? "🎉" : "👍",
    })),
  });

  // ---- direct messages ----
  for (const [from, to, lines] of [
    [
      chair,
      secretary,
      ["Is the venue booked?", "Please send me the bill too."],
    ],
    [members[0], webmaster, ["Can you add me to the board?"]],
  ]) {
    // The API finds an existing conversation by this order.
    const [userOneId, userTwoId] = [from.id, to.id].sort();
    const conversation = await tx.conversation.create({
      data: { societyId, userOneId, userTwoId },
    });
    const where = { conversationId: conversation.id };
    await tx.message.createMany({
      data: [
        say(to, "Hi! How is the planning going?", 600, where),
        ...lines.map((line, i) => say(from, line, 90 - i, where)),
      ],
    });
    await notifyDirectMessage(tx, {
      conversation,
      sender: from,
      preview: lines.at(-1),
      at: ago(90 - (lines.length - 1)),
    });
  }

  // ---- notes, announcements ----
  await tx.note.createMany({
    data: [
      {
        title: "Meeting minutes",
        content: "Agreed on the venue, the budget and two volunteers per desk.",
        societyId,
        channelId: general.id,
        authorId: secretary.id,
      },
      {
        title: "Private: speaker shortlist",
        content: "Call the first two on the list before Friday.",
        societyId,
        authorId: chair.id,
        isPublic: false,
      },
    ],
  });
  await tx.communityMessage.createMany({
    data: [chair, members[1]].map((user) => ({
      content: `Hello from ${unit.shortName}!`,
      authorId: user.id,
      societyId,
    })),
  });
  const announcement = await tx.announcement.create({
    data: {
      societyId,
      title: `${tomorrow.title}: registrations open`,
      message: `Seats for ${tomorrow.title} are limited, so register soon.`,
      date: ago(60 * 9 + index),
      senderName: chair.name,
      createdById: chair.id,
      targetAudience: "SOCIETY",
    },
  });
  await notify(tx, {
    recipients: [advisor, ...team].map((user) => user.id),
    actorId: chair.id,
    type: "announcement",
    title: "New announcement",
    message: announcement.title,
    link: `/announcements/${announcement.id}`,
    societyId,
  });
}

module.exports = { seedDemoData, UNITS, EVENT_PLAN, emailOf };
