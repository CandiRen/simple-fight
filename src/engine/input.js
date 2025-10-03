export class InputManager {
  constructor() {
    this.keysDown = new Set();
    this.justPressed = new Set();
    this.listeners = new Map();

    window.addEventListener('keydown', (event) => {
      if (event.repeat) return;
      if (CONTROL_KEYS.has(event.code)) {
        event.preventDefault();
      }
      this.keysDown.add(event.code);
      this.justPressed.add(event.code);
      this.#emit(event.code, true);
    });

    window.addEventListener('keyup', (event) => {
      if (CONTROL_KEYS.has(event.code)) {
        event.preventDefault();
      }
      this.keysDown.delete(event.code);
      this.justPressed.delete(event.code);
      this.#emit(event.code, false);
    });
  }

  isDown(code) {
    return this.keysDown.has(code);
  }

  consumePress(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  frameReset() {
    this.justPressed.clear();
  }

  getDirectionalState({ facingLeft }) {
    const left = this.isDown('KeyA');
    const right = this.isDown('KeyD');
    const up = this.isDown('KeyW');
    const down = this.isDown('KeyS');

    return {
      left,
      right,
      up,
      down,
      forward: facingLeft ? left : right,
      back: facingLeft ? right : left,
    };
  }

  #emit(code, isDown) {
    const handlers = this.listeners.get(code);
    if (!handlers) return;
    handlers.forEach((fn) => fn(isDown));
  }

  on(code, fn) {
    if (!this.listeners.has(code)) {
      this.listeners.set(code, new Set());
    }
    this.listeners.get(code).add(fn);
    return () => this.off(code, fn);
  }

  off(code, fn) {
    const handlers = this.listeners.get(code);
    if (!handlers) return;
    handlers.delete(fn);
  }
}

const CONTROL_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyJ',
  'KeyK',
  'KeyL',
  'KeyU',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);
