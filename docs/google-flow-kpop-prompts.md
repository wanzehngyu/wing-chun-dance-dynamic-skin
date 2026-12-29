# Google Flow 生成 K-pop 动作素材（A–J）交接提示词

> 目标：给「Wing Chun Dance Dynamic Skin」新增 `kpop` 舞种——10 段 8 秒双人 K-pop 编舞片段（A–J），沿用现有两位卡通角色（左：蓝发耳机男生；右：银白头盔机器人）和浅灰白影棚。
> 平台：Google Flow（flow.google.com）→ Video → **Veo 3.1 Lite** → **Ingredients** 模式。
> 产物拿到后放项目根目录，我这边去水印（如有）、转 30fps / 1280×720、切成动作单元，`wcds-dance.mjs add --style kpop` 入池，并把 `kpop` 加进宿主/客户端的舞种选项与 BPM 分档。

---

## 1. 每次要提供的东西（固定 4 样）

| 类别 | 内容 | 说明 |
| --- | --- | --- |
| 参考图 ×3（每次同一套） | ① `docs/ref-deepseek-mascot.png`（左角色：蓝发耳机卫衣男生，1000×1530）<br>② `docs/ref-openai-mascot.png`（右角色：银白头盔机器人，800×1530）<br>③ `docs/duo-first-frame.png`（双人站位 + 影棚，1920×1080，16:9） | 在 Flow 项目里上传一次后，后续可用 `@` 引用；也可每次在 Ingredients 里拖入这 3 张。① ② 锁角色造型，③ 锁双人站位/影棚/光线 |
| 提示词第 1 段 | 下面的【通用锁定块】（英文，全部 10 段共用，原样粘） | 角色/服装/站位/机位/画幅/禁止项 |
| 提示词第 2 段 | 对应 A–J 其中一段的【动作段】（英文） | 每段 4 个动作 × 约 2 秒 = 8 秒，动作清晰分隔 |
| 生成设置 | 模型：**Veo 3.1 Lite**；模式：**Video → Ingredients**；比例 **16:9**；时长 **8 秒**；输出数量 **1**（默认可能是 2，会双倍扣积分） | Veo 3.1 的 Ingredients 只支持 8 秒；**不要选 Quality**（不支持 Ingredients，会忽略参考图）；Fast 也行但贵一倍且不能 Extend |

**不要提供 / 不要写**：不需要参考视频；提示词里不要写具体团名、歌名、成员名、打歌舞台名（容易触发相似人物/版权审核，也容易跑偏成真人舞台录像）；不要上传网上的二创成片。

**额度参考（Flow 帮助中心，2026-10 口径）**：免费账号每天 50 积分；Veo 3.1 Lite 每条 10 积分（→ 每天 5 条，10 条分两天）、Fast 20 积分/条、Quality 100 积分/条；Gemini Omni Flash 720p 4/6/8/10 秒分别 7/10/12/15 积分（Ingredients 支持 4–10 秒）。免费下载最高 720p，1080p 升级要订阅（我们入池就是 1280×720，720p 原片够用，不用为此开订阅）。8 秒片段如想延长，只能选 Veo 3.1 Lite 再做 Extend。

**下载**：生成完把鼠标移到视频卡片上 → 「⋮ / More」→「Download」→ mp4。建议命名 `KpopA_女团刀群.mp4` … `KpopJ_舞台谢幕.mp4`，放到 `豆包动作视频/` 或根目录都行，告诉我就行。

---

## 2. 通用锁定块（英文，每条 prompt 都贴在最前面）

```
[CHARACTER & SCENE LOCK]
Image 1 = the left character: a cheerful chibi boy mascot with spiky blue hair and a little ahoge, light-blue headphones, light-blue zip hoodie with white trim, a blue whale tail, white pants, blue-and-white sneakers.
Image 2 = the right character: a cheerful chibi robot mascot with a smooth silver-white helmet head and a round emblem on the forehead, teal-green headphones, a dark navy hoodie with teal-green trim and a round chest emblem, dark trousers, teal-accented dark sneakers.
Image 3 = the two-shot reference: the two characters standing side by side in a bright, clean light grey-white photo studio with a soft floor reflection.
Keep their exact head designs, outfits, colors and chibi proportions from the reference images.
Both characters stand side by side, full body from head to toe in frame, feet always visible, never cropped.
Static locked-off straight-on camera at eye level: no camera movement, no pan, no zoom, no cuts, single continuous shot.
Plain light grey-white studio backdrop with a faint floor reflection. No other people, no text, no logos, no captions, no watermarks, no split screen.
Silent performance: no singing, no dialogue, no lip-sync; cheerful closed-mouth smiles and cute eye expressions only.
The whole clip is exactly 8 seconds, divided into four clearly different dance moves of about 2 seconds each, with a crisp stop on the beat between moves.
```

