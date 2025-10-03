export class PlayerController {
  constructor(inputManager) {
    this.input = inputManager;
  }

  read({ fighter }) {
    const directional = this.input.getDirectionalState({ facingLeft: fighter.facingLeft });
    let moveX = 0;
    if (directional.left && !directional.right) moveX = -1;
    if (directional.right && !directional.left) moveX = 1;

    const jump = directional.up;
    const crouch = directional.down;
    const blockHeld = this.input.isDown('KeyL');

    const punch = this.input.consumePress('KeyJ');
    const kick = this.input.consumePress('KeyK');
    const specialKey = this.input.consumePress('KeyU');
    const triggerSpecial = specialKey && directional.down && directional.forward;

    return {
      moveX,
      jump,
      crouch,
      punch,
      kick,
      blockHeld,
      triggerSpecial,
      directional,
    };
  }
}
