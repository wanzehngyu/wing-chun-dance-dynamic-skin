# 豆包网页版「AI 创作 → 视频」剩余动作提示词（10 秒 × 4 动作 / 段）

> 用法：网页版 doubao.com → 左侧「AI 创作」→ 切「视频」→ 模型选 **Seedance 2.0（不带「升级」标的）** → 上传三张参考图：`docs/ref-deepseek-mascot.png`、`docs/ref-openai-mascot.png`、`docs/duo-first-frame.png`（有「首帧」位就把第 3 张设为首帧）→ 比例 **16:9**、时长 **10s** → 粘贴下面【通用设定段】+ 对应段落 → 生成 → 下载 mp4 丢到项目根目录 `豆包动作视频/` 文件夹，告诉我文件名即可（我负责去水印、转 30fps、切单元、入池、实测）。

---

## 通用设定段（每次都粘在最前面）

```
参考我上传的3张图片：图1是左边的蓝发男生，图2是右边的银白头盔机器人，图3是两人的合影和影棚场景。
保持两个角色的头部造型、服装、颜色、比例与图片完全一致：左边蓝发、戴浅蓝耳机、蓝色连帽卫衣、白色长裤、蓝白鞋、身后有蓝色鲸尾；右边银白头盔、深蓝卫衣配青绿滚边、圆形胸标、青绿耳罩、深色长裤、青绿配色鞋。
两个角色全身从头到脚入镜，脚不超出画面。固定机位正面平拍，不推拉、不剪辑、不换场景；纯浅灰白影棚背景带淡淡地面反光；不要文字、logo、字幕、水印，不要其他人。
```

---

## 街舞 D —— Popping / Locking 机械卡点（最“激情”，高优先）

```
【通用设定段】
两人同步表演 Popping / Locking 风格的机械卡点街舞，动作像被电流击中一样一顿一顿，每个动作约2.5秒，动作清晰有分隔，Cute & cool：
1）Robot 机械人：身体和手臂一节一节地转动，每个位置定格一下；
2）Pop 爆点：胸口和手臂瞬间收紧弹出，再放松；
3）Tutting 埃及手：双臂在胸前摆出90°几何方框造型，左右换手；
4）Lock 锁定：双臂屈肘定住，弹一下再收回来。
```

## 街舞 E —— 下地 / 旋转 炸场（可选，第三顺位）

```
【通用设定段】
两人同步表演街舞下地与旋转动作，每个动作约2.5秒，干净利落、滑稽可爱：
1）C-Walk：双脚脚跟脚尖交错左右移动，双手自然摆动；
2）6-step 六步：双手撑地，双腿交替绕圈迈步；
3）Baby Freeze：双手撑地，双膝架在手臂上定格平衡；
4）起身转身：从地面弹起，原地转一圈接双手举起收尾。
```

## 芭蕾 C —— 流动连接 + 小跳（高优先）

```
【通用设定段】
两人同步做芭蕾把杆外的流动连接组合，身姿挺拔、脚尖外开、手臂圆润，每个动作约2.5秒，轻盈优雅：
1）Chassé 追步：前脚滑出，后脚跟上并拢；
2）Glissade 滑步：擦地跳出，再并脚落地；
3）Pas de bourrée 三步换位：后-旁-前三步小步移动；
4）Échappé 打开：双脚跳起打开到二位蹲，再跳起并回五位。
```

## 芭蕾 D —— 旋转 + 大跳（高潮段落，高优先）

```
【通用设定段】
两人同步做芭蕾高潮段落，旋转与大跳，每个动作约2.5秒，优雅有力量：
1）Pirouette 单腿转：吸腿立脚尖原地转一整圈，双臂抱圆；
2）Chaînés 链式转：双脚并拢快速交替小转一圈；
3）Piqué arabesque 上步阿拉贝斯克：上步立脚尖，后腿向后抬起伸直；
4）Grand jeté 大跳：向前大跳，空中前后劈叉，轻盈落地。
```

## 芭蕾 E —— 表演性 / 谢幕（可选，最后顺位）

