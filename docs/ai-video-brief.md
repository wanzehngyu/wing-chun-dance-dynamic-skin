# 用别的 AI（Gemini / Veo 等）生成舞蹈素材的交接说明（Brief）

> 目的：把「Wing Chun Dance Dynamic Skin」需要的街舞/芭蕾动作片段交给外部视频生成模型（如 Gemini 的 Veo）生成。
> 生成完把 mp4 发回/放进项目，我这边去水印（如有）、压成 1280×720 30fps、`wcds-dance.mjs add --style` 切成动作单元入池即可。

---

## 1. 一句话背景（可以原样贴给 AI）

> I'm building a desktop plugin that shows a very faint (opacity 15%) looping dance video behind an audio spectrum. I need **10–15 second studio clips of two chibi mascot characters dancing in sync**, which I will later cut into 2-second "move units" and recombine by beat. So each clip must contain several **clearly separated, recognizable dance moves** performed by the same two characters in a locked-off camera, with plain background and no text/watermark.

---

## 2. 你需要提供的东西（清单）

| 类别 | 内容 | 在哪里 |
| --- | --- | --- |
| 参考图（必给） | **两张单角色裁剪图**（蓝发耳机吉祥物、银盔机器人）+ **一张双人合影首帧**（1920×1080，确定站位/灯光/影棚） | `docs/ref-deepseek-mascot.png`、`docs/ref-openai-mascot.png`、`docs/duo-first-frame.png` |
| 通用设定（固定块） | 见下面第 3 节英文「Character & scene lock」，每次粘贴提示词都带上 | 本文档 |
| 分段动作提示词 | 见第 4 节（街舞 B/C/D、芭蕾 B/C，任选要做的段落复制） | 本文档 |
| 规格要求 | 16:9 横屏、720p（或 1080p）、**8 秒**（Veo 带参考图只出 8 秒）、24/30fps、固定机位、无音轨也行（音频会被静音） | 生成界面的选项中设置 |
| 验收清单 | 见第 6 节 | 生成后自己先对一遍 |

**如果只能给一张图**：优先 `docs/duo-first-frame.png`（两个角色 + 站位 + 影棚都在里面）。  
**如果能给多张**：Gemini/Veo 支持最多 3 张参考图 —— 两张单角色图用来锁角色细节，双人合影用来锁构图。

---

## 3. 通用设定块（每条 prompt 前面都带上）

```
[CHARACTER & SCENE LOCK]
Two chibi cartoon mascot characters stand side by side in a bright, clean light grey-white photo studio with a soft reflection on the floor.
LEFT: a cheerful chibi boy mascot with spiky blue hair and a little ahoge, light-blue headphones, light-blue zip hoodie with white trim, a blue whale tail, white pants, blue-and-white sneakers.
RIGHT: a cheerful chibi robot mascot with a smooth silver-white helmet head and a round emblem on the forehead, teal-green headphones, a dark navy hoodie with teal-green trim and a round chest emblem, dark trousers, teal-accented dark sneakers.
Keep their exact head designs, outfits, colors and proportions from the reference images.
Full body in frame from head to toe, feet always visible, never cropped.
Static locked-off straight-on camera at eye level: no camera movement, no zoom, no cuts.
Plain light grey-white studio backdrop with a faint floor reflection. Nobody else, no text, no logos, no captions, no watermarks.
```

---

## 4. 分段提示词（英文，直接复制；每段 8 秒 ≈ 4 个动作 × 2 秒）

### 街舞 B —— Old School（`duo-hiphop-b` 的英文重制版，如果已用即梦生成可跳过）

```
[CHARACTER & SCENE LOCK]  (paste the block above)
Both characters dance Hip-hop Old School moves in perfect sync at about 120 BPM, bouncing their knees to the beat between moves. Each move lasts about 2 seconds, sharp and playful:
1) Running Man: lift the knees alternately in place while pumping both arms forward and back like pulling a rope;
2) Cabbage Patch: draw big circles with both arms in front of the chest while the hips swing in the opposite direction;
3) Roger Rabbit: hop on one foot while kicking the other foot back and crossing it behind, then switch sides;
4) Kick Ball Change: kick the right leg forward, step back, switch weight, then repeat with the left leg.
Clean, energetic, funny and cute; each move clearly separated on the beat.
```

### 街舞 C —— New School 爆款（**推荐下一段做这个**）

