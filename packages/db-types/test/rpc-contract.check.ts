// Compile-time contract check, run by `tsc --noEmit` in CI (no runtime code).
// Fails the build when the zod RPC contracts and the SQL function signatures drift apart:
// same function names, and the same argument names for every function.
import type { z } from 'zod';
import type { rpcArgs as clientRpcArgs, serverRpcArgs } from '@family-checkin/contracts';
import type { PublicFunctions } from '../src';

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;

type Contracts = typeof clientRpcArgs & typeof serverRpcArgs;
type ContractNames = keyof Contracts;
type SqlNames = keyof PublicFunctions;

export type SameFunctions = Assert<Equal<ContractNames, SqlNames>>;

// No-argument functions: SQL types use Record<PropertyKey, never>, zod strictObject({}) an index
// signature. Both normalise to never.
type ArgKeys<A> = string extends keyof A ? never : keyof A;
type KeysMatch = {
  [N in ContractNames & SqlNames]: Equal<
    ArgKeys<z.input<Contracts[N]>>,
    ArgKeys<PublicFunctions[N]['Args']>
  >;
};
export type SameArgs = Assert<Equal<KeysMatch[keyof KeysMatch], true>>;
