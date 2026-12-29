# 街舞 / 芭蕾 动作词典与「动作采集分镜」（Stage 10 规划稿）

> 目的：额度有限时，先把 **街舞（Hip-hop）** 和 **芭蕾（Ballet）** 两个舞种的动作**采集得越全越细越好**。
> 做法：把动作拆成 2–3 秒的「动作单元」拍进视频 → `wcds-dance.mjs add` 自动切成 units（带能量 + 首尾姿态 p0/p1）→ 客户端按歌曲 BPM 档位 + 姿态衔接 + 整拍量化从单元池里挑段组合。
> 素材越多、边界姿态越全，同一首歌能组合出的序列就越多，**不同歌（不同 BPM / 能量 / 选段种子）理论上可以做到完全不同的动作序列**。

---

## 0. 已验证的事实（生成工具现状）

| 通道 | 能用什么 | 现状 |
| --- | --- | --- |
| 豆包客户端「AI 创作 → 视频」 | Seedance 2.6 / 2.6 Flash / 2.5 / 2.5 Flash / 2.0 / 2.0 Fast / 2.0 Mini；比例 自动/21:9/16:9/4:3/1:1/3:4/9:16；时长滑块 **4–15s**；「+」可加本地文件（参考图/视频） | 界面可正常操作（2026-12-27 实测）；3800 积分在此入口使用 |
| 工作模式对话内 `video_generation` 工具 | seedance_2.0_fast 等 | 仍返回「当前免费视频额度已用完」，`video_token_compute` 额度校验未通过 —— **与豆包 AI 创作的 3800 积分不是同一个池子** |
| 即梦插件（`dreamina-canvas`） | 仅 `seedance_pro_fast`（即梦 Seedance 1.0 Fast，720p，单张首帧、5–10s）非 VIP 可用，20 积分/10s | 剩余 60 积分 ≈ 还能出 3 段 10s |

**角色参考图**：`docs/duo-first-frame.png`（16:9 双人合影首帧，1920×1080，Seedream 5.5 生成，0 积分）。

---

## 1. 街舞 Hip-hop 动作词典（按功能分层）

来源：FraGue 90+ 动作表、116 个 Hiphop 基础元素清单、俄联邦健身操规则动作示例、Udemy 教学大纲。

### 1.1 律动 / Groove（所有动作的底色，任何拍子都能接）

| 动作 | 中文/要点 |
| --- | --- |
| Bounce | 弹动：膝盖随拍上下弹，肩放松 |
| Rock | 上身/肩左右摇 |
| Down bounce / Bounce groove | 重拍向下沉的重律动 |
| Body wave / 躯干波浪 | 头→胸→胯依次传导的波浪 |
| Isolation | 头 / 肩 / 胸 / 胯分离律动（开发身体控制） |
| Bart Simpson | 上身前倾再回弹的律动 |

### 1.2 Old School（70–90 年代，站姿大动作，最出片）

| 动作 | 中文/要点 |
| --- | --- |
| Running Man | 跑步人：原地交替抬膝 + 手臂像拉绳一样前后摆 |
| Roger Rabbit | 兔子：单脚向后交叉点地、加弹动与跳跃，左右换脚 |
| Cabbage Patch | 卷心菜：双臂在胸前画圆 + 胯反方向摆 |
| Smurf | 蓝精灵：双膝下压、身体前倾，双臂交替向前“游” |
| Steve Martin | 踢腿 + 勾脚，左右换 |
| Kick Ball Change | 踢腿→踩球→换重心（三步） |
| Kick & Slide | 踢 + 滑步 |
| Happy Feet | 快乐脚：脚尖/脚跟快速交替跳 |
| Heel Toe Twist | 脚跟脚尖扭转（Heel-toe） |
| Party Machine / SpongeBob | 提膝 + 侧向伸腿 + 跳 |
| The Wop | 下巴引领下压 + 回弹摆臂 |
| Reebok | 上提肩臂做“拉衣服”的动作 |
| Shamrock | 侧步 + 转体 + 并脚小跳 |
| Wu-Tang | 双手轮流斜上举、交叉、收臂 |
| Robocop | 机械战警：一手向上拉、一手肘侧伸，身体侧移 |
| Monkestry（Monastery） | 小步 + 膝盖内扣，手随腿画圈 |
| Smurf / Prep / The Guess / Leo Walk / Camel Walk | 可归为“走步类” |

### 1.3 New School（90 年代–2010s，社交媒体带火的招牌动作）

| 动作 | 中文/要点 |
| --- | --- |
| C-Walk | C 字步：脚踝交错的快速脚步 |
| Harlem Shake | 哈林摇：肩部前后大摆 |
| Dougie | 道吉：手臂划圈 + 点脚换重心 |
| Floss | 牙线：双臂前后摆 + 胯反向摆 |
| Milly Rock | 米莉摇滚：胯左右晃 + 手臂上下摆 |
| Stanky Legg | 抖腿：单腿抬起抖动 |
| Cat Daddy | 弯腰抖胯 + 手扶膝 |
| Nae Nae / Ney Ney | 单手举起摇摆 + 侧步 |
| Whip / Whip Nae Nae | 甩臂 + 步伐 |
| Dab | 单臂斜上 + 另一臂横挡面前 |
| Shoot / Hit Dem Folks | 投篮式比划 |
| The Woah | 双手交替向前推 |
| Chicken Noodle Soup | 点脚 + 手腕转动 |
| Dab / Dougie / Whip 等属于“编舞短视频爆款”，辨识度高 |

### 1.4 Popping / Locking / Tutting / Waving（机械感，适合冲“激情 / 卡点”）

| 动作 | 要点 |
| --- | --- |
| Pop / Hit | 肌肉瞬间收紧的“爆点” |
| Ticking | 快速顿点（机器人抖动） |
| Robot / Animation | 机械人式停顿动作 |
| Tutting | 手臂 90° 几何造型（埃及手） |
| Arm Wave | 手臂波浪（从肩传到指尖） |
| Lock | 锁定：手臂突然定住 |
| Point / Scooby Doo / Which-a-way | Locking 指向类 |
| Wrist rolls | 手腕旋转 |
| Poping Wave combo | Pop + Wave 组合 |

### 1.5 下地 / 地面 / 旋转（可选，进阶，激情歌的“炸点”）

| 动作 | 要点 |
| --- | --- |
| 6-step（六步） | 经典下地脚步 |
| CC step / 4-step / Zulu spin | 下地变体 |
| Baby Freeze / Chair Freeze | 冻结定格 |
| Knee Slide / Knee Spin | 跪滑 / 跪转 |
| Windmill（大风车）/ Backspin（背旋） | 高难power move（风险高，谨慎） |
| Spin / Turn | 转身（360° / 180°） |
| Moonwalk / Slide | 滑步（太空步） |

### 1.6 编舞常用连接 / 阵型步（方便做“衔接”）