```
[CHARACTER & SCENE LOCK]  (paste the block above)
Both characters dance trendy Hip-hop New School moves in perfect sync at about 116 BPM, with a light knee bounce between moves. Each move lasts about 2 seconds, playful and confident:
1) Harlem Shake: swing both shoulders and the upper body strongly forward and back;
2) Dougie: circle the arms in front of the chest while stepping side to side;
3) Floss: swing both straight arms together front and back while the hips swing in the opposite direction;
4) Milly Rock: sway the hips left and right while the arms swing up and down alternately.
Clean, energetic, funny and cute; each move clearly separated on the beat.
```

### 街舞 D —— Popping / Locking 机械卡点（冲“激情卡点”档）

```
[CHARACTER & SCENE LOCK]  (paste the block above)
Both characters perform Popping / Locking style hip-hop, hitting sharp robotic stops on the beat, each move lasting about 2 seconds:
1) Robot: turn the body and arms in stiff mechanical steps, freezing between positions;
2) Pop: snap the chest and arms with a quick muscle pop on each beat;
3) Tutting: form right-angle geometric arm shapes in front of the chest, like an Egyptian pose;
4) Arm Wave: pass a smooth wave from the shoulder down to the fingertips and back.
Crisp, rhythmic, funny and cute; each move clearly separated on the beat.
```

### 芭蕾 B —— 把杆基础（`duo-ballet-b` 的英文重制版，如果已用即梦生成可跳过）

```
[CHARACTER & SCENE LOCK]  (paste the block above)
Both characters perform a synchronized beginner ballet barre combination, standing tall with turned-out feet, graceful rounded arms and soft flowing transitions. Each move lasts about 2 seconds:
1) Demi-plié: bend the knees outward into a small plié and rise back up;
2) Battement tendu: slide one foot along the floor to the front and back in, then the other foot;
3) Battement jeté: brush the leg out and lift it to 45 degrees, then lower it;
4) Rond de jambe: trace a half circle on the floor with the pointed toe.
Light, elegant, graceful, steady tempo.
```

### 芭蕾 C —— 流动连接 + 转

```
[CHARACTER & SCENE LOCK]  (paste the block above)
Both characters perform a synchronized graceful ballet linking combination, light and elegant, each move lasting about 2 seconds:
1) Chassé: slide the front foot out and bring the back foot to follow it;
2) Glissade: brush out into a small jump and close the feet together;
3) Pas de bourrée: three quick steps (behind – side – front) travelling lightly;
4) Pirouette: rise onto half-point and spin one full turn with arms rounded in front.
Light, elegant, graceful, steady tempo.
```

---

## 5. 在 Gemini 里怎么操作（一句话版）

1. 打开 Gemini（App / 网页），在工具或模型选择里选带 **视频生成 / Veo** 的选项；
2. **上传参考图**（最多 3 张：两张单角色图 + `docs/duo-first-frame.png`）；
3. 把「第 3 节通用设定块 + 第 4 节某一段」拼在一起粘贴进去；
4. 参数选：**16:9 横屏、720p（或 1080p）、8s**（Veo 带参考图固定 8 秒）；
5. 生成后下载 mp4，放到项目目录（或直接发到对话里）告诉我文件名；我负责裁角标（如有）、转 30fps/1280×720、切动作单元、`wcds-dance.mjs add --style hiphop|ballet` 入池并测试。

> 补充：Veo 3.1 规格 = 4/6/8 秒（带参考图只能 8 秒）、16:9 或 9:16、720p/1080p/4K、24fps、最多 3 张参考图、原生带音频（我们的插件会静音，音轨无所谓）。

---

## 6. 验收清单（生成完先自己看一眼）

- [ ] 两个角色与参考图一致：左边蓝发耳机蓝卫衣，右边银白头盔深蓝卫衣青绿滚边
- [ ] 全程全身入镜，脚不超出画面
- [ ] 镜头固定不推拉、不剪辑、不换场景
- [ ] 每个动作能分辨出来（不是全程原地乱晃），动作之间有清楚分隔
- [ ] 背景是纯浅灰白影棚，**没有文字、logo、字幕、角标水印**
- [ ] 时长 8s（或 10–15s），16:9 横屏，≥720p
- [ ] 不出现第三个人物、不出现奇怪的手/腿多出

（外部模型一般不带可见角标；如果右下角有可见水印，告我一声，我用 ffmpeg delogo 处理，效果和现在两段一样。）