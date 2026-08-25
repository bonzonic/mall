import type { Component } from '../types'

const SHELL = '#3c4451'
const SCREEN = '#22303c'
const LIGHT = '#d9dee4'

export const TECH: Component[] = [
  {
    id: 'monitor',
    label: 'Monitor',
    category: 'tech',
    size: [1, 1, 1],
    solid: false,
    author: 'core',
    tags: ['screen', 'display', 'desk'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [0.5, 0.03, 0.55], size: [0.44, 0.05, 0.28], color: SHELL },
      { shape: 'box', pos: [0.5, 0.2, 0.55], size: [0.08, 0.3, 0.08], color: SHELL },
      { shape: 'box', pos: [0.5, 0.58, 0.55], size: [0.86, 0.5, 0.05], color: SHELL },
      { shape: 'box', pos: [0.5, 0.59, 0.52], size: [0.78, 0.42, 0.02], color: SCREEN },
    ],
  },
  {
    id: 'pc-tower',
    label: 'PC tower',
    category: 'tech',
    size: [1, 1, 1],
    solid: true,
    author: 'core',
    tags: ['computer', 'desktop'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [0.5, 0.42, 0.5], size: [0.4, 0.84, 0.72], color: SHELL },
      { shape: 'box', pos: [0.5, 0.7, 0.865], size: [0.3, 0.16, 0.02], color: '#2a313b' },
      { shape: 'box', pos: [0.62, 0.24, 0.865], size: [0.05, 0.05, 0.02], color: '#5fc08a' },
    ],
  },
  {
    id: 'printer',
    label: 'Printer',
    category: 'tech',
    size: [1, 1, 1],
    solid: true,
    author: 'core',
    tags: ['printer', 'copier', 'office'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [0.5, 0.26, 0.5], size: [0.82, 0.52, 0.7], color: LIGHT },
      { shape: 'box', pos: [0.5, 0.56, 0.5], size: [0.7, 0.1, 0.6], color: '#b9bfc6' },
      { shape: 'box', pos: [0.5, 0.42, 0.86], size: [0.6, 0.04, 0.14], color: '#8f969e' },
      { shape: 'box', pos: [0.22, 0.56, 0.2], size: [0.16, 0.06, 0.1], color: '#5fc08a' },
    ],
  },
  {
    id: 'wall-tv',
    label: 'Wall TV',
    category: 'tech',
    size: [2, 1, 1],
    solid: false,
    author: 'core',
    tags: ['screen', 'display', 'signage'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [1.0, 0.54, 0.12], size: [1.8, 0.88, 0.07], color: SHELL },
      { shape: 'box', pos: [1.0, 0.54, 0.17], size: [1.7, 0.78, 0.02], color: SCREEN },
    ],
  },
]
