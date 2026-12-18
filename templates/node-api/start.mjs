import { app } from "./dist/index.js";
await app.listen({ port: Number(process.env.PORT || 3000), host: "127.0.0.1" });
