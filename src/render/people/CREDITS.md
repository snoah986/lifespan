# Where the bodies come from

`body.json` is cut down from the MakeHuman base mesh, its skeleton, skin weights and shape targets, as shipped with
MPFB2. The MakeHuman project releases these assets under **CC0 1.0** (public domain): <https://creativecommons.org/publicdomain/zero/1.0/>.
No credit is required; it is given because it is deserved.

`tools/people/pack.py` makes the file. It keeps only what the game draws, and leaves out the skin under the clothes:
everybody is always dressed.

Skin, hair, eyes and clothes are our own, worked out in code. No photographs and no AI-made pictures are used.
