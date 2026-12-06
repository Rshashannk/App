export type { Database, Json } from './database';
import type { Database } from './database';

export type PublicFunctions = Database['public']['Functions'];
export type RpcName = keyof PublicFunctions;
export type RpcArgs<N extends RpcName> = PublicFunctions[N]['Args'];
export type Row<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
