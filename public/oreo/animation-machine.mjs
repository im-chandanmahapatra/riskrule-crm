export const catalogue = {
  blink: [0, 0.22, 3],
  doubleBlink: [0, 0.48, 8],
  breathe: [0, 3, 20],
  wave: [2, 2.2, 30],
  nod: [2, 1.2, 3],
  smile: [1, 2.4, 20],
  laugh: [2, 2.2, 25],
  lookAround: [1, 2.6, 15],
  wakeup: [3, 1.8, 10],
  thinking: [2, 2.8, 3],
  listening: [4, 60, 0],
  speaking: [3, 30, 0],
  happy: [2, 1.6, 5],
  concerned: [3, 1.8, 10],
  recovery: [3, 1.8, 8],
  surprised: [2, 1.1, 10],
  sleepy: [1, 4.0, 10],
  focus: [5, 3600, 0],
  celebrate: [2, 2.5, 30],
  point: [2, 2.2, 3],
  reminder: [2, 1.8, 15],
  drag: [4, 30, 0],
  stretch: [1, 3.2, 30],
  curious: [2, 2.0, 8],
  playful: [2, 2.0, 20],
  calm: [1, 0.4, 0]
};

export class AnimationMachine {
  constructor(clock = () => performance.now() / 1000) {
    this.clock = clock;
    this.state = 'calm';
    this.until = 0;
    this.last = new Map();
  }

  request(name, { force = false } = {}) {
    if (!Object.hasOwn(catalogue, name)) return false;
    const spec = catalogue[name];
    const t = this.clock();
    if (
      !force &&
      ((this.until > t && catalogue[this.state][0] > spec[0]) ||
        t - (this.last.get(name) ?? -Infinity) < spec[2])
    ) {
      return false;
    }
    this.state = name;
    this.until = t + spec[1];
    this.last.set(name, t);
    return true;
  }

  tick() {
    if (this.clock() > this.until) this.state = 'calm';
    return this.state;
  }
}
