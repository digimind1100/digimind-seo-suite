export class SystemClock {
  now() {
    return new Date();
  }

  isoNow() {
    return this.now().toISOString();
  }
}

export class FixedClock {
  constructor(value = '2026-09-09T00:00:00.000Z') {
    this.current = new Date(value);
  }

  now() {
    return new Date(this.current);
  }

  isoNow() {
    return this.now().toISOString();
  }

  set(value) {
    this.current = new Date(value);
    return this;
  }

  advance(ms) {
    this.current = new Date(this.current.getTime() + ms);
    return this;
  }
}
