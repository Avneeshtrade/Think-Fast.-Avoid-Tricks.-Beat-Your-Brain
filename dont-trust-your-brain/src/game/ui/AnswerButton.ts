import Phaser from 'phaser';
import { PALETTE } from '../config/gameConfig';
import { addText, hex } from './text';

export type AnswerButtonState = 'idle' | 'hover' | 'correct' | 'wrong' | 'dimmed';

/**
 * A neon answer button drawn with Phaser graphics.
 * Uses pointerdown (not pointerup) so taps register instantly on mobile.
 */
export class AnswerButton extends Phaser.GameObjects.Container {
  readonly option: string;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly badge: Phaser.GameObjects.Text;
  private readonly label: Phaser.GameObjects.Text;
  private readonly boxWidth: number;
  private readonly boxHeight: number;
  private enabled = true;
  private visualState: AnswerButtonState = 'idle';

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    width: number,
    height: number,
    badgeLetter: string,
    option: string,
    onSelect: (button: AnswerButton) => void,
  ) {
    super(scene, x, y);
    this.option = option;
    this.boxWidth = width;
    this.boxHeight = height;

    this.bg = scene.add.graphics();
    this.badge = addText(scene, -width / 2 + 34, 0, badgeLetter, {
      fontSize: '22px',
      fontStyle: '700',
      color: hex(PALETTE.cyan),
    }).setOrigin(0.5);

    const fontSize = option.length > 40 ? 18 : option.length > 18 ? 22 : option.length > 12 ? 25 : 28;
    this.label = addText(scene, 18, 0, option, {
      fontSize: `${fontSize}px`,
      fontStyle: '600',
      align: 'center',
      wordWrap: { width: width - 96, useAdvancedWrap: true },
    }).setOrigin(0.5);

    this.add([this.bg, this.badge, this.label]);
    this.setSize(width, height);
    this.setInteractive({ useHandCursor: true });

    this.on(Phaser.Input.Events.POINTER_OVER, () => {
      if (this.enabled) this.setVisualState('hover');
    });
    this.on(Phaser.Input.Events.POINTER_OUT, () => {
      if (this.enabled) this.setVisualState('idle');
    });
    this.on(Phaser.Input.Events.POINTER_DOWN, () => {
      if (this.enabled) onSelect(this);
    });

    this.draw();
    scene.add.existing(this);
  }

  disable(): void {
    this.enabled = false;
    this.disableInteractive();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  setVisualState(state: AnswerButtonState): void {
    this.visualState = state;
    this.draw();
  }

  private draw(): void {
    const w = this.boxWidth;
    const h = this.boxHeight;
    const radius = 20;
    let fill: number = PALETTE.panel;
    let stroke: number = PALETTE.purple;
    let strokeAlpha = 0.55;
    let glowAlpha = 0;
    let alpha = 1;

    switch (this.visualState) {
      case 'hover':
        fill = PALETTE.panelHover;
        stroke = PALETTE.cyan;
        strokeAlpha = 1;
        glowAlpha = 0.18;
        break;
      case 'correct':
        fill = 0x064e3b;
        stroke = PALETTE.success;
        strokeAlpha = 1;
        glowAlpha = 0.35;
        break;
      case 'wrong':
        fill = 0x5b1220;
        stroke = PALETTE.danger;
        strokeAlpha = 1;
        glowAlpha = 0.3;
        break;
      case 'dimmed':
        alpha = 0.4;
        break;
      case 'idle':
        break;
    }

    this.bg.clear();
    if (glowAlpha > 0) {
      this.bg.fillStyle(stroke, glowAlpha);
      this.bg.fillRoundedRect(-w / 2 - 6, -h / 2 - 6, w + 12, h + 12, radius + 6);
    }
    this.bg.fillStyle(fill, 1);
    this.bg.fillRoundedRect(-w / 2, -h / 2, w, h, radius);
    this.bg.lineStyle(3, stroke, strokeAlpha);
    this.bg.strokeRoundedRect(-w / 2, -h / 2, w, h, radius);

    // Letter badge
    this.bg.fillStyle(0x0b0618, 0.85);
    this.bg.fillCircle(-w / 2 + 34, 0, 20);
    this.bg.lineStyle(2, stroke, strokeAlpha);
    this.bg.strokeCircle(-w / 2 + 34, 0, 20);

    const badgeColor = this.visualState === 'correct' ? PALETTE.success : this.visualState === 'wrong' ? PALETTE.danger : PALETTE.cyan;
    this.badge.setColor(hex(badgeColor));
    this.setAlpha(alpha);
  }
}
