import { handle } from "./capture.mjs";
Deno.serve((req: Request) => handle(req, Deno.env.toObject()));
