// The shape of a finding record: records/ writes it, report/ reads it.
export const statuses = ['open', 'answered', 'resolved'] as const;

export type Finding = {
  id: string;
  task: string;
  axis: 'standards' | 'spec';
  severity: string;
  location: string;
  text: string;
  status: (typeof statuses)[number];
  answer: { commit: string } | { rejected: string } | null;
  evidence: string | null;
};
