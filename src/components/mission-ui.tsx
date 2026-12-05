"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ACTIVITY_LABELS, formatPersianNumber, type MissionTask, type Priority } from "@/lib/mission-data";
import { IconName } from "@/lib/ui-types";

export function Icon({ name, size = 18, className = "" }: { name: IconName; size?: number; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/></>,
    list: <><path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="m9 15 2 2 4-4"/></>,
    chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 5-7"/><path d="M17 6h2v2"/></>,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5z"/><path d="M4 16a3 3 0 0 1 3-3h13M8 7h7M8 10h5"/></>,
    timer: <><circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6M12 2v3M19 6l1.5-1.5"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 1 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 1 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 1 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    check: <><path d="m5 12 4 4L19 6"/></>,
    chevron: <><path d="m9 18 6-6-6-6"/></>,
    down: <><path d="m6 9 6 6 6-6"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></>,
    moon: <><path d="M20.8 13A8.5 8.5 0 0 1 11 3.2 8.7 8.7 0 1 0 20.8 13Z"/><path d="M16 4h.01M20 8h.01"/></>,
    spark: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 1.1 2.9L23 18l-2.9 1.1L19 22l-1.1-2.9L15 18l2.9-1.1L19 14Z"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    fire: <><path d="M12 22a7 7 0 0 0 7-7c0-4-4-6-4-11-3 2-4 5-4 7-1-1-2-2-2-4-2 2-4 5-4 8a7 7 0 0 0 7 7Z"/><path d="M12 22a3 3 0 0 0 3-3c0-2-2-3-3-5-1 2-3 3-3 5a3 3 0 0 0 3 3Z"/></>,
    trophy: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 7H4v2a4 4 0 0 0 4 4M17 7h3v2a4 4 0 0 1-4 4"/></>,
    target: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
    edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/><path d="M12 20h8"/></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4 4"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    play: <><path d="m8 5 11 7-11 7V5Z"/></>,
    pause: <><path d="M8 5h3v14H8zM15 5h3v14h-3z"/></>,
    rotate: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 11.5-3"/></>,
    volume: <><path d="M4 10v4h4l5 4V6l-5 4H4Z"/><path d="M17 9a5 5 0 0 1 0 6M19.5 6.5a9 9 0 0 1 0 11"/></>,
    download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v3h16v-3"/></>,
    upload: <><path d="M12 15V3m0 0 4 4m-4-4L8 7"/><path d="M4 17v3h16v-3"/></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z"/><path d="m9 12 2 2 4-4"/></>,
    medal: <><circle cx="12" cy="8" r="6"/><path d="m8.2 13-1.3 9 5.1-3 5.1 3-1.3-9"/><path d="m10 8 1.3 1.3L14 7"/></>,
    info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></>,
    wifi: <><path d="M5 12.5a10 10 0 0 1 14 0M8 15.5a5.7 5.7 0 0 1 8 0M11 18.5a1.5 1.5 0 0 1 2 0M2 9a15 15 0 0 1 20 0"/></>,
    note: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
    chevronLeft: <><path d="m15 18-6-6 6-6"/></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16"/></>,
    flash: <><path d="m13 2-3 9h7l-6 11 2-9H6l7-11Z"/></>,
    cloud: <><path d="M7 18a5 5 0 1 1 1-9.9A7 7 0 0 1 21 12a4 4 0 0 1-4 6H7Z"/><path d="m9 14 3 3 4-4"/></>,
    checkCircle: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.5 2.5L16 9"/></>,
    filter: <><path d="M4 6h16M7 12h10m-7 6h4"/></>,
    install: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M12 7v8m0 0 3-3m-3 3-3-3M9 17h6"/></>,
    send: <><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/></>,
    activity: <><path d="M22 12h-4l-3 9-6-18-3 9H2"/></>,
  };
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export function CompletionRing({ value, size = 82, stroke = 7, color = "#9271ff" }: { value: number; size?: number; stroke?: number; color?: string }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeValue = Math.min(100, Math.max(0, value));
  return (
    <div className="completion-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - safeValue / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="ring-value" />
      </svg>
      <span className="ring-label">{formatPersianNumber(safeValue)}<small>٪</small></span>
    </div>
  );
}

export function ProgressBar({ value, color = "var(--purple)" }: { value: number; color?: string }) {
  return <div className="progress-track"><span className="progress-value" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></div>;
}

export function DailyBars({ data }: { data: { label: string; percent: number; complete: number; total: number }[] }) {
  return (
    <div className="daily-bars" aria-label="نمودار تکمیل روزانه">
      {data.map((item, index) => (
        <div className="daily-bar-column" key={`${item.label}-${index}`} title={`${item.label}: ${item.complete} از ${item.total} مأموریت`}>
          <div className="daily-bar-track"><span className={`daily-bar-value ${item.percent === 100 ? "bar-perfect" : ""}`} style={{ height: `${Math.max(item.percent > 0 ? 5 : 0, item.percent)}%` }} /></div>
          <span className="daily-bar-label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

export function TrendChart({ values }: { values: number[] }) {
  const width = 540;
  const height = 158;
  const padding = 12;
  const max = Math.max(100, ...values);
  const points = values.map((value, index) => {
    const x = padding + (index / Math.max(1, values.length - 1)) * (width - padding * 2);
    const y = height - padding - ((value / max) * (height - padding * 2));
    return `${x},${y}`;
  }).join(" ");
  const areaPoints = values.length ? `${padding},${height - padding} ${points} ${width - padding},${height - padding}` : "";
  return (
    <div className="trend-chart">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="روند پیشرفت ثبت‌شده">
        <defs><linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#9572ff" stopOpacity=".3"/><stop offset="100%" stopColor="#9572ff" stopOpacity="0"/></linearGradient></defs>
        {[0, 1, 2, 3].map((line) => <line key={line} x1="0" x2={width} y1={padding + (line * (height - padding * 2)) / 3} y2={padding + (line * (height - padding * 2)) / 3} stroke="currentColor" strokeOpacity=".08" strokeDasharray="4 6" />)}
        {values.length > 0 && <polygon points={areaPoints} fill="url(#trend-fill)" />}
        {values.length > 1 && <polyline points={points} fill="none" stroke="#a78bfa" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        {values.map((value, index) => {
          const x = padding + (index / Math.max(1, values.length - 1)) * (width - padding * 2);
          const y = height - padding - ((value / max) * (height - padding * 2));
          return <circle key={`${index}-${value}`} cx={x} cy={y} r="3.5" fill="#b49aff" stroke="var(--panel)" strokeWidth="2" />;
        })}
      </svg>
    </div>
  );
}

export function SubjectProgress({ subject, completed, total, color }: { subject: string; completed: number; total: number; color: string }) {
  const percent = total ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="subject-progress-row">
      <div className="subject-progress-top"><span>{subject}</span><span className="muted">{formatPersianNumber(completed)} / {formatPersianNumber(total)}</span></div>
      <ProgressBar value={percent} color={color} />
    </div>
  );
}

export interface TaskCardProps {
  task: MissionTask;
  time: string;
  onToggle: (id: string) => void;
  onEdit: (task: MissionTask) => void;
  onDelete: (id: string) => void;
  onPatch: (id: string, patch: Partial<MissionTask>) => void;
  onTestStats: (id: string, stats: { questionsCorrect: number; questionsWrong: number; questionsBlank: number }) => void;
  onNotify: (message: string) => void;
  compact?: boolean;
}

export function TaskCard({ task, time, onToggle, onEdit, onDelete, onPatch, onTestStats, onNotify, compact = false }: TaskCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [minutes, setMinutes] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [stats, setStats] = useState<{ questionsCorrect: number; questionsWrong: number; questionsBlank: number } | null>(null);
  const minuteValue = minutes ?? String(task.actualMinutes || "");
  const noteValue = notes ?? task.notes;
  const statsValue = stats ?? { questionsCorrect: task.questionsCorrect, questionsWrong: task.questionsWrong, questionsBlank: task.questionsBlank };
  const icon: IconName = task.activity === "video" ? "play" : task.activity === "test" ? "target" : task.activity === "review" ? "rotate" : task.activity === "simulation" ? "medal" : task.activity === "correction" ? "checkCircle" : task.activity === "makeup" ? "flash" : "book";
  const saveStats = () => {
    if (stats === null) return;
    onTestStats(task.id, statsValue);
    setStats(null);
  };
  return (
    <article className={`task-card ${task.completed ? "is-complete" : ""} ${compact ? "task-compact" : ""} ${expanded ? "is-expanded" : ""}`}>
      <button className={`task-check ${task.completed ? "checked" : ""}`} onClick={() => onToggle(task.id)} aria-label={task.completed ? "بازگرداندن وضعیت مأموریت" : "تکمیل مأموریت"} title={task.completed ? "بازگرداندن تیک" : "انجام شد"}>
        {task.completed && <Icon name="check" size={15} />}
      </button>
      <div className="task-content">
        <div className="task-title-line">
          <span className={`task-type-icon type-${task.activity}`}><Icon name={icon} size={15} /></span>
          <div className="task-heading">
            <h3>{task.subject}<span className="task-chapter">{task.chapter && ` · ${task.chapter}`}</span></h3>
            <p>{task.title}</p>
          </div>
        </div>
        <div className="task-meta-line">
          <span className="task-type-label">{ACTIVITY_LABELS[task.activity]}</span>
          <span className="task-time"><Icon name="clock" size={13} />{time}</span>
          {task.transferredFromDay && <span className="transfer-badge">انتقال‌یافته</span>}
          {task.priority === "high" && <span className="priority-badge">اولویت بالا</span>}
        </div>
        {expanded && (
          <div className="task-details">
            <div className="task-detail-grid">
              <label className="field compact-field"><span>زمان واقعی (دقیقه)</span><input type="number" min="0" max="600" value={minuteValue} placeholder="مثلاً ۴۵" onChange={(event) => setMinutes(event.target.value)} onBlur={() => { if (minutes !== null) onPatch(task.id, { actualMinutes: Math.max(0, Number(minutes) || 0) }); setMinutes(null); }} /></label>
              <label className="field compact-field"><span>اولویت</span><select value={task.priority} onChange={(event) => onPatch(task.id, { priority: event.target.value as Priority })}><option value="low">کم</option><option value="normal">معمولی</option><option value="high">بالا</option></select></label>
            </div>
            {task.questionsTotal !== undefined && (
              <div className="test-result-box">
                <div className="test-result-heading"><span>ثبت نتیجهٔ تست</span><small>{formatPersianNumber(task.questionsTotal)} سؤال برنامه‌ریزی‌شده</small></div>
                <div className="test-result-inputs">
                  <label><span>صحیح</span><input type="number" min="0" max={task.questionsTotal} value={statsValue.questionsCorrect} onChange={(event) => setStats((previous) => ({ ...(previous ?? { questionsCorrect: task.questionsCorrect, questionsWrong: task.questionsWrong, questionsBlank: task.questionsBlank }), questionsCorrect: Math.max(0, Number(event.target.value) || 0) }))} onBlur={saveStats} /></label>
                  <label><span>غلط</span><input type="number" min="0" max={task.questionsTotal} value={statsValue.questionsWrong} onChange={(event) => setStats((previous) => ({ ...(previous ?? { questionsCorrect: task.questionsCorrect, questionsWrong: task.questionsWrong, questionsBlank: task.questionsBlank }), questionsWrong: Math.max(0, Number(event.target.value) || 0) }))} onBlur={saveStats} /></label>
                  <label><span>نزده</span><input type="number" min="0" max={task.questionsTotal} value={statsValue.questionsBlank} onChange={(event) => setStats((previous) => ({ ...(previous ?? { questionsCorrect: task.questionsCorrect, questionsWrong: task.questionsWrong, questionsBlank: task.questionsBlank }), questionsBlank: Math.max(0, Number(event.target.value) || 0) }))} onBlur={saveStats} /></label>
                </div>
              </div>
            )}
            <label className="field notes-field"><span>یادداشت این مأموریت</span><textarea rows={2} value={noteValue} placeholder="نکته، فرمول یا توضیحی برای بعد…" onChange={(event) => setNotes(event.target.value)} onBlur={() => { if (notes !== null) onPatch(task.id, { notes }); setNotes(null); }} /></label>
            <div className="task-detail-actions">
              <button className="subtle-button" onClick={() => onEdit(task)}><Icon name="edit" size={14} />ویرایش جزئیات</button>
              <button className="subtle-button danger-text" onClick={() => onDelete(task.id)}><Icon name="trash" size={14} />حذف مأموریت</button>
            </div>
          </div>
        )}
      </div>
      <div className="task-side">
        <span className={`task-xp ${task.credited ? "earned" : ""}`}>{task.credited ? <><Icon name="check" size={12} />ثبت شد</> : <><Icon name="flash" size={12} />+{formatPersianNumber(task.points)} XP</>}</span>
        <button className="icon-button task-more" onClick={() => setExpanded((value) => !value)} aria-label={expanded ? "بستن جزئیات" : "جزئیات مأموریت"} title="جزئیات"><Icon name={expanded ? "close" : "down"} size={16} /></button>
        <button className="icon-button task-edit-shortcut" onClick={() => onEdit(task)} aria-label="ویرایش"><Icon name="edit" size={15} /></button>
      </div>
    </article>
  );
}

export function Modal({ title, description, onClose, children, wide = false }: { title: string; description?: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleKey);
    document.body.classList.add("modal-open");
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.classList.remove("modal-open");
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`modal-card ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header"><div><h2>{title}</h2>{description && <p>{description}</p>}</div><button className="icon-button" onClick={onClose} aria-label="بستن"><Icon name="close" /></button></header>
        <div className="modal-body">{children}</div>
      </section>
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return <button className={`toggle ${checked ? "toggle-on" : ""}`} onClick={() => onChange(!checked)} role="switch" aria-checked={checked} aria-label={label}><span /></button>;
}