| 动作 | 要点 |
| --- | --- |
| Step Touch / V-step / Box Step / L-step | 基础方步 / 侧点步 |
| Grapevine（交叉步） | 侧交叉步 |
| Side Lunge / Squat bounce | 侧弓步 / 蹲弹 |
| Cross + Clap / High-five | 交叉拍手 / 击掌（双人互动） |
| Turn + Point | 转身指天（收尾定格） |

---

## 2. 芭蕾 Ballet 动作词典（按训练逻辑分层）

来源：ABT Ballet Dictionary、Australian Ballet Vocabulary、MasterClass 70 词表、Wikipedia Glossary of ballet、PMC 芭蕾术语表。

### 2.1 姿态 / 方位 / 手位（所有动作的骨架）

| 动作 | 中文/要点 |
| --- | --- |
| 一至五位（1st–5th position） | 脚的五个基本外开位置 |
| En dehors / En dedans | 外旋 / 内旋 |
| Croisé / Effacé / Écarté / Épaulement | 身体方位（交叉/敞开/分开；肩头方向） |
| Bras bas（一位手）/ Port de bras | 手臂低位 / 手臂弧线运动（一到五位手） |
| Cambré | 腰部前/后/侧弯 |
| Arabesque（1st/2nd/3rd） | 单腿站立，另一腿向后伸直（90°） |
| Attitude（devant / derrière） | 单腿站立，另一腿弯 90°（前/后） |
| Penché（Arabesque penchée） | 阿拉贝斯克前倾，后腿高抬 |
| Révérence | 行礼（屈膝 + 鞠躬 + 手臂展开） |

### 2.2 把杆基础（battements & ronds —— 单腿技术的全部零件）

| 动作 | 中文/要点 |
| --- | --- |
| Demi-plié / Grand plié | 半蹲 / 大蹲（膝外开对脚尖） |
| Battement tendu（擦地） | 脚贴地擦出→收回（前/旁/后） |
| Battement dégagé / jeté | 小踢腿（离地 25°/45°） |
| Grand battement | 大踢腿（90°+） |
| Battement frappé | 击打式踢腿（从脚踝快速弹出） |
| Battement fondu | 支撑腿下沉同时工作腿伸出 |
| Petit battement | 小腿在支撑腿前后快速拍打 |
| Rond de jambe（à terre / en l'air） | 划圈（地面/空中，内外） |
| Développé | 吸腿到膝再慢慢伸直（45°/90°） |
| Relevé | 起踵（半脚尖/足尖） |
| Retiré / Passé | 吸腿（脚贴支撑膝） |
| Cou-de-pied | 脚背贴在支撑脚踝处 |

### 2.3 流动连接步（linking —— 单元之间的“胶水”）

| 动作 | 要点 |
| --- | --- |
| Glissade | 滑步（擦出→跳并） |
| Chassé | 追步（前脚滑出，后脚跟上） |
| Pas de bourrée | 三步换位（后-旁-前） |
| Coupé | 切步（换支撑脚） |
| Tombé | 落步（重心前移） |
| Échappé | 打开：一位蹲→二位/四位 |
| Changement de pieds | 五位换脚跳 |
| Pas couru | 小跑步（为大跳蓄力） |
| Balancé / Waltz step | 三拍摇摆步 |
| Temps lié | 连贯转移重心 |

### 2.4 跳跃 / 击腿（Allegro —— 轻盈、欢快，适合快歌）

| 动作 | 要点 |
| --- | --- |
| Petit jeté | 小跳（单脚到单脚） |
| Grand jeté | 大跳（空中劈叉） |
| Assemblé | 并合跳（单脚起双脚落） |
| Sissonne（ouverte / fermée） | 分腿跳 |
| Brisé | 破碎跳（空中击腿） |
| Cabriole | 击腿跳（小腿相击） |
| Ballonné / Ballotté | 球样弹跳 / 摇摆跳 |
| Pas de chat | 猫跳（双脚依次收） |
| Saut de chat | 猫式大跳 |
| Entrechat（quatre/trois） | 空中交叉击腿 |
| Grand échappé | 大二位换位跳 |
| Tour jeté / Grand jeté en tournant | 转身大跳 |

### 2.5 旋转（Turns —— 视觉中心，适合高潮段）

| 动作 | 要点 |
| --- | --- |
| Pirouette（en dehors / en dedans） | 单腿转（吸腿 retiré） |
| Piqué turn / Piqué arabesque | 上步立脚尖转 / 上步成阿拉贝斯克 |
| Chaînés（déboulés） | 链式转（双脚快速交替） |
| Fouetté（rond de jambe en tournant） | 鞭转（甩腿给动力） |
| Soutenu / Détourné | 收脚转 / 反向转 |
| Attitude turn | 阿蒂迪德转 |
| À la seconde turn | 旁腿 90° 转 |
| Tour en l'air | 空中直体转 |

### 2.6 表演性 / 双人（舞台感）

| 动作 | 要点 |
| --- | --- |
| Adage / Adagio | 慢板控制组合 |
| Promenade | 被扶着慢慢转圈展示姿态 |
| Pas de deux | 双人舞（扶举、托举、同步行礼） |
| Reverence | 谢幕行礼 |

---

## 3. 额度有限时的「动作采集分镜」（建议）

原则：**每个舞种先做深、不做宽**。每段 15 秒放 5–6 个动作，每个动作 2.2–2.6 秒（留着陆/过渡），动作之间用同一律动连接（街舞是 bounce，芭蕾是 plié+port de bras），这样切出来的单元首尾姿态互相接近、容易接。

### 3.1 街舞 Hip-hop（已有 A → 再做 B/C/D，必要时 E）

