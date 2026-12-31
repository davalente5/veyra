import { handle } from "./collect.mjs";
Deno.serve((req: Request) => handle(req, Deno.env.toObject()));
