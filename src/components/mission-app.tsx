"use client";

import { publicAsset } from "@/lib/deployment";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import {
  ACTIVITY_LABELS,
  BLOCKS,
  RECOVERY_DAYS,
  SCHEDULE_DAYS,
  createInitialState,
  formatJalaliDate,
  formatPersianNumber,
  getCurrentProgramDay,
  getDayProgress,
  getProgramProgress,
  jalaliWeekday,
  newId,
  parseQuestionCount,
  pointsForActivity,
  type ActivityEntry,
  type ActivityType,
  type BlockKey,
  type DailyReport,
  type MistakeEntry,
  type MissionTask,
  type Priority,
  type StudySession,
  type WorkspaceState,
} from "@/lib/mission-data";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  loadWorkspace,
  saveSettings,
  saveWorkspace,
  type AppSettings,
} from "@/lib/local-store";
import {
  CompletionRing,
  DailyBars,
  Icon,
  Modal,
  ProgressBar,
  SubjectProgress,
  TaskCard,
  Toggle,
  TrendChart,
} from "@/components/mission-ui";
import type { IconName } from "@/lib/ui-types";

export type ViewKey = "overview" | "schedule" | "calendar" | "backlog" | "analytics" | "mistakes" | "focus" | "settings";

type Notice = { id: number; message: string; tone: "success" | "warning" | "info" };
type TimerMode = "idle" | "running" | "paused";
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
interface TaskDraft { day: number; block: BlockKey; subject: string; chapter: string; title: string; activity: ActivityType; priority: Priority; notes: string }
interface MistakeDraft { subject: string; chapter: string; topic: string; description: string; cause: string; solution: string; date: string; reviewed: boolean }

const NAV_ITEMS: { id: ViewKey; label: string; icon: IconName; section: string }[] = [
  { id: "overview", label: "Mission Control", icon: "grid", section: "مرکز فرماندهی" },
  { id: "schedule", label: "برنامهٔ روزانه", icon: "list", section: "مرکز فرماندهی" },
  { id: "calendar", label: "تقویم مطالعاتی", icon: "calendar", section: "مرکز فرماندهی" },
  { id: "backlog", label: "عقب‌ماندگی‌ها", icon: "rotate", section: "مرکز فرماندهی" },
  { id: "analytics", label: "تحلیل عملکرد", icon: "chart", section: "عملکرد" },
  { id: "mistakes", label: "دفترچهٔ اشتباهات", icon: "book", section: "عملکرد" },
  { id: "focus", label: "تایمر تمرکز", icon: "timer", section: "ابزارها" },
  { id: "settings", label: "تنظیمات و پشتیبان", icon: "settings", section: "ابزارها" },
];
const BLOCK_ORDER: BlockKey[] = ["main", "second", "night"];
const CHART_COLORS = ["#9b80ff", "#53c5ee", "#53c99c", "#ffad74", "#ea79bd", "#f5d36b"];
const WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
const ACTIVITY_OPTIONS: { value: ActivityType; label: string }[] = [
  { value: "video", label: "ویدیو آموزشی" },
  { value: "lesson", label: "مطالعهٔ درس" },
  { value: "test", label: "تست و تمرین" },
  { value: "correction", label: "تصحیح و تحلیل" },
  { value: "review", label: "مرور" },
  { value: "simulation", label: "آزمون شبیه‌سازی" },
  { value: "makeup", label: "جلسهٔ جبرانی" },
];
const MAX_TASKS_PER_DAY = 10;
const XP_PER_LEVEL = 300;

function makeActivity(text: string, day: number, kind: ActivityEntry["kind"]): ActivityEntry {
  return { id: newId("activity"), text, day, kind, at: new Date().toISOString() };
}

function getPersianToday(now: Date | null): string {
  if (!now) return "در حال آماده‌سازی تاریخ…";
  try {
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  } catch {
    return new Intl.DateTimeFormat("fa-IR", { dateStyle: "full" }).format(now);
  }
}

function actualProgramDate(now: Date | null): number | null {
  if (!now) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
    if (value("year") === 1405 && value("month") === 9 && value("day") >= 13 && value("day") <= 27) return value("day");
  } catch {
    return null;
  }
  return null;
}

function calculateCurrentStreak(tasks: MissionTask[], throughDay: number): number {
  let streak = 0;
  for (let day = throughDay; day >= 13; day -= 1) {
    const dayTasks = tasks.filter((task) => task.day === day);
    if (dayTasks.length === 0 || dayTasks.some((task) => !task.completed)) break;
    streak += 1;
  }
  return streak;
}

function calculateBestStreak(tasks: MissionTask[]): number {
  let best = 0;
  let current = 0;
  for (const day of SCHEDULE_DAYS) {
    const dayTasks = tasks.filter((task) => task.day === day);
    if (dayTasks.length > 0 && dayTasks.every((task) => task.completed)) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  }
  return best;
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  const rest = Math.max(0, seconds) % 60;
  const fa = (number: number) => new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2, useGrouping: false }).format(number);
  return `${fa(minutes)}:${fa(rest)}`;
}

function groupBySubject(tasks: MissionTask[]) {
  const groups = new Map<string, { completed: number; total: number }>();
  for (const task of tasks) {
    const current = groups.get(task.subject) ?? { completed: 0, total: 0 };
    current.total += 1;
    if (task.completed) current.completed += 1;
    groups.set(task.subject, current);
  }
  return [...groups.entries()].map(([subject, values]) => ({ subject, ...values })).sort((a, b) => b.total - a.total || a.subject.localeCompare(b.subject, "fa"));
}

function playCompletionTone() {
  try {
    const context = new window.AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(660, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(880, context.currentTime + 0.11);
    gain.gain.setValueAtTime(0.055, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.2);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.21);
    window.setTimeout(() => { void context.close(); }, 350);
  } catch {
    // Audio is an optional preference and must never block task completion.
  }
}

