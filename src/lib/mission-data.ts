export type BlockKey = "main" | "second" | "night";
export type ActivityType = "video" | "lesson" | "test" | "correction" | "review" | "simulation" | "makeup";
export type Priority = "low" | "normal" | "high";

export interface MissionTask {
  id: string;
  day: number;
  block: BlockKey;
  subject: string;
  chapter: string;
  title: string;
  activity: ActivityType;
  points: number;
  completed: boolean;
  credited: boolean;
  priority: Priority;
  notes: string;
  actualMinutes: number;
  transferredFromDay?: number;
  questionsTotal?: number;
  questionsCorrect: number;
  questionsWrong: number;
  questionsBlank: number;
}

export interface StudySession {
  id: string;
  day: number;
  taskId?: string;
  subject: string;
  minutes: number;
  mode: "pomodoro" | "custom";
  startedAt: string;
}

export interface MistakeEntry {
  id: string;
  subject: string;
  chapter: string;
  topic: string;
  description: string;
  cause: string;
  solution: string;
  date: string;
  reviewed: boolean;
}

export interface DailyReport {
  day: number;
  percentage: number;
  achievement: string;
  obstacle: string;
  unfinished: string;
  focus: number;
  submittedAt: string;
}

export interface ActivityEntry {
  id: string;
  text: string;
  day: number;
  at: string;
  kind: "complete" | "session" | "transfer" | "report" | "mistake";
}

export interface WorkspaceState {
  version: 1;
  tasks: MissionTask[];
  sessions: StudySession[];
  mistakes: MistakeEntry[];
  reports: DailyReport[];
  activities: ActivityEntry[];
  xp: number;
}

export const BLOCKS: Record<BlockKey, { label: string; time: string; icon: string; short: string }> = {
  main: { label: "بلوک اصلی", time: "۱۴:۰۰ تا ۱۶:۰۰", icon: "sun", short: "اصلی" },
  second: { label: "بلوک دوم", time: "۱۶:۲۰ تا ۱۷:۴۰", icon: "spark", short: "دوم" },
  night: { label: "بلوک شب", time: "۱۸:۰۰ تا ۲۰:۰۰", icon: "moon", short: "شب" },
};

export const ACTIVITY_LABELS: Record<ActivityType, string> = {
  video: "ویدیو آموزشی",
  lesson: "مطالعهٔ درس",
  test: "تست و تمرین",
  correction: "تصحیح و تحلیل",
  review: "مرور",
  simulation: "آزمون شبیه‌سازی",
  makeup: "جلسهٔ جبرانی",
};

export const SCHEDULE_DAYS = Array.from({ length: 15 }, (_, index) => index + 13);
export const RECOVERY_DAYS = [19, 24];

interface TaskSeed {
  subject: string;
  chapter: string;
  title: string;
  activity: ActivityType;
}
interface DaySeed {
  day: number;
  main: TaskSeed[];
  second: TaskSeed[];
  night: TaskSeed[];
}

const video = (subject: string, chapter: string, title: string): TaskSeed => ({ subject, chapter, title, activity: "video" });
const lesson = (subject: string, title: string, chapter = ""): TaskSeed => ({ subject, chapter, title, activity: "lesson" });
const test = (subject: string, chapter: string, title: string): TaskSeed => ({ subject, chapter, title, activity: "test" });
const review = (subject: string, chapter: string, title: string): TaskSeed => ({ subject, chapter, title, activity: "review" });
const correction = (subject: string, chapter: string, title = "تصحیح و تحلیل"): TaskSeed => ({ subject, chapter, title, activity: "correction" });
const makeup = (title: string): TaskSeed => ({ subject: "برنامه‌ریزی", chapter: "جبران عقب‌ماندگی", title, activity: "makeup" });