| 编号 | 时长 | 动作顺序（每段 5–6 个） | 覆盖能力 |
| --- | --- | --- | --- |
| A `duo-hiphop`（已有） | 10s | bounce → rock → arm wave → 指天 → 侧弓步 → 击掌 → 转身 | 律动 + 基础站姿 |
| **B** | 15s | Running Man → Cabbage Patch → Roger Rabbit → Kick Ball Change → Happy Feet → Smurf | Old School 脚步经典 |
| ~~B~~ ✅ 已生成 `duo-hiphop-b`（10s，即梦 Seedance 1.0 Fast，5 units） | 10s | Running Man → Cabbage Patch → Roger Rabbit → Kick Ball Change → Happy Feet（原计划 6 个动作含 Smurf，10s 版略去） | Old School 脚步经典 |
| **C** | 15s | Harlem Shake → Dougie → Floss → Milly Rock → Stanky Legg → Nae Nae | New School 爆款编舞 |
| ~~C~~ ✅ 已生成 `duo-hiphop-c`（10s，豆包 Seedance 2.0，5 units） | 10s | Harlem Shake → Dougie → Floss → Milly Rock（10s 版 4 个动作） | New School 爆款编舞 |
| **D** | 15s | Robot/Robocop → Pop（爆点）→ Ticking → Tutting 几何手势 → Arm Wave → Lock 定格 | Popping/Locking 机械卡点（最“激情”） |
| ~~D~~ ✅ 已生成 `duo-hiphop-d`（10s，豆包 Seedance 2.0，5 units） | 10s | Robot 机械人 → Pop 爆点 → Tutting 埃及手 → Lock 锁定（10s 版 4 动作） | Popping/Locking 机械卡点（最“激情”） |
| ~~E~~ ✅ 已生成 `duo-hiphop-e`（10s，豆包 Seedance 2.0，5 units） | 10s | C-Walk → 6-step 六步 → Baby Freeze → 起身转身收尾（10s 版 4 动作） | 下地 / 旋转 炸场（12-28 完成） |
| ~~F~~ ✅ 已生成 `duo-hiphop-f`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Jacking 推手 → Loosening 松弛甩臂 → Sidewalk 侧滑步 → Heel Toe Twist 脚跟脚尖（10s 版 4 动作） | House 律动（12-28 完成） |
| ~~G~~ ✅ 已生成 `duo-hiphop-g`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Chest Pop 胸口爆发 → Arm Swing 大摆臂 → Stomp 跺脚 → Point 定格指（10s 版 4 动作） | Krump 狂派力量（12-28 完成） |
| ~~H~~ ✅ 已生成 `duo-hiphop-h`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Moonwalk 太空步 → Side Glide 侧滑 → Body Wave 身体波浪 → Chest Isolation 胸部分离（10s 版 4 动作） | Gliding + Isolation 控制（12-28 完成） |
| ~~I~~ ✅ 已生成 `duo-hiphop-i`（10s，豆包 Seedance 2.0 Mini，6 units） | 10s | Nae Nae 摆胯挥手 → Whip 甩手扭身 → Dab 捂脸手势 → Stanky Legg 抖腿（10s 版 4 动作） | 抖音爆款 2（12-28 完成） |
| ~~J~~ ✅ 已生成 `duo-hiphop-j`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Scooby Doo 摆臂收腿 → Which-a-way 指方向 → Muscle Man 秀肌肉 → Wrist Rolls 转腕指天（10s 版 4 动作） | Locking 全套进阶（12-28 完成） |

### 3.2 芭蕾 Ballet（已有 A → 再做 B/C/D，必要时 E）

| 编号 | 时长 | 动作顺序（每段 5–6 个） | 覆盖能力 |
| --- | --- | --- | --- |
| A `duo-ballet`（已有） | 10s | plié 行礼 → port de bras → relevé 旋转 → arabesque → 双臂高举 | 姿态 + 基础 |
| **B** | 15s | demi-plié → battement tendu（前/旁/后）→ battement jeté → rond de jambe → développé → grand battement | 把杆单腿全套 |
| ~~B~~ ✅ 已生成 `duo-ballet-b`（10s，即梦 Seedance 1.0 Fast，5 units） | 10s | demi-plié → tendu → jeté → rond de jambe → développé → grand battement | 把杆单腿全套 |
| **C** | 15s | chassé → glissade → pas de bourrée → échappé → changement de pieds → sissonne | 流动连接 + 小跳 |
| ~~C~~ ✅ 已生成 `duo-ballet-c`（10s，豆包 Seedance 2.0，5 units） | 10s | Chassé 追步 → Glissade 滑步 → Pas de bourrée 三步换位 → Échappé 打开（10s 版 4 动作） | 流动连接 + 小跳 |
| ~~D~~ ✅ 已生成 `duo-ballet-d`（10s，豆包 Seedance 2.0，5 units） | 10s | Pirouette 单腿转 → Chaînés 链式转 → Piqué arabesque → Grand jeté 大跳（10s 版 4 动作） | 旋转 + 大跳（高潮，12-28 完成） |
| ~~E~~ ✅ 已生成 `duo-ballet-e`（10s，豆包 Seedance 2.0，6 units） | 10s | Cambré 旁弯 → Penché 俯身 → Pas de chat 猫跳 → Révérence 谢幕（10s 版 4 动作） | 表演性 / 谢幕（12-28 完成） |
| ~~F~~ ✅ 已生成 `duo-ballet-f`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Sauté 小跳 → Changement 五位换脚跳 → Soubresaut 并腿跳 → Assemblé 并合跳（10s 版 4 动作） | Allegro 小跳 1（12-28 完成） |
| ~~G~~ ✅ 已生成 `duo-ballet-g`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Sissonne fermée 闭合分腿跳 → Sissonne ouverte 打开分腿跳 → Ballonné 弹跳 → Cabriole 击腿跳（10s 版 4 动作） | Allegro 分腿跳（12-28 完成） |
| ~~H~~ ✅ 已生成 `duo-ballet-h`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Attitude 姿态 → Promenade 慢转 → Développé lent 慢伸腿 → Grand rond de jambe 大绕腿（10s 版 4 动作） | Adagio 慢板控制（12-28 完成） |
| ~~I~~ ✅ 已生成 `duo-ballet-i`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Piqué turn 上步转 → Soutenu turn 收脚转 → Attitude turn 阿蒂迪德转 → Fouetté 鞭腿转（10s 版 4 动作） | 旋转进阶（12-28 完成） |
| ~~J~~ ✅ 已生成 `duo-ballet-j`（10s，豆包 Seedance 2.0 Mini，5 units） | 10s | Pas couru 小碎步 → Tour jeté 转身大跳 → Saut de chat 猫式大跳 → Arabesque 定格（10s 版 4 动作） | 大跳进阶与定格（12-28 完成） |

### 3.3 提示词模板（直接粘到豆包「AI 创作 → 视频」或即梦）

**通用设定段**（每次都带上）：

> 画面是参考图里两位 Q 版卡通角色并肩站在同一间明亮浅灰白影棚里：左侧蓝色头发、戴浅蓝耳机、蓝色连帽卫衣、白色长裤的吉祥物；右侧银白色头盔、深蓝卫衣配青绿色滚边、青绿色耳罩、深色长裤的机器人角色。两者全程保持与参考图完全一致的头部造型、服装配色和比例，全身入镜，脚不超出画面，固定正面平视机位不移动；背景是纯净浅灰白影棚、淡淡倒影，无其他人物、无文字、无 logo、无水印。16:9 横屏。

**街舞 B 段（15s）**：

> 【通用设定段】两人跟着强劲街舞节拍（约 120 BPM）同步跳 Hip-hop Old School 动作，每个动作约 2.5 秒、动作之间用膝盖弹动 bounce 自然衔接：1) Running Man 跑步人——原地交替抬膝，双臂像拉绳一样前后摆动；2) Cabbage Patch 卷心菜——双臂在胸前画大圆，胯部反方向左右摆；3) Roger Rabbit 兔子——单脚向后交叉点地、加弹跳，左右换脚；4) Kick Ball Change 踢-踩-换——右腿前踢后踩半步换重心，再来左腿；5) Happy Feet 快乐脚——双脚脚尖脚跟快速交替原地小跳，双臂放松摆动；6) Smurf 蓝精灵——双膝下压身体前倾，双臂交替向前游动。动作干净有力、滑稽可爱，节拍清晰。

