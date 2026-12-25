// One ready project, so the mirror never opens empty: Projects, the Editor and every panel have something to show.
// It is saved through the app's own project store, the way an uploaded video would be.
import { loadProject, saveProject, type Project } from '../src/lib/db';
import { runAiEdit, AI_DEFAULTS } from '../src/lib/aiedit';
import { detectTheme } from '../src/lib/packs';
import { DEFAULT_KEY } from '../src/lib/keyer';

const ID = 'mirror-sample';
const SCRIPT = 'Three tools save me ten hours every week. First, a robot that answers my email. Second, a calendar that plans the day. Third, a camera that edits the video for me. Most people pay for all three and use none of them. Start with one, and tell me which one you picked.';

/** Word times as a person would say them: longer words take longer, and a full stop or comma leaves a pause. */
function spokenWords(script: string) {
  let t = 0.3;
  return script.split(' ').map((w) => {
    const len = 0.16 + w.length * 0.028, word = { w, s: +t.toFixed(2), e: +(t + len).toFixed(2) };
    t += len + (/[.?]$/.test(w) ? 0.3 : /,$/.test(w) ? 0.14 : 0.03);
    return word;
  });
}

export async function loadSample(): Promise<void> {
  if (await loadProject(ID).catch(() => undefined)) return;
  const video = await (await fetch('sample/talk.mp4')).blob();
  const face = { x: 0.5, y: 0.3 };
  const project = {
    id: ID, name: 'Sample video', created: Date.now(), updated: Date.now(),
    fileName: 'talk.mp4', fileSize: video.size, file: new File([video], 'talk.mp4', { type: 'video/mp4' }), thumb: 'sample/talk.jpg',
    srcDur: 24, srcW: 270, srcH: 480, words: spokenWords(SCRIPT), quiet: [],
    packId: 'auto', autoPackId: detectTheme(SCRIPT).packId, capStyle: 'auto', aspect: '9:16', seed: 7, face, captions: true,
    screen: { on: false, detected: false, key: DEFAULT_KEY }, bg: { type: 'pack' }, cutout: false, textProps: {}, shotEdits: {}, brolls: [],
  } as Project;
  await saveProject(runAiEdit(project, { ...AI_DEFAULTS, broll: false, aspect: '9:16', face }, []));
}
