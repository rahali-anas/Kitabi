import type { ActivityEvent } from "../../types";
import { Dialog, DialogContent, DialogHeader } from "../ui/dialog";
import { ActivityCalendar } from "./ActivityCalendar";
import { GoalCard } from "./GoalCard";

interface CalendarDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string | null;
  onOpenEvent?: (event: ActivityEvent) => void;
  title?: string;
  description?: string;
}

export function CalendarDialog({
  open,
  onOpenChange,
  projectId,
  onOpenEvent,
  title = "Days at the desk",
  description = "Every day that carries ink, shaded by how much was written. Choose a date to see what was added or changed, time stamped.",
}: CalendarDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="calendar-dialog">
        <DialogHeader
          eyebrow="Writing calendar"
          title={title}
          description={description}
        />
        <div className="calendar-dialog-body">
          <GoalCard compact />
          <ActivityCalendar projectId={projectId} onOpenEvent={onOpenEvent} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
