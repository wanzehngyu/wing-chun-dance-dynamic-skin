# Google Flow 生成 Voguing 动作素材（A–J）交接提示词

> 目标：给「Wing Chun Dance Dynamic Skin」新增 `vogue` 舞种——10 段 8 秒双人 Voguing（Vogue 走秀 / 手部画框 / 定格 Pose）片段（A–J），沿用现有两位卡通角色（左：蓝发耳机男生；右：银白头盔机器人）和浅灰白影棚。
> 平台：Google Flow（flow.google.com）→ Video → **Veo 3.1 Lite** → **Ingredients** 模式。
> 产物拿到后放项目根目录（或 `kpop/` 同级新建 `vogue/` 文件夹都行），我这边去水印（如有）、转 30fps / 1280×720 / 无音轨、切成动作单元入内置库，并加 `vogue` 舞种选项。
> **本次特别加强**：提示词里加了 `[CHARACTER LOCK — DO NOT MODIFY]`（逐条对应两张参考图 + 禁止增删改任何细节/文字/标志 + 图文冲突时以参考图为准），针对上次 Flow 自行改动主角形象（改衣服文字、加徽标、改细节）的问题。

---

## 1. 每次要提供的东西（固定 4 样，A–J 全部一样）

| 类别 | 内容 | 说明 |
| --- | --- | --- |
| 参考图 ×3（每次同一套） | ① `docs/ref-deepseek-mascot.png`（左角色：蓝发耳机卫衣男生）<br>② `docs/ref-openai-mascot.png`（右角色：银白头盔机器人）<br>③ `docs/duo-first-frame.png`（双人站位 + 影棚，1920×1080，16:9） | 在 Flow 项目里上传一次后可 `@` 引用；或每次在 Ingredients 里拖入这 3 张。①② 锁角色造型，③ 只锁影棚/站位/光线 |
| 提示词第 1 段 | 下面的【通用锁定块】（英文，全部 10 段共用，原样粘） | 角色不可改动 + 场景/机位/画幅/禁止项 |
| 提示词第 2 段 | 对应 A–J 其中一段的【动作段】（英文） | 每段 4 个动作 × 约 2 秒 = 8 秒，动作间有清脆定格 |
| 生成设置 | 模型：**Veo 3.1 Lite**；模式：**Video → Ingredients**；比例 **16:9**；时长 **8 秒**；输出数量 **1** | Veo 3.1 Ingredients 只支持 8 秒；**不要选 Quality**（不支持 Ingredients，会忽略参考图）；Fast 贵一倍且不能 Extend |

**注意**：③ `duo-first-frame.png` 两角带有「AI生成」「即梦AI」水印字样——锁定块里已要求「只用它参考影棚/站位/光线，忽略并不复现任何文字水印」。如果生成结果角落还是带出了水印，交给我时我统一 delogo；也可以在 Flow 上传前先把这张图四角裁掉/涂白再传（不影响影棚参考）。

**不要写**：具体人名/团名/歌名/舞种比赛名（容易触发审核或跑偏成真人舞台录像）；不要写需要道具的词（上次 K-pop F 段的 "window frame" 被画成了实体灰框，这次全部写成「用手在空中比划，只有手在动，不出现实物」）。

**额度参考**：免费账号每天 50 积分；Veo 3.1 Lite 每条 10 积分（10 条分两天）；Fast 20 积分/条；Quality 100 积分/条。免费下载最高 720p（入池就是 1280×720，够用）。

**下载与命名**：视频卡片 → 「⋮ / More」→「Download」→ mp4。建议命名 `VogueA_台步开场.mp4`、`VogueB_手部画框.mp4` … `VogueJ_谢幕定格.mp4`。

---

## 2. 通用锁定块（英文，每条 prompt 都贴在最前面）

