import type { Component } from '../types'

const TOP = '#c8b393'
const LEG = '#6f7681'

export const SURFACES: Component[] = [
  {
    id: 'office-desk',
    label: 'Desk',
    category: 'surfaces',
    size: [2, 1, 1],
    solid: true,
    author: 'core',
    tags: ['desk', 'table', 'workstation'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [1.0, 0.72, 0.5], size: [1.94, 0.08, 0.86], color: TOP },
      { shape: 'box', pos: [0.1, 0.34, 0.5], size: [0.08, 0.68, 0.78], color: LEG },
      { shape: 'box', pos: [1.9, 0.34, 0.5], size: [0.08, 0.68, 0.78], color: LEG },
      { shape: 'box', pos: [1.0, 0.5, 0.13], size: [1.7, 0.34, 0.06], color: LEG },
    ],
  },
  {
    id: 'conference-table',
    label: 'Conference table',
    category: 'surfaces',
    size: [3, 1, 2],
    solid: true,
    author: 'core',
    tags: ['table', 'meeting', 'boardroom'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [1.5, 0.72, 1.0], size: [2.9, 0.09, 1.7], color: TOP },
      { shape: 'box', pos: [0.55, 0.34, 1.0], size: [0.14, 0.68, 1.2], color: LEG },
      { shape: 'box', pos: [2.45, 0.34, 1.0], size: [0.14, 0.68, 1.2], color: LEG },
      { shape: 'box', pos: [1.5, 0.62, 1.0], size: [1.9, 0.1, 0.3], color: LEG },
    ],
  },
  {
    id: 'side-table',
    label: 'Side table',
    category: 'surfaces',
    size: [1, 1, 1],
    solid: true,
    author: 'core',
    tags: ['table', 'coffee'],
    kind: 'parts',
    parts: [
      { shape: 'cylinder', pos: [0.5, 0.5, 0.5], size: [0.72, 0.07, 0.72], color: TOP },
      { shape: 'cylinder', pos: [0.5, 0.25, 0.5], size: [0.1, 0.5, 0.1], color: LEG },
      { shape: 'cylinder', pos: [0.5, 0.03, 0.5], size: [0.5, 0.06, 0.5], color: LEG },
    ],
  },
]
