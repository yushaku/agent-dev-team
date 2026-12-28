export const findingMissing = {
  add: {
    task: '--task ID required',
    axis: '--axis standards|spec required',
    severity: '--severity must|should required',
    location: '--location <file:line> required',
    text: 'text required',
  },
  answer: { ID: 'ID required' },
  verify: { ID: 'ID required', 'resolved|open': 'resolved|open required', evidence: '--evidence TEXT required' },
  list: {},
};
