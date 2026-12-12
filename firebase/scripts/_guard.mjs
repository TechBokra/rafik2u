// Shared safety checks for owner-run Admin SDK scripts (same rules as grant-role.mjs).
export function setup(name, args) {
  const flag = n => args.includes(`--${n}`);
  const opt = n => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
  const fail = msg => { console.error(`${name}: ${msg}`); process.exit(2); };
  const emulator = flag('emulator');
  const project = emulator ? (opt('project') ?? 'demo-rafiq') : opt('project');
  if (!project) fail('pass --emulator or --project <project-id>');
  if (emulator) {
    process.env.FIREBASE_AUTH_EMULATOR_HOST ||= '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST ||= '127.0.0.1:8080';
    for (const h of [process.env.FIREBASE_AUTH_EMULATOR_HOST, process.env.FIRESTORE_EMULATOR_HOST]) if (!['127.0.0.1', 'localhost'].includes(h.split(':')[0])) fail('emulator hosts must be local');
  } else {
    if (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST) fail('emulator variables are set; refusing to mix emulator and project modes');
    // Development projects only until the owner approves a production project and its runbook.
    if (!/^rafiq-dev[a-z0-9-]*$/.test(project) || project.includes('prod')) fail(`"${project}" is not an allowed development project`);
    if (!flag('confirm')) fail('add --confirm to act on a hosted project');
  }
  return { flag, opt, fail, project, emulator };
}
export const SUBCOLLECTIONS = ['plan', 'pages', 'surahs', 'days', 'sessions', 'inventory'];