```
【通用设定段】
两人同步做芭蕾表演性组合与谢幕，每个动作约2.5秒，优雅温柔：
1）Cambré 旁弯：双脚站好，上身向侧缓缓弯下再起；
2）Penché 俯身：单腿站立，上身前倾，后腿向后高高抬起；
3）Pas de chat 猫跳：双脚依次向上收起跳起，像小猫跃过；
4）Révérence 谢幕：双手提裙摆，优雅屈膝行礼，起身微笑。
```

---

## 可做可不做：新舞种（动作池已够用时再说）

- **K-pop 编舞段**（如舞台刀群舞定点 + 手势 + 顶胯）
- **民族舞段**（如蒙古舞抖肩、傣族舞三道弯、新疆舞动脖 + 转腕）
- **伦巴段**（方形步、纽约步、定点转）

> 每新开一个舞种，需要另外定一套 style 标签（现有只有 `hiphop` 和 `ballet`，BPM ≥120 选街舞、≤100 选芭蕾）。

---

## Stage 18 扩容：街舞 F–J / 芭蕾 F–J（2026-12-28，豆包网页版 · 学生标准套餐）

> 与 A–E 的区分：街舞补 House 律动、Krump 力量、Gliding/Isolation 控制、爆款 2、Locking 全套；芭蕾补 Allegro 小跳、分腿跳、Adagio 慢板控制、旋转进阶、大跳进阶与定格。每段仍是 10s × 4 动作（各约 2.5s），沿用同一【通用设定段】与同一参考图对话。

### 街舞 F —— House / Jacking 律动（`duo-hiphop-f`）

```
【通用设定段】
两人同步表演 House 律动街舞，动作松弛有弹性，每个动作约2.5秒，清晰有分隔，Cute & cool：
1）Jacking 推手：双臂在胸前交替向前推拉，双膝跟着弹跳；
2）Loosening 松弛甩臂：肩膀放松，双臂和上身快速抖动甩开；
3）Sidewalk 侧滑步：双脚侧向滑动交叉换重心，双手自然打拍；
4）Heel Toe Twist 脚跟脚尖：一脚脚跟点地、另一脚脚尖点地交替扭动，双臂大幅摆动。
```

### 街舞 G —— Krump 狂派力量（`duo-hiphop-g`）

```
【通用设定段】
两人同步表演 Krump 狂派街舞，动作充满力量与爆发感，每个动作约2.5秒，清晰有分隔，Cute & cool：
1）Chest Pop 胸口爆发：挺胸收腹，胸口瞬间向前爆发震动，再放松；
2）Arm Swing 大摆臂：双臂大幅向两侧甩开，再收回胸前架起；
3）Stomp 跺脚：重踩脚步向前逼近，双拳握紧，身体前倾；
4）Point 定格指：手臂用力指向斜前方，眼神看向指尖，定格一下。
```

### 街舞 H —— Gliding + Isolation 太空步与分离控制（`duo-hiphop-h`）

```
【通用设定段】
两人同步表演街舞 Gliding 与 Isolation 控制动作，流畅又稳，每个动作约2.5秒，清晰有分隔，Cute & cool：
1）Moonwalk 太空步：双脚交替向后滑步，像在原地向前行走；
2）Side Glide 侧滑：双脚平滑向一侧滑移，手臂向相反方向舒展；
3）Body Wave 身体波浪：从头顶到腰部一节一节向前传递波浪，双膝微屈；
4）Chest Isolation 胸部分离：肩膀和胯保持不动，只让胸部左右平移。
```

### 街舞 I —— 抖音爆款 2（`duo-hiphop-i`）

```
【通用设定段】
两人同步表演抖音爆款街舞动作，每个动作约2.5秒，清晰有分隔，Cute & cool：
1）Nae Nae 摆胯挥手：单臂高举左右挥动，另一手叉腰，同时侧向摆胯；
2）Whip 甩手扭身：双臂向一侧甩出，身体跟着扭动换边；
3）Dab 捂脸手势：一臂斜上伸直，另一臂横在脸前，低头定格；
4）Stanky Legg 抖腿：单腿抬起快速摆动小腿，双臂配合律动。
```