export default function MissionApp() {
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const workspaceRef = useRef<WorkspaceState | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeView, setActiveView] = useState<ViewKey>("overview");
  const [selectedDay, setSelectedDay] = useState(12 + getCurrentProgramDay());
  const [now, setNow] = useState<Date | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [online, setOnline] = useState(true);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskEditing, setTaskEditing] = useState<MissionTask | null>(null);
  const [taskDefaultDay, setTaskDefaultDay] = useState(13);
  const [taskDefaultBlock, setTaskDefaultBlock] = useState<BlockKey>("main");
  const [mistakeModalOpen, setMistakeModalOpen] = useState(false);
  const [mistakeEditing, setMistakeEditing] = useState<MistakeEntry | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [selectedTimerTask, setSelectedTimerTask] = useState("");
  const [timerMode, setTimerMode] = useState<TimerMode>("idle");
  const [durationMinutes, setDurationMinutes] = useState(25);
  const [timerRemaining, setTimerRemaining] = useState(25 * 60);
  const [timerEndAt, setTimerEndAt] = useState<number | null>(null);
  const [timerSessionMinutes, setTimerSessionMinutes] = useState(25);
  const [timerSessionTaskId, setTimerSessionTaskId] = useState("");
  const [transferTargets, setTransferTargets] = useState<Record<string, number>>({});
  const [backlogFilter, setBacklogFilter] = useState<"due" | "all">("due");
  const [mistakeSearch, setMistakeSearch] = useState("");
  const [mistakeSubjectFilter, setMistakeSubjectFilter] = useState("all");
  const [mistakeReviewFilter, setMistakeReviewFilter] = useState("all");
  const [resetArmed, setResetArmed] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const importInput = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((message: string, tone: Notice["tone"] = "success") => {
    setNotice({ id: Date.now(), message, tone });
  }, []);

  const commit = useCallback((recipe: (previous: WorkspaceState) => WorkspaceState) => {
    const previous = workspaceRef.current;
    if (!previous) return;
    const next = recipe(previous);
    workspaceRef.current = next;
    setWorkspace(next);
    void saveWorkspace(next);
  }, []);

  const replaceWorkspace = useCallback((next: WorkspaceState) => {
    workspaceRef.current = next;
    setWorkspace(next);
    void saveWorkspace(next);
  }, []);

  const updateSettings = useCallback((patch: Partial<Omit<AppSettings, "blockTimes">> & { blockTimes?: Partial<Record<BlockKey, string>> }) => {
    setSettings((previous) => {
      const next: AppSettings = { ...previous, ...patch, blockTimes: { ...previous.blockTimes, ...patch.blockTimes } };
      saveSettings(next);
      return next;
    });
  }, []);

  useEffect(() => {
    let active = true;
    const hydration = window.setTimeout(() => {
      if (!active) return;
      setSettings(loadSettings());
      setOnline(navigator.onLine);
      setNow(new Date());
    }, 0);
    void loadWorkspace().then((loaded) => {
      if (!active) return;
      workspaceRef.current = loaded;
      setWorkspace(loaded);
    });
    const clock = window.setInterval(() => setNow(new Date()), 1000);
    const onlineHandler = () => setOnline(true);
    const offlineHandler = () => setOnline(false);
    const installHandler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);
    window.addEventListener("beforeinstallprompt", installHandler);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register(publicAsset("sw.js")).catch(() => undefined);
    return () => {
      active = false;
      window.clearTimeout(hydration);
      window.clearInterval(clock);
      window.removeEventListener("online", onlineHandler);
      window.removeEventListener("offline", offlineHandler);
      window.removeEventListener("beforeinstallprompt", installHandler);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3400);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const recordSession = useCallback((minutes: number, taskId: string, mode: "pomodoro" | "custom") => {
    if (minutes < 1) return;
    const current = workspaceRef.current;
    if (!current) return;
    const linkedTask = current.tasks.find((task) => task.id === taskId);
    const session: StudySession = {
      id: newId("session"),
      day: linkedTask?.day ?? selectedDay,
      ...(linkedTask ? { taskId: linkedTask.id } : {}),
      subject: linkedTask?.subject ?? "مطالعهٔ آزاد",
      minutes,
      mode,
      startedAt: new Date().toISOString(),
    };
    commit((previous) => ({
      ...previous,
      sessions: [...previous.sessions, session],
      tasks: linkedTask ? previous.tasks.map((task) => task.id === linkedTask.id ? { ...task, actualMinutes: task.actualMinutes + minutes } : task) : previous.tasks,
      activities: [makeActivity(`${formatPersianNumber(minutes)} دقیقه تمرکز ثبت شد`, session.day, "session"), ...previous.activities].slice(0, 100),
    }));
    notify(`${formatPersianNumber(minutes)} دقیقه مطالعه با موفقیت ثبت شد.`);
  }, [commit, notify, selectedDay]);

  useEffect(() => {
    if (timerMode !== "running" || timerEndAt === null) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
      setTimerRemaining(remaining);
      if (remaining === 0) {
        setTimerEndAt(null);
        setTimerMode("idle");
        recordSession(timerSessionMinutes, timerSessionTaskId, timerSessionMinutes === 25 ? "pomodoro" : "custom");
        notify("عالی بود؛ جلسهٔ تمرکز به پایان رسید.");
      }
    };
    update();
    const interval = window.setInterval(update, 500);
    return () => window.clearInterval(interval);
  }, [timerMode, timerEndAt, timerSessionMinutes, timerSessionTaskId, recordSession, notify]);

  const activeProgramDay = useMemo(() => 12 + getCurrentProgramDay(now ?? new Date()), [now]);
  const currentCalendarDay = actualProgramDate(now);
  const currentPage = NAV_ITEMS.find((item) => item.id === activeView);
  const dayTasks = useMemo(() => workspace?.tasks.filter((task) => task.day === selectedDay).sort((a, b) => BLOCK_ORDER.indexOf(a.block) - BLOCK_ORDER.indexOf(b.block)) ?? [], [workspace, selectedDay]);
  const completedTasks = workspace?.tasks.filter((task) => task.completed) ?? [];
  const remainingTasks = workspace?.tasks.filter((task) => !task.completed) ?? [];
  const overallProgress = workspace ? getProgramProgress(workspace.tasks) : 0;
  const dayProgress = workspace ? getDayProgress(workspace.tasks, selectedDay) : 0;
  const completedDays = workspace ? SCHEDULE_DAYS.filter((day) => getDayProgress(workspace.tasks, day) === 100).length : 0;
  const totalStudyMinutes = workspace ? workspace.tasks.reduce((total, task) => total + task.actualMinutes, 0) + workspace.sessions.filter((session) => !session.taskId).reduce((total, session) => total + session.minutes, 0) : 0;
  const recordedTestQuestions = workspace?.tasks.filter((task) => task.activity === "test").reduce((total, task) => total + task.questionsCorrect + task.questionsWrong + task.questionsBlank, 0) ?? 0;
  const subjectStats = useMemo(() => workspace ? groupBySubject(workspace.tasks) : [], [workspace]);
  const dailyStats = useMemo(() => workspace ? SCHEDULE_DAYS.map((day) => {
    const tasks = workspace.tasks.filter((task) => task.day === day);
    const completed = tasks.filter((task) => task.completed).length;
    return { day, tasks, complete: completed, total: tasks.length, percent: tasks.length ? Math.round(completed / tasks.length * 100) : 0, label: formatPersianNumber(day) };
  }) : [], [workspace]);
  const streak = workspace ? calculateCurrentStreak(workspace.tasks, Math.min(selectedDay, activeProgramDay)) : 0;
  const bestStreak = workspace ? calculateBestStreak(workspace.tasks) : 0;
  const level = Math.floor((workspace?.xp ?? 0) / XP_PER_LEVEL) + 1;
  const xpInLevel = (workspace?.xp ?? 0) % XP_PER_LEVEL;
  const overdueCount = workspace?.tasks.filter((task) => !task.completed && task.day < selectedDay).length ?? 0;
  const focusTask = dayTasks.find((task) => !task.completed && task.block === "main") ?? dayTasks.find((task) => !task.completed);
  const focusOverlayTask = workspace?.tasks.find((task) => task.id === selectedTimerTask) ?? focusTask;
  const todayReport = workspace?.reports.find((report) => report.day === selectedDay);
  const jalaliToday = getPersianToday(now);
  const latestActivities = useMemo(() => [...(workspace?.activities ?? [])].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5), [workspace]);
  const mistakesSubjects = useMemo(() => [...new Set(workspace?.mistakes.map((item) => item.subject) ?? [])].sort((a, b) => a.localeCompare(b, "fa")), [workspace]);
  const filteredMistakes = useMemo(() => {
    const search = mistakeSearch.trim().toLocaleLowerCase("fa");
    return (workspace?.mistakes ?? []).filter((mistake) => {
      const textMatches = !search || [mistake.subject, mistake.chapter, mistake.topic, mistake.description, mistake.cause, mistake.solution].some((value) => value.toLocaleLowerCase("fa").includes(search));
      const subjectMatches = mistakeSubjectFilter === "all" || mistake.subject === mistakeSubjectFilter;
      const reviewMatches = mistakeReviewFilter === "all" || (mistakeReviewFilter === "reviewed" ? mistake.reviewed : !mistake.reviewed);
      return textMatches && subjectMatches && reviewMatches;
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [workspace, mistakeSearch, mistakeSubjectFilter, mistakeReviewFilter]);

  const openTaskEditor = (task?: MissionTask, day = selectedDay, block: BlockKey = "main") => {
    setTaskEditing(task ?? null);
    setTaskDefaultDay(day);
    setTaskDefaultBlock(block);
    setTaskModalOpen(true);
  };

  const saveTask = (draft: TaskDraft) => {
    const current = workspaceRef.current;
    if (!current) return;
    const existing = taskEditing ? current.tasks.find((task) => task.id === taskEditing.id) : undefined;
    const questionCount = draft.activity === "test" ? parseQuestionCount(draft.title) : undefined;
    if (existing) {
      const updated: MissionTask = {
        ...existing,
        ...draft,
        points: existing.credited ? existing.points : pointsForActivity(draft.activity),
        ...(questionCount ? { questionsTotal: questionCount } : { questionsTotal: undefined }),
        questionsCorrect: draft.activity === "test" ? existing.questionsCorrect : 0,
        questionsWrong: draft.activity === "test" ? existing.questionsWrong : 0,
        questionsBlank: draft.activity === "test" ? existing.questionsBlank : 0,
      };
      commit((previous) => ({ ...previous, tasks: previous.tasks.map((task) => task.id === updated.id ? updated : task) }));
      notify("جزئیات مأموریت به‌روزرسانی شد.");
    } else {
      const task: MissionTask = {
        id: newId("mission"), ...draft, points: pointsForActivity(draft.activity), completed: false, credited: false,
        actualMinutes: 0, ...(questionCount ? { questionsTotal: questionCount } : {}),
        questionsCorrect: 0, questionsWrong: 0, questionsBlank: 0,
      };
      commit((previous) => ({ ...previous, tasks: [...previous.tasks, task] }));
      notify("مأموریت جدید به برنامه اضافه شد.");
    }
    setTaskModalOpen(false);
    setTaskEditing(null);
  };

  const toggleTask = (id: string) => {
    const task = workspaceRef.current?.tasks.find((item) => item.id === id);
    if (!task) return;
    const completing = !task.completed;
    const award = completing && !task.credited;
    commit((previous) => ({
      ...previous,
      xp: previous.xp + (award ? task.points : 0),
      tasks: previous.tasks.map((item) => item.id === id ? { ...item, completed: completing, credited: item.credited || award } : item),
      activities: award ? [makeActivity(`${task.subject} · ${task.title} تکمیل شد؛ +${task.points} XP`, task.day, "complete"), ...previous.activities].slice(0, 100) : previous.activities,
    }));
    if (completing) {
      if (settings.sound) playCompletionTone();
      if (award) notify(`مأموریت انجام شد؛ ${formatPersianNumber(task.points)} امتیاز گرفتی.`);
      else notify("مأموریت دوباره تکمیل شد؛ امتیاز آن قبلاً ثبت شده است.", "info");
      const afterCompletion = workspaceRef.current?.tasks.filter((item) => item.day === task.day) ?? [];
      if (afterCompletion.length > 0 && afterCompletion.every((item) => item.completed)) notify("روزت کامل شد؛ یک Perfect Day تازه ساختی!", "success");
    } else {
      notify("تیک مأموریت برداشته شد؛ امتیاز قبلی محفوظ می‌ماند.", "info");
    }
  };

  const patchTask = (id: string, patch: Partial<MissionTask>) => {
    commit((previous) => ({ ...previous, tasks: previous.tasks.map((task) => task.id === id ? { ...task, ...patch } : task) }));
  };

  const updateTestStats = (id: string, stats: { questionsCorrect: number; questionsWrong: number; questionsBlank: number }) => {
    const task = workspaceRef.current?.tasks.find((item) => item.id === id);
    if (!task?.questionsTotal) return;
    const sum = stats.questionsCorrect + stats.questionsWrong + stats.questionsBlank;
    if (sum > task.questionsTotal) {
      notify(`جمع پاسخ‌ها از ${formatPersianNumber(task.questionsTotal)} سؤال بیشتر است.`, "warning");
      return;
    }
    patchTask(id, stats);
  };

  const deleteTask = (id: string) => {
    const task = workspaceRef.current?.tasks.find((item) => item.id === id);
    if (!task) return;
    if (!window.confirm(`مأموریت «${task.subject} — ${task.title}» حذف شود؟ این کار قابل بازگشت نیست.`)) return;
    commit((previous) => ({ ...previous, tasks: previous.tasks.filter((item) => item.id !== id) }));
    notify("مأموریت پس از تأیید شما حذف شد.", "info");
  };

  const transferTask = useCallback((id: string, targetDay: number) => {
    const current = workspaceRef.current;
    const task = current?.tasks.find((item) => item.id === id);
    if (!current || !task || targetDay <= task.day) {
      notify("انتقال فقط به یک روز بعدی امکان‌پذیر است.", "warning");
      return;
    }
    const targetCount = current.tasks.filter((item) => item.day === targetDay && item.id !== id).length;
    if (targetCount >= MAX_TASKS_PER_DAY) {
      notify("ظرفیت روز مقصد تکمیل است؛ برای جلوگیری از انباشت، روز دیگری انتخاب کنید.", "warning");
      return;
    }
    const recommended = RECOVERY_DAYS.includes(targetDay) ? " (روز جبرانی پیشنهادی)" : "";
    if (!window.confirm(`«${task.subject} — ${task.title}» از ${formatJalaliDate(task.day)} به ${formatJalaliDate(targetDay)} منتقل شود${recommended}؟`)) return;
    commit((previous) => ({
      ...previous,
      tasks: previous.tasks.map((item) => item.id === id ? { ...item, day: targetDay, transferredFromDay: item.transferredFromDay ?? task.day } : item),
      activities: [makeActivity(`${task.subject} به آذر ${formatPersianNumber(targetDay)} منتقل شد`, targetDay, "transfer"), ...previous.activities].slice(0, 100),
    }));
    setSelectedDay(targetDay);
    setTransferTargets((previous) => ({ ...previous, [id]: targetDay }));
    notify("انتقال با تأیید شما انجام شد؛ برچسب انتقال روی مأموریت باقی ماند.");
  }, [commit, notify]);

  const openReport = () => setReportModalOpen(true);
  const saveReport = (draft: Omit<DailyReport, "day" | "submittedAt">) => {
    const report: DailyReport = { ...draft, day: selectedDay, submittedAt: new Date().toISOString() };
    commit((previous) => ({
      ...previous,
      reports: [...previous.reports.filter((item) => item.day !== selectedDay), report].sort((a, b) => a.day - b.day),
      activities: [makeActivity(`گزارش روز ${formatPersianNumber(selectedDay)} ثبت شد`, selectedDay, "report"), ...previous.activities].slice(0, 100),
    }));
    setReportModalOpen(false);
    notify("گزارش پایان روز ذخیره شد.");
  };

  const saveMistake = (draft: MistakeDraft) => {
    if (mistakeEditing) {
      const updated = { ...mistakeEditing, ...draft };
      commit((previous) => ({ ...previous, mistakes: previous.mistakes.map((item) => item.id === updated.id ? updated : item) }));
      notify("اشتباه ثبت‌شده ویرایش شد.");
    } else {
      const mistake: MistakeEntry = { id: newId("mistake"), ...draft };
      commit((previous) => ({
        ...previous,
        mistakes: [mistake, ...previous.mistakes],
        activities: [makeActivity(`اشتباه تازه در درس ${mistake.subject} ثبت شد`, selectedDay, "mistake"), ...previous.activities].slice(0, 100),
      }));
      notify("اشتباه برای مرورهای بعدی ذخیره شد.");
    }
    setMistakeModalOpen(false);
    setMistakeEditing(null);
  };

  const toggleMistakeReviewed = (id: string) => {
    commit((previous) => ({ ...previous, mistakes: previous.mistakes.map((item) => item.id === id ? { ...item, reviewed: !item.reviewed } : item) }));
  };

  const deleteMistake = (mistake: MistakeEntry) => {
    if (!window.confirm(`یادداشت اشتباه «${mistake.topic}» حذف شود؟`)) return;
    commit((previous) => ({ ...previous, mistakes: previous.mistakes.filter((item) => item.id !== mistake.id) }));
    notify("یادداشت اشتباه حذف شد.", "info");
  };

  const startTimer = useCallback((minutes = durationMinutes, taskId = selectedTimerTask) => {
    const safeMinutes = Math.min(120, Math.max(5, minutes));
    const linkedTaskId = taskId || focusTask?.id || "";
    if (linkedTaskId) setSelectedTimerTask(linkedTaskId);
    setTimerSessionTaskId(linkedTaskId);
    setTimerSessionMinutes(safeMinutes);
    setDurationMinutes(safeMinutes);
    setTimerRemaining(safeMinutes * 60);
    setTimerEndAt(Date.now() + safeMinutes * 60 * 1000);
    setTimerMode("running");
    setActiveView("focus");
    notify("جلسهٔ تمرکز شروع شد؛ قدم‌به‌قدم جلو برو.", "info");
  }, [durationMinutes, focusTask, notify, selectedTimerTask]);

  const startTodayFocus = useCallback(() => {
    if (!focusTask) {
      setActiveView("focus");
      return;
    }
    setSelectedTimerTask(focusTask.id);
    startTimer(durationMinutes, focusTask.id);
  }, [durationMinutes, focusTask, startTimer]);

  const pauseTimer = useCallback(() => {
    if (timerEndAt !== null) setTimerRemaining(Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000)));
    setTimerEndAt(null);
    setTimerMode("paused");
  }, [timerEndAt]);

  const resumeTimer = useCallback(() => {
    setTimerEndAt(Date.now() + timerRemaining * 1000);
    setTimerMode("running");
  }, [timerRemaining]);

  const stopTimer = useCallback(() => {
    const currentRemaining = timerEndAt === null ? timerRemaining : Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
    const elapsed = Math.floor((timerSessionMinutes * 60 - currentRemaining) / 60);
    setTimerEndAt(null);
    setTimerMode("idle");
    setTimerRemaining(durationMinutes * 60);
    if (elapsed > 0) recordSession(elapsed, timerSessionTaskId, elapsed === 25 ? "pomodoro" : "custom");
    else notify("جلسه بدون ثبت زمان متوقف شد.", "info");
  }, [durationMinutes, notify, recordSession, timerEndAt, timerRemaining, timerSessionMinutes, timerSessionTaskId]);

  const downloadBackup = () => {
    const current = workspaceRef.current;
    if (!current) return;
    const backup = { app: "AMIN | MISSION 1406", version: 1, exportedAt: new Date().toISOString(), workspace: current, settings };
    downloadFile(JSON.stringify(backup, null, 2), "amin-mission-1406-backup.json", "application/json;charset=utf-8");
    notify("فایل پشتیبان JSON آمادهٔ دریافت است.", "info");
  };

  const downloadCsv = () => {
    const current = workspaceRef.current;
    if (!current) return;
    const header = ["تاریخ شمسی", "روز هفته", "کل مأموریت‌ها", "تکمیل‌شده", "درصد تکمیل", "دقیقه مطالعه", "سؤال صحیح", "سؤال غلط", "سؤال نزده"];
    const rows = SCHEDULE_DAYS.map((day) => {
      const tasks = current.tasks.filter((task) => task.day === day);
      return [
        `آذر ${day} ۱۴۰۵`, jalaliWeekday(day), tasks.length, tasks.filter((task) => task.completed).length,
        getDayProgress(current.tasks, day), tasks.reduce((sum, task) => sum + task.actualMinutes, 0),
        tasks.reduce((sum, task) => sum + task.questionsCorrect, 0), tasks.reduce((sum, task) => sum + task.questionsWrong, 0), tasks.reduce((sum, task) => sum + task.questionsBlank, 0),
      ];
    });
    const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadFile(csv, "amin-mission-1406-analytics.csv", "text/csv;charset=utf-8");
    notify("گزارش CSV آمار برای دریافت آماده شد.", "info");
  };

  const importBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as { workspace?: unknown; settings?: Partial<AppSettings> };
      const imported = parsed.workspace as WorkspaceState | undefined;
      if (!isImportableWorkspace(imported)) {
        notify("ساختار فایل پشتیبان معتبر نیست؛ اطلاعات فعلی تغییری نکرد.", "warning");
        return;
      }
      if (!window.confirm("بازیابی نسخهٔ پشتیبان، اطلاعات فعلی را با اطلاعات فایل جایگزین می‌کند. ادامه می‌دهید؟")) return;
      replaceWorkspace(imported);
      if (parsed.settings && typeof parsed.settings === "object") updateSettings(parsed.settings);
      notify("اطلاعات پشتیبان با موفقیت بازیابی شد.");
    } catch {
      notify("خواندن فایل ممکن نشد؛ یک فایل JSON معتبر انتخاب کنید.", "warning");
    }
  };

  const resetProgram = () => {
    if (!window.confirm("تأیید نهایی: تمام وظایف، گزارش‌ها، اشتباهات و زمان‌های ثبت‌شده پاک می‌شوند. فایل پشتیبان دارید؟")) return;
    replaceWorkspace(createInitialState());
    setResetArmed(false);
    setSelectedDay(13);
    notify("برنامه با تأیید دوم بازنشانی شد.", "info");
  };

  const copyInstallLink = async () => {
    const link = window.location.href;
    try {
      await navigator.clipboard.writeText(link);
      notify("لینک کپی شد؛ آن را در مرورگر موبایل باز کن.", "info");
    } catch {
      window.prompt("این لینک را در موبایل باز کنید:", link);
    }
  };

  const shareInstallLink = async () => {
    const share = (navigator as Navigator & { share?: (data: { title: string; text: string; url: string }) => Promise<void> }).share?.bind(navigator);
    if (!share) {
      await copyInstallLink();
      return;
    }
    try {
      await share({ title: "AMIN | MISSION 1406", text: "برنامهٔ مطالعاتی آفلاین من", url: window.location.href });
      notify("لینک برای انتقال به موبایل آماده شد.", "info");
    } catch {
      await copyInstallLink();
    }
  };

  const installApp = async () => {
    if (!installPrompt) {
      const isIOS = /iPad|iPhone|iPod/u.test(navigator.userAgent);
      notify(isIOS
        ? "در Safari دکمهٔ اشتراک را بزن، سپس «افزودن به صفحهٔ اصلی» را انتخاب کن."
        : "در Chrome منوی ⋮ را بزن، سپس «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کن.", "info");
      return;
    }
    await installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === "accepted") notify("درخواست نصب برنامه پذیرفته شد.");
    setInstallPrompt(null);
  };

  const renderTaskCard = (task: MissionTask, compact = false) => (
    <TaskCard key={task.id} task={task} time={settings.blockTimes[task.block]} compact={compact} onToggle={toggleTask} onEdit={(item) => openTaskEditor(item)} onDelete={deleteTask} onPatch={patchTask} onTestStats={updateTestStats} onNotify={notify} />
  );

  if (!workspace) {
    return (
      <div className="app-shell loading-shell" dir="rtl">
        <aside className="sidebar skeleton-side"><div className="skeleton skeleton-brand"/><div className="skeleton skeleton-nav"/><div className="skeleton skeleton-nav"/><div className="skeleton skeleton-nav"/></aside>
        <main className="workspace loading-content"><div className="skeleton skeleton-title"/><div className="skeleton skeleton-hero"/><div className="skeleton skeleton-metrics"/><div className="skeleton skeleton-panel"/></main>
      </div>
    );
  }

  const renderOverview = () => {
    const completedToday = dayTasks.filter((task) => task.completed).length;
    const pendingToday = dayTasks.length - completedToday;
    const focusProgress = dayTasks.length ? Math.round(completedToday / dayTasks.length * 100) : 0;
    const bestDay = dailyStats.filter((day) => day.complete > 0).sort((a, b) => b.percent - a.percent || b.complete - a.complete)[0];
    const examDate = settings.examDate ? new Date(`${settings.examDate}T00:00:00`) : null;
    const daysToExam = examDate && now && Number.isFinite(examDate.getTime()) ? Math.max(0, Math.ceil((examDate.getTime() - now.getTime()) / 86_400_000)) : null;
    const badges = [
      { name: "First Mission", description: "اولین مأموریت تکمیل شد", icon: "flash" as IconName, earned: completedTasks.length > 0 },
      { name: "Three-Day Streak", description: "سه روز کاملِ متوالی", icon: "fire" as IconName, earned: bestStreak >= 3 },
      { name: "Perfect Day", description: "تمام وظایف یک روز", icon: "trophy" as IconName, earned: dailyStats.some((day) => day.total > 0 && day.complete === day.total) },
      { name: "Test Master", description: "همهٔ جلسه‌های تست", icon: "target" as IconName, earned: workspace.tasks.filter((task) => task.activity === "test").length > 0 && workspace.tasks.filter((task) => task.activity === "test").every((task) => task.completed) },
      { name: "Consistency Master", description: "هفت روز استمرار", icon: "medal" as IconName, earned: bestStreak >= 7 },
      { name: "Mission Completed", description: "پایان برنامهٔ ۱۵روزه", icon: "spark" as IconName, earned: overallProgress === 100 },
    ];
    return (
      <div className="view-stack dashboard-view">
        <section className="welcome-row">
          <div>
            <div className="eyebrow"><span className="eyebrow-dot"/>مرکز فرماندهی مأموریت</div>
            <h2>هر روز، یک قدم <span className="text-gradient">نزدیک‌تر.</span></h2>
            <p>نظم امروزت، نتیجهٔ فردایت را می‌سازد. با یک مأموریت شروع کن.</p>
          </div>
          <div className="date-card"><span className="date-icon"><Icon name="calendar" size={17}/></span><div><strong>{jalaliToday}</strong><span>روز برنامه {formatPersianNumber(selectedDay - 12)} از ۱۵ · آذر {formatPersianNumber(selectedDay)}</span></div><Icon name="chevronLeft" size={16}/></div>
        </section>

        <section className="mission-hero">
          <div className="hero-orb orb-one"/><div className="hero-orb orb-two"/><div className="hero-grid-pattern"/>
          <div className="hero-copy">
            <div className="hero-kicker"><span className="live-dot"/>MISSION IN PROGRESS <span className="hero-divider"/>آذر ۱۴۰۵</div>
            <p className="focus-caption">TODAY&apos;S FOCUS <span>· تمرکز امروز</span></p>
            <h3>{focusTask ? `${focusTask.subject}، ${focusTask.title}` : "امروزت را با یک دستاورد ببند."}</h3>
            <p className="hero-description">{focusTask ? `${focusTask.chapter ? `${focusTask.chapter} · ` : ""}${ACTIVITY_LABELS[focusTask.activity]}؛ فقط همین قدم بعدی را بردار.` : "تمام مأموریت‌های این روز را انجام داده‌ای. ثبت گزارش پایان روز را فراموش نکن."}</p>
            <div className="hero-actions">
              <button className="button button-primary hero-primary" onClick={startTodayFocus}><Icon name="play" size={16}/>{timerMode === "running" ? "ادامهٔ تمرکز" : "شروع Focus Mode"}<Icon name="chevronLeft" size={15}/></button>
              <button className="button button-ghost" onClick={() => setActiveView("schedule")}>دیدن مأموریت‌ها<Icon name="arrow" size={15}/></button>
            </div>
            <div className="hero-footnote"><span><Icon name="clock" size={14}/>{settings.blockTimes[focusTask?.block ?? "main"]}</span><span className="hero-footnote-separator"/><span><Icon name="flash" size={14}/>{focusTask ? `+${formatPersianNumber(focusTask.points)} XP در انتظار` : `${formatPersianNumber(completedToday)} مأموریت تمام‌شده`}</span></div>
          </div>
          <div className="hero-visual">
            <div className="orbit orbit-large"/><div className="orbit orbit-small"/>
            <div className="hero-ring-wrap"><CompletionRing value={focusProgress} size={160} stroke={9}/><span className="hero-ring-caption">پیشرفت امروز</span></div>
            <div className="hero-progress-note"><Icon name="checkCircle" size={14}/><span>{formatPersianNumber(completedToday)} از {formatPersianNumber(dayTasks.length)} مأموریت</span></div>
            <div className="exam-countdown"><span className="countdown-icon"><Icon name="target" size={16}/></span><span><small>تا هدف کنکور ۱۴۰۶</small><strong>{daysToExam === null ? "—" : `${formatPersianNumber(daysToExam)} روز`}</strong></span><span className="countdown-arrow"><Icon name="arrow" size={15}/></span></div>
          </div>
        </section>

        <section className="stats-grid" aria-label="شاخص‌های اصلی">
          <MetricCard icon="checkCircle" label="پیشرفت کل برنامه" value={`${formatPersianNumber(overallProgress)}٪`} hint={`${formatPersianNumber(completedTasks.length)} از ${formatPersianNumber(workspace.tasks.length)} مأموریت`} tone="purple" detail={<ProgressBar value={overallProgress}/>}/>
          <MetricCard icon="list" label="مأموریت‌های باقی‌مانده" value={formatPersianNumber(remainingTasks.length)} hint={`${formatPersianNumber(completedTasks.length)} مأموریت انجام‌شده`} tone="blue" detail={<div className="mini-stat-footer"><span className="positive-dot"/>به قدم بعدی نزدیک‌تری</div>}/>
          <MetricCard icon="fire" label="روزهای موفق" value={formatPersianNumber(completedDays)} hint={`استمرار فعلی ${formatPersianNumber(streak)} روز`} tone="orange" detail={<div className="streak-mini">{SCHEDULE_DAYS.slice(0, 7).map((day) => <span key={day} className={getDayProgress(workspace.tasks, day) === 100 ? "streak-on" : ""} title={formatJalaliDate(day)}>{getDayProgress(workspace.tasks, day) === 100 ? <Icon name="check" size={11}/> : formatPersianNumber(day - 12)}</span>)}</div>}/>
          <MetricCard icon="flash" label="امتیاز تجربهٔ XP" value={formatPersianNumber(workspace.xp)} hint={`سطح ${formatPersianNumber(level)} · ${formatPersianNumber(XP_PER_LEVEL - xpInLevel)} XP تا سطح بعد`} tone="green" detail={<ProgressBar value={xpInLevel / XP_PER_LEVEL * 100} color="var(--green)"/>}/>
        </section>

        <div className="dashboard-grid dashboard-grid-top">
          <section className="panel performance-panel">
            <PanelTitle eyebrow="روند واقعی اجرا" title="ریتم روزهای تو" action={<span className="panel-chip"><span className="legend-dot purple-dot"/>درصد تکمیل هر روز</span>}/>
            <TrendChart values={dailyStats.map((item) => item.percent)}/>
            <div className="chart-axis"><span>روز ۱ · ۱۳ آذر</span><span>روز ۱۵ · ۲۷ آذر</span></div>
            <div className="chart-footer"><div><span>میانگین تکمیل روزهای دارای فعالیت</span><strong>{formatPersianNumber(dailyStats.filter((item) => item.complete > 0).length ? Math.round(dailyStats.filter((item) => item.complete > 0).reduce((sum, item) => sum + item.percent, 0) / dailyStats.filter((item) => item.complete > 0).length) : 0)}٪</strong></div><div><span>بهترین روز ثبت‌شده</span><strong>{bestDay ? `آذر ${formatPersianNumber(bestDay.day)} · ${formatPersianNumber(bestDay.percent)}٪` : "هنوز ثبت نشده"}</strong></div></div>
          </section>
          <section className="panel subject-panel">
            <PanelTitle eyebrow="پیشرفت بر پایهٔ داده‌ها" title="وضعیت هر درس" action={<button className="text-link" onClick={() => setActiveView("analytics")}>تحلیل کامل<Icon name="chevronLeft" size={14}/></button>}/>
            <div className="subject-progress-list">
              {subjectStats.slice(0, 6).map((item, index) => <SubjectProgress key={item.subject} subject={item.subject} completed={item.completed} total={item.total} color={CHART_COLORS[index % CHART_COLORS.length]}/>)}
            </div>
            {subjectStats.length === 0 && <EmptyState title="درس‌ها اینجا نمایش داده می‌شوند" text="با ثبت اولین مأموریت، روند هر درس را ببین."/>}
            <button className="subject-panel-link" onClick={() => setActiveView("analytics")}>مشاهدهٔ همهٔ درس‌ها<Icon name="arrow" size={15}/></button>
          </section>
        </div>

        <div className="dashboard-grid dashboard-grid-bottom">
          <section className="panel today-panel">
            <PanelTitle eyebrow={`برنامهٔ روز ${formatPersianNumber(selectedDay - 12)}`} title="مأموریت‌های امروز" action={<button className="text-link" onClick={() => setActiveView("schedule")}>همهٔ مأموریت‌ها<Icon name="chevronLeft" size={14}/></button>}/>
            <div className="today-progress-row"><div><strong>{formatPersianNumber(pendingToday)}</strong><span>ماموریت باقی مانده</span></div><div className="today-progress-visual"><ProgressBar value={focusProgress}/><small>{formatPersianNumber(focusProgress)}٪ تکمیل</small></div></div>
            <div className="today-task-list">
              {dayTasks.slice(0, 4).map((task) => renderTaskCard(task, true))}
              {dayTasks.length > 4 && <button className="more-tasks-button" onClick={() => setActiveView("schedule")}>و {formatPersianNumber(dayTasks.length - 4)} مأموریت دیگر<Icon name="chevronLeft" size={14}/></button>}
              {dayTasks.length === 0 && <EmptyState title="برای این روز مأموریتی نیست" text="از برنامهٔ روزانه یک کار تازه اضافه کن." action={<button className="button button-secondary" onClick={() => openTaskEditor(undefined, selectedDay)}>افزودن مأموریت</button>}/>}
            </div>
          </section>
          <section className="panel activity-panel">
            <PanelTitle eyebrow="ثبت‌شده روی دستگاه" title="آخرین فعالیت‌ها" action={<span className="live-sync"><i/>ذخیرهٔ خودکار</span>}/>
            {latestActivities.length ? <div className="activity-list">{latestActivities.map((activity) => <ActivityRow key={activity.id} activity={activity}/>)}</div> : <EmptyState title="هنوز فعالیتی ثبت نشده" text="تکمیل اولین مأموریت، شروع مسیر ثبت عملکرد توست."/>}
            <div className="report-callout"><span className="report-callout-icon"><Icon name="note" size={17}/></span><div><strong>{todayReport ? "گزارش امروز ثبت شده" : "یک مکث کوتاه در پایان روز"}</strong><span>{todayReport ? `تمرکز امروز: ${formatPersianNumber(todayReport.focus)} از ۵` : "دستاوردها و موانع روزت را ثبت کن."}</span></div><button className="icon-button" onClick={openReport} aria-label="ثبت گزارش"><Icon name="chevronLeft" size={17}/></button></div>
          </section>
        </div>

        <section className="panel badges-panel">
          <PanelTitle eyebrow="دستاوردهای تو" title="نشان‌های مأموریت" action={<span className="badge-count">{formatPersianNumber(badges.filter((badge) => badge.earned).length)} از {formatPersianNumber(badges.length)} بازشده</span>}/>
          <div className="badges-grid">{badges.map((badge) => <div className={`achievement-card ${badge.earned ? "badge-earned" : "badge-locked"}`} key={badge.name}><span className="achievement-icon"><Icon name={badge.icon} size={18}/></span><div><strong>{badge.name}</strong><span>{badge.description}</span></div>{badge.earned ? <Icon name="checkCircle" size={17} className="earned-check"/> : <Icon name="shield" size={16} className="locked-icon"/>}</div>)}</div>
        </section>
      </div>
    );
  };

  const renderSchedule = () => {
    const currentDayTasks = workspace.tasks.filter((task) => task.day === selectedDay);
    const percent = getDayProgress(workspace.tasks, selectedDay);
    return (
      <div className="view-stack">
        <section className="page-intro-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>۱۵ روز · سه بلوک مطالعاتی</div><h2>برنامهٔ روزانه</h2><p>وظایف را انجام بده، زمان واقعی را ثبت کن و هر روز را آگاهانه جلو ببر.</p></div><button className="button button-primary" onClick={() => openTaskEditor(undefined, selectedDay)}><Icon name="plus" size={17}/>افزودن مأموریت</button></section>
        <section className="day-selector-panel panel">
          <div className="day-selector-heading"><div><span className="eyebrow">آذر ۱۴۰۵</span><h3>روز موردنظرت را انتخاب کن</h3></div><span className="day-count-pill"><Icon name="calendar" size={14}/>{formatPersianNumber(SCHEDULE_DAYS.length)} روز برنامه</span></div>
          <div className="day-strip">{SCHEDULE_DAYS.map((day) => {
            const dayStat = dailyStats.find((item) => item.day === day);
            return <button key={day} className={`day-strip-item ${selectedDay === day ? "day-strip-active" : ""} ${dayStat?.percent === 100 ? "day-strip-done" : ""}`} onClick={() => setSelectedDay(day)} aria-pressed={selectedDay === day}><span className="day-strip-weekday">{jalaliWeekday(day).slice(0, 3)}</span><strong>{formatPersianNumber(day)}</strong><span className="day-strip-dot"/></button>;
          })}</div>
        </section>
        <section className="selected-day-banner panel"><div className="selected-day-copy"><span className="date-tile"><strong>{formatPersianNumber(selectedDay)}</strong><small>آذر</small></span><div><span className="eyebrow">{jalaliWeekday(selectedDay)} · ۱۴۰۵</span><h3>روز {formatPersianNumber(selectedDay - 12)} <span>از ۱۵</span></h3><p>{currentDayTasks.filter((task) => task.completed).length} از {currentDayTasks.length} مأموریت تکمیل شده</p></div></div><div className="selected-day-progress"><CompletionRing value={percent} size={68} stroke={6}/><span>پیشرفت روز</span></div><button className="button button-secondary report-day-button" onClick={openReport}><Icon name="note" size={15}/>{todayReport ? "ویرایش گزارش" : "گزارش پایان روز"}</button></section>
        <div className="blocks-grid">{BLOCK_ORDER.map((block) => {
          const blockTasks = currentDayTasks.filter((task) => task.block === block);
          return <section className={`panel block-panel block-${block}`} key={block}><header className="block-header"><div className="block-header-icon"><Icon name={BLOCKS[block].icon === "sun" ? "sun" : BLOCKS[block].icon === "moon" ? "moon" : "spark"} size={18}/></div><div><h3>{BLOCKS[block].label}</h3><span><Icon name="clock" size={13}/>{settings.blockTimes[block]}</span></div><span className="block-task-count">{formatPersianNumber(blockTasks.filter((task) => task.completed).length)} / {formatPersianNumber(blockTasks.length)}</span></header><div className="block-tasks">{blockTasks.map((task) => renderTaskCard(task))}{blockTasks.length === 0 && <div className="block-empty">هنوز مأموریتی در این بلوک نیست.</div>}</div><button className="add-block-task" onClick={() => openTaskEditor(undefined, selectedDay, block)}><Icon name="plus" size={15}/>افزودن به {BLOCKS[block].short}</button></section>;
        })}</div>
        <section className="recovery-callout"><span className="recovery-icon"><Icon name="rotate" size={19}/></span><div><strong>روزهای ظرفیت جبران</strong><span>۱۹ و ۲۴ آذر برای انتقال کنترل‌شدهٔ کارهای باز در نظر گرفته شده‌اند.</span></div><button className="button button-secondary" onClick={() => { setBacklogFilter("due"); setActiveView("backlog"); }}>مدیریت عقب‌ماندگی‌ها<Icon name="chevronLeft" size={15}/></button></section>
      </div>
    );
  };

  const renderCalendar = () => {
    const firstColumn = Math.max(0, WEEKDAYS.indexOf(jalaliWeekday(1)));
    const calendarCells: (number | null)[] = [...Array.from({ length: firstColumn }, () => null), ...Array.from({ length: 30 }, (_, index) => index + 1)];
    while (calendarCells.length % 7 !== 0) calendarCells.push(null);
    const chosenTasks = workspace.tasks.filter((task) => task.day === selectedDay);
    const chosenProgress = getDayProgress(workspace.tasks, selectedDay);
    return (
      <div className="view-stack">
        <section className="page-intro-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>نمای ماهانه · تاریخ شمسی</div><h2>تقویم مطالعاتی</h2><p>یک نگاه به روزهای برنامه، وضعیت اجرا و حجم وظایف هر روز.</p></div><span className="calendar-legend"><i className="legend-success"/>کامل<i className="legend-partial"/>در حال اجرا<i className="legend-empty"/>شروع‌نشده</span></section>
        <div className="calendar-layout"><section className="panel calendar-panel"><header className="calendar-month-header"><div className="calendar-month-icon"><Icon name="calendar" size={19}/></div><div><h3>آذر ۱۴۰۵</h3><span>برنامهٔ مطالعاتی · ۱۳ تا ۲۷ آذر</span></div><span className="month-days-pill">۳۰ روز</span></header><div className="calendar-grid">{WEEKDAYS.map((day) => <div className="calendar-weekday" key={day}>{day}</div>)}{calendarCells.map((day, index) => {
            if (day === null) return <div key={`blank-${index}`} className="calendar-day calendar-blank"/>;
            const isInMission = day >= 13 && day <= 27;
            const tasks = isInMission ? workspace.tasks.filter((task) => task.day === day) : [];
            const done = tasks.filter((task) => task.completed).length;
            const progress = tasks.length ? Math.round(done / tasks.length * 100) : 0;
            const isSelected = selectedDay === day;
            const isToday = currentCalendarDay === day;
            const status = progress === 100 && tasks.length ? "calendar-success" : progress > 0 ? "calendar-partial" : "";
            return isInMission ? <button key={day} className={`calendar-day calendar-active ${status} ${isSelected ? "calendar-selected" : ""} ${isToday ? "calendar-today" : ""}`} onClick={() => setSelectedDay(day)} aria-pressed={isSelected} title={`${formatPersianNumber(tasks.length)} مأموریت · ${formatPersianNumber(progress)}٪ تکمیل`}><span className="calendar-day-number">{formatPersianNumber(day)}</span>{isToday && <span className="today-indicator">امروز</span>}<span className="calendar-day-task-count">{formatPersianNumber(tasks.length)} کار</span>{tasks.length > 0 && <span className="calendar-day-progress"><i style={{ width: `${progress}%` }}/></span>}<span className="calendar-day-percent">{formatPersianNumber(progress)}٪</span></button> : <div key={day} className="calendar-day calendar-muted-day"><span>{formatPersianNumber(day)}</span></div>;
          })}</div><div className="calendar-footer"><span><Icon name="info" size={15}/>انتخاب هر روز، جزئیات و دسترسی سریع به برنامه را نمایش می‌دهد.</span><button className="text-link" onClick={() => { setSelectedDay(currentCalendarDay ?? selectedDay); setActiveView("schedule"); }}>رفتن به برنامهٔ روز<Icon name="chevronLeft" size={14}/></button></div></section>
          <aside className="calendar-detail panel"><div className="calendar-detail-top"><span className="detail-day-icon"><Icon name="sun" size={20}/></span><span className="eyebrow">{jalaliWeekday(selectedDay)} · ۱۴۰۵</span><h3>آذر {formatPersianNumber(selectedDay)}</h3><span className="calendar-status-pill">{chosenProgress === 100 ? "روز کامل" : chosenProgress > 0 ? "در حال پیشرفت" : "در انتظار شروع"}</span></div><div className="calendar-detail-progress"><CompletionRing value={chosenProgress} size={86} stroke={7}/><div><strong>{formatPersianNumber(chosenTasks.filter((task) => task.completed).length)} از {formatPersianNumber(chosenTasks.length)}</strong><span>مأموریت تکمیل‌شده</span></div></div><div className="calendar-detail-blocks">{BLOCK_ORDER.map((block) => { const tasks = chosenTasks.filter((task) => task.block === block); return <div className="calendar-block-row" key={block}><span className={`block-dot block-dot-${block}`}/><span>{BLOCKS[block].short}</span><strong>{formatPersianNumber(tasks.filter((task) => task.completed).length)}/{formatPersianNumber(tasks.length)}</strong></div>; })}</div><button className="button button-primary calendar-open-button" onClick={() => setActiveView("schedule")}>مشاهدهٔ برنامهٔ این روز<Icon name="arrow" size={15}/></button><button className="text-link calendar-report-link" onClick={openReport}><Icon name="note" size={14}/>{workspace.reports.some((report) => report.day === selectedDay) ? "مشاهدهٔ گزارش پایان روز" : "ثبت گزارش این روز"}</button></aside></div>
      </div>
    );
  };

  const renderBacklog = () => {
    const openTasks = workspace.tasks.filter((task) => !task.completed).sort((a, b) => a.day - b.day || BLOCK_ORDER.indexOf(a.block) - BLOCK_ORDER.indexOf(b.block));
    const dueTasks = openTasks.filter((task) => task.day <= selectedDay);
    const visibleTasks = backlogFilter === "due" ? dueTasks : openTasks;
    return (
      <div className="view-stack">
        <section className="page-intro-row"><div><div className="eyebrow"><span className="eyebrow-dot warning-dot"/>مدیریت آگاهانهٔ کارهای باز</div><h2>عقب‌ماندگی‌ها</h2><p>هیچ کاری خودکار حذف یا جابه‌جا نمی‌شود؛ انتقال فقط با انتخاب و تأیید تو انجام می‌شود.</p></div><div className="backlog-summary"><Icon name="rotate" size={19}/><strong>{formatPersianNumber(dueTasks.length)}</strong><span>موعد گذشته یا روز جاری</span></div></section>
        <section className="recovery-banner"><div className="recovery-banner-icon"><Icon name="flash" size={19}/></div><div><strong>ظرفیت جبران کنترل‌شده</strong><p>روزهای ۱۹ و ۲۴ آذر روزهای پیشنهادی‌اند. حداکثر ۱۰ مأموریت در هر روز تا از انباشت بیش‌ازحد جلوگیری شود.</p></div><div className="recovery-days">{RECOVERY_DAYS.map((day) => <button key={day} onClick={() => { setSelectedDay(day); setActiveView("schedule"); }}><span>آذر</span><strong>{formatPersianNumber(day)}</strong><Icon name="arrow" size={13}/></button>)}</div></section>
        <section className="panel backlog-panel"><div className="backlog-toolbar"><div><span className="eyebrow">{backlogFilter === "due" ? "نیازمند رسیدگی" : "نمایش کامل"}</span><h3>{backlogFilter === "due" ? "وظایف روزهای سپری‌شده و جاری" : "همهٔ وظایف باز برنامه"}</h3></div><div className="filter-tabs"><button className={backlogFilter === "due" ? "filter-active" : ""} onClick={() => setBacklogFilter("due")}>سررسیدشده</button><button className={backlogFilter === "all" ? "filter-active" : ""} onClick={() => setBacklogFilter("all")}>همهٔ کارهای باز</button></div></div>
          {visibleTasks.length ? <div className="backlog-list">{visibleTasks.map((task) => {
            const recommended = RECOVERY_DAYS.find((day) => day > task.day) ?? SCHEDULE_DAYS.find((day) => day > task.day) ?? 27;
            const target = transferTargets[task.id] ?? recommended;
            const options = SCHEDULE_DAYS.filter((day) => day > task.day);
            return <article className="backlog-task-row" key={task.id}><div className="backlog-task-main"><span className={`backlog-priority-dot priority-${task.priority}`}/><div><strong>{task.subject} · {task.title}</strong><span>آذر {formatPersianNumber(task.day)} · {BLOCKS[task.block].short}{task.transferredFromDay ? ` · منتقل‌شده از آذر ${formatPersianNumber(task.transferredFromDay)}` : ""}</span></div></div><div className="backlog-transfer-controls"><select aria-label={`روز مقصد برای ${task.title}`} value={options.includes(target) ? target : options[0] ?? task.day} onChange={(event) => setTransferTargets((previous) => ({ ...previous, [task.id]: Number(event.target.value) }))}>{options.map((day) => <option key={day} value={day}>آذر {formatPersianNumber(day)}{RECOVERY_DAYS.includes(day) ? " · جبرانی" : ""}</option>)}</select><button className="button button-secondary" disabled={!options.length} onClick={() => transferTask(task.id, target)}><Icon name="send" size={14}/>انتقال با تأیید</button><button className="icon-button" onClick={() => { setSelectedDay(task.day); setActiveView("schedule"); }} aria-label="مشاهدهٔ روز مأموریت"><Icon name="chevronLeft" size={16}/></button></div></article>;
          })}</div> : <EmptyState title={backlogFilter === "due" ? "عقب‌ماندگی سررسیدشده‌ای نداری" : "همهٔ مأموریت‌ها انجام شده‌اند"} text={backlogFilter === "due" && openTasks.length ? `${formatPersianNumber(openTasks.length)} مأموریت برای روزهای بعد در انتظار اجراست.` : "وقتی مأموریتی باز بماند، از اینجا می‌توانی برایش برنامه‌ریزی کنی."} action={backlogFilter === "due" && openTasks.length > 0 ? <button className="button button-secondary" onClick={() => setBacklogFilter("all")}>نمایش کارهای باز</button> : undefined}/>}
          <div className="backlog-footnote"><Icon name="shield" size={15}/><span>انتقال، تاریخ مأموریت را به‌روزرسانی می‌کند و مبدأ را برای همیشه روی کارت ثبت می‌کند. امتیاز فقط هنگام تکمیل واقعی محاسبه می‌شود.</span></div>
        </section>
      </div>
    );
  };

  const renderAnalytics = () => {
    const recordedQuestions = workspace.tasks.filter((task) => task.activity === "test").reduce((total, task) => total + task.questionsCorrect + task.questionsWrong + task.questionsBlank, 0);
    const correct = workspace.tasks.reduce((total, task) => total + task.questionsCorrect, 0);
    const wrong = workspace.tasks.reduce((total, task) => total + task.questionsWrong, 0);
    const blank = workspace.tasks.reduce((total, task) => total + task.questionsBlank, 0);
    const attemptedLessons = workspace.tasks.filter((task) => task.activity === "test" && task.completed).length;
    const reportDays = workspace.reports.length;
    const activityDays = dailyStats.filter((item) => item.complete > 0);
    const bestDay = [...activityDays].sort((a, b) => b.percent - a.percent || b.complete - a.complete)[0];
    const weakDay = [...activityDays].sort((a, b) => a.percent - b.percent || a.complete - b.complete)[0];
    const hours = totalStudyMinutes / 60;
    const subjectData = groupBySubject(workspace.tasks);
    const scheduledQuestionTotal = workspace.tasks.reduce((total, task) => total + (task.questionsTotal ?? 0), 0);
    return (
      <div className="view-stack">
        <section className="page-intro-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>فقط داده‌هایی که خودت ثبت کرده‌ای</div><h2>تحلیل عملکرد</h2><p>نمودارها از تیک مأموریت‌ها، تایمر، نتایج تست و گزارش‌های ثبت‌شده ساخته می‌شوند.</p></div><button className="button button-secondary" onClick={downloadCsv}><Icon name="download" size={16}/>خروجی CSV</button></section>
        <div className="analytics-kpis"><MetricCard icon="checkCircle" label="تکمیل کل برنامه" value={`${formatPersianNumber(overallProgress)}٪`} hint={`${formatPersianNumber(completedTasks.length)} / ${formatPersianNumber(workspace.tasks.length)} مأموریت`} tone="purple"/><MetricCard icon="clock" label="زمان مطالعهٔ ثبت‌شده" value={`${formatPersianNumber(Number(hours.toFixed(1)))} ساعت`} hint={`${formatPersianNumber(totalStudyMinutes)} دقیقه`} tone="blue"/><MetricCard icon="target" label="پاسخ تست ثبت‌شده" value={formatPersianNumber(recordedQuestions)} hint={`${formatPersianNumber(attemptedLessons)} جلسهٔ تست تکمیل‌شده`} tone="green"/><MetricCard icon="rotate" label="کارهای سررسیدشدهٔ باز" value={formatPersianNumber(overdueCount)} hint="بر اساس روز انتخاب‌شده" tone="orange"/></div>
        <section className="panel analytics-trend"><PanelTitle eyebrow="مقایسهٔ واقعی روزها" title="روند تکمیل روزانه" action={<span className="panel-chip"><span className="legend-dot purple-dot"/>هر نقطه = یک روز برنامه</span>}/><TrendChart values={dailyStats.map((item) => item.percent)}/><DailyBars data={dailyStats.map((item) => ({ label: item.label, percent: item.percent, complete: item.complete, total: item.total }))}/><div className="chart-axis"><span>۱۳ آذر</span><span>۲۰ آذر</span><span>۲۷ آذر</span></div></section>
        <div className="dashboard-grid analytics-grid"><section className="panel analytics-subjects"><PanelTitle eyebrow="نسبت وظایف تکمیل‌شده به کل" title="عملکرد هر درس"/>{subjectData.map((item, index) => <SubjectProgress key={item.subject} subject={item.subject} completed={item.completed} total={item.total} color={CHART_COLORS[index % CHART_COLORS.length]}/>)}<div className="subject-analytics-foot">مبنای محاسبه: وظایف همین برنامه، پس از انتقال نیز در تاریخ مقصد شمرده می‌شوند.</div></section><section className="panel test-analytics"><PanelTitle eyebrow="نتیجهٔ دستی آزمون‌ها" title="کارنامهٔ تست‌ها"/><div className="test-total-card"><span><Icon name="target" size={18}/></span><div><small>تعداد کل پاسخ‌های ثبت‌شده</small><strong>{formatPersianNumber(recordedQuestions)} <small>از {formatPersianNumber(scheduledQuestionTotal)} سؤال برنامه‌ریزی‌شده</small></strong></div></div><div className="test-result-rows"><div><span className="result-dot result-correct"/>صحیح<strong>{formatPersianNumber(correct)}</strong></div><div><span className="result-dot result-wrong"/>غلط<strong>{formatPersianNumber(wrong)}</strong></div><div><span className="result-dot result-blank"/>نزده<strong>{formatPersianNumber(blank)}</strong></div></div>{recordedQuestions > 0 && <div className="accuracy-line"><span>دقت پاسخ‌گویی</span><strong>{formatPersianNumber(Math.round(correct / recordedQuestions * 100))}٪</strong><ProgressBar value={correct / recordedQuestions * 100} color="var(--green)"/></div>}<p className="field-hint">نتایج تست را از جزئیات هر کارتِ تست وارد کن؛ مقدار واردنشده به‌صورت ساختگی پر نمی‌شود.</p></section></div>
        <div className="dashboard-grid analytics-grid"><section className="panel day-records"><PanelTitle eyebrow="بهترین و ضعیف‌ترین روز" title="مقایسهٔ روزها"/><div className="best-worst-grid"><div className="best-day-card"><span className="best-worst-icon"><Icon name="trophy" size={17}/></span><span>بهترین روز ثبت‌شده</span><strong>{bestDay ? `آذر ${formatPersianNumber(bestDay.day)}` : "—"}</strong><small>{bestDay ? `${formatPersianNumber(bestDay.percent)}٪ · ${formatPersianNumber(bestDay.complete)} مأموریت` : "با اولین تکمیل ثبت می‌شود"}</small></div><div className="weak-day-card"><span className="best-worst-icon"><Icon name="chart" size={17}/></span><span>کم‌فعالیت‌ترین روزِ دارای داده</span><strong>{weakDay ? `آذر ${formatPersianNumber(weakDay.day)}` : "—"}</strong><small>{weakDay ? `${formatPersianNumber(weakDay.percent)}٪ · ${formatPersianNumber(weakDay.complete)} مأموریت` : "با اولین تکمیل ثبت می‌شود"}</small></div></div><div className="day-record-footer"><span><Icon name="fire" size={15}/>بهترین استمرار: {formatPersianNumber(bestStreak)} روز متوالی</span><span><Icon name="calendar" size={15}/>گزارش‌های پایان روز: {formatPersianNumber(reportDays)}</span></div></section><section className="panel report-history"><PanelTitle eyebrow="یادداشت‌های روزانه" title="گزارش‌های ثبت‌شده" action={<button className="text-link" onClick={openReport}>ثبت گزارش<Icon name="plus" size={14}/></button>}/>{workspace.reports.length ? <div className="report-history-list">{[...workspace.reports].sort((a, b) => b.day - a.day).slice(0, 5).map((report) => <button className="report-history-row" key={report.day} onClick={() => { setSelectedDay(report.day); setReportModalOpen(true); }}><span className="report-history-date">{formatPersianNumber(report.day)}</span><span className="report-history-copy"><strong>{report.achievement || "گزارش روزانه"}</strong><small>{report.obstacle || "مانعی ثبت نشده"}</small></span><span className="report-history-score">{formatPersianNumber(report.percentage)}٪</span><Icon name="chevronLeft" size={15}/></button>)}</div> : <EmptyState title="هنوز گزارشی ثبت نشده" text="گزارش‌های روزانهٔ خودت را اینجا مرور کن."/>}</section></div>
        <section className="insight-note"><Icon name="info" size={17}/><span>دادهٔ نمودارها محلی و خصوصی است. اگر زمان یا نتیجهٔ تست را ثبت نکنی، در آمار آن بخش صفر نمایش داده می‌شود؛ هیچ نمونهٔ ساختگی استفاده نشده است.</span></section>
      </div>
    );
  };

  const renderMistakes = () => (
    <div className="view-stack">
      <section className="page-intro-row"><div><div className="eyebrow"><span className="eyebrow-dot warning-dot"/>یادگیری از هر اشتباه</div><h2>دفترچهٔ اشتباهات</h2><p>چرایی اشتباه را بنویس تا مرور بعدی به یک راه‌حل عملی تبدیل شود.</p></div><button className="button button-primary" onClick={() => { setMistakeEditing(null); setMistakeModalOpen(true); }}><Icon name="plus" size={16}/>ثبت اشتباه تازه</button></section>
      <section className="panel mistake-toolbar"><label className="search-field"><Icon name="search" size={17}/><input type="search" placeholder="جست‌وجو در درس، موضوع یا علت…" value={mistakeSearch} onChange={(event) => setMistakeSearch(event.target.value)}/>{mistakeSearch && <button onClick={() => setMistakeSearch("")} aria-label="پاک‌کردن جست‌وجو"><Icon name="close" size={14}/></button>}</label><label className="select-filter"><Icon name="filter" size={15}/><select value={mistakeSubjectFilter} onChange={(event) => setMistakeSubjectFilter(event.target.value)}><option value="all">همهٔ درس‌ها</option>{mistakesSubjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}</select></label><label className="select-filter"><select value={mistakeReviewFilter} onChange={(event) => setMistakeReviewFilter(event.target.value)}><option value="all">همهٔ وضعیت‌ها</option><option value="pending">نیازمند مرور</option><option value="reviewed">مرورشده</option></select></label><span className="mistake-result-count">{formatPersianNumber(filteredMistakes.length)} مورد</span></section>
      {filteredMistakes.length ? <div className="mistake-grid">{filteredMistakes.map((mistake) => <article className={`mistake-card ${mistake.reviewed ? "mistake-reviewed" : ""}`} key={mistake.id}><div className="mistake-card-head"><span className="mistake-subject-chip">{mistake.subject}</span><span className={`mistake-status ${mistake.reviewed ? "status-reviewed" : "status-pending"}`}>{mistake.reviewed ? "مرور شد" : "نیازمند مرور"}</span></div><h3>{mistake.topic}</h3><p className="mistake-chapter">{mistake.chapter || "بدون فصل مشخص"} <span>·</span> {mistake.date}</p><div className="mistake-section"><span>شرح اشتباه</span><p>{mistake.description}</p></div><div className="mistake-section"><span>علت</span><p>{mistake.cause}</p></div><div className="mistake-solution"><Icon name="checkCircle" size={15}/><div><span>راه‌حل صحیح</span><p>{mistake.solution}</p></div></div><footer className="mistake-actions"><button className={`subtle-button ${mistake.reviewed ? "" : "success-text"}`} onClick={() => toggleMistakeReviewed(mistake.id)}><Icon name={mistake.reviewed ? "rotate" : "check"} size={14}/>{mistake.reviewed ? "برگرداندن به نیازمند مرور" : "علامت‌گذاری به‌عنوان مرور"}</button><button className="icon-button" onClick={() => { setMistakeEditing(mistake); setMistakeModalOpen(true); }} aria-label="ویرایش اشتباه"><Icon name="edit" size={15}/></button><button className="icon-button danger-text" onClick={() => deleteMistake(mistake)} aria-label="حذف اشتباه"><Icon name="trash" size={15}/></button></footer></article>)}</div> : <section className="panel empty-panel"><EmptyState title={mistakeSearch || mistakeSubjectFilter !== "all" || mistakeReviewFilter !== "all" ? "نتیجه‌ای پیدا نشد" : "صفحهٔ سفید برای شروع"} text={mistakeSearch || mistakeSubjectFilter !== "all" || mistakeReviewFilter !== "all" ? "عبارت جست‌وجو یا فیلترها را تغییر بده." : "اولین اشتباهت را ثبت کن؛ مرور آن‌ها به تثبیت یادگیری کمک می‌کند."} action={!mistakeSearch && mistakeSubjectFilter === "all" && mistakeReviewFilter === "all" ? <button className="button button-primary" onClick={() => { setMistakeEditing(null); setMistakeModalOpen(true); }}>ثبت اولین اشتباه</button> : undefined}/></section>}
      <section className="mistake-tip"><span><Icon name="spark" size={16}/></span><p><strong>قالب پیشنهادی:</strong> قبل از دیدن پاسخ، فکر خودت را بنویس؛ بعد علت واقعی خطا و یک اقدام مشخص برای دفعهٔ بعد را ثبت کن.</p></section>
    </div>
  );

  const renderFocus = () => {
    const durationSeconds = timerSessionMinutes * 60;
    const elapsedPercent = durationSeconds ? Math.min(100, Math.max(0, (durationSeconds - timerRemaining) / durationSeconds * 100)) : 0;
    const currentTask = workspace.tasks.find((task) => task.id === selectedTimerTask) ?? focusTask;
    const timerTasks = workspace.tasks.filter((task) => !task.completed).sort((a, b) => a.day - b.day);
    const formatClock = now ? new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" }).format(now) : "--:--";
    return (
      <div className="view-stack focus-view">
        <section className="page-intro-row"><div><div className="eyebrow"><span className="eyebrow-dot blue-dot"/>جلسهٔ مطالعهٔ واقعی</div><h2>Focus Mode</h2><p>زمان را برای خودت نگه دار؛ پس از اتمام جلسه، دقیقه‌ها در آمار ثبت می‌شوند.</p></div><button className="button button-secondary" onClick={() => setIsFocusMode(true)}><Icon name="target" size={16}/>حالت تمام‌صفحه</button></section>
        <div className="focus-layout"><section className="panel timer-panel"><div className="timer-panel-glow"/><div className="timer-topline"><span className="timer-live"><i className={timerMode === "running" ? "timer-running" : ""}/>{timerMode === "running" ? "در حال تمرکز" : timerMode === "paused" ? "جلسه متوقف شده" : "آمادهٔ شروع"}</span><span className="timer-session-number"><Icon name="clock" size={14}/>{formatClock}</span></div><div className="timer-face-wrap"><div className="timer-progress-ring" style={{ background: `conic-gradient(from -90deg, #a78bfa ${elapsedPercent}%, rgba(255,255,255,.07) ${elapsedPercent}% 100%)` }}><div className="timer-face-inner"><span className="timer-clock-text" aria-live="polite">{formatDuration(timerRemaining)}</span><span className="timer-clock-caption">{timerMode === "running" ? "زمان باقی‌مانده" : timerMode === "paused" ? "ادامه هر زمان که آماده‌ای" : "زمان برای قدم بعدی"}</span></div></div></div><div className="timer-task-select"><Icon name="book" size={16}/><select aria-label="انتخاب فعالیت برای تایمر" value={selectedTimerTask} onChange={(event) => setSelectedTimerTask(event.target.value)}><option value="">مطالعهٔ آزاد / انتخاب فعالیت</option>{timerTasks.map((task) => <option key={task.id} value={task.id}>{task.subject} · {task.title} · آذر {formatPersianNumber(task.day)}</option>)}</select></div><div className="timer-controls">{timerMode === "running" ? <button className="button button-primary timer-main-button" onClick={pauseTimer}><Icon name="pause" size={17}/>مکث</button> : timerMode === "paused" ? <button className="button button-primary timer-main-button" onClick={resumeTimer}><Icon name="play" size={17}/>ادامهٔ جلسه</button> : <button className="button button-primary timer-main-button" onClick={() => startTimer()}><Icon name="play" size={17}/>شروع جلسه</button>}{timerMode !== "idle" && <button className="button button-secondary" onClick={stopTimer}><Icon name="check" size={15}/>ثبت و پایان</button>}{timerMode === "idle" && <button className="button button-secondary" onClick={() => { setTimerRemaining(durationMinutes * 60); notify("تایمر برای جلسهٔ بعد آماده شد.", "info"); }}><Icon name="rotate" size={15}/>بازنشانی</button>}</div><div className="timer-presets"><span>مدت جلسه</span><button className={durationMinutes === 25 ? "preset-active" : ""} disabled={timerMode !== "idle"} onClick={() => { setDurationMinutes(25); setTimerRemaining(25 * 60); }}>Pomodoro · ۲۵</button><button className={durationMinutes === 50 ? "preset-active" : ""} disabled={timerMode !== "idle"} onClick={() => { setDurationMinutes(50); setTimerRemaining(50 * 60); }}>عمیق · ۵۰</button><label className="custom-duration">دلخواه<input type="number" min="5" max="120" disabled={timerMode !== "idle"} value={durationMinutes === 25 || durationMinutes === 50 ? "" : durationMinutes} placeholder="دقیقه" onChange={(event) => { const value = Math.max(5, Math.min(120, Number(event.target.value) || 5)); setDurationMinutes(value); setTimerRemaining(value * 60); }}/></label></div></section>
          <aside className="focus-side-stack"><section className="panel current-focus-panel"><div className="panel-icon-tile"><Icon name="target" size={18}/></div><span className="eyebrow">فعالیت فعلی</span><h3>{currentTask ? `${currentTask.subject} · ${currentTask.title}` : "یک فعالیت انتخاب کن"}</h3><p>{currentTask ? `${currentTask.chapter || "بدون فصل"} · ${BLOCKS[currentTask.block].label}` : "تایمر را می‌توانی برای مطالعهٔ آزاد هم اجرا کنی."}</p>{currentTask && <div className="focus-task-progress"><ProgressBar value={getDayProgress(workspace.tasks, currentTask.day)}/><span>پیشرفت روز: {formatPersianNumber(getDayProgress(workspace.tasks, currentTask.day))}٪</span></div>}<button className="text-link" onClick={() => setActiveView("schedule")}>بازکردن برنامهٔ روز<Icon name="chevronLeft" size={14}/></button></section><section className="panel focus-session-info"><PanelTitle eyebrow="ثبت خودکار پس از پایان" title="این جلسه چه می‌کند؟"/><div className="focus-info-list"><div><Icon name="clock" size={15}/><span>ثبت دقیقه‌های واقعی مطالعه</span><Icon name="check" size={14}/></div><div><Icon name="activity" size={15}/><span>افزودن به آمار روزانه</span><Icon name="check" size={14}/></div><div><Icon name="flash" size={15}/><span>اتصال زمان به مأموریت انتخاب‌شده</span><Icon name="check" size={14}/></div></div><p>برای توقف زودتر، «ثبت و پایان» را بزن؛ حداقل یک دقیقه ثبت می‌شود.</p></section></aside></div>
      </div>
    );
  };

  const renderSettings = () => (
    <div className="view-stack">
      <section className="page-intro-row"><div><div className="eyebrow"><span className="eyebrow-dot"/>حریم خصوصی و شخصی‌سازی</div><h2>تنظیمات و پشتیبان</h2><p>اطلاعات تو روی همین دستگاه ذخیره می‌شود و برای کار روزمره به حساب کاربری نیاز نیست.</p></div><span className={`offline-chip ${online ? "online-chip" : "offline-chip-live"}`}><Icon name={online ? "wifi" : "cloud"} size={15}/>{online ? "اتصال در دسترس" : "آفلاین · داده‌ها محلی‌اند"}</span></section>
      <div className="settings-grid"><div className="settings-main-column"><section className="panel settings-panel"><PanelTitle eyebrow="ظاهر و تجربه" title="شخصی‌سازی"/><SettingRow icon="sun" title="تم روشن" description="حالت روشن را در کنار تم تیرهٔ پریمیوم فعال کن."><Toggle label="تم روشن" checked={settings.theme === "light"} onChange={(value) => updateSettings({ theme: value ? "light" : "dark" })}/></SettingRow><SettingRow icon="volume" title="صدای تکمیل مأموریت" description="پس از تکمیل مأموریت یک صدای کوتاه پخش شود."><Toggle label="صدای افکت‌ها" checked={settings.sound} onChange={(value) => updateSettings({ sound: value })}/></SettingRow><SettingRow icon="spark" title="حرکت‌های رابط" description="انیمیشن‌ها و جابه‌جایی‌های نرم رابط."><Toggle label="انیمیشن‌ها" checked={settings.animations} onChange={(value) => updateSettings({ animations: value })}/></SettingRow></section>
        <section className="panel settings-panel"><PanelTitle eyebrow="برنامهٔ شخصی تو" title="زمان‌بندی و هدف"/><label className="settings-date-field"><span className="setting-icon"><Icon name="target" size={17}/></span><span className="settings-field-copy"><strong>تاریخ هدف کنکور ۱۴۰۶</strong><small>تاریخ پیش‌فرض تخمینی است؛ آن را مطابق برنامهٔ رسمی تغییر بده.</small></span><input type="date" value={settings.examDate} onChange={(event) => updateSettings({ examDate: event.target.value })}/></label><div className="block-time-settings"><div className="setting-section-heading"><Icon name="clock" size={16}/><span>بازهٔ زمانی بلوک‌ها</span></div>{BLOCK_ORDER.map((block) => <label className="block-time-row" key={block}><span className="block-time-label"><Icon name={block === "main" ? "sun" : block === "night" ? "moon" : "spark"} size={15}/>{BLOCKS[block].label}</span><input aria-label={`زمان ${BLOCKS[block].label}`} value={settings.blockTimes[block]} onChange={(event) => updateSettings({ blockTimes: { [block]: event.target.value } })}/></label>)}</div></section>
        <section className="panel settings-panel"><PanelTitle eyebrow="فایل‌های قابل انتقال" title="پشتیبان‌گیری و بازیابی"/><p className="settings-paragraph">یک نسخهٔ کامل از مأموریت‌ها، یادداشت‌ها، گزارش‌ها، نتایج تست و زمان‌های تمرکز بساز یا نسخه‌ای را که قبلاً گرفته‌ای بازیابی کن.</p><div className="backup-actions"><button className="button button-primary" onClick={downloadBackup}><Icon name="download" size={16}/>دریافت نسخهٔ JSON</button><button className="button button-secondary" onClick={() => importInput.current?.click()}><Icon name="upload" size={16}/>بازیابی از فایل</button><input ref={importInput} className="visually-hidden" type="file" accept="application/json,.json" onChange={(event) => void importBackup(event)}/></div><div className="backup-note"><Icon name="shield" size={15}/><span>بازیابی فقط پس از تأیید انجام می‌شود و اطلاعات فعلی را جایگزین خواهد کرد.</span></div></section>
        <section className="panel settings-panel reset-panel"><PanelTitle eyebrow="توجه: غیرقابل‌بازگشت" title="بازنشانی برنامه"/><p className="settings-paragraph">تمام وضعیت وظایف، امتیازها، گزارش‌ها، جلسات و اشتباهات پاک می‌شوند. بهتر است ابتدا فایل JSON پشتیبان بگیری.</p>{resetArmed ? <div className="reset-confirm-box"><Icon name="info" size={17}/><span>مرحلهٔ اول کامل شد. با انتخاب «تأیید نهایی» و تأیید پیام بعدی اطلاعات پاک می‌شوند.</span><button className="button button-danger" onClick={resetProgram}>تأیید نهایی بازنشانی</button><button className="subtle-button" onClick={() => setResetArmed(false)}>لغو</button></div> : <button className="button button-danger-outline" onClick={() => setResetArmed(true)}><Icon name="trash" size={15}/>شروع بازنشانی دو مرحله‌ای</button>}</section></div>
        <aside className="settings-side-column"><section className="panel install-panel"><span className="install-icon"><Icon name="install" size={22}/></span><span className="eyebrow">همیشه همراهت</span><h3>نصب روی موبایل</h3><p className="settings-paragraph">نیازی به کپی کردن فایل‌ها نیست: همین آدرس را یک بار روی موبایل باز کن، بعد برنامه را به صفحهٔ اصلی اضافه کن.</p><div className="focus-info-list"><div><Icon name="send" size={15}/><span>لینک را کپی کن یا مستقیم برای موبایل بفرست و همانجا باز کن.</span><Icon name="check" size={14}/></div><div><Icon name="wifi" size={15}/><span>یک بار با اینترنت صبر کن تا صفحه کامل بالا بیاید؛ فایل‌های برنامه خودکار ذخیره می‌شوند.</span><Icon name="check" size={14}/></div><div><Icon name="install" size={15}/><span>Android / Chrome: منوی ⋮ ← نصب برنامه. iPhone / Safari: اشتراک ← افزودن به صفحهٔ اصلی.</span><Icon name="check" size={14}/></div><div><Icon name="cloud" size={15}/><span>پس از نصب، آیکون AMIN را باز کن؛ مأموریت‌ها همان دستگاه و بدون اینترنت هم در دسترسند.</span><Icon name="check" size={14}/></div></div><div className="backup-actions" style={{ flexWrap: "wrap", margin: "14px 0 10px" }}><button className="button button-primary" onClick={() => void installApp()}><Icon name="download" size={15}/>{installPrompt ? "نصب AMIN Mission" : "راهنمای نصب مرورگر"}</button><button className="button button-secondary" onClick={() => void copyInstallLink()}><Icon name="note" size={15}/>کپی لینک</button><button className="button button-secondary" onClick={() => void shareInstallLink()}><Icon name="send" size={15}/>ارسال به موبایل</button></div><span className="offline-note"><Icon name="shield" size={14}/>اطلاعات فقط روی همان موبایل ذخیره می‌شوند؛ بین دستگاه‌ها از JSON پشتیبان استفاده کن.</span></section><section className="panel privacy-panel"><div className="privacy-icon"><Icon name="shield" size={19}/></div><h3>داده‌ها، متعلق به تو</h3><p>مأموریت‌ها در IndexedDB دستگاه ذخیره می‌شوند؛ تنظیمات در LocalStorage می‌مانند. داده‌ای به سرور ارسال نمی‌شود.</p><div className="privacy-status"><span className="privacy-status-dot"/>ذخیرهٔ خودکار فعال</div></section><section className="panel storage-summary"><PanelTitle eyebrow="خلاصهٔ فضای کاری" title="روی این دستگاه"/><div><span>مأموریت‌ها</span><strong>{formatPersianNumber(workspace.tasks.length)}</strong></div><div><span>جلسه‌های تمرکز</span><strong>{formatPersianNumber(workspace.sessions.length)}</strong></div><div><span>یادداشت‌های اشتباه</span><strong>{formatPersianNumber(workspace.mistakes.length)}</strong></div><div><span>گزارش‌های روزانه</span><strong>{formatPersianNumber(workspace.reports.length)}</strong></div><button className="text-link" onClick={downloadCsv}>خروجی آمار CSV<Icon name="download" size={14}/></button></section></aside></div>
    </div>
  );

  return (
    <div className={`app-shell ${settings.theme === "light" ? "theme-light" : ""} ${settings.animations ? "" : "motion-off"}`} dir="rtl">
      <aside className="sidebar"><div className="brand-block"><div className="brand-mark"><span>A</span><i/></div><div className="brand-copy"><strong>AMIN <span>|</span> MISSION</strong><small>۱۴۰۶ <i/> Every task counts.</small></div></div><div className="sidebar-caption">کنترل مأموریت</div><nav className="side-nav" aria-label="منوی اصلی">{["مرکز فرماندهی", "عملکرد", "ابزارها"].map((section) => <div className="nav-section" key={section}><span className="nav-section-label">{section}</span>{NAV_ITEMS.filter((item) => item.section === section).map((item) => <button key={item.id} className={`nav-link ${activeView === item.id ? "nav-active" : ""}`} onClick={() => setActiveView(item.id)} aria-current={activeView === item.id ? "page" : undefined}><span className="nav-icon"><Icon name={item.icon} size={18}/></span><span>{item.label}</span>{item.id === "backlog" && overdueCount > 0 && <em className="nav-badge">{formatPersianNumber(overdueCount)}</em>}{activeView === item.id && <span className="nav-active-indicator"/>}</button>)}</div>)}</nav><div className="sidebar-spacer"/><section className="level-card"><div className="level-card-top"><span className="level-glyph"><Icon name="medal" size={17}/></span><span>سطح {formatPersianNumber(level)}</span><strong>{formatPersianNumber(workspace.xp)} <small>XP</small></strong></div><ProgressBar value={xpInLevel / XP_PER_LEVEL * 100} color="var(--purple)"/><div className="level-card-foot"><span>پیشرفت سطح</span><span>{formatPersianNumber(xpInLevel)} / {formatPersianNumber(XP_PER_LEVEL)}</span></div></section><div className="sidebar-bottom"><span className={`connection-dot ${online ? "connection-online" : ""}`}/><span>{online ? "ذخیرهٔ محلی فعال" : "آفلاین · همه‌چیز ذخیره می‌شود"}</span><span className="version-label">v1.0</span></div></aside>
      <main className="workspace"><header className="topbar"><div className="topbar-title"><span className="topbar-kicker">AMIN <i/> MISSION 1406</span><h1>{currentPage?.label ?? "Mission Control"}</h1></div><div className="topbar-actions"><span className="topbar-date"><Icon name="calendar" size={15}/>{jalaliToday}</span><button className="icon-button topbar-focus" onClick={startTodayFocus} aria-label="شروع تمرکز" title="شروع تمرکز"><Icon name="timer" size={17}/></button><button className="profile-button" onClick={() => setActiveView("settings")} aria-label="بازکردن تنظیمات"><span className="profile-avatar">A</span><span><strong>امین</strong><small>مسیر کنکور ۱۴۰۶</small></span><Icon name="down" size={14}/></button></div></header><div className="page-content">{activeView === "overview" && renderOverview()}{activeView === "schedule" && renderSchedule()}{activeView === "calendar" && renderCalendar()}{activeView === "backlog" && renderBacklog()}{activeView === "analytics" && renderAnalytics()}{activeView === "mistakes" && renderMistakes()}{activeView === "focus" && renderFocus()}{activeView === "settings" && renderSettings()}</div><footer className="workspace-footer"><span>AMIN <i/> MISSION 1406</span><span>Every Task Counts. Every Day Matters.</span><span><Icon name="shield" size={13}/>آفلاین‌محور و خصوصی</span></footer></main>
      {notice && <div className={`toast toast-${notice.tone}`} role="status" key={notice.id}><span className="toast-icon"><Icon name={notice.tone === "success" ? "checkCircle" : notice.tone === "warning" ? "info" : "spark"} size={17}/></span><span>{notice.message}</span><button onClick={() => setNotice(null)} aria-label="بستن پیام"><Icon name="close" size={14}/></button></div>}
      {taskModalOpen && <TaskEditor key={taskEditing?.id ?? `new-${selectedDay}-${taskDefaultBlock}`} initialTask={taskEditing} defaultDay={taskDefaultDay} defaultBlock={taskDefaultBlock} onSave={saveTask} onClose={() => { setTaskModalOpen(false); setTaskEditing(null); }}/ >}
      {mistakeModalOpen && <MistakeEditor key={mistakeEditing?.id ?? "new-mistake"} initialMistake={mistakeEditing} onSave={saveMistake} onClose={() => { setMistakeModalOpen(false); setMistakeEditing(null); }}/ >}
      {reportModalOpen && <ReportEditor key={`${selectedDay}-${todayReport?.submittedAt ?? "new"}`} day={selectedDay} progress={dayProgress} initialReport={todayReport} tasks={dayTasks} onSave={saveReport} onClose={() => setReportModalOpen(false)}/>}
      {isFocusMode && <div className="focus-overlay"><button className="focus-exit" onClick={() => setIsFocusMode(false)}><Icon name="close" size={17}/>خروج از حالت تمرکز</button><span className="focus-overlay-brand">AMIN <i/> MISSION 1406</span><div className="focus-overlay-content"><span className="eyebrow"><i className={timerMode === "running" ? "timer-running" : ""}/>{timerMode === "running" ? "در حال تمرکز" : "فضای تمرکز"}</span><div className="focus-overlay-clock">{formatDuration(timerRemaining)}</div><span className="focus-overlay-time">{now ? new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", weekday: "long" }).format(now) : ""}</span><h2>{focusOverlayTask ? `${focusOverlayTask.subject} · ${focusOverlayTask.title}` : "همین حالا، همین قدم"}</h2><p>اعلان‌ها را کنار بگذار؛ فقط همین لحظه را ادامه بده.</p><div className="focus-overlay-progress"><ProgressBar value={timerSessionMinutes ? (timerSessionMinutes * 60 - timerRemaining) / (timerSessionMinutes * 60) * 100 : 0}/></div><div className="focus-overlay-actions">{timerMode === "running" ? <button className="button button-primary" onClick={pauseTimer}><Icon name="pause" size={16}/>مکث تایمر</button> : timerMode === "paused" ? <button className="button button-primary" onClick={resumeTimer}><Icon name="play" size={16}/>ادامهٔ تایمر</button> : <button className="button button-primary" onClick={() => startTimer()}><Icon name="play" size={16}/>شروع تایمر</button>}{timerMode !== "idle" && <button className="button button-secondary" onClick={stopTimer}><Icon name="check" size={15}/>ثبت و پایان</button>}</div></div></div>}
    </div>
  );
}

function formatJalaliNumber(day: number) {
  return `آذر ${formatPersianNumber(day)}`;
}

function downloadFile(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function csvCell(value: string | number): string {
  const text = String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function isImportableWorkspace(value: unknown): value is WorkspaceState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<WorkspaceState>;
  return candidate.version === 1 && Array.isArray(candidate.tasks) && Array.isArray(candidate.sessions)
    && Array.isArray(candidate.mistakes) && Array.isArray(candidate.reports) && Array.isArray(candidate.activities)
    && typeof candidate.xp === "number"
    && candidate.tasks.every((task) => task && typeof task.id === "string" && typeof task.day === "number" && typeof task.title === "string");
}

function PanelTitle({ eyebrow, title, action }: { eyebrow: string; title: string; action?: ReactNode }) {
  return <header className="panel-title"><div><span>{eyebrow}</span><h3>{title}</h3></div>{action}</header>;
}

function MetricCard({ icon, label, value, hint, tone, detail }: { icon: IconName; label: string; value: string; hint: string; tone: "purple" | "blue" | "orange" | "green"; detail?: ReactNode }) {
  return <article className={`metric-card metric-${tone}`}><div className="metric-topline"><span className="metric-icon"><Icon name={icon} size={17}/></span><span className="metric-label">{label}</span><Icon name="arrow" size={14} className="metric-arrow"/></div><strong className="metric-value">{value}</strong><span className="metric-hint">{hint}</span>{detail && <div className="metric-detail">{detail}</div>}</article>;
}

function ActivityRow({ activity }: { activity: ActivityEntry }) {
  const icon: IconName = activity.kind === "complete" ? "checkCircle" : activity.kind === "session" ? "timer" : activity.kind === "transfer" ? "send" : activity.kind === "report" ? "note" : "book";
  const date = new Date(activity.at);
  const time = Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" }).format(date);
  return <div className={`activity-row activity-${activity.kind}`}><span className="activity-icon"><Icon name={icon} size={15}/></span><div><strong>{activity.text}</strong><span>{formatJalaliNumber(activity.day)} · {time}</span></div></div>;
}

function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-state-icon"><Icon name="spark" size={19}/></span><strong>{title}</strong><p>{text}</p>{action}</div>;
}

function SettingRow({ icon, title, description, children }: { icon: IconName; title: string; description: string; children: ReactNode }) {
  return <div className="setting-row"><span className="setting-icon"><Icon name={icon} size={17}/></span><div className="settings-field-copy"><strong>{title}</strong><small>{description}</small></div>{children}</div>;
}

function TaskEditor({ initialTask, defaultDay, defaultBlock, onSave, onClose }: { initialTask: MissionTask | null; defaultDay: number; defaultBlock: BlockKey; onSave: (draft: TaskDraft) => void; onClose: () => void }) {
  const [draft, setDraft] = useState<TaskDraft>(() => initialTask ? {
    day: initialTask.day, block: initialTask.block, subject: initialTask.subject, chapter: initialTask.chapter, title: initialTask.title, activity: initialTask.activity, priority: initialTask.priority, notes: initialTask.notes,
  } : { day: defaultDay, block: defaultBlock, subject: "", chapter: "", title: "", activity: "video", priority: "normal", notes: "" });
  const update = <K extends keyof TaskDraft>(key: K, value: TaskDraft[K]) => setDraft((previous) => ({ ...previous, [key]: value }));
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!draft.subject.trim() || !draft.title.trim()) return; onSave({ ...draft, subject: draft.subject.trim(), chapter: draft.chapter.trim(), title: draft.title.trim(), notes: draft.notes.trim() }); };
  return <Modal title={initialTask ? "ویرایش مأموریت" : "افزودن مأموریت"} description="جزئیات این کار در برنامه ذخیره می‌شود و هر زمان قابل ویرایش است." onClose={onClose}><form className="form-stack" onSubmit={submit}><div className="form-grid two-fields"><label className="field"><span>روز برنامه</span><select id="task-editor-day" value={draft.day} onChange={(event) => update("day", Number(event.target.value))}>{SCHEDULE_DAYS.map((day) => <option key={day} value={day}>آذر {formatPersianNumber(day)} · روز {formatPersianNumber(day - 12)}</option>)}</select></label><label className="field"><span>بلوک مطالعاتی</span><select id="task-editor-block" value={draft.block} onChange={(event) => update("block", event.target.value as BlockKey)}>{BLOCK_ORDER.map((block) => <option key={block} value={block}>{BLOCKS[block].label} · {BLOCKS[block].time}</option>)}</select></label></div><div className="form-grid two-fields"><label className="field"><span>درس</span><input autoFocus={!initialTask} value={draft.subject} onChange={(event) => update("subject", event.target.value)} placeholder="مثلاً فیزیک" required/></label><label className="field"><span>فصل / بخش</span><input value={draft.chapter} onChange={(event) => update("chapter", event.target.value)} placeholder="مثلاً فصل ۳"/></label></div><div className="form-grid two-fields"><label className="field"><span>عنوان مأموریت</span><input value={draft.title} onChange={(event) => update("title", event.target.value)} placeholder="مثلاً ویدیو ۷ تا ۹ یا ۲۰ سؤال" required/></label><label className="field"><span>نوع فعالیت</span><select value={draft.activity} onChange={(event) => update("activity", event.target.value as ActivityType)}>{ACTIVITY_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label} · {formatPersianNumber(pointsForActivity(item.value))} XP</option>)}</select></label></div><label className="field"><span>اولویت</span><select value={draft.priority} onChange={(event) => update("priority", event.target.value as Priority)}><option value="low">کم</option><option value="normal">معمولی</option><option value="high">بالا</option></select></label><label className="field"><span>توضیحات / یادداشت</span><textarea rows={3} value={draft.notes} onChange={(event) => update("notes", event.target.value)} placeholder="نکته یا توضیحی که می‌خواهی همراه مأموریت ذخیره شود…"/></label><div className="modal-form-footer"><span className="form-hint"><Icon name="flash" size={14}/>{initialTask?.credited ? "امتیاز قبلی این مأموریت تغییر نمی‌کند." : `امتیاز تکمیل: ${formatPersianNumber(pointsForActivity(draft.activity))} XP`}</span><button type="button" className="button button-secondary" onClick={onClose}>انصراف</button><button type="submit" className="button button-primary"><Icon name={initialTask ? "check" : "plus"} size={15}/>{initialTask ? "ذخیرهٔ تغییرات" : "افزودن به برنامه"}</button></div></form></Modal>;
}

