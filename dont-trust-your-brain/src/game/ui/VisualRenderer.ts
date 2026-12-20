import Phaser from 'phaser';
import { COLOR_VALUES, PALETTE } from '../config/gameConfig';
import type { QuestionVisual, ShapeItem } from '../types/game.types';
import { addText, hex } from './text';

export interface VisualArea {
  centerX: number;
  top: number;
  width: number;
  height: number;
}

const MONO = '"Courier New", Consolas, monospace';

/**
 * Draws question visuals (shape grids, hidden letters, Stroop words and
 * classic optical illusions) procedurally into a container. No image assets
 * are needed, so the game stays light and works offline.
 */
export function renderVisual(
  scene: Phaser.Scene,
  visual: QuestionVisual,
  area: VisualArea,
): Phaser.GameObjects.Container {
  const container = scene.add.container(0, 0);
  const g = scene.add.graphics();
  container.add(g);

  const left = area.centerX - area.width / 2;
  const midY = area.top + area.height / 2;

  switch (visual.kind) {
    case 'shapes':
      drawShapeGrid(g, visual.shapes, area);
      break;

    case 'oddOneOut': {
      const lines: string[] = [];
      for (let r = 0; r < visual.rows; r += 1) {
        const row: string[] = [];
        for (let c = 0; c < visual.cols; c += 1) {
          row.push(r * visual.cols + c === visual.oddIndex ? visual.odd : visual.base);
        }
        lines.push(row.join(' '));
      }
      const charsPerLine = visual.cols * 2 - 1;
      const fontSize = Math.min(58, Math.floor(area.width / (charsPerLine * 0.62)), Math.floor(area.height / (visual.rows * 1.25)));
      container.add(
        addText(scene, area.centerX, midY, lines.join('\n'), {
          fontFamily: MONO,
          fontSize: `${fontSize}px`,
          fontStyle: '700',
          color: '#e9d5ff',
          align: 'center',
        }).setOrigin(0.5),
      );
      break;
    }

    case 'text': {
      const longest = Math.max(...visual.lines.map((line) => line.length));
      const fontSize = Math.min(48, Math.floor(area.width / (longest * 0.62)));
      g.fillStyle(0xfdf4ff, 0.95);
      g.fillRoundedRect(left + 10, area.top + 10, area.width - 20, area.height - 20, 18);
      container.add(
        addText(scene, area.centerX, midY, visual.lines.join('\n'), {
          fontFamily: MONO,
          fontSize: `${fontSize}px`,
          fontStyle: '700',
          color: '#1e1b4b',
          align: 'center',
          lineSpacing: 8,
        }).setOrigin(0.5),
      );
      break;
    }

    case 'stroop':
      container.add(
        addText(scene, area.centerX, midY, visual.word, {
          fontSize: '108px',
          fontStyle: '800',
          color: hex(COLOR_VALUES[visual.ink]),
        }).setOrigin(0.5),
      );
      break;

    case 'mullerLyer': {
      // Top shaft has outward "tails" (looks longer); bottom has arrowheads (looks shorter).
      const base = 340;
      const fin = 42;
      const topY = area.top + area.height * 0.3;
      const bottomY = area.top + area.height * 0.72;
      g.lineStyle(7, PALETTE.cyan, 1);
      drawShaft(g, area.centerX, topY, base, fin, 'tails');
      g.lineStyle(7, PALETTE.pink, 1);
      drawShaft(g, area.centerX, bottomY, base * visual.bottomScale, fin, 'heads');
      break;
    }

    case 'ebbinghaus': {
      const centerR = 38;
      const leftX = area.centerX - 175;
      const rightX = area.centerX + 135;
      // Left: centre circle surrounded by small circles (looks bigger).
      drawRing(g, leftX, midY, 6, centerR + 34, 15, PALETTE.muted);
      g.fillStyle(COLOR_VALUES.orange, 1);
      g.fillCircle(leftX, midY, centerR);
      // Right: centre circle surrounded by large circles (looks smaller).
      const rightR = centerR * visual.rightScale;
      drawRing(g, rightX, midY, 6, rightR + 56, 44, PALETTE.muted);
      g.fillStyle(COLOR_VALUES.orange, 1);
      g.fillCircle(rightX, midY, rightR);
      break;
    }

    case 'ponzo': {
      const bottom = area.top + area.height - 10;
      const top = area.top + 10;
      g.lineStyle(6, PALETTE.muted, 1);
      g.lineBetween(area.centerX - 230, bottom, area.centerX - 30, top);
      g.lineBetween(area.centerX + 230, bottom, area.centerX + 30, top);
      // Railway sleepers for depth.
      g.lineStyle(3, PALETTE.muted, 0.45);
      for (let i = 1; i <= 6; i += 1) {
        const t = i / 7;
        const y = top + (bottom - top) * t;
        const half = 30 + 200 * t;
        g.lineBetween(area.centerX - half, y, area.centerX + half, y);
      }
      const barLength = 130;
      g.fillStyle(COLOR_VALUES.yellow, 1);
      g.fillRect(area.centerX - barLength / 2, area.top + area.height * 0.28 - 7, barLength, 14);
      g.fillRect(area.centerX - barLength / 2, area.top + area.height * 0.78 - 7, barLength, 14);
      break;
    }

    case 'verticalHorizontal': {
      const length = 250;
      const baseY = area.top + area.height - 30;
      g.lineStyle(8, PALETTE.cyan, 1);
      g.lineBetween(area.centerX - length / 2, baseY, area.centerX + length / 2, baseY);
      g.lineStyle(8, PALETTE.pink, 1);
      g.lineBetween(area.centerX, baseY, area.centerX, baseY - length);
      break;
    }

    case 'contrast': {
      const size = 270;
      const inner = 100;
      const gap = 30;
      const lx = area.centerX - gap / 2 - size;
      const rx = area.centerX + gap / 2;
      const y = midY - size / 2;
      g.fillStyle(0x0a0a0a, 1);
      g.fillRect(lx, y, size, size);
      g.fillStyle(0xf2f2f2, 1);
      g.fillRect(rx, y, size, size);
      g.fillStyle(0x808080, 1);
      g.fillRect(lx + (size - inner) / 2, y + (size - inner) / 2, inner, inner);
      g.fillRect(rx + (size - inner) / 2, y + (size - inner) / 2, inner, inner);
      break;
    }

    case 'scintillatingGrid': {
      const size = 300;
      const x0 = area.centerX - size / 2;
      const y0 = midY - size / 2;
      const spacing = size / 5;
      g.fillStyle(0x000000, 1);
      g.fillRect(x0, y0, size, size);
      g.fillStyle(0x6b6b6b, 1);
      for (let i = 1; i <= 4; i += 1) {
        g.fillRect(x0 + i * spacing - 5, y0, 10, size);
        g.fillRect(x0, y0 + i * spacing - 5, size, 10);
      }
      g.fillStyle(0xffffff, 1);
      for (let i = 1; i <= 4; i += 1) {
        for (let j = 1; j <= 4; j += 1) {
          g.fillCircle(x0 + i * spacing, y0 + j * spacing, 8);
        }
      }
      break;
    }

    case 'cafeWall': {
      const rows = 6;
      const tileW = 64;
      const tileH = 44;
      const mortar = 4;
      const width = area.width;
      const height = rows * tileH + (rows + 1) * mortar;
      const y0 = midY - height / 2;
      const offsets = [0, 16, 32, 16, 0, 16];
      g.fillStyle(0x8a8a8a, 1);
      g.fillRect(left, y0, width, height);
      for (let r = 0; r < rows; r += 1) {
        const y = y0 + mortar + r * (tileH + mortar);
        g.fillStyle(0xffffff, 1);
        g.fillRect(left, y, width, tileH);
        g.fillStyle(0x000000, 1);
        // Black tiles every other slot, shifted by the row offset; clipped to the area.
        for (let x = left - tileW * 2 + offsets[r]; x < left + width; x += tileW * 2) {
          const start = Math.max(x, left);
          const end = Math.min(x + tileW, left + width);
          if (end > start) g.fillRect(start, y, end - start, tileH);
        }
      }
      break;
    }
  }

  return container;
}

