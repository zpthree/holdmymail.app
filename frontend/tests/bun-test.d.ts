declare module "bun:test" {
  export function describe(label: string, fn: () => void): void;
  export function it(label: string, fn: () => void | Promise<void>): void;
  export function expect(value: unknown): {
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toContain(expected: unknown): void;
    toBeLessThan(expected: number): void;
    not: {
      toContain(expected: unknown): void;
      toBe(expected: unknown): void;
    };
  };
}
