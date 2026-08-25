import type { Component } from '../types'

// The original five block types, now ordinary components. A block is just a
// component whose footprint is one cell and whose only part fills it — which is
// why unifying the two systems cost almost nothing.
const cube = (id: string, label: string, color: string, opacity?: number): Component => ({
  id,
  label,
  category: 'structure',
  size: [1, 1, 1],
  solid: true,
  author: 'core',
  tags: ['block'],
  kind: 'parts',
  parts: [{ shape: 'box', pos: [0.5, 0.5, 0.5], size: [1, 1, 1], color, opacity }],
})

export const STRUCTURE: Component[] = [
  cube('wall', 'Wall', '#e6e1d7'),
  cube('glass', 'Glass', '#8fbccb', 0.4),
  cube('planter', 'Planter', '#6f8f5f'),
  // Kept as 'desk' so existing saves still resolve. The furniture desk is
  // 'office-desk' — ids are permanent once they ship.
  cube('desk', 'Wood', '#9b7b52'),
  cube('accent', 'Accent', '#c25a4a'),
]