### 街舞 J —— Locking 全套（`duo-hiphop-j`）

```
【通用设定段】
两人同步表演 Locking 锁定舞全套动作，每个动作约2.5秒，清晰有分隔，Cute & cool：
1）Scooby Doo 摆臂收腿：双手向两侧摆动，身体下沉再起身；
2）Which-a-way 指方向：双臂朝斜上方伸出，左右换方向指；
3）Muscle Man 秀肌肉：双臂架起展示二头肌，左右换姿势定格；
4）Wrist Rolls 转腕指天：双手转动手腕，从下绕到上方指向天空定格。
```

### 芭蕾 F —— Allegro 小跳 1（`duo-ballet-f`）

```
【通用设定段】
两人同步做芭蕾小跳 Allegro 组合，身姿挺拔、脚尖外开、手臂圆润，每个动作约2.5秒，轻盈有弹性：
1）Sauté 小跳：一位脚蹲下再原地垂直小跳，落地轻稳；
2）Changement 五位换脚跳：五位蹲下跳起，空中前后脚互换落地；
3）Soubresaut 并腿跳：双脚并紧跳起，脚尖绷直，身体微微后仰；
4）Assemblé 并合跳：单腿向旁踢出，空中两脚并拢落地。
```

### 芭蕾 G —— Allegro 分腿跳（`duo-ballet-g`）

```
【通用设定段】
两人同步做芭蕾分腿跳组合，身姿挺拔、脚尖外开、手臂圆润，每个动作约2.5秒，轻盈优雅：
1）Sissonne fermée 闭合分腿跳：双脚起跳，前后分开落地再并脚；
2）Sissonne ouverte 打开分腿跳：跳起分腿，单脚落地，后腿保持抬起；
3）Ballonné 弹跳：单腿屈膝弹出再收回，像皮球一样弹动；
4）Cabriole 击腿跳：单腿向前抬起跳起，另一腿追上在空中轻击。
```

### 芭蕾 H —— Adagio 慢板控制（`duo-ballet-h`）

```
【通用设定段】
两人同步做芭蕾慢板 Adagio 控制组合，动作舒展稳定，每个动作约2.5秒，优雅从容：
1）Attitude 姿态：单腿站立，另一腿屈膝向后抬起，手臂成圆润弧形；
2）Promenade 慢转：保持姿态，用脚尖慢慢原地转一圈；
3）Développé lent 慢伸腿：慢慢抬膝到腿前，再缓缓向前伸直；
4）Grand rond de jambe 大绕腿：抬起的腿从旁侧划大弧线到后方。
```

### 芭蕾 I —— 旋转进阶（`duo-ballet-i`）

```
【通用设定段】
两人同步做芭蕾旋转进阶组合，每个动作约2.5秒，稳定优雅：
1）Piqué turn 上步转：上步立脚尖，吸腿原地转一整圈；
2）Soutenu turn 收脚转：蹲下收脚并拢，立脚尖原地转一圈；
3）Attitude turn 阿蒂迪德转：后抬屈腿姿态立脚尖旋转一圈；
4）Fouetté 鞭腿转：单腿立脚尖，另一腿向旁甩出再收回，连续转两圈。
```

### 芭蕾 J —— 大跳进阶与定格（`duo-ballet-j`）

```
【通用设定段】
两人同步做芭蕾大跳进阶与定格组合，每个动作约2.5秒，舒展有力量：
1）Pas couru 小碎步：脚尖小碎步向前助跑；
2）Tour jeté 转身大跳：单腿起跳，空中转半圈换腿，像风车一样打开；
3）Saut de chat 猫式大跳：单腿前踢起跳，双腿在空中前后劈开；
4）Arabesque 定格：落地单腿站立，后腿向后伸直，双臂打开定格。
```

---

## 已经做完的（不用再做）

