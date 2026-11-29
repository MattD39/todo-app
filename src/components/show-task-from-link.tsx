"use client";

// Opened from a reminder ("/?show=<task id>", see src/lib/show-task.ts): once
// the screen has loaded, highlight the task, send you to the screen it's on,
// or say it's already done. Then take ?show= out of the address bar, so a
// refresh or coming back later doesn't do it again.

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { SHOW_PARAM, type ShowDecision } from "@/lib/show-task";
import { showAddedTask } from "./added-glow";
import { useToast } from "./task-editor";

export function ShowTaskFromLink({ taskId, decision }: { taskId: string; decision: ShowDecision }) {
  const router = useRouter();
  const toast = useToast();
  const done = useRef(false); // once per visit (React may run effects twice while developing)

  useEffect(() => {
    if (done.current) return;
    done.current = true;

    if (decision.kind === "go") {
      router.replace(`${decision.path}?${SHOW_PARAM}=${encodeURIComponent(taskId)}`);
      return;
    }

    const url = new URL(window.location.href);
    url.searchParams.delete(SHOW_PARAM);
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);

    if (decision.kind === "gone") toast("That task is already done or deleted", undefined, 3000);
    else showAddedTask(taskId, () => toast("Couldn't find that task on this screen", undefined, 3000));
  }, [decision, taskId, router, toast]);

  return null;
}
