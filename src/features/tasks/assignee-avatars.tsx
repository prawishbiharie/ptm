import { Avatar, AvatarStack } from "@/components/ui/avatar";
import type { Assignee } from "@/server/tasks/assignees";

/** A task's assignees on a row or card: a dashed circle when nobody, else up to `max` overlapping avatars and "+N". */
export function AssigneeAvatars({ people, size = 24, max = 3 }: { people: Assignee[]; size?: number; max?: number }) {
  if (people.length === 0) return <Avatar name={null} size={size} />;
  if (people.length === 1) return <Avatar name={people[0].name} id={people[0].uuid} size={size} />;
  return <AvatarStack people={people.map((p) => ({ id: p.uuid, name: p.name }))} max={max} size={size} />;
}