---

## 3. K-pop A–J 动作段（英文，逐段粘在锁定块后面）

设计覆盖：女团刀群 / 男团力量 / 甜心手势 / 复古 Disco / 腰胯律动 / 洗脑手势舞 / 队形齐步 / 芭蕾融合 / 抒情慢舞 / 舞台谢幕，能量从「高能锋利 → 中能可爱 → 低能抒情 → 谢幕」全覆盖，动作与已有 hiphop A–J、芭蕾 A–J 不重复（不用 Robot/Pop/Wave/Dab/Floss/Moonwalk 等）。

### A — 女团刀群 Girl-Crush Point（高能·锋利）→ `KpopA`

```
Both characters dance a synchronized K-pop girl-crush point choreography at about 128 BPM, sharp, confident and cool, with crisp freezes on the beat:
1) Finger-gun point: both hands make finger guns at chest level, snap them diagonally up to the sides and freeze with a cool head tilt;
2) Cross and snap: arms cross in front of the chest, then snap open wide to both sides with a sharp shoulder bounce;
3) Hip-out step: take one sharp step to the side with one hand on the hip and the other arm pointing to the sky, push the hip out and hold the pose for a beat;
4) Chest bounce pose: lean slightly forward with both fists pulled back beside the chest, bounce the shoulders twice on the beat, then spring upright with a confident nod.
Crisp, synchronized, confident and cute; clean holds on every beat.
```

### B — 男团力量 Boy-Group Power（高能·力量）→ `KpopB`

```
Both characters dance a synchronized K-pop boy-group power choreography at about 124 BPM, strong and punchy like a synchronized group formation:
1) Wide-stance punch: drop into a wide stance, bounce the knees and punch one fist forward, then the other, alternating on the beat;
2) Elbow drive: swing both bent elbows sharply to the left, then to the right, twisting the torso each time;
3) Chest pull: grab the chest of the hoodie with both hands, pull down sharply with one stomp of the foot, then lift the chin;
4) V-arm march: throw both arms up into a wide V and march in place with high knees, then freeze with arms held high.
Powerful, synchronized, weighty and cute; every hit lands on the beat.
```

### C — 甜心手势 Cute Point（中能·可爱）→ `KpopC`

```
Both characters dance a synchronized cute K-pop point choreography at about 112 BPM, sweet and playful like a fan-chant point dance:
1) Finger heart: bring the thumb and index finger together into a finger heart beside the cheek, tilt the head and pop the hip;
2) Cheek poke: both index fingers poke the cheeks, then do a small happy bounce;
3) Big heart overhead: raise both arms above the head and curve them into a big heart shape, swaying side to side;
4) Shuffle wave: quick light side-shuffle steps to the left and right while both hands wave open near the shoulders.
Sweet, bubbly, synchronized and cute; bright smiles and clean holds.
```

### D — 复古 Disco Funk（中高能·弹跳）→ `KpopD`

```
Both characters dance a synchronized K-pop retro disco-funk choreography at about 118 BPM, groovy and bouncy with a funky knee bounce:
1) Disco point: one arm points diagonally up, then swaps to the other arm pointing diagonally down, bouncing the knees on each switch;
2) Hip sway circles: both hands roll in small circles beside the waist while the hips sway left and right;
3) Spin and brush hair: do one quick full spin in place and land with one hand brushing back the hair;
4) Clap under the knee: clap both hands under the raised knee, alternate knees, bouncing to the groove.
Funky, groovy, playful and cute; loose shoulders and bouncy rhythm.
```

### E — 腰胯律动 Hip-Sway Groove（中高能·酷感）→ `KpopE`

```
Both characters dance a synchronized K-pop confident hip-sway groove at about 116 BPM, smooth and sassy-cool:
1) Knee-bounce hip pop: hands rest on the thighs with knees slightly bent, pop the hip to the left then to the right twice;
2) Side body roll: hands slide along the hips while a soft wave rolls from the chest down to the hips, leaning to one side then the other;
3) Figure-eight hips: both arms stretch out to the sides with elbows pumping forward and back while the hips trace a figure-eight;
4) Over-shoulder look: turn the back to the camera, look back over the shoulder, then turn around with a playful "come here" finger hook.
Smooth, confident, sassy and cute; fluid hips with clean accents on the beat.
```

### F — 洗脑手势舞 Challenge Finger Choreo（中能·可爱）→ `KpopF`