| 舞种 | 舞段 | 状态 |
| --- | --- | --- |
| 街舞 A | `duo-hiphop`（bounce/rock/arm wave/指天/侧弓步/击掌/转身） | ✅ 5 units |
| 街舞 B | `duo-hiphop-b`（Running Man / Cabbage Patch / Roger Rabbit / Kick Ball Change / Happy Feet） | ✅ 5 units |
| 街舞 C | `duo-hiphop-c`（Harlem Shake / Dougie / Floss / Milly Rock，豆包 Seedance 2.0 出） | ✅ 5 units |
| 街舞 D | `duo-hiphop-d`（Robot / Pop / Tutting / Lock，豆包 Seedance 2.0 出） | ✅ 5 units |
| 芭蕾 A | `duo-ballet`（行礼 / port de bras / relevé 转 / arabesque / 高举） | ✅ 5 units |
| 芭蕾 B | `duo-ballet-b`（plié / tendu / jeté / rond de jambe / développé / grand battement） | ✅ 5 units |
| 芭蕾 C | `duo-ballet-c`（Chassé / Glissade / Pas de bourrée / Échappé，豆包 Seedance 2.0 出） | ✅ 5 units |
| 街舞 E | `duo-hiphop-e`（C-Walk / 6-step / Baby Freeze / 起身转身，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 D | `duo-ballet-d`（Pirouette / Chaînés / Piqué arabesque / Grand jeté，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 E | `duo-ballet-e`（Cambré / Penché / Pas de chat / Révérence，豆包 Seedance 2.0 Mini 出） | ✅ 6 units |
| 街舞 F | `duo-hiphop-f`（Jacking / Loosening / Sidewalk / Heel Toe Twist，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 街舞 G | `duo-hiphop-g`（Chest Pop / Arm Swing / Stomp / Point，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 街舞 H | `duo-hiphop-h`（Moonwalk / Side Glide / Body Wave / Chest Isolation，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 街舞 I | `duo-hiphop-i`（Nae Nae / Whip / Dab / Stanky Legg，豆包 Seedance 2.0 Mini 出） | ✅ 6 units |
| 街舞 J | `duo-hiphop-j`（Scooby Doo / Which-a-way / Muscle Man / Wrist Rolls，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 F | `duo-ballet-f`（Sauté / Changement / Soubresaut / Assemblé，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 G | `duo-ballet-g`（Sissonne fermée / Sissonne ouverte / Ballonné / Cabriole，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 H | `duo-ballet-h`（Attitude / Promenade / Développé lent / Grand rond de jambe，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 I | `duo-ballet-i`（Piqué turn / Soutenu turn / Attitude turn / Fouetté，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |
| 芭蕾 J | `duo-ballet-j`（Pas couru / Tour jeté / Saut de chat / Arabesque 定格，豆包 Seedance 2.0 Mini 出） | ✅ 5 units |

## 剩余待做

- 街舞 A–J、芭蕾 A–J **全部 20 段已生成入池**（A–E 12-28 上午；F–J 12-28 下午用学生标准套餐额度完成；hiphop 池 10 片段 / 51 units，ballet 池 10 片段 / 51 units）
- 新舞种（K-pop / 民族舞 / 伦巴）等以后想扩时再做；如再补同舞种，优先按 docs/move-library.md 里还没用过的动作（如街舞 Power moves 大风车/背旋、芭蕾 Entrechat/绕场谢幕等）

## 排期建议（按性价比）

1. **街舞 D**（Popping 机械卡点）—— “激情歌”最需要，先做
2. **芭蕾 C**（流动连接 + 小跳）
3. **芭蕾 D**（旋转 + 大跳）
4. 街舞 E（下地/旋转，可选）
5. 芭蕾 E（表演/谢幕，可选）

做完 1–3，街舞池 20 units、芭蕾池 20 units（各 4 个 clip），换歌基本不会重样。
---

## Stage 19：咏春《我俩天下第一好》21s 二创重制（豆包桌面端 AI 创作 · Seedance 2.0 Fast）

