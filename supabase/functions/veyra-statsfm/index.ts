import { handle } from "./gapfill.mjs";
Deno.serve((req: Request) => handle(req, Deno.env.toObject()));