**街舞 C 段（15s）**：

> 【通用设定段】两人跟着流行街舞节拍同步跳社交媒体爆款 Hip-hop 动作，每个动作约 2.5 秒、衔接用 bounce：1) Harlem Shake 哈林摇——双肩大幅前后摆动；2) Dougie 道吉——手臂在身前划圈并左右点脚；3) Floss 牙线——双臂同时向前后甩动，胯部反方向摆；4) Milly Rock 米莉摇滚——胯左右晃，双臂上下交替摆；5) Stanky Legg 抖腿——单腿抬起抖动，另一腿站稳；6) Nae Nae——单手举起左右摇摆，侧步跟着摆。

**街舞 D 段（15s，Popping 机械卡点）**：

> 【通用设定段】两人表演 Popping / Locking 风格的机械卡点街舞，动作像被电流击中一样停顿，每个动作约 2.5 秒：1) Robot 机械人——身体一节一节地转动、定格；2) Pop 爆点——胸口和手臂肌肉瞬间收紧再放松；3) Ticking 顿点——头与手臂快速小抖动；4) Tutting 埃及手——双臂摆出 90° 几何框形；5) Arm Wave 手臂波浪——从肩传到指尖；6) Lock 锁定——双臂屈肘定住、弹一下再收。

**芭蕾 B 段（15s，把杆）**：

> 【通用设定段】两人跳双人芭蕾把杆练习组合，身姿挺拔、脚尖外开，每个动作约 2.5 秒：1) demi-plié 半蹲——膝盖外开下蹲再起；2) battement tendu 擦地——右脚贴地向前、旁、后擦出再收回；3) battement jeté 小踢腿——擦地踢起 45° 再收回；4) rond de jambe 划圈——脚尖贴地画半圆；5) développé 伸展——吸腿到膝再缓慢伸直抬起；6) grand battement 大踢腿——腿直着踢到 90° 以上再落下。

**芭蕾 C 段（15s，流动连接）**：

> 【通用设定段】两人跳双人芭蕾流动联接步，轻盈优雅，每个动作约 2.5 秒：1) chassé 追步——前脚滑出后脚跟上；2) glissade 滑步——擦地跳出并脚；3) pas de bourrée 三步换位——后-旁-前小步移动；4) échappé 打开——二位蹲跳起并打开再收；5) changement de pieds 换脚跳——五位跳起换脚；6) sissonne 分腿跳——双脚起跳单脚落地。

**芭蕾 D 段（15s，旋转大跳）**：

> 【通用设定段】两人跳双人芭蕾高潮段落，旋转与大跳，每个动作约 2.5 秒：1) pirouette 单腿转——吸腿立脚尖转一圈；2) chaînés 链式转——双脚快速交替小转；3) piqué arabesque——上步立脚尖成阿拉贝斯克；4) attitude 阿蒂迪德——单腿站立后腿弯举 90°；5) fouetté 鞭转——甩腿给力连续转；6) grand jeté 大跳——空中劈叉跳。

---

## 4. 代码侧升级（Stage 10 —— 2026-12-27 已完成 ✅，只等新素材进池）

> 已实现：同 style 全部舞段 units 合并单元池 + 跨片段切 src + 每首歌专属种子（`seed`）+ 拍点等待 ≤420ms。验证：临时副本 `duo-hiphop-b` 进池后 `pool=10`、20 秒内跨片段切换 2 次、多次等拍命中。
> 下一步：把下面的 B/C/D 段（每舞种 3 段 × 15s）用豆包 AI 创作生成 → `wcds-dance.mjs add --style hiphop|ballet` 入池，每舞种即可达 15–18 个可组合单元。


- 目前 `default: "auto"` 只做到「每个舞种挑一段 clip 播放」，单 clip 内 5 个 units 轮换；**跨 clip 组合**需要：
  1. 客户端把同 `style` 的所有 clips 的 units 合并成「单元池」（每个 unit 记 `clipId` + `url` + `start/end` + `energy` + `p0/p1`）；
  2. 选段时按 BPM 档位/能量过滤 + 姿态余弦相似度（p1→p0，可镜像）挑下一段；
  3. 换 unit 时若 clip 不同则切 `<video>` 的 `src` 并 `currentTime = unit.start`。
- 有了 3 段/舞种（约 15–18 个 units/舞种）后，一首歌的选段路径空间 ≈ 15×14×… 组合爆炸，且带 BPM 档位约束 → 不同歌序列基本不重复。

---

## 5. Stage 19：咏春《我俩天下第一好》21s 编舞重制（2026-12-28 已完成 ✅ · 第二版成片接入）