```
[CHARACTER LOCK — DO NOT MODIFY THE CHARACTERS]
Image 1 is the ONLY reference for the left character: a chibi boy mascot with spiky blue hair and one water-droplet ahoge curl, light-blue headphones with a glowing fin on the ear cup, a blue zip hoodie with a white quilted front panel, light-blue cuffs and hem, a small whale print, the lettering "DeepSeek" on the chest and a code-bracket patch on one sleeve, a blue whale tail, white jogger pants with cyan trim, and blue-and-white sneakers with a small whale mark. Copy Image 1 EXACTLY.
Image 2 is the ONLY reference for the right character: a chibi robot mascot with a smooth silver-white helmet head, teal ear-cup headphones, a human-like face with teal eyes, a navy zip hoodie with teal-green side panels and a glowing teal knot emblem on the chest, silver robotic hands, dark navy pants with teal panels, and dark teal sneakers. Copy Image 2 EXACTLY.
This is a strict identity lock. Do NOT redesign, restyle, recolor, simplify, age or "improve" either character. Do NOT change their faces, eye shapes, brows, mouths, hairstyles, head shapes, body proportions or chibi sizes. Do NOT change, move, add or remove any clothing piece, cuff, zipper, panel, stripe, patch, emblem, logo, print or lettering on them, and do NOT invent any new text, letters, numbers, symbols, badges or brand marks anywhere. Do NOT blank out or redraw the marks that already exist in Image 1 and Image 2 — reproduce them as they are. Do NOT swap the two characters: the blue-haired boy is always on the LEFT, the silver robot is always on the RIGHT; keep their left/right order and spacing. If any written description in this prompt seems to differ from Image 1 or Image 2, Image 1 and Image 2 win — follow the reference images exactly.
Keep the same 2D digital-illustration chibi art style as the reference images: not photoreal, not live-action, no realistic human proportions.

[SCENE, CAMERA & STYLE LOCK]
Image 3 shows the stage: the two characters standing side by side in a bright, clean light grey-white photo studio with a soft floor reflection. Use Image 3 ONLY for the background, lighting, floor and framing; ignore and never reproduce any text, logos or watermarks that may appear on Image 3. The final video contains no text, captions, subtitles, logos or watermarks of any kind.
Both characters stay in full body from head to toe, shoes and whale tail included, never cropped and never leaving the frame; keep a comfortable margin from all four edges.
Static locked-off straight-on camera at eye level: no camera movement, no pan, no zoom, no tilt, no cuts, single continuous 8-second shot at normal real-time speed (no slow motion, no speed ramps).
Plain light grey-white studio backdrop with a faint floor reflection — nothing else in the room. Do NOT add any props, furniture, windows, real picture frames, mirrors, poles, spotlights, confetti, floating icons, hearts, sparkles, particles or background graphics. When the choreography says the hands draw a shape in the air, ONLY the hands move — no actual shape, rectangle or object appears.
Silent performance: no singing, no dialogue, no lip-sync; cheerful closed-mouth smiles and expressive eyes only.
The clip is exactly 8 seconds, divided into four clearly different dance moves of about 2 seconds each, with a crisp stop and hold on the beat between moves. Both characters dance together in sync, using the same timing.
```

---

## 3. Voguing A–J 动作段（英文，逐段粘在锁定块后面）

> 设计覆盖：台步走秀 / 手部画框（hands） / 画框下潜 / 经典五连 pose（5-count） / 蹲走（duckwalk） / 旋身走秀 / 手指手腕 / 地面造型 / 慢板后仰（dip） / 谢幕定格。全部避开上次 K-pop 已有的动作组合，主打「每拍一个雕塑般的造型 + 夸张手部线条」。

### A — 台步开场 Runway Walk（中高能·气场）→ `VogueA_台步开场.mp4`

```
Both characters dance a synchronized Voguing runway-walk routine at about 118 BPM, poised, confident and fashion-model cool:
1) Both rest one hand on the hip and take two sharp runway model steps in place with a strong hip sway and chins lifted;
2) Cross one foot in front of the other and pivot the shoulders into a three-quarter turn, arms swinging loosely;
3) Whip the head back to face the camera and freeze with one hand on the hip and the other arm extended diagonally down and out;
4) Square the shoulders, slowly lift the chin and hold the proud statue pose for the final beat.
Poised, confident and synchronized; clean lines and crisp stops on every beat.
```