function drawShapeGrid(g: Phaser.GameObjects.Graphics, shapes: ShapeItem[], area: VisualArea): void {
  const n = shapes.length;
  const cols = n <= 4 ? n : n <= 6 ? 3 : n === 9 ? 3 : 4;
  const rows = Math.ceil(n / cols);
  const cell = Math.min(area.width / cols, area.height / rows, 130);
  const gridW = cell * cols;
  const gridH = cell * rows;
  const x0 = area.centerX - gridW / 2;
  const y0 = area.top + (area.height - gridH) / 2;
  const r = cell * 0.33;

  shapes.forEach((item, index) => {
    const row = Math.floor(index / cols);
    // Centre the last row if it is not full.
    const itemsInRow = row === rows - 1 ? n - row * cols : cols;
    const offset = ((cols - itemsInRow) * cell) / 2;
    const cx = x0 + offset + (index % cols) * cell + cell / 2;
    const cy = y0 + row * cell + cell / 2;
    g.fillStyle(COLOR_VALUES[item.color], 1);
    switch (item.shape) {
      case 'circle':
        g.fillCircle(cx, cy, r);
        break;
      case 'square':
        g.fillRect(cx - r * 0.9, cy - r * 0.9, r * 1.8, r * 1.8);
        break;
      case 'triangle':
        g.fillTriangle(cx, cy - r * 1.05, cx - r * 1.05, cy + r * 0.85, cx + r * 1.05, cy + r * 0.85);
        break;
      case 'star':
        g.fillPoints(starPoints(cx, cy, r * 1.1, r * 0.48), true);
        break;
    }
  });
}

function starPoints(cx: number, cy: number, outer: number, inner: number): Phaser.Math.Vector2[] {
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push(new Phaser.Math.Vector2(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius));
  }
  return points;
}

function drawShaft(
  g: Phaser.GameObjects.Graphics,
  centerX: number,
  y: number,
  length: number,
  fin: number,
  style: 'heads' | 'tails',
): void {
  const x0 = centerX - length / 2;
  const x1 = centerX + length / 2;
  g.lineBetween(x0, y, x1, y);
  const dir = style === 'heads' ? 1 : -1;
  g.lineBetween(x0, y, x0 + dir * fin, y - fin);
  g.lineBetween(x0, y, x0 + dir * fin, y + fin);
  g.lineBetween(x1, y, x1 - dir * fin, y - fin);
  g.lineBetween(x1, y, x1 - dir * fin, y + fin);
}

function drawRing(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  count: number,
  distance: number,
  radius: number,
  color: number,
): void {
  g.fillStyle(color, 0.85);
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    g.fillCircle(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, radius);
  }
}
