# Little Digger

A touch-first excavator game for preschoolers. Tap or drag across a pile to choose where to scoop. Drop the material back onto the pile to build a hill, or tip it into the truck. The large **Scoop!** and **Tip in!** button can do the whole job. Three scoops fill one truck.

## Playing together

- Build a sandcastle in Pinewood Pit, a stone tower in Pebble Canyon or a snowman in Snowy Pass. Each project grows over three truck trips.
- After two deliveries, visit Whale Cove. A blue humpback and a tiny sea snail are stranded on wet sand. Each bucket tipped into the truck opens part of a channel. On the third tip, the whale swims back to sea. Tap the snail on his tail to see her up close. **Rescue again** starts a fresh rescue and keeps earned finds and colors.
- Tap **Sponge** for a close-up wash at the job site. Pick the **Digger** or **Truck**, scrub off the mud with the sponge and use the **Hose** to rinse the bubbles. **More mud** gives that vehicle another wash, and **Done** returns to the job. Open `/?play=wash` to start at the wash pad.
- In the garage, pick new digger paint as it unlocks at 1, 3, 5, 8 and 12 deliveries. Use **Finds** to look again at animals you have spotted and treasures you have dug up.
- The animals idle on their own. Tap the bear to see it walk and sniff, the hare to make it leap, or the whale to see it blow. A second tap makes the rescued whale splash its tail. Tap the snail in her close-up to see her tuck in and peek out. Beep the horn and the robin flies off the cab. Sparkles mark buried finds. Each site has three, available from the start, after one delivery and after three.
- Each device remembers its sites, truck loads, colors, mud and finds. Open `/?play=whale-rescue` to try the rescue immediately in a practice session with its own temporary progress.

**Pause** opens sound and optional spoken counting. **Original 3D cab** opens the manual Three.js excavator with keyboard driving, hydraulic levers and its free-fly camera. The play yard supports portrait and landscape, touch, mouse, keyboard and reduced motion. Production builds can be cached for offline play on HTTPS or localhost.

## Development

```sh
npm ci
npm run dev
```

Open the address printed by Vite. Run the tests, type checker and production build with the following commands.

```sh
npm test
npm run lint
npm run build
npm run preview
```

Nunito is distributed under the SIL Open Font License in [public/fonts/OFL-Nunito.txt](public/fonts/OFL-Nunito.txt).
