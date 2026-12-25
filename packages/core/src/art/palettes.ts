/** A set of colours the art editor offers. `id` is stable: unlocks (OGC-22) will refer to it. */
export interface ColorSet {
  id: string
  name: string
  colors: readonly string[]
}

export const COLOR_SETS: readonly ColorSet[] = [
  { id: 'arcade', name: 'Arcade', colors: ['#111827', '#f8fafc', '#dc2626', '#f59e0b', '#16a34a', '#2563eb', '#9333ea', '#ec4899'] },
  { id: 'rainbow', name: 'Rainbow', colors: ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6'] },
  { id: 'pastel', name: 'Pastel', colors: ['#fecaca', '#fed7aa', '#fef08a', '#bbf7d0', '#bae6fd', '#ddd6fe', '#fbcfe8'] },
  { id: 'earth', name: 'Earth', colors: ['#451a03', '#92400e', '#d97706', '#fcd9b6', '#3f6212', '#84cc16', '#0e7490'] },
  { id: 'grey', name: 'Greys', colors: ['#0f172a', '#334155', '#64748b', '#94a3b8', '#cbd5e1', '#f1f5f9'] },
]
