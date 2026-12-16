# Shooting reference study — item 1

## Scope and evidence

This is a design study, not a claim that the shooting overhaul has been implemented. The three supplied files were inspected visually across their full duration at approximately one frame per second (the short pistol clip at two per second). Selected action windows were then inspected at five frames per second, with one one-second window from each clip inspected at the source rate of 30 fps. Timestamps below are approximate clip time, not certified frame-accurate edit points. The portrait exports contain cropped gameplay, so screen-space positions and camera field of view cannot be assumed to equal the original game.

**Important limitation:** The available tools allowed extraction and numerical measurement of the audio tracks, but not subjective listening. The mix, sound character, reverb, relative loudness, shot counts and individual sound sync therefore have **not** been verified by ear. Numerical peaks alone cannot distinguish gunfire from music, dialogue, impact or editing. Additional external gameplay clips were downloaded from GitHub and sampled visually as detailed below; the YouTube and Nexus candidates listed later were not available for frame inspection. The study is useful for planning, but full audiovisual sign-off remains open.

## Sources supplied by the user

| Label | Local file | Duration | Format | Broad subject |
| --- | --- | ---: | --- | --- |
| A | `google_drive/6bd496be88fccf8ef1471ed7a86cb3a5.mp4` | 59.97 s | 576×1024, 30 fps, AAC stereo | First-person rifle in a derelict interior; the last seconds include the platform end card. |
| B | `google_drive/f674049553ab9fb6c2af867838e70fbc.mp4` | 39.93 s | 576×1024, 30 fps, AAC stereo | First-person scoped rifle and pistol in an indoor encounter; platform end card at the end. |
| C | `google_drive/Bodycam 1v1 Deagle Pistol Fight.mp4` | 9.97 s | 576×1024, 30 fps, AAC stereo | First-person pistol in a dark interior. The filename is descriptive; exact weapon identification was not independently confirmed. |

The videos are private working references. No reference footage, models, textures, effects, music or audio were copied into the game.

## Clip A: rifle, corridors and stairwell

- **0–7 s:** Moves between exposed hallway, room and stairwell. The weapon alternates between low ready and a centered sight picture as the player turns around walls. The view tracks where the player looks instead of presenting a separate cinematic camera.
- **Approximately 7–10 s:** At a doorway, the weapon rises into aim. Several sampled frames show warm muzzle flashes and brief warm illumination on the surroundings. The view and weapon shift between exposures; the clip is too compressed and sparsely sampled here to count every shot reliably.
- **Approximately 15–19 s:** The player looks up the stairwell and raises the sight toward a distant doorway. In the 30-fps sampled one-second window beginning near 16.4 s, bright orange illumination appears for about two adjacent sampled frames, followed by darker recovery frames; a small ejected object appears to the right in a later sampled burst. The short flash and the surrounding-light response are separate visual cues. At this resolution it is not possible to identify every object or infer precise ejection physics.
- **Approximately 21–27 s:** The player aims down a bright corridor, retreats behind a wall, rotates the rifle, and the support hand works near the magazine before the rifle returns toward ready. Five-fps inspection indicates the visible reload occupies roughly the mid-24s through the mid-26s; both start/end points are approximate. A reload is visible, but its precise mechanical sequence should be checked in the original footage before implementing a replica.
- **Approximately 43–48 s:** The gun rises from low carry into an aligned sight picture along a long corridor and remains visually centered while the camera traverses. At least one small case-like object is visible to the right in the sampled frames.
- **Camera/scene character:** Strong interior contrast, high-contrast windows, close cover, variable camera roll and small weapon/view movement provide a body-worn feeling. Retain player control and sight readability rather than imitating every camera jolt.

## Clip B: rifle, transition to pistol, indoor fight

- **Approximately 0–3 s:** The rifle is held below the sight line; the support hand moves around the magazine and receiver before the optic returns toward the center. This gives a useful staged magazine-reload reference, though several parts are occluded and cannot be timed confidently from the crop.
- **Approximately 6–14 s:** The camera moves through an opening behind other characters and tracks targets across a bright room. The rifle sits low/right of the center when not fully aimed. Brief flashes, environmental haze and motion blur occur during the action; not every flash can be attributed to the local weapon.
- **Approximately 14–16 s:** The rifle drops away and a pistol rises into a two-hand sight picture. The sampled sequence shows the camera continuing to track the scene during the switch: the camera does not stop for the weapon animation.
- **Approximately 20.85–21.85 s:** Frame-rate inspection shows a pistol held on sight while bright sparks/debris appear near a vertical object at the left, followed by smoke/haze and continued aiming. These are visible scene events; exact shot/impact correspondence is not established without audio and a closer uncropped source.
- **Approximately 22–30 s:** Aim and rapid turns continue around the room. The pistol moves between a centered sight picture and a lower, offset position. Some frames contain a screen-edge damage overlay; do not treat that overlay as a necessary muzzle effect.
- **Approximately 33–36 s:** The rifle is raised again and a visible magazine-handling sequence follows. At five frames per second the hand, magazine and receiver change position through successive phases; the sampled clip then cuts to its end card.
- **Camera/scene character:** Dark edge vignette and fast camera turns emphasize urgency, while a relatively clear central sight picture is maintained. Motion blur, vignette and shake should be adjustable rather than forced.

