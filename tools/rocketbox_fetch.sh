R=https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/Avatars
fetch_one(){ cat=$1; n=$2; mkdir -p tex/$n; for t in $(strings fbx/$n.fbx | grep -oiE '[A-Za-z0-9_]+_color[A-Za-z0-9_]*\.tga' | sort -u); do
  [ -f tex/$n/${t%.tga}.jpg ] || [ -f tex/$n/${t%.tga}.png ] && continue
  curl -s -o tex/$n/$t "$R/$cat/$n/Textures/$t"
  python3 - "$n" "$t" <<'PY'
import sys
from PIL import Image
n,t=sys.argv[1],sys.argv[2]; p=f'tex/{n}/{t}'
try:
    im=Image.open(p)
except Exception as e:
    print('BAD',p,e); sys.exit()
if 'opacity' in t:
    im=im.convert('RGBA'); im.thumbnail((512,512)); im.save(p[:-4]+'.png')
else:
    im=im.convert('RGB'); im.thumbnail((1024,1024)); im.save(p[:-4]+'.jpg',quality=88)
PY
  rm -f tex/$n/$t; done; echo "done $n: $(ls tex/$n | tr '\n' ' ')"; }
for a in "$@"; do fetch_one ${a%%/*} ${a##*/} & done; wait
