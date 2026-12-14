# Dance emotes

Press **T** (or the **Dance** button by Activities) and pick one of eleven dances. Moving, jumping, attacking, aiming,
firing or getting in a car ends the dance. Everyone near sees it: the dance goes out with the player's position as a
number from 1 to 11, which the authority checks and shows to the others. It has no other effect on the game.

| # | Dance | What it is |
|---|---|---|
| 1 | **Low Bounce** (trending) | The dance from the two clips the owner sent: a very wide, deep squat with the knees pushed out, a dip on every beat (about 148 bpm), the weight rocking from leg to leg every two beats, the torso tilting over the loaded leg, that side's fist on the belt with the elbow out, the free arm swinging low across the body and up to the chest, the chin nodding on the beat. Its camera copies the clips: a close, low, wide-angle shot of the face that pulls back and down to a worm's-eye full-body shot with a slight roll, every two bars. |
| 2 | Rent Due | Counting a stack of bills faster and faster, then hands on the head, looking both ways. |
| 3 | Wi-Fi Searching | Phone held high, turning on tiptoe for one bar of signal; it connects: fist pump. |
| 4 | Microwave | Arms out like a plate, turning slowly on the spot; every four bars: DING, jazz hands. |
| 5 | Group Chat | Thumbs going at a phone at the chest, stepping side to side; SENT, the phone goes up. |
| 6 | Leg Day | Knees that will not hold, arms windmilling for balance. |
| 7 | NPC Glitch | Robotic moves snapping on the quarter beat, a glitch, then a T-pose. |
| 8 | CEO Shimmy | Chin up, shoulders shimmying, fixing one cuff and then the other. |
| 9 | Shoulder Beef | Palms up "what?!", chest bumps, shoulders popping one after the other. |
| 10 | Taxi! | Up on the toes at the kerb, an arm whipping up to hail, the other whistling; then the other way. |
| 11 | Bodega Cat | Down low, paws up, swiping at nothing on the beat, the hips going like a tail. |

## How it works

- `src/characters/dances.ts`: each dance is a function of the beat that returns a pose in the character's own frame
  (hips, spine, head, shoulders, arm directions, feet). It is applied on the game's shared CMU-named skeleton, on top
  of the idle clip: the arms are aimed, the legs solved with a two-bone IK so the feet stay planted, everything blended
  in over 0.35 s and out over 0.3 s. Every body can dance (player, other players, bots); nothing is downloaded.
- `src/ui/dance-ui.ts`: the button, the picker (T; 1-9 and 0 pick while it is open), the chip with Stop, the dance
  camera (can be turned off in the picker) and a beat for each dance synthesized with WebAudio (no audio files; can
  be turned off). The weapon in hand is put away while dancing.
- `src/conflict/rules.ts` `pos`: `em` is accepted only as an integer 1..11, on foot, free or in prison; anything else
  is 0. `EMOTES` must equal the number of dances (a test checks).

## Checks

- `npm run test:citywar`, "Dance emotes": the two lists agree; a dance is seen by the other side; bad values refused;
  dancing changes nothing else; stopping clears it.
- In a browser (headless Chromium, SwiftShader, game clock stepped by the test): all eleven dances played at Times
  Square with screenshots; the feet stay planted (0.000 m of slip over a second) in every dance that does not turn
  the whole body; the Low Bounce camera opens on the face and pulls back to the low full-body shot.
