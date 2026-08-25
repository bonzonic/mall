import type { Component } from '../types'

const METAL = '#a9aeb5'
const DARK = '#6f7681'
const SHELF = '#b99a6f'

export const STORAGE: Component[] = [
  {
    id: 'filing-cabinet',
    label: 'Filing cabinet',
    category: 'storage',
    size: [1, 1, 1],
    solid: true,
    author: 'core',
    tags: ['cabinet', 'drawers', 'office'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [0.5, 0.4, 0.5], size: [0.72, 0.8, 0.66], color: METAL },
      { shape: 'box', pos: [0.5, 0.17, 0.845], size: [0.62, 0.2, 0.03], color: DARK },
      { shape: 'box', pos: [0.5, 0.4, 0.845], size: [0.62, 0.2, 0.03], color: DARK },
      { shape: 'box', pos: [0.5, 0.63, 0.845], size: [0.62, 0.2, 0.03], color: DARK },
    ],
  },
  {
    id: 'bookshelf',
    label: 'Bookshelf',
    category: 'storage',
    size: [1, 2, 1],
    solid: true,
    author: 'core',
    tags: ['shelf', 'books', 'storage'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [0.08, 1.0, 0.5], size: [0.08, 2.0, 0.6], color: SHELF },
      { shape: 'box', pos: [0.92, 1.0, 0.5], size: [0.08, 2.0, 0.6], color: SHELF },
      { shape: 'box', pos: [0.5, 0.22, 0.5], size: [0.8, 0.06, 0.6], color: SHELF },
      { shape: 'box', pos: [0.5, 0.82, 0.5], size: [0.8, 0.06, 0.6], color: SHELF },
      { shape: 'box', pos: [0.5, 1.42, 0.5], size: [0.8, 0.06, 0.6], color: SHELF },
      { shape: 'box', pos: [0.5, 1.97, 0.5], size: [0.8, 0.06, 0.6], color: SHELF },
      { shape: 'box', pos: [0.5, 1.0, 0.79], size: [0.8, 2.0, 0.03], color: '#8a7050' },
      { shape: 'box', pos: [0.4, 0.5, 0.42], size: [0.44, 0.5, 0.32], color: '#7f5a4c' },
      { shape: 'box', pos: [0.58, 1.1, 0.42], size: [0.36, 0.5, 0.3], color: '#4a6a75' },
    ],
  },
  {
    id: 'locker',
    label: 'Locker',
    category: 'storage',
    size: [1, 2, 1],
    solid: true,
    author: 'core',
    tags: ['locker', 'storage'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [0.5, 1.0, 0.5], size: [0.76, 2.0, 0.62], color: '#7f97a6' },
      { shape: 'box', pos: [0.5, 1.0, 0.815], size: [0.03, 2.0, 0.03], color: DARK },
      { shape: 'box', pos: [0.3, 1.55, 0.815], size: [0.24, 0.05, 0.03], color: DARK },
      { shape: 'box', pos: [0.7, 1.55, 0.815], size: [0.24, 0.05, 0.03], color: DARK },
      { shape: 'box', pos: [0.68, 0.95, 0.815], size: [0.06, 0.14, 0.03], color: METAL },
    ],
  },
]
