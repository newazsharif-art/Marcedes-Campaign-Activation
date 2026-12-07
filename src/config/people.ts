/**
 * People who can be picked as product owner or hub person on the submit form.
 * The app stores and sends the Jira account ID; the UI shows the name.
 */
export interface Person {
  name: string;
  jiraAccountId: string;
}

export const PEOPLE: Person[] = [
  { name: 'Harith', jiraAccountId: '61e5f95aeb1fb60071977049' },
  { name: 'Newaz', jiraAccountId: '6405bb460d9b61193c2623f5' },
];

/** The person's name for a Jira account ID, or the ID itself when it isn't in the list. */
export function personName(jiraAccountId: string | null | undefined): string {
  if (!jiraAccountId) return '';
  return PEOPLE.find((p) => p.jiraAccountId === jiraAccountId)?.name ?? jiraAccountId;
}

/** Replaces any known Jira account ID in a text (e.g. an activity entry) with the person's name. */
export function withPersonNames(text: string): string {
  return PEOPLE.reduce((t, p) => t.split(p.jiraAccountId).join(p.name), text);
}
