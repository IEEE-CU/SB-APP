import { Check } from "lucide-react";
import { frame, type ModuleKey } from "@/components/landing/data";
import { Pill } from "@/components/landing/Pill";

export function ModulePanel({ module }: { module: ModuleKey }) {
  if (module === "events") {
    return (
      <ul className={`${frame} divide-y divide-hairline`}>
        {[
          ["Technical talk", "12 Feb, Seminar hall", "Published"],
          ["Branch orientation", "3 Mar, Auditorium", "Draft"],
          ["Workshop series", "21 Mar, Lab 2", "Draft"],
        ].map(([name, meta, status]) => (
          <li
            key={name}
            className="flex items-center justify-between gap-3 px-4 py-3.5"
          >
            <div>
              <p className="text-body-sm font-medium">{name}</p>
              <p className="text-caption text-ink-muted">{meta}</p>
            </div>
            <Pill tone={status === "Draft" ? "muted" : "primary"}>
              {status}
            </Pill>
          </li>
        ))}
      </ul>
    );
  }
  if (module === "reports") {
    return (
      <div className={`${frame} p-4`}>
        <p className="text-body-sm font-medium">Report: Technical talk</p>
        <ol className="mt-4 space-y-3">
          {[
            ["Draft", "Written by the secretary", true],
            ["Submitted", "Sent to the faculty advisor", true],
            ["Approved", "Waiting for the faculty advisor", false],
          ].map(([step, note, done]) => (
            <li key={step as string} className="flex items-center gap-3">
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-caption ${done ? "bg-primary text-on-primary" : "border border-dashed border-hairline text-ink-faint"}`}
              >
                {done ? <Check size={13} /> : ""}
              </span>
              <div>
                <p className="text-body-sm font-medium">{step}</p>
                <p className="text-caption text-ink-muted">{note}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  }
  if (module === "tasks") {
    return (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {[
          ["To do", ["Book the hall", "Send invites"]],
          ["In progress", ["Draft the report", "Print posters"]],
          ["Done", ["Confirm speaker"]],
        ].map(([column, cards]) => (
          <div
            key={column as string}
            className="rounded-xl border border-hairline bg-canvas-soft p-2"
          >
            <p className="mb-2 px-1 text-caption font-medium text-ink-muted">
              {column}
            </p>
            {(cards as string[]).map((card) => (
              <p
                key={card}
                className="mb-2 rounded-lg border border-hairline bg-surface px-2.5 py-2.5 text-body-sm"
              >
                {card}
              </p>
            ))}
          </div>
        ))}
      </div>
    );
  }
  if (module === "chat") {
    return (
      <div className={`${frame} flex flex-col gap-2.5 p-4 text-body-sm`}>
        <p className="text-caption font-medium text-ink-muted">
          # computer-society
        </p>
        <p className="w-fit max-w-[85%] rounded-xl rounded-bl-sm border border-hairline bg-canvas-soft px-3.5 py-2.5">
          Is the hall booked for Friday?
        </p>
        <p className="w-fit max-w-[85%] self-end rounded-xl rounded-br-sm bg-primary px-3.5 py-2.5 text-on-primary">
          Yes, confirmed.
        </p>
        <p className="w-fit max-w-[85%] rounded-xl rounded-bl-sm border border-hairline bg-canvas-soft px-3.5 py-2.5">
          I will send the poster tonight.
        </p>
      </div>
    );
  }
  if (module === "announcements") {
    return (
      <ul className={`${frame} divide-y divide-hairline`}>
        {[
          ["Orientation moved to the auditorium", "Everyone"],
          ["Officer meeting on Thursday", "Officers only"],
        ].map(([title, audience]) => (
          <li key={title} className="px-4 py-3.5">
            <p className="text-body-sm font-medium">{title}</p>
            <div className="mt-1.5">
              <Pill tone={audience === "Everyone" ? "primary" : "muted"}>
                {audience}
              </Pill>
            </div>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className={`${frame} overflow-hidden`}>
      <div className="grid grid-cols-[1fr_auto] bg-canvas-soft px-4 py-2 text-caption font-medium text-ink-muted">
        <span>Project</span>
        <span>Status</span>
      </div>
      {[
        ["Student scholarship", "Awarded"],
        ["Robotics workshop kit", "Proposed"],
      ].map(([name, status]) => (
        <div
          key={name}
          className="grid grid-cols-[1fr_auto] items-center border-t border-hairline px-4 py-3.5 text-body-sm"
        >
          {name}
          <Pill tone={status === "Awarded" ? "primary" : "muted"}>
            {status}
          </Pill>
        </div>
      ))}
    </div>
  );
}
