import { handle } from "./lastfm.mjs";
Deno.serve((req: Request) => handle(req, Deno.env.toObject()));
