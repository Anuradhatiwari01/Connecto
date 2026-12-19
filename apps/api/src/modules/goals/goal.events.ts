import type { GoalDto } from './dto/goal.dto';

/**
 * What the goals module announces after a goal is saved. The chat gateway, which owns the sockets,
 * subscribes and tells the two people it concerns. Delivery is in-process and after the change is
 * saved, so a failing listener cannot undo it. The payload carries the goal title: do not log it.
 */
export const GOAL_EVENTS = {
  changed: 'goal.changed',
} as const;

export interface GoalChangedEvent {
  goal: GoalDto;
}
