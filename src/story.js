// Written material. style: 'type' (typewritten) | 'hand' (handwritten) | 'form'
export const REELS = {
  minnow: { t: 'MINNOW, MARCH', who: 'Ruth Adair', ids: ['r_hey', 'r_me', 'r_l1', 'r_l2', 'r_hall', 'r_l3', 'r_bday', 'r_see', 'r_door', 'r_miss'] },
  danny: { t: 'DIVE 11', who: 'Danny Marsh', ids: ['d_1', 'd_2', '~4', 'd_3', 'd_4', 'd_5', '~5', 'd_6'] },
  chief1: { t: "CHIEF'S LOG, DAY 6", who: 'Ines Okafor', ids: ['o_1', 'o_2', 'o_3', 'o_4', 'o_5'] },
  pell: { t: 'TO WHOEVER THEY SEND', who: 'Pell Sorensen', ids: ['s_1', 's_2', 's_3', 's_4'] },
  vell1: { t: 'ARRAY NOTES 1', who: 'Tomas Vell', ids: ['v_1', 'v_2', 'v_3'] },
  vell2: { t: 'ARRAY NOTES 2', who: 'Tomas Vell', ids: ['v_4', 'v_5', 'v_6'] },
  vell3: { t: 'ARRAY NOTES 3', who: 'Tomas Vell', ids: ['v_7', 'v_8', 'v_9', 'v_10'] },
  chief2: { t: "CHIEF'S LOG, LAST", who: 'Ines Okafor', ids: ['o_21', 'o_22', 'o_23'] },
  ruth2: { t: 'FOR MINNOW', who: 'Ruth Adair', ids: ['r_21', 'r_22', 'r_23', 'r_24', 'r_25'] },
  blank: { t: 'RUTH, LAST', who: 'Ruth Adair', ids: ['~blank'] },
};
export const DOCS = {
  dock: { t: 'Dock log', s: 'form', b: `<b>WET DOCK: VISITOR INSTRUCTIONS</b>
Station power is OFF. Pumps are on battery and will hold for a day, perhaps less.

1. Find the breaker room at the far end of the main corridor. It needs three fuses.
2. Lift goes down to Laboratory, then to the Sump.
3. Lamps on this station are clockwork. Wind them. They are not quiet.

<i>Below, in pencil:</i>
<span class="hand">4. Walk soft. It isn't looking for you, it's listening for you.
5. If somebody knocks, no they didn't.</span>` },
  galley: { t: 'Note on the galley door', s: 'hand', b: `Rules of the house (REVISED)

No plates. Plates are loud.
No whistling. DANNY.
No answering the hatch, the phone, the intercom, or anyone you can't see.
If you hear me and you can see me and my mouth isn't moving, go into a locker and hold your breath. It gives up after a bit. It thinks nobody's home.

Spare fuse is in the cold store.
            Pell` },
  ruthcabin: { t: 'Unsent letter', s: 'hand', b: `Minnow,

I got your tapes. All six. I play them in the evenings, when it's only the pumps and me. I know you said not to but I sent for more of them, I like how you say goodnight.

Somebody down here has started saying goodnight back.

I've changed the lock on the medicine cabinet, because Tomas isn't sleeping. If you were here you'd guess the number at once. It's the only date I never forget. Day, then month.

            R.` },
  quarters: { t: 'Bunk roster', s: 'form', b: `<b>QUARTERS, STATION FOUR</b>

OKAFOR, I.     Chief
VELL, T.       Acoustics
ADAIR, R.      Medical (own cabin, E. end)
SORENSEN, P.   Plant
MARSH, D.      Diver   <span class="hand">struck out, then written in again. In a different hand.</span>

Heating fuse is behind Marsh's bunk. PUT IT BACK.` },
  med: { t: 'Medical notes', s: 'type', b: `Patient T. VELL. Fourth night without sleep. Says that the array has begun to play things back that were never put in.

Patient P. SORENSEN. Complains of a voice on the topside line. I listened. There was a voice on the topside line.

Patient D. MARSH. I signed his certificate on the fourth. This morning he asked me through the hatch how my sister was.

<span class="hand">I have never told Danny about Minnow.</span>` },
  breaker: { t: 'Breaker card', s: 'form', b: `<b>MAIN BOARD: LOAD CARD</b>

Board trips above 100 amps and will not hold below it.
Close breakers to a load of <b>exactly 100</b>.

The LIFT must be among them.

<span class="hand">Leave the array OFF. Please. Leave it off. P.</span>` },
  comms: { t: 'Line status, printed strip', s: 'type', b: `STATION FOUR / COMMS / AUTO LOG

TOPSIDE LINE ........ NO CARRIER   9 d 04 h
SUB TETHER .......... NO CARRIER   0 d 00 h
RADIO, SURFACE ...... NOT POSSIBLE AT THIS DEPTH

INCOMING CALLS, LAST HOUR:   7` },
  tone: { t: 'Card on the array door', s: 'type', b: `ARRAY CONTROL IS ON A TONE LOCK.

Four notes. Danny's four, in the order he whistled them.

Not five. It always adds the fifth. That is the entire point of the lock.

            T. Vell` },
  scope: { t: 'Trace from the oscilloscope', s: 'trace', b: '' },
  tank: { t: 'Specimen card', s: 'type', b: `TANK 1.   RIM SAMPLE, 1140 m

Collected by Marsh, dive 9. Pale tissue, no eyes, no nerve cord. It responds to sound by growing towards it.

Day 1:  40 grams.
Day 3:  11 kilograms.
Day 4:  Has formed what R. says is an ear.
Day 5:  Tank found broken. <b>From the inside</b> was my first thought. But the glass is all on the inside, too.

It was let out by something that heard it calling.` },
  office: { t: 'Lift standing order', s: 'form', b: `<b>LIFT TO SUMP IS HELD.</b>

Release is by hand lever in Array Control, and by the Chief's key at the lift. BOTH.

It has worked out buttons. It has not worked out keys.

            I. Okafor` },
  clicker: { t: "Diver's hand sonar", s: 'form', b: `<b>HAND SONAR, MK II</b>

One click shows you the shape of everything within forty metres, walls included, for a few seconds. It will show you anything that moves.

<span class="hand">It will also show anything that moves exactly where you are. Click, then leave. Danny</span>` },
  pellnote: { t: 'Scrap, workshop', s: 'hand', b: `Air horn from the escape kit. If it gets hold of you, shove this in its face and pull. It hates it. It has never had a sound that big said right to it.

One shot each. There's another one down in the Sump, by the pumps.` },
  sump: { t: 'Gate procedure', s: 'form', b: `<b>ARRAY GATE</b>

Gate will not turn against pressure. Open all three equalising valves first:
   1.  PUMP HALL, on the island
   2.  REACTOR ANNEX
   3.  BALLAST TANKS

Then fit the hand wheel to the gate, and turn.

<span class="hand">I've taken the wheel. It's with me. Nobody opens this. Ruth</span>` },
  ruthnote: { t: "Ruth's last note", s: 'hand', b: `If you can read this you came down, and I'm so angry with you, and I'm so glad.

It can't leave a sound unanswered. That's all it is. An answer, going round looking for a question. It wants the array because the array is loud enough to ask everyone.

In the chamber:
Two breakers, left side. Pull both and the array dies, and it will hear that, and you must RUN.
Or give it my last tape. Forty minutes of me not saying anything. I don't know what it will do. I think it will wait for me to finish.

Don't touch the big lever, whatever anybody says. Whoever they sound like.

I haven't said a word in five days. I love you. I'm not saying it out loud.` },
};
export const TIPS = {
  move: 'WASD to move, mouse to look. Hold Shift to run, C to crouch or stand.', light: 'F switches the lamp. Hold R to wind it. Winding makes a noise.', wind: 'The lamp is running down. Hold R to wind it.',
  journal: 'Tab opens your notes, reels and the deck map.', throw: 'Left click throws a bottle. It goes to the noise, not to you.', breath: 'Hold Space to hold your breath. E to step out.', hunted: 'It heard you. Break away, go quiet, or get into a locker out of its earshot.',
  sonar: 'Right click to use the hand sonar.', horn: 'Air horn: goes off by itself if you are caught. One use.', noise: 'The line at the bottom of the screen is how loud you are.', water: 'Wading is loud. Crouch, or keep to the walkways.', talk: 'Hold T to answer.', brush: 'Do not move. Hold Space.', touch: 'It has no eyes. Stand still, hold your breath, and it can pass within an arm of you.',
};
export const DEATHS = {
  locker: ['You breathed. It had been waiting for you to.', 'Hold Space while it listens at the door. Let go when it leaves.'],
  hunt: ['It heard where you were going.', 'Get out of its hearing, then change direction. It runs to the last sound, not to you.'],
  touch: ['You walked into it.', 'It finds things by touch, too. Give it an arm of room.'],
  chase: ['It learned your footsteps.', 'Follow the green lamps. Run the whole way.'],
};
