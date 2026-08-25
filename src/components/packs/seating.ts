import type { Component } from '../types'

const FRAME = '#8b8f96'
const FABRIC = '#3b4654'
const WOOD = '#9b7b52'

export const SEATING: Component[] = [
  {
    id: 'office-chair',
    label: 'Office chair',
    category: 'seating',
    size: [1, 1, 1],
    solid: true,
    author: 'core',
    tags: ['chair', 'swivel', 'task'],
    kind: 'parts',
    parts: [
      { shape: 'cylinder', pos: [0.5, 0.04, 0.5], size: [0.6, 0.08, 0.6], color: FRAME },
      { shape: 'cylinder', pos: [0.5, 0.26, 0.5], size: [0.1, 0.36, 0.1], color: FRAME },
      { shape: 'box', pos: [0.5, 0.48, 0.5], size: [0.52, 0.1, 0.52], color: FABRIC },
      { shape: 'box', pos: [0.5, 0.74, 0.24], size: [0.5, 0.44, 0.09], color: FABRIC },
      { shape: 'box', pos: [0.2, 0.6, 0.5], size: [0.07, 0.07, 0.36], color: FRAME },
      { shape: 'box', pos: [0.8, 0.6, 0.5], size: [0.07, 0.07, 0.36], color: FRAME },
    ],
  },
  {
    id: 'stool',
    label: 'Stool',
    category: 'seating',
    size: [1, 1, 1],
    solid: true,
    author: 'core',
    tags: ['chair', 'bar'],
    kind: 'parts',
    parts: [
      { shape: 'cylinder', pos: [0.5, 0.03, 0.5], size: [0.44, 0.06, 0.44], color: FRAME },
      { shape: 'cylinder', pos: [0.5, 0.3, 0.5], size: [0.08, 0.48, 0.08], color: FRAME },
      { shape: 'cylinder', pos: [0.5, 0.58, 0.5], size: [0.46, 0.1, 0.46], color: WOOD },
    ],
  },
  {
    id: 'sofa',
    label: 'Sofa',
    category: 'seating',
    size: [2, 1, 1],
    solid: true,
    author: 'core',
    tags: ['lounge', 'couch', 'seating'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [1.0, 0.18, 0.55], size: [1.9, 0.36, 0.8], color: FABRIC },
      { shape: 'box', pos: [1.0, 0.52, 0.22], size: [1.9, 0.44, 0.16], color: FABRIC },
      { shape: 'box', pos: [0.11, 0.42, 0.55], size: [0.18, 0.5, 0.8], color: FABRIC },
      { shape: 'box', pos: [1.89, 0.42, 0.55], size: [0.18, 0.5, 0.8], color: FABRIC },
      { shape: 'box', pos: [0.6, 0.4, 0.6], size: [0.66, 0.12, 0.6], color: '#4a566a' },
      { shape: 'box', pos: [1.4, 0.4, 0.6], size: [0.66, 0.12, 0.6], color: '#4a566a' },
    ],
  },
  {
    id: 'bench',
    label: 'Bench',
    category: 'seating',
    size: [2, 1, 1],
    solid: true,
    author: 'core',
    tags: ['seating', 'waiting'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [1.0, 0.44, 0.5], size: [1.9, 0.1, 0.5], color: WOOD },
      { shape: 'box', pos: [0.22, 0.2, 0.5], size: [0.1, 0.4, 0.44], color: FRAME },
      { shape: 'box', pos: [1.78, 0.2, 0.5], size: [0.1, 0.4, 0.44], color: FRAME },
    ],
  },
]