### B — 手部画框 Hands / Frames（中能·精致）→ `VogueB_手部画框.mp4`

```
Both characters dance a synchronized Voguing hands-performance routine at about 112 BPM, precise and expressive, with dramatic hand shapes:
1) Both raise their hands in front of the face, index fingers and thumbs forming an L-shape, tracing an invisible rectangle on the left side and then the right side — only the hands move, no object appears;
2) Push the imaginary frame forward, then sweep it wide to the left and to the right, elbows leading;
3) Frame their own eyes with both hands like a picture frame, peek through, and tilt the head left then right;
4) Snap both arms open into a sharp diagonal line and freeze with one hand high and one hand low.
Precise, playful and synchronized; crisp freezes between the moves.
```

### C — 画框下潜 Boxes & Dips（中高能·帅气）→ `VogueC_画框下潜.mp4`

```
Both characters dance a synchronized Voguing boxes-and-dips routine at about 116 BPM, geometric and stylish:
1) Both hands trace a big square box in the air above their heads, then press the imaginary box down to shoulder level;
2) Bend the knees and dip halfway down while drawing another square box around the waist, holding the low pose for a beat;
3) Rise back up, cross the forearms in front of the chest, then throw them open wide to both sides;
4) Turn the torso to one side and frame the face with both hands, freezing in a three-quarter sculpture pose.
Sharp geometric hand shapes, sassy and stylish; clean holds on every beat. IMPORTANT: the hands must stay empty and fully visible at all times — do NOT draw, spawn or attach any actual boxes, rectangles, white outlines, picture frames, flat panels or grey slabs anywhere in the frame; only the fingers and hands trace shapes in the air.
```

### D — 五连 Pose 5-Count（高能·视觉中心）→ `VogueD_五连pose.mp4`

```
Both characters dance a synchronized Voguing five-count pose sequence at about 122 BPM, snappy and fierce, hitting one clear pose after another on the beat:
1) Throw both arms out into a wide frame, then snap one arm diagonally up and the other across the waist — two quick poses;
2) Turn to the side with one hand on the hip and the other arm pointing to the ceiling — third pose;
3) Lift one knee and frame the face with both hands, tilting the head — fourth pose;
4) Step wide and land in the final sculpture pose: one arm up overhead, one hand on the hip, head tilted, and freeze.
Fast, sharp, confident and perfectly synchronized; every pose lands exactly on the beat.
```

### E — 蹲走 Duckwalk（高能·炸点）→ `VogueE_蹲走.mp4`

```
Both characters dance a synchronized Voguing duckwalk routine at about 124 BPM, bold, springy and high-energy:
1) Drop smoothly into a low squat on both feet with the knees pressed together and both hands resting on the thighs;
2) Duckwalk two small bouncy steps to the left, then two to the right, keeping the knees together and the chest upright;
3) Pop up to standing, cross the forearms in front of the face, then snap them open wide to both sides;
4) Step out into a wide-stance final pose, one arm pointing diagonally up and one hand on the hip, and freeze.
High-energy, playful and synchronized; sharp pops on the beat.
```

### F — 旋身走秀 Catwalk & Spin（中高能·流畅）→ `VogueF_旋身走秀.mp4`

```
Both characters dance a synchronized Voguing catwalk-and-spin routine at about 116 BPM, breezy and fluid:
1) Both take two light catwalk steps in place with loose swinging arms and relaxed hands;
2) Pivot a quarter turn and take two more catwalk steps in place, hips swaying;
3) Spin one full turn on the spot with arms flowing, then face the camera again;
4) Whip one arm across the chest and the other arm up, tilt the head and freeze in a sharp frontal pose.
Fluid, breezy and stylish; clean spin and a crisp final freeze.
```

### G — 手指手腕 Fingers & Wrists（中能·俏皮）→ `VogueG_手指手腕.mp4`