- **来源**：用户找到的网络二创 `12月8日 (2).mp4`（根目录，1920×1080 / 30fps / 21.22s，主角=狗+鸡、秋景背景，带 `@北落师门 / LLbTV` 水印，单镜头，BPM≈103，0–20.3s 跳舞、20.3–21.2s 淡出）。
- **目标**：把主角换成自家两位卡通角色（左：蓝发耳机卫衣男生，右：银白头盔机器人；与 `docs/ref-deepseek-mascot.png` / `docs/ref-openai-mascot.png` / `docs/duo-first-frame.png` 一致），背景改白底/浅灰白影棚，**不得带出狗/公鸡/秋景/原水印**；产物 `duo-yongchun` 入内置动作库，并作为《咏春 DJ》里这 21s 的「片段绑定」专属舞段（`mode:"section"`），同时 `reuse:true` 进街舞兜底池（放别的歌也能被编排到）。
- **第一版（豆包桌面端 Seedance 2.0 Fast，已撤回 ❌）**：参考片切 0–11s / 11–21.22s 两段，各挂「1 段参考视频 + 3 张角色参考图」在「AI 创作 → 视频」生成（Seedance 2.0 Fast，16:9 720p 10s），去水印后拉伸拼接为 21.21s。**用户验收否决**（“和参考视频完全不一样”，动作与参考编舞毫无对应，还耗了额度）→ 撤回提交 `0e93004`（同时撤回入池与 `yongchun-dj` 绑定）；该版提示词与流程保留在 `docs/doubao-video-prompts.md` Stage 19 节仅作历史存档，**不要再用这个路线**。
- **第二版（最终采用 ✅，用户在其他平台自行生成）**：根目录 `视频生成与检查交付.mp4`（3.58MB，1280×720 / 24fps / 361 帧 / 15.04s，白底、两位正确卡通角色、无音轨）。
  - **动作对齐**：逐时点做参考/新片上下成对拼图（27 个时点、每 0.8s）核对，确认新片就是整段 21s 编舞被匀速压缩成 15s（同时举手、面朝镜头展臂、背对背、收势叉腰逐列吻合；新片自带音轨是同类循环节奏、并非同一段，不可用于时间对齐）→ **匀速线性拉伸** 15.04s → 21.208s（系数 1.4113，24fps，1280×720，crf20，`-an`）→ 509 帧。此步用 ffmpeg 重采样时间轴而非简单 `setpts` 混帧。
  - **去水印**（该版水印与第一版不同）：白字灰描边「豆包AI生成」框约 196×52、位置随时间每帧约 -0.11px 漂移，分 4 段循环（BR 帧 4–~92、TL 帧 100–~188、BR 帧 190–~283、TL 帧 292–360），每段进出各带青/粉花屏过渡帧；间隙帧（90–99、189、~284–291）干净。模板 NCC 配准因白字过曝不可用 → 采用 `clean_wm9.py` 方案：对四个角框做「与画面边框连通的类背景像素（lum≥205 & sat≤55）→ 用框外左右/上下干净背景锚点做行/列线性插值覆盖」；被角色头发压住的框（帧 154–172 左上角「生成」）只在该角色像素内做 Laplace 扩散修补（边界只取无 wm 的角色像素）。残留：头发区轻微糊斑、框边缘极淡接缝线，15% 透明度下不可见。⚠️ 不要运行曾误跑的 `clean_pass2.py`（全局高频阈值会把中段画面弄坏）。
  - **动作单元（11 个）**：0–1.46 / 1.46–3.33 / 3.33–5.04 / 5.04–7.13 / 7.13–9.50 / 9.50–11.63 / 11.63–12.75 / 12.75–14.92 / 14.92–17.21 / 17.21–19.63 / 19.63–21.21（能量 0.45 / 0.66 / 0.97 / 0.91 / 0.57 / 1 / 0.67 / 0.69 / 0.72 / 0.64 / 0）。
  - **清单**：`wcds-dance.mjs add --dir /tmp/wcds-yc3/m` 切单元 → 内置 `plugin/assets/dance/manifest.json` 追加第 21 段（`style:""`、`opacity:0.15`、`reuse:true`，内置条目 file 由 id 推导 `assets/dance/<id>.mp4`）；用户 `~/.dsh/wcds-dance/dance.json` 不重复登记同 id（同 id 以用户优先，故该段只放内置库）。
  - **绑定**：`node plugin/tools/wcds-dance.mjs bind --song /tmp/wcds-yc/ref.wav --dance duo-yongchun --id yongchun-dj --title "咏春 DJ（我俩天下第一好 21s）" --mode section --threshold 0.84` → `~/.dsh/wcds-dance/songs/yongchun-dj.fp.json`（318 帧 / 21.22s 指纹），`dance.json` 的 `songs.yongchun-dj = {dance:"duo-yongchun", mode:"section", threshold:0.84, durationSec:21.22}`（初始 0.8，Stage 19.3 提到 0.84）。

  - **Stage 19.3 修「舞蹈卡住不动」**：用户实听其他歌时，滑窗随机最高分能摸到 0.75–0.85（几首普通歌与 21s 指纹并非真匹配），偶发连续两次 ≥0.8 且 pos 凑巧 +15 → 伪命中进 section（当时 align≈15.5s，一次性对齐视频播 5.7s 到片尾定格）；进入 section 后释放条件是「分数 < 阈值−0.12（0.68）持续 4s / 到指纹末尾」，而随机匹配分一直 ≥0.7、pos 乱跳到不了末尾 → 永远停在 section，画面一直定格在片尾定格帧。修法（`plugin/lib/index.js` `runDanceMatch`）：① **时间封顶**：片段模式命中后记 `activeDanceSongPos0`/`activeDanceSongAlignAt`，当 `对齐起点 + 已过时间 ≥ durationSec−0.05`（即对齐视频播到片尾）立刻释放回落兜底；② **位置连续性校验**：播放中期望 `pos ≈ pos0 + 已过秒数×15`，偏离 >18 帧（pos 乱跳）记 miss，连续 4 次即判定对齐丢失释放；③ **冷却**：正常跳完/到片尾只冷却 1.5s（`SECTION_COOLDOWN_MS`，原 12s），歌里咏春旋律循环时下一遍开头（≈4s 处）能立刻重新对齐起跳；贴片尾（剩 <1.5s）不起跳防止闪跳；④ **阈值**：`yongchun-dj` 阈值 0.8 → **0.84**（实测真匹配全程 0.88–0.94，普通歌最高 0.75–0.85；dance.json 备份 `dance.json.bak-stage19.3`）；⑤ `/status` 新增调试字段 `danceSongPos`。验证（重启 Harness 宿主后 `source=system` + `afplay`）：单遍 ref.wav → 4.2s 命中 align 4.13（sc 0.896，pos 18→123→…→213 每秒 +15）→ 21.2s 释放回落 `duo-ballet-b`；循环 3 遍 ref3.wav → 4.2s 命中 align 3.93 → 21.7s 释放回落 → 25.8s 第二遍开头命中 align 4.67 → 42.9s 释放 → 47.0s 第三遍命中 align 4.47，全程无定格。
  - **Stage 19.4 取消强绑定 → 改为独立舞蹈选项「天下第一好 Dancing Only」**：用户觉得这段编舞和咏春 BGM 配合仍不够好，决定不再按歌曲片段触发，改成手动选项。① 解绑：`wcds-dance.mjs unbind --song yongchun-dj`（`~/.dsh/wcds-dance/dance.json` songs 清空、`songs/yongchun-dj.fp.json` 删除；备份 `dance.json.bak-stage19.4`），section 匹配代码保留但不再有绑定歌。② 清单：内置 manifest 里 `duo-yongchun` 改为 `style:"yongchun"`、去掉 `reuse`（不再并进街舞兜底池）、标题「我俩天下第一好·Dancing Only（白底卡通双人 21s）」。③ 宿主：`stylePref` 取值新增 `yongchun`（`prefs.json` 持久化、`/ctl?style=yongchun`、`wantStyle/pickStyleDance` 直接复用），选它后兜底舞段恒为 `duo-yongchun`，与歌曲 BPM/换歌无关。④ 客户端：设置面板「舞种模式」加第 4 项「天下第一好 Dancing Only」；`buildDancePool` 对 style=yongchun 只收 yongchun 片段（不混其他舞种/不接受复用）；`pickNextUnit` 新增单片段池分支——池里只有一支舞时，起播从片头单元开始、到片尾（无物理相连下一段）回卷到片头单元，整支 11 单元按顺序循环，不按姿态乱跳单元，不镜像。⑤ 实机验证（重启 Harness，`--remote-debugging-port=9222` 走 CDP 读 `window.__WCDS__`）：`/ctl?style=yongchun` → `/status` stylePref=yongchun、dance=duo-yongchun、danceSongs=[]；客户端 `poolN=11`、`poolClips=[duo-yongchun]`；连续采样 28s：`idx 10(ct 20.27) → 0(1.19) → 2 → 3 → … → 10(20.36) → 1 → 2 → 3`，`path` 在片尾显示 `loop`、单元内 `contig`，`paused=false`、transform 空（不镜像）；期间放 ref.wav 仍 `mode=song fallback=true`（不再进 section）；设置面板下拉值 `yongchun`、4 个选项齐全（auto / hiphop / ballet / 天下第一好 Dancing Only）。已把用户本机切到该模式（`~/.dsh/wcds-dance/prefs.json` + 页面 localStorage 均为 yongchun）。
  - **实机验证（reload 后）**：`curl /ctl?reload=1` → `/status` `builtinDances=1`、总段数 24、`danceSongs=[yongchun-dj]`；`source=system` + `afplay ref.wav`：t=4.2s 滑窗分数 0.935 连续命中 → `dance=duo-yongchun mode=section songId=yongchun-dj alignSec=4 fallback=false`；t=21.2s 音轨结束释放回 fallback（`duo-hiphop-e`）；测完切回 `source=mic`。