function MistakeEditor({ initialMistake, onSave, onClose }: { initialMistake: MistakeEntry | null; onSave: (draft: MistakeDraft) => void; onClose: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [draft, setDraft] = useState<MistakeDraft>(() => initialMistake ? {
    subject: initialMistake.subject, chapter: initialMistake.chapter, topic: initialMistake.topic, description: initialMistake.description, cause: initialMistake.cause, solution: initialMistake.solution, date: initialMistake.date, reviewed: initialMistake.reviewed,
  } : { subject: "", chapter: "", topic: "", description: "", cause: "", solution: "", date: today, reviewed: false });
  const update = <K extends keyof MistakeDraft>(key: K, value: MistakeDraft[K]) => setDraft((previous) => ({ ...previous, [key]: value }));
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); if (!draft.subject.trim() || !draft.topic.trim() || !draft.description.trim()) return; onSave({ ...draft, subject: draft.subject.trim(), chapter: draft.chapter.trim(), topic: draft.topic.trim(), description: draft.description.trim(), cause: draft.cause.trim(), solution: draft.solution.trim() }); };
  return <Modal title={initialMistake ? "ویرایش اشتباه" : "ثبت اشتباه تستی"} description="آنچه رخ داد و راه‌حل درست را ثبت کن تا مرور بعدی هدفمند باشد." onClose={onClose} wide><form className="form-stack" onSubmit={submit}><div className="form-grid two-fields"><label className="field"><span>درس</span><input autoFocus={!initialMistake} value={draft.subject} onChange={(event) => update("subject", event.target.value)} placeholder="مثلاً شیمی" required/></label><label className="field"><span>فصل</span><input value={draft.chapter} onChange={(event) => update("chapter", event.target.value)} placeholder="مثلاً فصل ۲"/></label></div><div className="form-grid two-fields"><label className="field"><span>موضوع / مبحث</span><input value={draft.topic} onChange={(event) => update("topic", event.target.value)} placeholder="مثلاً استوکیومتری" required/></label><label className="field"><span>تاریخ ثبت</span><input type="date" value={draft.date} onChange={(event) => update("date", event.target.value)}/></label></div><label className="field"><span>شرح اشتباه</span><textarea rows={2} value={draft.description} onChange={(event) => update("description", event.target.value)} placeholder="در کدام مرحله یا سؤال اشتباه کردم؟" required/></label><label className="field"><span>علت اشتباه</span><textarea rows={2} value={draft.cause} onChange={(event) => update("cause", event.target.value)} placeholder="بی‌دقتی، فراموشی مفهوم، کمبود زمان…"/></label><label className="field"><span>راه‌حل صحیح</span><textarea rows={2} value={draft.solution} onChange={(event) => update("solution", event.target.value)} placeholder="روش درست حل یا کاری که برای جلوگیری انجام می‌دهم…"/></label><div className="modal-form-footer"><span className="form-hint"><Icon name="shield" size={14}/>این یادداشت فقط روی دستگاهت ذخیره می‌شود.</span><button type="button" className="button button-secondary" onClick={onClose}>انصراف</button><button type="submit" className="button button-primary"><Icon name="check" size={15}/>{initialMistake ? "ذخیرهٔ تغییرات" : "ذخیرهٔ اشتباه"}</button></div></form></Modal>;
}

