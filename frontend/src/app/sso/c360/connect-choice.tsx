"use client";

import { useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { C360Choice } from "@/lib/c360";

type Props = {
  choice: C360Choice;
  backUrl: string | null;
  busy: boolean;
  onConnect: (organizationId: string) => void;
  onCreateNew: () => void;
};

/** Asked once, the first time a company's owner opens OpsPick while already running a workspace here. */
export function ConnectChoice({ choice, backUrl, busy, onConnect, onCreateNew }: Props) {
  const [selected, setSelected] = useState(choice.candidates[0]?.id ?? "");
  const single = choice.candidates.length === 1;
  const company = choice.company.name;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="glass-card w-full max-w-md p-8">
        <h1 className="text-xl font-bold">Connect to Corporate360</h1>
        {single ? (
          <p className="mt-2 text-sm text-muted-foreground">
            You manage <strong className="text-foreground">{choice.candidates[0].name}</strong> on OpsPick. Connect it to{" "}
            <strong className="text-foreground">{company}</strong> on Corporate360, so your team opens it from there?
          </p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">
              You manage more than one workspace on OpsPick. Which one should your team open from{" "}
              <strong className="text-foreground">{company}</strong> on Corporate360?
            </p>
            <fieldset className="mt-4 space-y-2">
              <legend className="sr-only">Workspace on OpsPick</legend>
              {choice.candidates.map((org) => (
                <label
                  key={org.id}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2.5 text-sm hover:border-primary/30 has-[:checked]:border-primary"
                >
                  <input
                    type="radio"
                    name="organization"
                    value={org.id}
                    checked={selected === org.id}
                    onChange={() => setSelected(org.id)}
                    className="accent-primary"
                  />
                  {org.name}
                </label>
              ))}
            </fieldset>
          </>
        )}

        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Its projects, tasks and members stay as they are.</li>
          <li>Its plan and billing stay on OpsPick until you choose to move it.</li>
          <li>People keep the access they have today.</li>
        </ul>

        <Button className="mt-6 w-full" disabled={busy || !selected} onClick={() => onConnect(selected)}>
          {busy ? "One moment…" : "Connect and open OpsPick"}
        </Button>
        <Button variant="outline" className="mt-2 w-full" disabled={busy} onClick={onCreateNew}>
          Create a new workspace instead
        </Button>
        {backUrl && (
          <a href={backUrl} className={buttonVariants({ variant: "link", className: "mt-2 w-full" })}>
            Not now, back to Corporate360
          </a>
        )}
      </div>
    </div>
  );
}
