import Phaser from 'phaser';
import { FONT_FAMILY } from '../config/gameConfig';

/** Render text at device pixel ratio (capped) so it stays crisp when the canvas is scaled. */
const TEXT_RESOLUTION = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);

export function addText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  content: string,
  style: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.GameObjects.Text {
  const text = scene.add.text(x, y, content, {
    fontFamily: FONT_FAMILY,
    color: '#f5f3ff',
    fontSize: '28px',
    ...style,
  });
  text.setResolution(TEXT_RESOLUTION);
  return text;
}

export function hex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
