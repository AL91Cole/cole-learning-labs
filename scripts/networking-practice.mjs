// Practice and project wording shared by the course lessons and the student handout, so both say the same thing.
import {SIM_PROJECT_BANDS, simProjectChecks} from '../src/packet-sim-model.js';
import {initialNetworkStudioState} from '../src/network-studio-model.js';

// Packet Simulator practice that goes with a mission: two messages sent in the same run, so one change shows two outcomes.
// Device names match the simulator's starters (src/packet-sim-model.js); a test keeps them in step.
export const NETWORKING_TWO_MESSAGES = Object.freeze({
  'FAIR-208':{one:'Crew laptop → Photo kiosk', two:'Photo kiosk → Crew laptop', setup:'Connect the missing cable first: Photo kiosk port 1 to Booth switch port 2.', change:'Unplug the kiosk’s cable and send again.', expect:'Both messages stop, each at a different device. The kiosk’s one cable carries both directions.', ask:'Each message stopped somewhere different. Why did one missing cable stop both?'},
  'FAIR-215':{one:'Crew laptop → Scoreboard', two:'Crew laptop → Photo kiosk', setup:'', change:'Unplug the cable between Booth switch and Fair router and send again.', expect:'Message 1 stops at Booth switch. Message 2 still arrives, because the kiosk is on the same switch.', ask:'Which message needed the router, and how can you tell from its numbered events?'},
  'FAIR-210':{one:'Guest laptop → Scoreboard', two:'Guest laptop → Staff files', setup:'Tick “Show the gateway policy”.', change:'Change the policy to “Allow the scoreboard; block staff files” and send again.', expect:'Message 1 is delivered. Message 2 is stopped at Gateway by the policy. The cables are the same for both.', ask:'Both messages left the same laptop on the same cables. What decided which one arrived?'}
});

/** The final project's checklist lines that a band adds, read from the same list the project page ticks. */
export function projectChecklist(band) {
  const lines = id => simProjectChecks(initialNetworkStudioState('blank'), {project:{band:id}, log:[]}).map(item => item.label), index = SIM_PROJECT_BANDS.findIndex(([id]) => id === band);
  if (index < 0) throw new Error('Unknown project band.');
  const before = index ? new Set(lines(SIM_PROJECT_BANDS[index - 1][0])) : new Set();
  return lines(band).filter(label => !before.has(label));
}
export const PROJECT_SESSIONS = Object.freeze([
  ['Session 1 · Plan and build', 'Choose the event. Sketch who needs to reach what. Add the devices, name them, cable them, and deliver a first message. Save the project to a file.'],
  ['Session 2 · Test and break', 'Open the project file. Add a second network and a router. Send two or more messages in one run. Break one thing on purpose, find where the message stops, repair it and send again. Add the parts your grade band asks for.'],
  ['Session 3 · Explain and share', 'Write what the network is for, explain one trace, and say what you would change next. Download the report. Show one live run to another crew, who predict the result first.']
]);
export const PROJECT_HAND_IN = Object.freeze(['The project report, downloaded from the project page as a text file.', 'Or, on paper, the final project planning sheet from the student handout.', 'Optional: the saved project file, so a teacher can open the network and send the runs again.']);