function ReportEditor({ day, progress, initialReport, tasks, onSave, onClose }: { day: number; progress: number; initialReport?: DailyReport; tasks: MissionTask[]; onSave: (draft: Omit<DailyReport, "day" | "submittedAt">) => void; onClose: () => void }) {
  const unfinishedDefault = tasks.filter((task) => !task.completed).map((task) => `${task.subject} · ${task.title}`).join("، ");
  const [achievement, setAchievement] = useState(initialReport?.achievement ?? "");
  const [obstacle, setObstacle] = useState(initialReport?.obstacle ?? "");
  const [unfinished, setUnfinished] = useState(initialReport?.unfinished ?? unfinishedDefault);
  const [focus, setFocus] = useState(initialReport?.focus ?? 3);
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); onSave({ percentage: progress, achievement: achievement.trim(), obstacle: obstacle.trim(), unfinished: unfinished.trim(), focus }); };
  return <Modal title={`گزارش پایان روز · آذر ${formatPersianNumber(day)}`} description="چند خط کوتاه برای دیدن الگوی پیشرفت خودت در آینده." onClose={onClose}><form className="form-stack" onSubmit={submit}><div className="report-progress-summary"><span className="report-progress-icon"><Icon name="chart" size={18}/></span><div><strong>{formatPersianNumber(progress)}٪</strong><span>از برنامهٔ امروز اجرا شد</span></div><CompletionRing value={progress} size={54} stroke={5}/></div><label className="field"><span>مهم‌ترین دستاورد امروز</span><textarea rows={2} value={achievement} onChange={(event) => setAchievement(event.target.value)} placeholder="از چه چیزی بیشتر از همه راضی هستی؟"/></label><label className="field"><span>چه چیزی مانع پیشرفت شد؟</span><textarea rows={2} value={obstacle} onChange={(event) => setObstacle(event.target.value)} placeholder="مانع یا عامل حواس‌پرتی را شناسایی کن…"/></label><label className="field"><span>کدام وظیفه باقی ماند؟</span><textarea rows={2} value={unfinished} onChange={(event) => setUnfinished(event.target.value)} placeholder="اگر همه را انجام دادی، این قسمت را خالی بگذار."/></label><div className="focus-rating"><div><strong>تمرکز امروز</strong><span>۱ = کم · ۵ = عالی</span></div><div className="focus-rating-buttons">{[1, 2, 3, 4, 5].map((value) => <button type="button" key={value} className={focus === value ? "rating-active" : ""} onClick={() => setFocus(value)} aria-pressed={focus === value}>{formatPersianNumber(value)}</button>)}</div></div><div className="modal-form-footer"><span className="form-hint"><Icon name="cloud" size={14}/>ذخیره در گزارش‌های تحلیل</span><button type="button" className="button button-secondary" onClick={onClose}>انصراف</button><button type="submit" className="button button-primary"><Icon name="check" size={15}/>ذخیرهٔ گزارش</button></div></form></Modal>;
}