const PROGRAM: DaySeed[] = [
  {
    day: 13,
    main: [video("فیزیک", "فصل ۳", "ویدیو ۷ تا ۹")],
    second: [video("شیمی", "فصل ۲", "ویدیو ۴"), lesson("فارسی", "درس ۱۰"), lesson("دینی", "درس ۶")],
    night: [test("فیزیک", "فصل ۱", "۲۰ سؤال"), correction("فیزیک", "فصل ۱")],
  },
  {
    day: 14,
    main: [video("فیزیک", "فصل ۳", "ویدیو ۱۰ تا ۱۲")],
    second: [video("شیمی", "فصل ۲", "ویدیو ۵"), lesson("فارسی", "درس ۹"), lesson("سلامت", "درس ۷")],
    night: [test("شیمی", "فصل ۱", "۲۰ سؤال"), correction("شیمی", "فصل ۱")],
  },
  {
    day: 15,
    main: [video("فیزیک", "فصل ۳", "ویدیو ۱۳ تا ۱۴")],
    second: [video("شیمی", "فصل ۲", "ویدیو ۶"), lesson("فارسی", "درس ۸"), lesson("سلامت", "درس ۶")],
    night: [test("حسابان", "فصل ۱", "۱۵ سؤال")],
  },
  {
    day: 16,
    main: [video("فیزیک", "فصل ۳", "ویدیو ۱۵ تا ۱۶")],
    second: [video("شیمی", "فصل ۲", "ویدیو ۷"), lesson("فارسی", "درس ۷"), lesson("سلامت", "درس ۵")],
    night: [test("زبان", "درس ۱", "۲۰ سؤال")],
  },
  {
    day: 17,
    main: [video("فیزیک", "فصل ۳", "ویدیو ۱۷"), video("فیزیک", "فصل ۲", "ویدیو ۱")],
    second: [video("شیمی", "فصل ۲", "ویدیو ۸"), lesson("فارسی", "درس ۶"), lesson("سلامت", "درس ۴")],
    night: [test("هندسه", "فصل ۱", "۱۵ سؤال")],
  },
  {
    day: 18,
    main: [video("فیزیک", "فصل ۲", "ویدیو ۲ تا ۳")],
    second: [video("شیمی", "فصل ۲", "ویدیو ۹"), lesson("فارسی", "درس ۵"), lesson("سلامت", "درس ۳")],
    night: [test("دینی", "درس ۵ و ۶", "۲۰ سؤال")],
  },
  {
    day: 19,
    main: [video("فیزیک", "فصل ۲", "ویدیو ۴ تا ۵")],
    second: [video("شیمی", "فصل ۲", "ویدیو ۱۰"), lesson("فارسی", "درس ۴"), lesson("سلامت", "درس ۲")],
    night: [test("فیزیک", "فصل ۳", "۱۵ سؤال"), makeup("جبران هفته")],
  },
  {
    day: 20,
    main: [video("فیزیک", "فصل ۲", "ویدیو ۶"), review("فیزیک", "فصل ۱", "مرور فصل ۱")],
    second: [review("شیمی", "فصل ۱", "مرور بخش ۱ تا ۴"), lesson("فارسی", "درس ۳"), lesson("سلامت", "درس ۱")],
    night: [test("شیمی", "فصل ۱", "۲۰ سؤال")],
  },
  {
    day: 21,
    main: [video("گسسته", "فصل ۲", "ویدیو ۱۱ تا ۱۲")],
    second: [video("هندسه", "فصل ۲", "ویدیو ۷ تا ۸"), lesson("فارسی", "درس ۲"), lesson("هویت", "درس ۶")],
    night: [test("حسابان", "فصل ۲", "۱۵ سؤال")],
  },
  {
    day: 22,
    main: [video("گسسته", "فصل ۲", "ویدیو ۱۳ تا ۱۴")],
    second: [video("هندسه", "فصل ۲", "ویدیو ۹ تا ۱۰"), lesson("فارسی", "درس ۱"), lesson("هویت", "درس ۵")],
    night: [test("فارسی", "درس ۱ تا ۱۰", "۲۰ سؤال")],
  },
  {
    day: 23,
    main: [video("گسسته", "فصل ۲", "ویدیو ۱۵ تا ۱۶")],
    second: [video("هندسه", "فصل ۲", "ویدیو ۱۱ تا ۱۲"), lesson("دینی", "درس ۴"), lesson("هویت", "درس ۴")],
    night: [test("گسسته", "فصل ۲", "۱۵ سؤال")],
  },
  {
    day: 24,
    main: [video("گسسته", "فصل ۱", "ویدیو ۷ تا ۸")],
    second: [video("هندسه", "فصل ۲", "ویدیو ۱۳"), lesson("دینی", "درس ۳"), lesson("هویت", "درس ۳"), lesson("مدیریت خانواده", "صفحات ۱۰ تا ۱۲")],
    night: [test("هندسه", "فصل ۲", "۱۵ سؤال"), makeup("جبران")],
  },
  {
    day: 25,
    main: [video("گسسته", "فصل ۱", "ویدیو ۹ تا ۱۰")],
    second: [video("حسابان", "فصل ۳", "ویدیو ۱ تا ۲"), lesson("دینی", "درس ۲"), lesson("هویت", "درس ۲"), lesson("مدیریت خانواده", "صفحات ۷ تا ۹")],
    night: [test("حسابان", "فصل ۳", "۱۵ سؤال"), review("عربی", "درس ۱", "مرور درس ۱")],
  },
  {
    day: 26,
    main: [review("هندسه", "فصل ۱", "مرور فصل ۱"), video("حسابان", "فصل ۳", "ویدیو ۳ تا ۴")],
    second: [video("زبان", "درس ۲", "ویدیو ۱ تا ۲"), lesson("دینی", "درس ۱"), lesson("هویت", "درس ۱"), lesson("مدیریت خانواده", "صفحات ۴ تا ۶")],
    night: [test("عربی", "درس ۲", "۱۵ سؤال"), review("حسابان", "فصل ۱", "مرور فصل ۱")],
  },
  {
    day: 27,
    main: [video("حسابان", "فصل ۳", "ویدیو ۵"), video("زبان", "درس ۲", "ویدیو ۳ تا ۴")],
    second: [video("عربی", "درس ۲", "ویدیو ۱ تا ۲"), lesson("مدیریت خانواده", "صفحات ۱ تا ۳")],
    night: [review("همهٔ درس‌ها", "جمع‌بندی", "مرور نهایی"), { subject: "همهٔ درس‌ها", chapter: "آزمون جامع", title: "آزمون شبیه‌سازی ۲ ساعته", activity: "simulation" }, correction("همهٔ درس‌ها", "آزمون جامع", "تصحیح آزمون")],
  },
];

