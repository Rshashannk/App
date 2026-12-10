import type { en } from './en';

/** The shape of the English catalogue with literal types widened, so translations type-check. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : T extends readonly string[]
      ? readonly string[]
      : { readonly [K in keyof T]: Widen<T[K]> };

export type Strings = Widen<typeof en>;