---

## 6. Stage 20：音乐/舞蹈启停门控（2026-12-28 已完成 ✅）

- **用户反馈**：截图（音源：麦克风 / 舞种：天下第一好 Dancing Only / 舞蹈：开，频谱只有最左侧低频很高）说「音乐暂停了，舞蹈片段还在进行」，并提三问：① 切歌/下一首开始，上一首没做完的动作片段怎么办；② 暂停时舞蹈怎么停、恢复怎么接；③ 刚打开音乐软件/开始外放/刚开舞蹈选项时动作如何初始化。
- **根因**：宿主「有声」判定是裸 rms ≥ 0.05（mic）/ 0.008（system）；用户环境麦克风里空调/风扇底噪 rms 稳定 0.054–0.060 → `lastLoudAt` 每帧刷新 → `musicOn = !stalled && now-lastLoudAt<4500` 恒真 → 舞蹈 `duo-yongchun` 连播约 35 分钟。64 频段实测暂停底噪全在低频（0–8 段 0.74、8–16 段 0.75、16–24 段 0.47、24–32 段 0.25、32–40 段 0.05、40+ ≈0），`bands[24..56)` 均值仅 0.066–0.089；system 有音乐时 24–56 均值≈0.55。节拍跟踪 `isActive` 也用同一 rms → 静音快照永远 active → 静音边界（BOUNDARY_SILENCE_MS）不触发。
- **改动（宿主 `plugin/lib/index.js`）**：
  - 帧处理新增 `musicLevel`（bands 24..56 均值）+ 滞回门限 `MUSIC_LEVEL_ON = { system:{on:.05,off:.03}, mic:{on:.125,off:.10} }`（mic 静音 p99 0.085、收音乐 0.15–0.23，取中间 + 滞回）；活跃才刷新 `lastMusicActiveAt`；保持 `MUSIC_HOLD_MS=1200`；`tempoTracker isActive` 改读同源 `frameMusicActive`；
  - `runDanceMatch`：`!musicOn` → 首次发 `dance{type:"pause"}`（置 `dancePaused`），超过 `DANCE_PAUSE_KEEP_MS=10s` 才 `clearDance("silence-long")` 并清历史；音乐回来：`resume{restart:songEpoch!==sentSongEpoch}`（静音恢复/切歌都构成新边界 → restart=true）；连续播中 `songEpoch` 变化（BPM 跃迁边界）→ `restart` 事件；`/status` 增 `musicLevel / musicActive / dance.paused`；`dancePlayPayload` 带 `paused`。
  - tempo 的静音边界与 BPM 跃迁两处 `songEpoch += 1`。
- **改动（客户端 `plugin/lib/client.js`）**：
  - 状态 `S.dancePaused`；SSE `dance` 事件：`play`（`paused` 位）、`pause`（`hideDance()` 淡出并暂停视频，保留 `danceCurrent` 与 `danceSeq`）、`resume`（`restart=1` 时 `restartDanceNow()`，否则 `syncDance()` 续播）、`restart`（`restartDanceAtBoundary()`）、`stop`；`syncDance` 的 `want` 加 `S.rigOn && !S.dancePaused`；`danceTick` 目标透明度加 `S.rigOn`；`🕺 舞蹈` 按钮切后 `syncDance()`；
  - `pickNextUnit` 顶部算 `singleClip/firstIdx` 并消费 `seq.forceRestart`：单片段→片头单元（path `restart`）；多片段→跳过物理连续重新挑（换别的片段）；`makeDanceSeq` 记 `singleClip`、`forceRestart:false`；新增 `firstUnitOf / resetSeqForNewSong / restartDanceNow / restartDanceAtBoundary`；`restartDanceNow` 对单片段直接 `applyDanceUnit(片头)`（同元素 seek 0 起播，画面正淡入无硬切），对多片段 `advanceDanceUnit` 走跨片段后台预载溶接；`restartDanceAtBoundary` 只清预载下一单元 `prepBack`，当前单元跳完自然接上（不腰斩）；
  - `es.onopen` fetch 的 `/status`：`S.dancePaused = !!j.dance.paused`，刷新/重连时静音不抢显示。
- **实测**（重启 Harness 带 `--remote-debugging-port=9222`，`/tmp/cdp-eval.mjs` 读 `window.__WCDS__` + `/status` 轮询）：
  - 静音（mic）：`musicLevel 0.075 act=false dance=None`（不再误跳）；
  - `source=mic` + `afplay ref.wav`（走外放被麦克风收）：`lv 0.15–0.23 act=true`（中间 0.15 不被误判静音）→ `duo-yongchun` 起跳 `vis=true op=0.30 playing`；
  - 停乐：约 1s 内 `dance.paused=true`、客户端淡出 `op→0`、`elPaused=true`、`vis=false`（保留 cur 与 idx）；10s 后 `stop` 清空；
  - 3s 内恢复：`resume{restart:1}` → `t=0.2 idx=0 vis op=0.25 playing`（从片头重来）；
  - `source=system` + 21.2s 整曲：播完 0.95s 后 pause，10s 后清；`🕺 舞蹈` 关 → 淡出到 0、开 → 恢复。
  - 备注：Harness 窗口被完全遮挡时 rAF 停摆，透明度/暂停依赖 150ms 后台定时器（Chromium 会节流），要现场看效果需窗口可见。

---

## 7. Stage 21：修「只跳街舞却卡在天下第一好 / 21s 播不全」（2026-12-28 已完成 ✅）

