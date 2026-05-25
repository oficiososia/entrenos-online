"use client";

import * as React from "react";

import { EmptyAthletes } from "@/components/empty-states/empty-athletes";
import { NewAthleteDialog } from "./new-athlete-dialog";

export function AthletesEmptyTrigger() {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <EmptyAthletes onCreate={() => setOpen(true)} />
      <NewAthleteDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