export function pointsForActivity(activity: ActivityType): number {
  switch (activity) {
    case "video":
    case "test": return 20;
    case "simulation": return 40;
    case "correction":
    case "review":
    case "makeup": return 10;
    case "lesson": return 10;
  }
}

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function parseQuestionCount(title: string): number | undefined {
  const westernized = title.replace(/[۰-۹٠-٩]/g, (digit) => {
    const persianValue = PERSIAN_DIGITS.indexOf(digit);
    return String(persianValue >= 0 ? persianValue : ARABIC_DIGITS.indexOf(digit));
  });
  const match = westernized.match(/(\d+)\s*سؤال/u);
  const count = match ? Number(match[1]) : 0;
  return count > 0 ? count : undefined;
}

function toTask(seed: TaskSeed, day: number, block: BlockKey, index: number): MissionTask {
  const questionCount = seed.activity === "test" ? parseQuestionCount(seed.title) : undefined;
  return {
    id: `d${day}-${block}-${index + 1}`,
    day,
    block,
    subject: seed.subject,
    chapter: seed.chapter,
    title: seed.title,
    activity: seed.activity,
    points: pointsForActivity(seed.activity),
    completed: false,
    credited: false,
    priority: "normal",
    notes: "",
    actualMinutes: 0,
    ...(questionCount !== undefined ? { questionsTotal: questionCount } : {}),
    questionsCorrect: 0,
    questionsWrong: 0,
    questionsBlank: 0,
  };
}

export function buildProgramTasks(): MissionTask[] {
  return PROGRAM.flatMap(({ day, main, second, night }) => [
    ...main.map((task, index) => toTask(task, day, "main", index)),
    ...second.map((task, index) => toTask(task, day, "second", index)),
    ...night.map((task, index) => toTask(task, day, "night", index)),
  ]);
}

export function createInitialState(): WorkspaceState {
  return {
    version: 1,
    tasks: buildProgramTasks(),
    sessions: [],
    mistakes: [],
    reports: [],
    activities: [],
    xp: 0,
  };
}

export function newId(prefix: string): string {
  const random = typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  return `${prefix}-${random}`;
}

export function getDayProgress(tasks: MissionTask[], day: number): number {
  const dayTasks = tasks.filter((task) => task.day === day);
  if (dayTasks.length === 0) return 0;
  return Math.round((dayTasks.filter((task) => task.completed).length / dayTasks.length) * 100);
}

export function getProgramProgress(tasks: MissionTask[]): number {
  if (tasks.length === 0) return 0;
  return Math.round((tasks.filter((task) => task.completed).length / tasks.length) * 100);
}

export function getCurrentProgramDay(now = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
      year: "numeric", month: "numeric", day: "numeric",
    }).formatToParts(now);
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    const year = value("year");
    const month = value("month");
    const day = value("day");
    if (year === 1405 && month === 9) {
      return Math.max(1, Math.min(15, day - 12));
    }
  } catch {
    // Browsers without the Persian calendar fall back to the first program day.
  }
  return 1;
}

export function formatJalaliDate(day: number, long = false): string {
  return `${long ? "آذر" : "آذر"} ${new Intl.NumberFormat("fa-IR").format(day)}، ۱۴۰۵`;
}

export function formatPersianNumber(value: number): string {
  return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(value);
}

export function jalaliWeekday(day: number): string {
  const date = jalaliToGregorian(1405, 9, day);
  return new Intl.DateTimeFormat("fa-IR", { weekday: "long" }).format(date);
}

function jalaliToGregorian(jy: number, jm: number, jd: number): Date {
  const adjustedYear = jy + 1595;
  let days = -355668 + 365 * adjustedYear + Math.floor(adjustedYear / 33) * 8
    + Math.floor(((adjustedYear % 33) + 3) / 4) + jd
    + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days += 1;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const leap = gy % 4 === 0 && (gy % 100 !== 0 || gy % 400 === 0);
  const monthLengths = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  while (gm <= 12 && gd > monthLengths[gm]) {
    gd -= monthLengths[gm];
    gm += 1;
  }
  return new Date(gy, gm - 1, gd);
}

export function getDaysInBlock(tasks: MissionTask[], day: number, block: BlockKey): MissionTask[] {
  return tasks.filter((task) => task.day === day && task.block === block);
}