- **用户反馈**：设置面板选「只跳街舞」，背景仍不断重复「天下第一好」，且 21s 片段看着播不全。
- **根因 ①（客户端卡死旧片段）**：切舞种时新舞段先进 `S.dancePendingSwitch` 等旧片段片尾再溶接；但 `syncDance()` 顶部的 `if (S.danceClipId === d.id)` 早退分支会**无条件清空 pending**。只要排队期间发生任何一次「暂停/恢复不重开（`resume restart=0`）」「误触 🎵/🕺 开关」「SSE 重连」→ `S.danceCurrent` 已是回退后的旧片段（duo-yongchun）→ pending 被清 → 客户端永远循环旧片段；而宿主 `danceActive` 已是 `duo-hiphop`，`showDanceClip` 同 id 不重发 → 再也不会切过来。（复现：天下第一好跳到第 4~7s 停乐 3s → 暂停期间 `curl /ctl?style=hiphop` → 恢复，26s 观察客户端 `clip/seq` 始终 yongchun、host 一直 duo-hiphop。）
- **根因 ②（单片段被边界拉回片头）**：`restartDanceAtBoundary()` 对单片段池也 `resetSeqForNewSong` → `forceRestart` 在下个单元边界 `pickNextUnit` 返回 `firstIdx=0` → 21s 播到一半（实测 idx4≈9.5s）被 swapToBack 拉回 0.0 重头播；暂停恢复的静音→BPM 跃迁边界误判都会触发，观感即「播不全/一直重复开头」。
- **修复（`plugin/lib/client.js`）**：
  - SSE `play` 分支：先把 `S.dancePendingSwitch = null`（新指令权威），`pause` 不再清 pending；
  - `syncDance()`：`!want`（暂停/关闭）只 `hideDance()` 不清 pending；新增 pending0 逻辑——挂着别的舞段且当前不在跳 → 直接以 pending 为 `danceCurrent` 走直接切换；`danceClipId === d.id` 早退分支仅在「没有别的挂起舞段」时清 pending，否则保留并让 `prepBack` 排上 switch；
  - `restartDanceNow()`：若 pending 指向别的舞段 → 采用它、作废旧 seq（`danceSeq/danceClipId=null`）→ `syncDance()` 直接切；否则校验 `seq.clipId === d.id`，不符也交 `syncDance()`；
  - `restartDanceAtBoundary()`：`seq.singleClip` 直接 return；`stop` 事件清 pending。
- **实测**（`/tmp/t21-repro.sh` 场景 A、`/tmp/t21-scenB.sh` 场景 B、`/tmp/t21-scenC.sh` 场景 C，CDP 逐秒读 `window.__WCDS__` + `/status`）：
  - 场景 A（yongchun 播到 7s 切 hiphop）：pending=duo-hiphop → yongchun t=0.85→20.66 播满 → 20:54:26 溶接到 `duo-hiphop/hiphop`（seq pool 51 单元 / 10 片段），片尾没腰斩；
  - 场景 B（停乐 3s→暂停期间切 hiphop→恢复）：恢复第 1 秒即 `clip=duo-hiphop seq=duo-hiphop/hiphop`，随后按池在 duo-hiphop → duo-hiphop-h → duo-hiphop-d → duo-hiphop-b 间正常轮换，不再回 yongchun；
  - 场景 C（单片段播放中连发 3 次 `restart` 事件）：t 连续 0→20.66→21.2 自然回卷 idx10→0（sw 仅 +1），无中途回片头。

---

## 8. Stage 22：修「片段只闪几帧/一两秒就消失换下一个」（2026-12-28 已完成 ✅）

- **用户反馈**：附 7.7s 录屏（`~/Desktop/1f3864c5649c8020f558c7f5733359bb.mp4`）：无论天下第一好 only 还是街舞模式，舞蹈只出现很短一截就消失/换段。录屏 30fps 逐帧差分：2.4–4.2s 连续动作 → 4.4–4.9s 完全空 → 5.0–5.3s 闪现（约 3 帧动作）→ 5.4–6.1s 空 → 6.2–6.5s 闪现 → …约 1s 一循环。
- **根因 A（宿主门控抖动）**：Stage 20 逐帧瞬时 `musicLevel` + `MUSIC_HOLD_MS=1200`；真实歌曲轻段/低音量或外放衰减时电平在 on/off（0.125/0.10）附近徘徊 → `musicOn` 1~3s 来回跳 → `pause`（淡出）
  → `resume{restart}`（yongchun 回片头 / hiphop 新路线换片段）。页面内事件日志（`afplay -v 0.25` + mic）复现：3.2s pause → 5.1 resume → 7.1 restart → 10.9 pause → 11.9 resume restart…，dance 可见窗口 0.8~2s。录音对比：修复前 14s 内 2 次 pause/2 次 resume。
- **根因 B（客户端单片段 resume 后 1.46s 处二次拉回）**：`restartDanceNow()`：`resetSeqForNewSong(seq)`（forceRestart=true）→ 单片段分支直接 `applyDanceUnit(k0)` → `prepBack(seq)` → `pickNextUnit(seq)` 看见 forceRestart 又返回 `firstIdx=0` → `seq.next` = 非连续 unit0 → 单元 0（end=1.46s）一到 `swapToBack` 回 0.0 重播。日志：resume 后 idx0 t=0.13→1.35 → 突然 0.13。
- **修复**：
  - 宿主 `plugin/lib/index.js`：新增 `MUSIC_SMOOTH_TAU=0.45` EMA；`musicNoiseFloor` 自适应底噪（仅 `!musicGate` 且 mic 时学习，0.04/帧，夹 0.01–0.10）；`onTh=max(baseTh.on, nf+0.045)`、`offTh=max(baseTh.off, nf+0.022)`（base mic 0.115/0.085，system 0.05/0.03 不变）；去抖 `MUSIC_GATE_ON_MS=400`、`MUSIC_GATE_OFF_MS=900`；`MUSIC_HOLD_MS=2400`；`frameMusicActive = musicGate`（tempo isActive 同源不变）。
  - 客户端 `plugin/lib/client.js`：`restartDanceNow` 单片段分支 `seq.forceRestart=false` 后再 apply+prepBack。
- **实测**（重启 Harness 后 · 页面 200ms 状态/SSE 日志）：
  - 低音量 `-v 0.25`：16s 连续播放 **0 次 pause**，yongchun idx0→10 / t 0→19.9s 连续；停乐约 4s 后 pause 淡出；恢复 `resume restart` 后 idx0→4 / t 0→7.8s 连续（无 1.46s 双重启）；再次停乐按预期 pause。
  - 正常音量街舞：24s 内仅起播 1 次 `restart`（静音边界），无 pause/resume 抖动；单元 2~2.4s 节奏轮换（idx37→38→39→46→47→48→49→50→40→41→42→43→44）；停乐约 4s 后 pause。


## 9. Stage 22.1：修 Stage 22 残留「静音时门控关不掉」（2026-12-28）

- **现象**：Stage 22 验证结束后静音 8s，宿主 `/status` 仍 `musicActive=True, lv≈0.104`（舞蹈一直跳）；正常外放后停乐要 6~7s 门控才关。
- **根因**：(a) helper `auto` 源旧条件 `sysRms < 0.004 && micRms > 0.05` 才用 mic；系统输出一有残留/提示音就停在 `system`（门限 on/off=0.05/0.03，静音环境 mic 的 0.09~0.10 永远过不了关）；(b) 宿主任何非 mic 帧把 `musicNoiseFloor` 清零，auto 在 system/mic 间来回切时门限骤降；(c) 若环境底噪抬升、门控卡在 ON，底噪只在 gate 关闭时学习 → 死锁。
- **改动**：swift `auto` 改按段电平（320Hz–7kHz）切源：`(sysRms < 0.02 || sysLvl < 0.06) && micLvl > 0.075 → mic`；宿主切 system 不再清底噪；新增 `musicGateLowSince`：gate 开但平滑电平连续 ≥4.5s 低于 on 门限 → 以 0.02/帧慢学底噪，让 off 门限最终抬过噪声电平；`/status` 增 `musicSmooth / musicNoiseFloor`。
- **实测**：正常音量外放：起播 0.7s 门控开，天下第一好 idx0→10 / t 0→20.4s 连续播满 0 次 pause；停乐 2.2s 门控关、3.4s 客户端 pause；恢复 resume restart 从 idx0 连播 14s；再停 11s 后 stop 收掉。街舞 16s：1 次起播 restart，无 pause，停乐 4.4s pause。静音时 `musicActive=False` 稳定。