> ⚠️ **历史存档（已撤回，2026-12-28）**：本路线产出的 Seedance 2.0 Fast 版成片被用户验收否决（动作与参考编舞完全不符），提交 `0e93004` 已撤回。最终上线的是用户在**其他平台**自行生成的 `视频生成与检查交付.mp4`（15.04s 白底双角色），经去水印 + 匀速拉伸到 21.208s 接入内置库 `duo-yongchun`，详见 `docs/move-library.md` Stage 19 节。下面的提示词/流程仅留作记录，不要再照此重跑。

- 参考视频切成两段（分段点 11.0s = 参考片运动低谷帧，两段时长刚好各 ≈10s，符合桌面端单段上限）：
  - A：`豆包动作视频/咏春参考A_0-11s.mp4`（11.0s）
  - B：`豆包动作视频/咏春参考B_11-21s.mp4`（10.22s）
- 每次上传清单：参考视频 1 条 + 三张角色参考图（`角色参考_蓝发男生.png` / `角色参考_银白机器人.png` / `角色参考_双人合影.png`，分别是 `docs/ref-deepseek-mascot.png`、`docs/ref-openai-mascot.png`、`docs/duo-first-frame.png` 的副本）。
- 模型/参数：Seedance 2.0 Fast，16:9 横屏，10s，720p 观感。

**A 段（0–11s）提示词**：

> 以参考视频为准，完整复刻其中的双人舞蹈动作、节拍与镜头：把原视频里的两个动物主角替换成参考图中的两位卡通角色——左边是蓝发戴耳机的卡通男生，右边是银白色头盔的卡通机器人，两位角色的造型、发型、配色、服装必须与这三张参考图完全一致。背景改成纯白色/浅灰白的干净影棚无缝背景。画面里绝对不要出现狗、公鸡等任何动物，也不要出现秋天风景、树林、落叶或任何原视频背景。固定机位、全身景别、双人左右站位与原视频一致，动作节奏与原视频逐拍对齐。不要字幕、不要文字、不要logo、不要水印。横屏16:9，高清。

**B 段（11–21s）提示词**：

> 这段参考视频是同一支双人舞的后半段（约 11–21 秒）：按同样的要求重制。把视频里的两个动物主角换成参考图中的两位卡通角色——左边是蓝发戴耳机的卡通男生，右边是银白色头盔的卡通机器人，两位的造型、发型、配色、服装必须与这三张参考图完全一致。背景改成纯白色/浅灰白的干净影棚无缝背景；画面里绝对不要出现狗、公鸡等任何动物，也不要出现秋天风景、树林、落叶或任何原视频背景。固定机位、全身景别、双人左右站位与参考视频一致，动作节奏逐拍对齐这段参考视频。不要字幕、不要文字、不要logo、不要水印。横屏16:9，高清。

**桌面端流程要点（Stage 19 实测）**：

1. 左侧栏「AI 创作」→ 顶部切「视频」tab → 输入框左下 `+` → 原生文件框（该页支持上传视频）；
2. 逐次选：参考视频 → 3 张角色图（每次点 `+` 都会重新弹文件框，默认停在 `豆包动作视频` 文件夹，双击进入后按行点选再点「打开」）；
3. 在「描述你想要的视频」粘贴提示词 → 点蓝色发送 → 跳进一个新会话，豆包先给出参数确认；
4. 在会话输入框发「确认，开始生成」→ 提示「本次使用 Seedance 2.0 Fast 生成，预计等待 5 分钟…」（当日免费 3 次用完会提示「本次将消耗付费额度，并使用优先生成通道」）；
5. 出现「你的视频生成好了。」→ 在会话里点视频卡片，右侧预览面板打开 → 右上角 ⬇ 下载到 `~/Downloads/`；对话页里只有 ⬇/… ，没有别的保存入口。

**产物（去水印前）**：`豆包动作视频/咏春重制A_0-11s.mp4`、`咏春重制B_11-21s.mp4`（均 1280×720 / 24fps / 241 帧 / 10.04s）。之后做「豆包AI生成」动态水印去除（左上/右下两个固定角框做横向线性插值覆盖）并各自拉伸对齐到 11.0s + 10.223s 拼接为 21.21s 的 `plugin/assets/dance/duo-yongchun.mp4`。