```
Both characters dance a synchronized K-pop challenge-style finger choreography at about 110 BPM, playful and addictive:
1) Window frame: both hands trace a rectangle in the air in front of the face, then pop the head through it;
2) Cat paws: raise both fists beside the cheeks like cat paws, pull them down twice with a cheeky head tilt;
3) Eyes-cheeks-hips: point both index fingers to the eyes, then to the cheeks, then to the hip, snapping the hip on the last point;
4) Palm plant: press both palms together in front of the chest, then push them forward and open them toward the camera.
Playful, snappy, cute and synchronized; big clear hand gestures in front of the body.
```

### G — 队形齐步 Formation Step（中高能·利落）→ `KpopG`

```
Both characters dance a synchronized K-pop formation-style footwork sequence at about 120 BPM, crisp and clean like a group formation change:
1) Two-step slide: take two crisp steps to the side together, arms swinging diagonally like a line;
2) Cross-step turn: cross one foot over the other, turn the shoulders the opposite way, then uncross;
3) Lunge push: step forward into a small lunge and push both palms forward, then step back and pull the hands to the waist;
4) Quarter-spin drop: hop a quarter turn, drop into a low stance and throw one arm out to the side, freezing the pose.
Crisp, rhythmic, synchronized and cute; sharp stops and clean lines.
```

### H — 芭蕾融合 Ballet-licious Fusion（中低能·优雅）→ `KpopH`

```
Both characters dance a synchronized K-pop ballet-fusion choreography at about 104 BPM, graceful with K-pop sparkle:
1) Arm arc and hip out: sweep both arms in a wide rounded arc in front of the body while popping the hip to one side;
2) Petit jeté with point: do a small skipping jump to the side, land with one arm reaching diagonally up and the index finger pointing;
3) Single turn: rise onto the toes and spin one full turn, then stop with both hands framing the face;
4) Toe tap and wrist roll: point one toe to the floor, roll both wrists beside the body, and finish with a cheeky head tilt.
Elegant, playful, light and synchronized; soft arms and crisp poses.
```

### I — 抒情慢舞 Ballad Soft（低能·柔）→ `KpopI`

```
Both characters dance a synchronized slow K-pop ballad section at about 84 BPM, soft, emotional and graceful, moving slowly and smoothly:
1) Hand on heart: place one hand on the chest, slowly tilt the head and sway;
2) Reach out: slowly stretch one arm forward with an open palm, then draw it back to the chest;
3) Shoulder hug: cross both arms over the chest and gently sway side to side;
4) Open arms: slowly raise both arms up and open them in a soft arc, then bring the hands together in a small heart.
Gentle, lyrical, synchronized and touching; minimal footwork, smooth slow motion.
```

### J — 舞台高潮谢幕 Stage Finale（高能·谢幕）→ `KpopJ`

```
Both characters dance a synchronized K-pop stage finale at about 132 BPM, explosive and joyful like the last chorus and ending pose:
1) Jump point: jump up and point both index fingers to the ceiling, landing in a wide stance;
2) Hair flick and step: flick the head to one side, step out wide and snap one arm across the body;
3) Sync kick-step: kick one leg forward on the beat, switch legs, arms pumping up and down;
4) Ending pose: snap into a big final pose with one arm up and one hand on the hip, then bow slightly and make a finger heart toward the camera.
Energetic, synced, celebratory and cute; big crisp poses with a cheerful ending.
```

---

## 4. 拿到视频后的入库流程（我这边的活）

1. 检查：两角色一致 / 全身入画 / 固定机位无剪辑 / 8s / 16:9 / 无文字水印。
2. 转 30fps、1280×720、crf20、`-an`；有角标再做 delogo。
3. `node plugin/tools/wcds-dance.mjs add --style kpop --opacity 0.15` → 自动按运动低谷切 4–5 个动作单元。
4. 宿主/客户端加 `kpop` 舞种：`stylePref` 第 5 项「K-pop 编舞」、BPM 分档（建议 110–128 区间优先 K-pop，auto 仍保留 hiphop/ballet），`curl 127.0.0.1:7891/ctl?reload=1` 热加载。
5. 更新 manifest / README / docs/move-library.md，实机验证后提交推送。

---

## 5. 2026-12-29 实收结果（已入池 · Stage 23）

- 收到 11 段（用户把 A–J 之外多做了 1 段），全部两角色/浅灰白影棚/固定机位/无角标，仅 **F 段 0.5–3.5s 左侧「窗框手势」被画成实体灰框** → 裁掉前 3.85s 只保留 3.85–8.0s（4.1s）。
- 已转码入库 `plugin/assets/dance/duo-kpop-a…k.mp4`（映射见 `docs/move-library.md` §10），设置面板新增「只跳 K-pop 编舞」。
