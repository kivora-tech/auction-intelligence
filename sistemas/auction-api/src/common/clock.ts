/** Porta de saída: o relógio (trocável nos testes). */
export interface Clock {
  /** Agora, como `Date`. */
  now(): Date;
}

export const CLOCK = Symbol('CLOCK');

/** `AAAA-MM-DDTHH:MM:SS` na hora local (mesmo formato que o Python gravava). */
export function isoLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** `AAAA-MM-DD` na hora local. */
export function dataLocal(d: Date): string {
  return isoLocal(d).slice(0, 10);
}

export const systemClock: Clock = { now: () => new Date() };
