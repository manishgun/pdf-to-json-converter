export class Logger {
  private enabled: boolean;
  private prefix: string;

  constructor(enabled: boolean, prefix = "[pdf-to-json]") {
    this.enabled = enabled;
    this.prefix = prefix;
  }

  log(msg: string, ...args: unknown[]): void {
    if (this.enabled) console.log(`${this.prefix} ${msg}`, ...args);
  }

  warn(msg: string, ...args: unknown[]): void {
    if (this.enabled) console.warn(`${this.prefix} ⚠ ${msg}`, ...args);
  }

  group(label: string): void {
    if (this.enabled) console.group(`${this.prefix} ${label}`);
  }

  groupEnd(): void {
    if (this.enabled) console.groupEnd();
  }
}
