# Credits and asset licences

| Asset | File(s) | Source | Licence / terms |
|---|---|---|---|
| X Bot idle/walk/run/talk motion capture (source of every character's animation, retargeted) | `www/assets/Xbot.glb` | Mixamo (Adobe), via the three.js examples | Mixamo terms: royalty-free use in personal and commercial projects. Ship it inside the game; don't redistribute it as a standalone asset. |
| Realistic people with faces: Silkline/Theo, the Mantis/Kael, pedestrians, Dr. Osei, the Warden, Kael's crew, Director Vale, police | `www/assets/people/*.glb` | [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox) | MIT. Converted to glTF here with their colour, normal and specular (as roughness) maps, and the X Bot motion-capture clips retargeted onto their skeletons. Osei's hair is recoloured; the hero's and Mantis's suits are re-dyed at runtime. |
| Night HDRI "Moonless Golf" (reflections and ambient light) | `www/assets/moonless_golf_1k.hdr` | Poly Haven, via the three.js examples | CC0 |
| Water normal map | `www/assets/waternormals.jpg` | three.js examples | MIT (three.js repository) |
| Brick colour and roughness maps | `www/assets/brick_*.jpg` | three.js examples | MIT (three.js repository) |
| Lava tile texture (Bulwark core, lab core) | `www/assets/lavatile.jpg` | three.js examples | MIT (three.js repository) |
| three.js r160 and addons | `www/vendor/` | three.js | MIT |

The models were re-compressed (meshopt geometry, WebP textures) with glTF-Transform. Facades, asphalt, containers, concrete, the sky, neon signs, shopfronts and LED screens are painted procedurally in `www/js/textures.js`.

**Before a commercial release,** check the current Mixamo and Adobe terms yourself. Also replace the X Bot hero with a custom character if you want a unique look; the code accepts any Mixamo-rigged glTF (see `www/js/rig.js`).

## Your supplied artwork

`www/assets/art/img1–img14.jpg` and the portraits in `www/assets/story/p_*.jpg` are your 14 reference images. They're used for the prologue and ending story cards, mission briefings, dialogue portraits and in-city billboards.

**Check the rights to these before any public release.** Several look like AI-generated art. At least one looks like a professional artist's concept piece (the armoured figure used for the Mantis), and the green rubble-golem image looks like a screenshot from a commercial game. Replace anything you don't have permission to use.
