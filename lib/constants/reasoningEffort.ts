/**
 * Reasoning effort levels the agent CLIs accept, named as each CLI names them
 */

export type ReasoningEffort = 'none' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra';

const REASONING_EFFORT_LABELS: Record<ReasoningEffort, string> = {
  none: 'None',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  xhigh: 'Extra high',
  max: 'Max',
  ultra: 'Ultra',
};

/** Label for a level, or for the agent's own default when no level is chosen */
export function getReasoningEffortLabel(effort?: ReasoningEffort): string {
  return effort ? REASONING_EFFORT_LABELS[effort] : 'Default';
}
