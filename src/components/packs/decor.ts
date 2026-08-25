import type { Component } from '../types'

const LEAF = '#5f8f5a'
const POT = '#b3714f'

export const DECOR: Component[] = [
  {
    id: 'potted-plant',
    label: 'Potted plant',
    category: 'decor',
    size: [1, 1, 1],
    solid: true,
    author: 'core',
    tags: ['plant', 'green', 'tree'],
    kind: 'parts',
    parts: [
      { shape: 'cylinder', pos: [0.5, 0.14, 0.5], size: [0.44, 0.28, 0.44], color: POT },
      { shape: 'cylinder', pos: [0.5, 0.29, 0.5], size: [0.4, 0.04, 0.4], color: '#4a3b2f' },
      { shape: 'cylinder', pos: [0.5, 0.45, 0.5], size: [0.06, 0.3, 0.06], color: '#6b7c4a' },
      { shape: 'sphere', pos: [0.5, 0.68, 0.5], size: [0.5, 0.5, 0.5], color: LEAF },
      { shape: 'sphere', pos: [0.32, 0.56, 0.58], size: [0.3, 0.3, 0.3], color: '#6d9c63' },
      { shape: 'sphere', pos: [0.68, 0.58, 0.42], size: [0.28, 0.28, 0.28], color: '#557f52' },
    ],
  },
  {
    id: 'rug',
    label: 'Rug',
    category: 'decor',
    // The only piece so far that you can walk over. Solidity is per component,
    // so this needs no special case anywhere else.
    size: [2, 1, 2],
    solid: false,
    author: 'core',
    tags: ['floor', 'carpet', 'soft'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [1.0, 0.015, 1.0], size: [1.9, 0.03, 1.9], color: '#9a5f5a' },
      { shape: 'box', pos: [1.0, 0.02, 1.0], size: [1.5, 0.03, 1.5], color: '#b0736c' },
      { shape: 'box', pos: [1.0, 0.025, 1.0], size: [0.9, 0.03, 0.9], color: '#c98d80' },
    ],
  },
  {
    id: 'whiteboard',
    label: 'Whiteboard',
    category: 'decor',
    size: [2, 1, 1],
    solid: false,
    author: 'core',
    tags: ['board', 'meeting', 'wall'],
    kind: 'parts',
    parts: [
      { shape: 'box', pos: [1.0, 0.52, 0.1], size: [1.86, 0.94, 0.06], color: '#8f969e' },
      { shape: 'box', pos: [1.0, 0.52, 0.15], size: [1.74, 0.82, 0.02], color: '#f3f2ee' },
      { shape: 'box', pos: [1.0, 0.12, 0.16], size: [1.5, 0.04, 0.1], color: '#8f969e' },
    ],
  },
  {
    id: 'floor-lamp',
    label: 'Floor lamp',
    category: 'decor',
    size: [1, 2, 1],
    solid: true,
    author: 'core',
    tags: ['lamp', 'light'],
    kind: 'parts',
    parts: [
      { shape: 'cylinder', pos: [0.5, 0.03, 0.5], size: [0.4, 0.06, 0.4], color: '#6f7681' },
      { shape: 'cylinder', pos: [0.5, 0.8, 0.5], size: [0.06, 1.5, 0.06], color: '#8b8f96' },
      { shape: 'cylinder', pos: [0.5, 1.75, 0.5], size: [0.56, 0.4, 0.56], color: '#efe4c8' },
    ],
  },
]