```
Both characters dance a synchronized Voguing fingers-and-wrists routine at about 110 BPM, delicate and playful:
1) Both raise one index finger and draw a slow circle in the air, then a square, with loose rolling wrists — only the hands move;
2) Slide both index fingers down along the cheeks to the jaw, elbows flared out;
3) Roll both wrists in opposite directions beside the shoulders while swaying the hips;
4) Cup both hands under the chin like a flower and tilt the head, freezing in a bright cute pose.
Delicate, precise and synchronized; crisp holds between the moves.
```

### H — 地面造型 Floor Pose（中低能·柔）→ `VogueH_地面造型.mp4`

```
Both characters dance a synchronized Voguing floor-pose routine at about 104 BPM, smooth, controlled and sculptural:
1) Both take one slow step forward and sink gracefully down onto their knees, one hand touching the floor;
2) Sit back on the heels, one hand on the floor and the other arm reaching up in a long diagonal line;
3) Turn the head over the shoulder and sweep one arm across the body, holding the silhouette for a beat;
4) Push up smoothly back to standing, cross the hands at the chest, then open them into a final frame and freeze.
Smooth, dramatic and synchronized; graceful transitions and clean holds.
```

### I — 慢板后仰 Dramatic Dip（低能·抒情）→ `VogueI_慢板后仰.mp4`

```
Both characters dance a synchronized slow Voguing dramatic-dip routine at about 88 BPM, soft and emotional:
1) Both cross the arms over the chest and sway slowly from side to side;
2) Slowly lean back into a gentle dip with one hand resting on the heart and the other arm opening softly;
3) Recover upright, frame the face with both hands, and sway the hips once;
4) Open both arms wide with palms facing the camera, freeze for a beat, then gently lower the hands.
Soft, lyrical and synchronized; slow smooth motion with clean holds.
```

### J — 谢幕定格 Finale（高能·收尾）→ `VogueJ_谢幕定格.mp4`

```
Both characters dance a synchronized Voguing finale routine at about 126 BPM, celebratory and joyful:
1) Both take two brisk runway steps in place with bold swinging arms;
2) Snap both arms into a mirrored frame pose — one hand high, one hand low — and bounce once with the knees;
3) Cross the arms in front of the chest, drop into a small dip, and spring back up;
4) Hit the final pose together: the blue-haired boy raises one arm high while the silver robot puts one hand on the hip and stretches the other arm out, both tilting their heads and freezing with a confident smile, then a tiny nod to the camera.
Big, clean, joyful and synchronized; every hit lands on the beat.
```

---

## 4. 拿到视频后的入库流程（我这边的活）

1. 检查：两角色与参考一致（**重点看有没有被改衣服/加字/删标志/换配色**）/ 全身入画 / 固定机位无剪辑 / 8s / 16:9 / 无文字水印 / 有没有多出道具（框、镜、光斑等）。
2. 有角标/水印就 delogo；统一转 30fps、1280×720、crf20、`-an`，放进 `plugin/assets/dance/duo-vogue-a…j.mp4`。
3. 用 `analyzeUnits` 切动作单元（每段约 4 个单元），写入 `plugin/assets/dance/manifest.json`（`style: "vogue"`）。
4. 宿主/客户端舞种列表加 `vogue`、设置面板加「只跳 Voguing 编舞」；auto 仍只走 hiphop/ballet。
5. 更新 README / docs/move-library.md / plugin/package.json 版本号，重启实测（片段闪烁、启停门控、切舞种回归），提交推送。

---

## 5. 实收结果（2026-12-29）

根目录 `vogue/` 收到 10 段 8s / 1280×720 / 24fps 源片，按画面动作映射入池 9 段（`duo-vogue-{a,b,d,e,f,g,h,i,j}`，各 4 单元）；
**C 段 `Two_mascots_dancing_in_studio_c72c4724.mp4` 未入池**：约 1.3–5.1s 画面里出现跟随身体移动的白色矩形实体框（1.5–2.3s 手掌还变成灰色板子），正好是「手在空中画框」被模型画成真框；干净段不足 3s。
需要按上面已加粗「IMPORTANT」的 C 段提示词重新生成一条（其余 9 段角色形象/服装/logo 均与参考一致，无文字水印）。
