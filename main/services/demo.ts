// Deterministic "Awards" demo. Loads sample recipient Maya with a pre-scored
// session (pottery workshop wins Fit and Afterlife). Reset is reliable — it
// rebuilds from the fixture every time and never requires personal data or AI.

import type { Session } from "./types.js";
import { buildMayaPerson, buildMayaSession, MAYA_PERSON_ID, MAYA_SESSION_ID } from "./demo/maya.js";
import { buildContext, scoreAll } from "./session.js";
import * as store from "./storage.js";

function scoredMayaSession(): { session: Session; personId: string } {
  const person = buildMayaPerson();
  const session = buildMayaSession();
  const ctx = buildContext(person, session.occasionId);
  session.candidates = scoreAll(session.candidates, ctx);
  return { session, personId: person.recipient.id };
}

export async function loadDemo(): Promise<{ personId: string; sessionId: string }> {
  const person = buildMayaPerson();
  const { session } = scoredMayaSession();
  await store.savePerson(person);
  await store.saveSession(session);
  await store.setPrefs({ activeRecipientId: MAYA_PERSON_ID, demoLoaded: true });
  return { personId: MAYA_PERSON_ID, sessionId: MAYA_SESSION_ID };
}

export async function resetDemo(): Promise<{ personId: string; sessionId: string }> {
  await store.deleteSession(MAYA_SESSION_ID);
  await store.deletePerson(MAYA_PERSON_ID);
  return loadDemo();
}