## Clip C: pistol close-up

- **Approximately 0–1.5 s:** Two-handed pistol comes up from low ready and aligns with a distant opening. Its rear silhouette and sight sit near screen center; hands and sleeves occupy the lower portion of the cropped image.
- **Approximately 1.5–4.5 s:** The sight is held near the same opening while the pistol and view move between firing poses. A 30-fps sampled one-second window beginning near 3.1 s includes a single bright orange exposure around its early frames, an immediately displaced pistol silhouette, a short-lived airborne object at the right, and subsequent recovery toward aim. The bright exposure illuminates nearby surfaces as well as the weapon. Compression and the crop limit confident timing and identification of every component.
- **Approximately 5–10 s:** The pistol lowers and the camera pans through the room. A complete pistol magazine change is not clearly established in the sampled material, so the clip alone is not a reliable pistol-reload specification.
- **Design implication:** Treat weapon kick, camera impulse, flash, brief environment lighting, ejection and recovery as coordinated but separate presentation layers. Avoid obscuring the target for long or making the gun model and aim direction disagree.

## Audio: measurable facts versus unanswered questions

FFmpeg decoded all three tracks to mono 16 kHz PCM for a basic 10 ms RMS scan. Approximate whole-track RMS values were A −11.9 dBFS, B −21.2 dBFS and C −8.3 dBFS. A and C reached the PCM full-scale boundary after decoding; B peaked near −0.06 dBFS. These are properties of these edited exports, not target mix levels. They do not prove that the original mix was clipped or identify individual sounds. The scan identified possible transient windows, but cannot reliably identify or count shots in a mixed soundtrack.

Still required: listen to all original audio; mark shot onset, mechanical movement, reflections, environmental ambience, footsteps, magazine/handling beats and any music or processing; compare those cues with the original frames. Subjectively audition ABADDON's original/appropriately licensed sounds in context and test headphone, speaker, mobile and volume-accessibility behavior. Do not ship reference audio or infer a loudness target from these compressed clips.

## Additional audio event analysis

