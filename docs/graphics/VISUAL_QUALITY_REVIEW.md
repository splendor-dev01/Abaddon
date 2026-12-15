# Visual quality review — first phase

## Captures

- [Before, initial city spawn](images/before.png)
- [After, initial city spawn](images/after.png)

Both were captured in the real local game at 640×360, medium, DPR 1, using the same random seed and initial spawn. Timing, camera, traffic and streaming differ, so these are **context captures**, not pixel-matched evidence that every storefront improved. Severe software-rendering stalls, the HUD and low resolution limit visual judgment. The after run showed no captured browser or shader console errors on SwiftShader. A targeted close-up and driver coverage are still needed.

## Observed and implemented

Existing streets show asphalt cracks, lane markings, curb edges, buildings, traffic and pedestrians, but the captures still look simplified: vehicles and character presentation are not photorealistic, façades and pedestrian variety need work, and the scene lacks the requested detailed city-life interactions. This phase adds a simple filtered shelf/product pattern to the **general** facade shader. It is an inexpensive, flat window display cue, not an accessible shop, modelled shelf or category-specific business. It cannot meet the requested interior quality by itself. Detailed block storefronts already use a separate interior-mapping shader and are not modified.

No new downloadable assets, licenses or paid services were introduced. No external DLS assets or art were copied. No claim is made that the result matches DLS or any other commercial game.

## Remaining visual review

Capture matched close-ups and moving footage for every requested scene: buildings/avenues, road surfaces and junctions, enterable shops and products, bar/restaurant/nightclub, conversational groups, traffic, parks, day/night/rain and fast travel. Check stretching, flicker, clipping, shadow contact, repeated geometry, LOD pop and streaming gaps on physical hardware. Interactive commercial spaces, realistic social groups, richer vehicle details and district-specific art remain substantial future work; there is no approval or comprehensive visual QA yet.
