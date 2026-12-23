import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  BellRing,
  Radio,
  MessageCircle,
  ChartNoAxesColumn,
  Trophy,
  Target,
  Sparkles,
  SendHorizontal,
  Mic,
  X,
  LogOut,
  LockKeyhole,
  Check,
  Activity,
  MessagesSquare,
} from "lucide-react";
import "@fontsource-variable/manrope/index.css";
import "@fontsource-variable/space-grotesk/index.css";
import "./style.css";
import Stadium from "./Stadium";
import { windowFor, teams, buckets, points } from "../game";
const base = "/api/matches/demo/";
async function api(path, body) {
  let r = await fetch(path.startsWith("/") ? path : base + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + (localStorage.token || ""),
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return;
  let d = await r.json();
  if (!r.ok) throw Error(d.error || "Unable to connect");
  return d;
}
const short = ["IND", "AUS"];
