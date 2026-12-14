import { parentPort, workerData } from "node:worker_threads";
import { prepareIndex } from "./load-index";
const { skills, file, digest } = workerData;
const data = prepareIndex(skills, file, digest);
parentPort!.postMessage(
  data,
  data.raw.byteLength >= 8192 ? [data.raw.buffer as ArrayBuffer] : [],
);