As a second pass, all three tracks were analyzed locally with a YAMNet-compatible TFLite audio-event classifier (weights from [Jaskaran197/YAMNET-Sound-Classification-python](https://github.com/Jaskaran197/YAMNET-Sound-Classification-python), Git blob `b9767ec2b98cd83eaede3741966897e319621273`; original model and class definitions from [TensorFlow YAMNet](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet)). Each 16 kHz mono clip was scanned in overlapping 0.975 s windows, every 0.5 s. The six highest-scoring labels per window are recorded in [`reference-data/audio-event-scan.json`](reference-data/audio-event-scan.json). No raw audio or model weights are included in the project.

Illustrative windows (start–end; model scores are **uncalibrated and can be wrong**, not verified probabilities or individual shot counts):

| Clip | Window | Notable model output | Interpretation limit |
| --- | --- | --- | --- |
| A | 9.0–9.98 s | gunfire 0.963; explosion 0.989 | Consistent with the visible action around this portion, but not a reliable attribution to the player's gun. |
| A | 17.0–17.98 s | gunfire 0.965; explosion 0.979 | The preceding selected frames show stairwell firing; background and opponent events may overlap. |
| A | 43.0–43.98 s | footsteps appears among top outputs | Suggests movement audio around the camera turn; it does not establish material or reverberation. |
| B | 10.0–10.98 s | gunfire 0.934; explosion 0.906 | Visually busy rifle encounter; does not prove which character fired. |
| B | 20.5–21.48 s | gunfire 0.968; explosion 0.952 | The sampled frames also show impacts near cover. The model cannot establish precise shot/impact order. |
| C | 4.0–4.98 s | gunfire 0.854; explosion 0.851 | Within the broader pistol engagement; not necessarily the local pistol. |

The model repeatedly gives competing labels such as fireworks, explosions and machine gun to similar transients, including a pistol scene, so these results cannot establish weapon type or sonic character. They help locate review windows but do not replace listening. Sound design should have a separate dry impulse, mechanism, environment-dependent reflections and impact layers; those are **design recommendations**, not verified audible descriptions of the provided mix.

## External gameplay clips actually inspected

- **[Jankfire weapon reload demonstration](https://github.com/tacosonmondays-pixel/jankfire/blob/main/docs/anims/reloads.mp4)**, 27.03 s, 960×540, 30 fps, no audio. Sampled throughout at 1 fps and the shotgun/precision rifle sequences at 5 fps. Approximately 4.4–6.6 s shows a stylized shotgun rolled into a visible loading position while the support hand repeats a short path, then returns forward. Approximately 6.8–9 s shows the precision weapon tilted for the hand action and returned to ready. The [accompanying notes](https://github.com/tacosonmondays-pixel/jankfire/blob/main/docs/anims/README.md) identify the other weapon sequences. This stylized first-person clip is useful for action readability and timing structure, not realism or ABADDON asset reuse.
- **[AIMFORGE gameplay trailer](https://github.com/apurvamukherjee/voidline/blob/main/docs/media/aimforge-trailer.mp4)**, 66.06 s, 1280×720, 30 fps, with audio. Sampled throughout at 1 frame per 3 s and the rifle engagement at 3 fps. Roughly 20–27 s shows first-person automatic rifle fire with an offset weapon, separate flash and hit feedback; roughly 32–38 s shows a precision sight picture. This is a stylized aim trainer, not a bodycam visual match; its audio has not been auditioned.
- **[VANTA Protocol preview](https://github.com/lxjohn0111-lang/Shooting-game/blob/claude/youthful-cray-c0z4tq/crazygames/video/preview-1920x1080.mp4)**, 15 s, 1920×1080, 30 fps, no audio. Sampled at 1 frame per 2 s. It shows first-person ranged combat with low/right weapon positioning, intermittent flashes and distant impact effects. Although the project's description lists a grenade launcher, the launcher is not identifiable in the sampled preview, so this clip is **not** treated as evidence for its animation.

These clips are comparison references only. Their assets and footage are not copied into ABADDON; their demonstrated style and weapon implementations are not the user's supplied target.

## Missing-weapon research queue

These are discovered video references and metadata, **not videos watched in this study**. Their content, licensing and precise suitability need checking before conclusions are attributed to them. Do not import their assets.

| ABADDON weapon | Candidate reference | Why it is relevant / limitation |
| --- | --- | --- |
| P-9, K-7, R-16, S-12, L-50, HX-60 | [CSGO – All Weapons Showcase In Third Person](https://www.youtube.com/watch?v=RWlJNZvIH7g), EVO33, 9:01 | Its description indexes pistol 00:07–02:10, SMGs 02:11–03:36, shotguns 03:37–04:40, machine guns 04:41–05:30, rifles 05:31–07:05, marksman/precision rifles 07:06–08:30. It advertises third-person reloads and sounds; no timing or quality conclusions have been verified by viewing it. |
| S-12 | [Pump Shotgun Character Animation Pack demo](https://www.youtube.com/watch?v=WRu_9-Mddlg), TechNova45, 1:15; [listing](https://www.fab.com/listings/4f89da93-387c-4251-9646-6f2a973e682a) | Description advertises a pump-shotgun animation demo and ammunition-dependent reload. Only its description has been read. |
| GL-40 | [M79 Grenade Launcher Showcase](https://www.nexusmods.com/fallout4/videos/13221), redmurkgaming | The page describes firing, animation and sound. Source is a gameplay showcase, not a license to reuse its assets; footage has not been viewed here. |
| GL-40 and RK-9 | [GTA 5 Online: Grenade Launcher vs RPG](https://www.youtube.com/watch?v=WagWbJw4gfI) | The video description describes a comparison. Confirm the actual perspectives, animation coverage and suitability by watching before using as an audiovisual reference. |

A useful third-person adaptation reference is [MoCap Online's third-person shooter animation guide](https://mocaponline.com/blogs/mocap-news/third-person-shooter-animation-guide), which discusses aim blending, support-hand placement and readable reloads. It is explanatory text, not a reviewed video.

## Design handoff for item 2

1. The supplied material is first-person; ABADDON currently uses an over-the-shoulder third-person camera. Decide with the user whether to add a first-person mode, apply selected bodycam qualities to third person, or support both. A direct camera substitution cannot automatically reproduce first-person arm presentation.
2. Prototype aim transitions, cover/camera collision, controlled weapon sway and short independent recoil impulses. Preserve the current server-authoritative aim/hit rules and avoid camera movement that overrides player input.
3. Respect the visibility differences between first- and third-person: do not hide the player's character from other clients; keep muzzle, hands, crosshair and projectile origin coherent across both views and motion states.
4. Provide adjustable/reducible shake, roll, motion blur and vignette; validate mobile and motion comfort. Do not assume the portrait crop is the target game field of view.
5. Record real gameplay comparisons for standing, aiming, strafing, close cover, weapon switch, reload and rapid fire. Measure timing and input responsiveness, then obtain visual/audio review before claiming a match.

## Unresolved acceptance items

- Subjective listening and a full sound-cue log for all three supplied videos.
- Watching the identified external footage, particularly shotgun, machine gun and launchers; collect additional references if those videos do not cover the desired scenes.
- Full shot-by-shot and frame-by-frame review beyond the selected one-second windows; the above is a documented sample, not an exhaustive annotation.
- User decision on camera perspective for item 2 and any acceptable comfort defaults.
