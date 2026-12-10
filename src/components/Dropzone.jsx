import React, { useRef, useState } from 'react'
import { UploadCloud, X, RefreshCw, Image as ImageIcon } from 'lucide-react'

/**
 * Glass dropzone for a single view slot.
 * Props: label, hint, value {preview, file} | null, onChange(file|null), accept
 */
export default function Dropzone({ label, hint, value, onChange }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)

  const pick = (e) => { const f = e.target.files?.[0]; if (f) onChange(f); e.target.value = '' }
  const drop = (e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) onChange(f) }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={() => setDragging(false)}
      onDrop={drop}
      className={`dropzone-dash group relative overflow-hidden rounded-2xl bg-white/[0.03] ${dragging ? 'dragging' : ''}`}
    >
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={pick} />
      {value?.preview ? (
        <>
          <img src={value.preview} alt={label} className="h-36 w-full object-cover" />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-8">
            <span className="text-xs font-semibold text-white">{label}</span>
            <span className="flex gap-1.5">
              <button onClick={() => inputRef.current?.click()} title="Replace" className="rounded-lg bg-white/15 p-1.5 text-white backdrop-blur transition hover:bg-white/30"><RefreshCw size={14} /></button>
              <button onClick={() => onChange(null)} title="Remove" className="rounded-lg bg-white/15 p-1.5 text-white backdrop-blur transition hover:bg-red-500/60"><X size={14} /></button>
            </span>
          </div>
        </>
      ) : (
        <button onClick={() => inputRef.current?.click()} className="flex h-36 w-full flex-col items-center justify-center gap-2 px-3 text-center">
          <span className="rounded-full bg-cyan-400/10 p-2.5 text-cyan-300 transition group-hover:scale-110"><UploadCloud size={22} /></span>
          <span className="text-sm font-semibold text-slate-100">{label}</span>
          <span className="text-[11px] leading-tight text-slate-400">{hint}<br />click or drop image</span>
        </button>
      )}
    </div>
  )
}

export function InteriorDropzone({ value, onChange }) {
  const inputRef = useRef(null)
  const [dragging, setDragging] = useState(false)
  const pick = (e) => { const f = e.target.files?.[0]; if (f) onChange(f); e.target.value = '' }
  const drop = (e) => { e.preventDefault(); setDragging(false); const f = e.dataTransfer.files?.[0]; if (f) onChange(f) }
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}
      className={`dropzone-dash relative overflow-hidden rounded-2xl bg-white/[0.03] ${dragging ? 'dragging' : ''}`}>
      <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={pick} />
      {value?.preview ? (
        <>
          <img src={value.preview} alt="Interior" className="h-40 w-full object-cover" />
          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/85 to-transparent px-3 pb-2 pt-8">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-white"><ImageIcon size={13} /> Interior photo</span>
            <span className="flex gap-1.5">
              <button onClick={() => inputRef.current?.click()} className="rounded-lg bg-white/15 p-1.5 text-white backdrop-blur hover:bg-white/30"><RefreshCw size={14} /></button>
              <button onClick={() => onChange(null)} className="rounded-lg bg-white/15 p-1.5 text-white backdrop-blur hover:bg-red-500/60"><X size={14} /></button>
            </span>
          </div>
        </>
      ) : (
        <button onClick={() => inputRef.current?.click()} className="flex h-40 w-full flex-col items-center justify-center gap-2 px-3 text-center">
          <span className="rounded-full bg-purple-400/10 p-2.5 text-purple-300"><UploadCloud size={22} /></span>
          <span className="text-sm font-semibold text-slate-100">Interior cabin photos</span>
          <span className="text-[11px] text-slate-400">dashboard · seats · steering wheel — click or drop</span>
        </button>
      )}
    </div>
  )
}
