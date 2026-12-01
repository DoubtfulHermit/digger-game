# Wildlife animation artwork

The registered PNGs contain four painted poses per species at twice the game resolution. Each humpback pose also has a riderless version. The animation exporter places the same sea snail on the moving tail and writes a touch position for each frame.

Use Python with NumPy, SciPy, Pillow and opencv-python-headless. From the repository root, run these commands to rebuild the sprite sheets, clip timings and illustrated snail close-up.

```sh
python art/wildlife/motion/author.py
python art/wildlife/motion/closeup.py
```

Pass a species name such as `bear` to `author.py` to rebuild one sheet. The anatomical points are in `motion/landmarks.py`. The timing, contact poses and travel curves are in `motion/author.py`. The wing, fluke, hare and snail movements are in `motion/refinements.py`.
