import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync((process.env.DATA_DIR || "data") + "/live.sqlite");
if (
  !db
    .prepare("UPDATE users SET role='admin' WHERE email=?")
    .run((process.argv[2] || "").toLowerCase()).changes
)
  throw Error("Supply an existing account email");
