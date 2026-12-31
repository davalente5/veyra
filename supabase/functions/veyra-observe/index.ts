import { handle } from "./observe.mjs";
Deno.serve((req: Request) => handle(req, Deno.env.toObject()));