## 10. Stage 23：K-pop 舞种入内置库 + 跨片段进场改从片头（2026-12-29）

- **素材**：根目录 `kpop/` 11 段（Google Flow / Veo，1280×720 24fps + AAC）→ 转 30fps / crf20 / `-an` → `plugin/assets/dance/duo-kpop-{a..k}.mp4`。

| id | 内容（按画面识别） | 源文件后缀 | 时长 | 单元数 |
| --- | --- | --- | --- | --- |
| duo-kpop-a | 女团刀群 Girl-Crush | 68ab48f0 | 8.0s | 4 |
| duo-kpop-b | 男团力量 Boy-Group Power | 1a127a93 | 8.0s | 4 |
| duo-kpop-c | 甜心手势 Cute Point | 93f2d313 | 8.0s | 4 |
| duo-kpop-d | 复古 Disco Funk | 2a4154c4 | 8.0s | 4 |
| duo-kpop-e | 腰胯律动 Hip-Sway Groove | eb2e5682 | 8.0s | 4 |
| duo-kpop-f | 洗脑手势舞 Challenge Finger | 9212d55b | **4.1s**（裁 3.85–8.0s） | 2 |
| duo-kpop-g | 队形齐步 Formation Step | a31989c4 | 8.0s | 4 |
| duo-kpop-h | 芭蕾融合 Ballet-licious Fusion | 85895be8 | 8.0s | 4 |
| duo-kpop-i | 抒情慢舞 Ballad Soft | 201419b3 | 8.0s | 4 |
| duo-kpop-j | 舞台谢幕 Stage Finale | 3f64f206 | 8.0s | 4 |
| duo-kpop-k | 元气弹跳（第 11 段） | 8556da12 | 8.0s | 4 |

- **f 段问题**：0.5–3.5s 左侧人物周围出现灰色矩形「窗框」（窗框手势被直接画成了实体框）——裁掉前 3.85s，保留 3.85–8.0s（4.1s，干净：猫爪/拍脸、跳步、指脸颊、合掌、摊手）。`analyzeUnits` 最短时长 5s→3s，f 段可切 2 个单元进池。
- **代码**：宿主/客户端舞种列表加 `kpop`；设置面板新增「只跳 K-pop 编舞」；auto 分档仍 hiphop/ballet（`styled` 过滤限定，K-pop 不随机混入 auto）。
- **跨片段进场（新）**：`pickNextUnit` 的跨片段候选只取另一支舞的**片头单元**（按片段平均能量分档 + 避开最近两支 + 姿态相似度挑哪支/是否镜像），同片段仍物理连续 → 每支舞从单元 0 跳满到片尾（K-pop 8s 整支）。
- **实测**：kpop 45s：h→g→a→j→d→e 每支完整 8s、0 次 pause；停乐 4.6s pause；街舞 11.2s 切 kpop → 当前 hiphop-f 播满 10.04s 边界后切 kpop-f(4.1s)→e→d 各自跳满。
- **体积**：插件安装目录 91M（du；逻辑 ~85MB）：hiphop 25.5M / ballet 30.0M / kpop 23.5M / yongchun 5.2M / 代码+manifest ~0.6M；运行数据 `~/.dsh/wcds-dance` 21M（含 clips 19M 用户副本）。

## 11. Stage 24：Voguing 舞种入内置库（9/10 段，C 待重生成）（2026-12-29）

- **素材**：根目录 `vogue/` 10 段（Google Flow / Veo，1280×720 24fps + AAC）按画面识别映射 A–J → 转 30fps / 1280×720 / crf20 / `-an` → `plugin/assets/dance/duo-vogue-{a,b,d,e,f,g,h,i,j}.mp4`（9 段约 18.9MB）。

| id | 内容（按画面识别） | 源文件后缀 | 时长 | 单元数 |
| --- | --- | --- | --- | --- |
| duo-vogue-a | 台步开场 Runway Walk | 54911c6a | 8.0s | 4 |
| duo-vogue-b | 手部画框 Hands / Frames | 3a0c44f1 | 8.0s | 4 |
| —（未入池） | 画框下潜 Boxes & Dips | c72c4724 | 8.0s | — |
| duo-vogue-d | 五连 Pose 5-Count | de87ca2f | 8.0s | 4 |
| duo-vogue-e | 蹲走 Duckwalk | b7c0670b | 8.0s | 4 |
| duo-vogue-f | 旋身走秀 Catwalk & Spin | 45ed9ddc | 8.0s | 4 |
| duo-vogue-g | 手指手腕 Fingers & Wrists | e869a840 | 8.0s | 4 |
| duo-vogue-h | 地面造型 Floor Pose | 89ce98a7 | 8.0s | 4 |
| duo-vogue-i | 慢板后仰 Dramatic Dip | 56a9fd10 | 8.0s | 4 |
| duo-vogue-j | 谢幕定格 Finale | 93dac49b | 8.0s | 4 |

- **C 段问题（AI 道具幻觉）**：`Two_mascots_dancing_in_studio_c72c4724.mp4` 约 1.3–5.1s 在两人身上叠加了跟随身体移动的实体白色矩形框（`draw a box in the air` 被画成真框），1.5–2.3s 手掌变灰色板子；干净段开头 ~1.2s / 结尾 ~2.8s，不足 3s 切不出动作单元 → 不入池；需按强化版 C prompt（明确禁止出现实体方框/白框/灰板/画框，手保持空手可见）重生成后补入。
- **代码**：宿主/客户端舞种列表加 `vogue`；设置面板新增「只跳 Voguing 编舞」；auto 分档仍 hiphop/ballet（`styled` 过滤限定，Voguing 不随机混入 auto）。
- **实测**：vogue 连续 60s：b→j→f→e→d→b→g→j→a，每支都从单元 0 顺着跳满 4 单元（8s），0 次 pause、无中途切走；街舞 13.4s 下拉切 vogue → 当前 hiphop-j 播满到 24.0s 边界切 vogue-f→a→e→d→b 各整支；停乐 4s 内 pause（vis=false）；恢复 resume/restart 从 vogue-e 片头重开整支→d 0→8s。
- **体积**：vogue 9 段 18.9MB（每段 1.9–2.3MB）。
