import { NextResponse } from "next/server";

import { store } from "@/lib/store/memory";

export const runtime = "nodejs";

export async function GET() {
  const jobs = store.listJobs();
  return NextResponse.json({ jobs });
}
