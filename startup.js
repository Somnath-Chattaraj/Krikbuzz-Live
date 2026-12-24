// Mounted disks can hide the ownership set by the image. Drop privileges
// before loading the application or opening any network listeners.
import { mkdirSync, chownSync } from "node:fs";
if (process.getuid() === 0) {
  const dir = process.env.DATA_DIR;
  mkdirSync(dir, { recursive: true });
  chownSync(dir, 1000, 1000);
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
}
await import("./server.js");
