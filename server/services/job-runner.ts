/**
 * The server's one job runner. Each kind of job is registered where its work
 * lives (server/index.ts wires them up at startup); routes add jobs here.
 */
import { storage } from "../storage";
import { JobRunner } from "./jobs";

export const jobRunner = new JobRunner(storage, {});
