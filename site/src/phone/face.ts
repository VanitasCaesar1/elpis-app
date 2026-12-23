// The one place the phone meets Persona.
import { Persona, type Mood } from '../persona/persona.ts'

export class Face {
  private readonly persona: Persona

  // The light behind her would be cut square by the edges of the box she ducks behind the bar in.
  constructor(host: HTMLElement) { this.persona = new Persona(host, { aura: false }) }

  feel(mood: Mood) { this.persona.mood = mood }
  lookAt(x: number, y: number) { this.persona.lookAt(x, y) }
  rest() { this.persona.rest() }
  wake() { this.persona.wake() }
  sleep() { this.persona.sleep() }
}
