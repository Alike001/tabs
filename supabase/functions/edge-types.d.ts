// Local type-check shim. The hosted runtime supplies Deno and resolves npm: imports.
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

declare module 'npm:@supabase/supabase-js@2.117.2' {
  export const createClient: (...args: any[]) => any;
}
