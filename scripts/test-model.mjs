import { chat } from "../dist/inference/chat.js";
const result = await chat(
  { text: "Reply with the single word READY" },
  new AbortController().signal,
);
console.log(JSON.stringify(result, null, 2));
if (!/^ready[.!]?$/i.test(result.answer.trim()))
  throw Error("Model did not follow the readiness instruction.");
