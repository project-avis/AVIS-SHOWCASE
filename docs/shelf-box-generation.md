# Shelf Box 生成逻辑备忘

对应实现：`src/features/project/bookshelfScene.ts`
- `makeBox`：单 Box 尺寸与几何
- `resolveLeanStates`：倾角、两遍判定、倒下、清理
- `buildShelfEntities`：flat run、倚靠链并入、端部归并、切分、堆叠、倚靠簇
- `shelfContact`：落地高度、共面贴合、首次接触求解
- `packEntities`：实体打包与空隙

日期：2026-12-08

---

## 0. 流水线总览

1. 采样每盒倾角 $\theta_i$，计算随位置变化的倒下阈值 $F_i$。
2. **右倾**、**左倾**各遍历一遍，得到两组独立的倚靠事件。
3. 合并两遍结果，决定方向与是否倒下，写入静止姿态。
4. 清理：倾角不足以支撑者恢复竖直；超出倾靠上限者按加权随机剔除。
5. 连续倒下盒组成 run；两侧倚靠链失去支撑，倒入该 run 对应的堆。
6. 非端部堆向较近端吞并沿途所有盒，保证堆只存在于两端。
7. 归并完成后按概率切分，保证单堆不超过 `maxPileBoxes`。
8. pile 内部按躺平支撑面积从下往上码放，并叠加随机偏航与微倾。
9. 非 flat 盒组成倚靠簇并精确接触；实体打包按 `itemGap`；焦点交互时 pile 重力落位、倚靠簇刚性平移。

所有随机数来自同一个按 seed 初始化的确定性随机流，调用顺序决定结果。

---

## 1. 前置：Box 尺寸采样

设 $u,u'\overset{iid}{\sim}U[0,1]$，随机强度 $\rho$ = `--project-shelf-randomness`。

### 高度

$$
h_i=\operatorname{clamp}\left(\left(h_{\min}+u\,(h_{\max}-h_{\min})\right)\left(1+(u'-0.5)\cdot 0.16\,\rho\right),\;h_{\min},\;h_{\max}\right)
$$

### Book 宽高比

给定目标列表 $\{(r_t,w_t)\}$，源封面比例 $s=w_{\text{cover}}/h_{\text{cover}}$：

$$
\pi_t=\frac{w_t\exp\!\left(-\dfrac{(s-r_t)^2}{2\tau^2}\right)}{\displaystyle\sum_{k}w_k\exp\!\left(-\dfrac{(s-r_k)^2}{2\tau^2}\right)}
,\qquad
\hat r \sim \pi
$$

$$
r_i=\hat r\,e^{\,\sigma(2u-1)}
$$

宽度先约束外轮廓（含书脊弧度），命中宽度上下限时反推高度：

$$
W_i^{out}=\operatorname{clamp}(h_i r_i,\;w_{\min},\;w_{\max})
$$

$$
h_i=\operatorname{clamp}\!\left(\frac{W_i^{out}}{r_i},\;h_{\min},\;h_{\max}\right)
,\qquad
W_i^{out}=\operatorname{clamp}(h_i r_i,\;w_{\min},\;w_{\max})
$$

非 Book 使用封面 `aspect`，省略。

### 厚度

$$
d_i=d_{\min}+u^{\alpha}(d_{\max}-d_{\min})
,\qquad
\alpha=\begin{cases}3.2 & \text{Book}\\1.45 & \text{其他}\end{cases}
$$

生成后按画布预算再截断（$A$ 为画布宽高比，$n$ 为盒数）：

$$
d_i\leftarrow\max\!\left(d_{\min},\;\min\!\left(d_i,\;0.88\frac{A}{n}\right)\right)
$$

后续倚靠特征、pile 排序均使用截断后的 $d_i$。

---

## 2. 倾角与位置相关倒下阈值

倾角上下限 $\theta_{\min},\theta_{\max}$（弧度），所有盒一次性采样：

$$
\theta_i=\theta_{\min}+u_i(\theta_{\max}-\theta_{\min})
$$

$$
q_i=\frac{\theta_i-\theta_{\min}}{\max(\theta_{\max}-\theta_{\min},\;10^{-4})}\in[0,1]
$$

基础倒下阈值 $f=\operatorname{clamp}(F,0,1)$；盒 $i$ 到最近端部的索引距离：

$$
e_i=\min(i,\;n-1-i)
,\qquad
m=\max\!\left(\frac{n-1}{2},\;0.5\right)
$$

$$
F_i=f+(1-f)\min\!\left(1,\frac{e_i}{m}\right)
$$

性质：
- 两端 $e_i=0\Rightarrow F_i=f$；正中 $e_i=m\Rightarrow F_i=1$。
- 在给定“已倚靠”条件下，非外向盒倒下概率为
$$
\Pr(\text{fall}\mid\text{lean},i)=\Pr(q_i>F_i)=1-F_i
$$
即从两端到正中线性降为 0，中部只有被链式并入时才可能躺倒。

---

## 3. 左右两遍方向判定

对方向 $\delta\in\{+1,-1\}$ 各执行一次遍历：
- $\delta=+1$（右倾）：索引升序 $0\to n-1$；
- $\delta=-1$（左倾）：索引降序 $n-1\to0$。

$k$ 为当前盒在该遍遍历中的序号（从 0 开始）。

### 3.1 状态变量

- `runCount`：沿遍历方向连续“倚靠且未倒”的盒数。
- `verticalRun`：沿遍历方向连续“未倚靠”的盒数。

### 3.2 倚靠概率

垂直度特征（使用该类型全局尺寸上下限）：

$$
r_i=\frac{h_i}{\max(d_i,10^{-4})}
,\quad
r_{\min}=\frac{h_{\min}}{d_{\max}}
,\quad
r_{\max}=\frac{h_{\max}}{d_{\min}}
$$

$$
u_i=\operatorname{clamp}\!\left(\frac{r_i-r_{\min}}{\max(r_{\max}-r_{\min},10^{-4})},0,1\right)
$$

方向偏置（遍历起点最强，指数衰减）：

$$
A_k=a_{\text{dir}}\cdot 0.5^{\,k/L_{\text{half}}}+a_{\text{floor}}
$$

因此左端更易右倾、右端更易左倾（均向内），只有端盒反向倾时才会必定倒下并形成端部堆。

链式增益与惩罚：

$$
B=\begin{cases}c_{\text{chain}} & \text{runCount}>0\\0 & \text{否则}\end{cases}
$$

$$
P_{\text{run}}=\begin{cases}
p_{\text{run}}\,g_{\text{run}}^{\,\text{runCount}-1} & \text{runCount}>0\\0 & \text{否则}
\end{cases}
,\qquad
P_{\text{vert}}=\begin{cases}
p_{\text{vert}}\,g_{\text{vert}}^{\,\text{verticalRun}-1} & \text{verticalRun}>0\\0 & \text{否则}
\end{cases}
$$

$$
p_i=\operatorname{clamp}\!\left(b_{\text{type}}+a_{\text{trait}}u_i+A_k+B-P_{\text{run}}-P_{\text{vert}},\;0,\;1\right)
$$

$$
X_i^{(\delta)}\sim\operatorname{Bernoulli}(p_i)
$$

外向判定：

$$
\text{out}_i^{(\delta)}=
\begin{cases}
i=n-1 & \delta=+1\\
i=0 & \delta=-1
\end{cases}
$$

本遍是否倒下：

$$
\text{fall}_i^{(\delta)}=X_i^{(\delta)}\land\left(\text{out}_i^{(\delta)}\lor q_i>F_i\right)
$$

状态更新（先记录本盒，再更新给下一个盒）：

$$
\text{runCount}\leftarrow
\begin{cases}
\text{runCount}+1 & X_i\land\neg\text{fall}_i\\
0 & \text{否则}
\end{cases}
$$

$$
\text{verticalRun}\leftarrow
\begin{cases}
0 & X_i\\
\text{verticalRun}+1 & \neg X_i
\end{cases}
$$

注意：最外侧盒沿外向倚靠时必定倒下，与 $q_i$ 无关。

---

## 4. 两遍合并与姿态

记 $X_i^{R}=X_i^{(+1)}$，$X_i^{L}=X_i^{(-1)}$。

$$
\text{direction}_i=
\begin{cases}
0 & X_i^{R}=X_i^{L}\\
+1 & X_i^{R}=1,\;X_i^{L}=0\\
-1 & X_i^{R}=0,\;X_i^{L}=1
\end{cases}
$$

$\text{direction}_i=0$ 表示竖直；否则：

$$
\text{flat}_i=\text{out}_i^{(\text{direction}_i)}\lor q_i>F_i
$$

带符号旋转角（+1 右倾对应绕 Z 负角）：

$$
\alpha_i=-\text{direction}_i\cdot
\begin{cases}
\pi/2 & \text{flat}_i\\
\theta_i & \text{否则}
\end{cases}
$$

$$
Q_i^{\text{rest}}=R_z(\alpha_i)\,R_y(\pi/2)
$$

---

## 5. 清理一：支撑校验与倾靠上限

### 5.1 实际可搭靠性

书脊侧面无法在过小倾角下搭到邻盒，阈值取书脊侧面对角线与水平面夹角的余角：

$$
\theta_i<\arctan\!\left(\frac{d_i}{h_i}\right)\;\Rightarrow\;\text{direction}_i=0,\;Q_i^{\text{rest}}=R_y(\pi/2)
$$

### 5.2 倾靠比例上限

$$
N^{0}=\sum_{i=1}^{n}\mathbf{1}[\neg\text{flat}_i]
,\qquad
L=\left\lfloor N^{0}\cdot \lambda_{\max}\right\rfloor
$$

候选集：

$$
C=\{i:\text{direction}_i\ne0\land\neg\text{flat}_i\}
$$

若 $|C|>L$，需剔除 $|C|-L$ 个，按不放回加权抽样逐个移除。权重越靠中间越大：

$$
w_i=1+\left(1-\frac{|i-(n-1)/2|}{\max((n-1)/2,\,0.5)}\right)\in[1,2]
$$

$$
\Pr(\text{选中 }i)=\frac{w_i}{\sum_{j\in C}w_j}
$$

被移除者：$\text{direction}_i=0$，姿态恢复竖直。**不**置为 flat。

---

## 6. Flat run 扫描

以 $\text{flat}_i$ 为标记，先扫描**原始**倒下状态，得到极大的连续倒下区间（run）：

$$
\mathcal{B}=\{[s_j,e_j]\}\quad\text{满足 }\forall i\in[s_j,e_j]:\text{flat}_i=1
$$

必须先扫描再吸收倚靠链，避免倒入的盒生成新 run。切分推迟到端部归并之后（见 §9）。

---

## 7. 清理二：倚靠链倒入 pile

对 run $[s,e]$：
- 左侧链：从 $s-1$ 向左，遇到 $\neg\text{flat}\land\text{direction}=+1$ 连续收集；
- 右侧链：从 $e+1$ 向右，遇到 $\neg\text{flat}\land\text{direction}=-1$ 连续收集。

链上盒失去支撑，全部置为 flat（$\alpha=\pm\pi/2$），并入该 run 对应的堆。索引按升序保存（左链倒序 + run + 右链），后续切分时左链自然落入首堆、右链落入末堆；链上的盒不会作为独立倚靠盒悬空。

---

## 8. 清理三：堆只保留在两端

该阶段在切分之前执行，此时每个 pile 是完整的 run（已含并入的倚靠链）。

记录 $\text{pileOf}:i\mapsto p$ 与存活 pile 集合。按 pile 最小编号升序处理每个存活 pile $p$：

$$
\mu_p=\min_{i\in p}i
,\qquad
M_p=\max_{i\in p}i
$$

$$
d_L=\mu_p
,\qquad
d_R=n-1-M_p
$$

- 若 $d_L=0$ 或 $d_R=0$：已在端部，保留。
- 否则选较近端（相等取左）：

$$
\text{side}=
\begin{cases}
L & d_L\le d_R\\
R & d_L>d_R
\end{cases}
$$

路径：

$$
\text{path}=
\begin{cases}
[0,\mu_p-1] & \text{side}=L\\
[M_p+1,n-1] & \text{side}=R
\end{cases}
$$

逐个路径盒处理：
1. 无归属：若未 flat，则向该侧倒平；并入 pile。
2. 属于另一个存活 pile $q$：将 $q$ 整体并入 $p$，$q$ 置空并标记死亡。
3. 已属于 $p$ 或已死亡 pile：跳过。

结果不变量（归并阶段）：每个存活堆的 $\mu_p=0$ 或 $M_p=n-1$；中部倒下盒若不在端部，最终都会被并入端部堆。

---

## 9. 切分：归并后限制单堆大小

端部归并完成后，对每个存活堆（盒数 $m$）的索引升序排列，再按顺序逐盒累积，在第 $k$ 盒之后以概率切分：

$$
\Pr(\text{split}\mid k)=\left(\frac{k}{P_{\max}}\right)^{E}
,\qquad k=1,\dots,m-1
$$

$E$ = `pile-split-exponent`。$k\ge P_{\max}$ 时概率为 1，因此归并后的端部堆也满足单堆盒数 $\le P_{\max}$。

顺序必须为“归并 → 切分 → 码放”；先切分再归并会让合并堆重新超过上限。

---

## 10. 堆叠布局

### 10.1 支撑面积排序

躺平后局部 Y 映射到世界 X、局部 X 映射到世界 Z，因此书在货架平面上的支撑面积为 $h_i\cdot W_i^{out}$（$W_i^{out}$ 即记录宽度，含书脊弧度）。pile 内按支撑面积降序、厚度降序、索引升序排列：

$$
\sigma:\;h_{\sigma(0)}W_{\sigma(0)}^{out}\ge h_{\sigma(1)}W_{\sigma(1)}^{out}\ge\cdots
$$

$$
\text{同面积时：}\quad d_{\sigma(j)}\ge d_{\sigma(j+1)}
$$

面积最大者置底层（layer 0）；厚度 $d$ 是层高，仅作次要键。

### 10.2 层姿态与垂直码放

每个 pile 层在躺平姿态上叠加世界空间随机旋转：

$$
Q_i^{\text{pile}}=R_a(\phi)\,R_y(\psi)\,Q_i^{\text{rest}}
$$

$$
\psi\sim U[-8^\circ,8^\circ]
,\qquad
\phi\sim U[-0.5^\circ,0.5^\circ]
,\qquad
a=(\cos\eta,\,0,\,\sin\eta),\;\eta\sim U[0,2\pi)
$$

用 $Q_i^{\text{pile}}$ 重新 `measureBox` 得到 AABB 半高 $h_i^{A}$、半宽 $W_i^{A}$，再逐层累加：

$$
y_j=\sum_{k<j}2h_k^{A}+h_j^{A}
$$

底面从 $Y=0$ 开始，AABB 下沿相贴。微倾使实际接触落在下沿棱边，形成纸张蓬松感；不额外留缝，避免悬浮。偏航/微倾改变 AABB 宽度，实体打包随之更新，不会穿模。

### 10.3 水平偏移（均值回归随机游走）

底层 $x_0=0$。$j\ge1$ 时，$U_j\sim U[-1,1]$，$O$ = `pile-offset`：

$$
x_j=\operatorname{clamp}\!\left(U_jO-\frac{S_{j-1}}{m-j},\;-O,\;O\right)
,\qquad
S_{j-1}=\sum_{k<j}x_k
$$

已累计偏移越大，下一层越往反方向修正，控制整堆重心不漂移。

实体部件：

$$
\text{part}_j=(x_j,\;y_j,\;\tfrac12 W_j^{A},\;h_j^{A})
$$

非 pile 盒不再各自生成单部件实体，而是进入倚靠簇布局。

### 10.4 倚靠簇与接触求解

**tent 修正**：相邻的 $+1$ 盒与 $-1$ 盒相互倚靠时，取更靠近货架中心者（并列取左）改为竖直（`dir=0`、`θ=0`），作为簇锚点。

**分簇**：相邻非 pile 盒 $i,i+1$ 满足 $\text{dir}_i=+1$ 或 $\text{dir}_{i+1}=-1$ 时同簇。tent 修正后每簇恰有一个竖直锚点，方向序列为 $+1^*\,0\,(-1)^*$。

所有非 flat 盒底边贴地，中心高度：

$$
a_i=\tfrac12 d_i,\quad b_i=\tfrac12 h_i,\quad
y_i=a_i\sin\theta_i+b_i\cos\theta_i
$$

同向倚靠 $A$（外）$\to B$（内），$A$ 的方向为 $\text{dir}$：

- $\theta_A\le\theta_B$：将 $\theta_A$ 修正为 $\theta_B$（级联使用内侧已修正值），两接触面共面，中心偏移为

$$
x_A=x_B-\text{dir}\cdot\frac{(y_B-y_A)\sin\theta_A+a_A+a_B+\varepsilon}{\cos\theta_A}
,\qquad \varepsilon=10^{-4}
$$

- $\theta_A>\theta_B$：角度均不变，$A$ 沿水平方向平移到首次接触。对两矩形四条边法线 $n$（定向使 $n_x>0$，$\text{dir}=-1$ 时先镜像 $x$）：

$$
t^*=\max_n\frac{\min_B(n\cdot p)-\max_A(n\cdot p)}{n_x}
,\qquad x_A=x_B+\text{dir}\cdot(t^*-\varepsilon)
$$

镜像坐标中 $A$ 在左；返回前结果取反，与上式等价。$\varepsilon$ 同时充当抗闪烁微缝。

簇内各盒以锚点 $x=0$ 为基准向两侧依次求解，部件使用 `measureBox` 的 AABB 半宽/半高。

---

## 11. 实体打包与空隙

实体按最小编号排序。实体宽度：

$$
W_p=\max_{j\in p}\left(x_j+\tfrac12 W_j^{A}\right)-\min_{j\in p}\left(x_j-\tfrac12 W_j^{A}\right)
$$

相邻实体 $p,p+1$ 的间距：

$$
g_{p,p+1}=
\begin{cases}
g_{\text{item}}+g_{\text{focus}} & \text{焦点参与}\\
g_{\text{item}} & \text{其他}
\end{cases}
$$

倚靠盒之间的接触已在簇内求解（$\varepsilon$ 微缝），不再依赖跨实体零间距。

总宽与起始游标：

$$
W_{\text{total}}=\sum_p W_p+\sum_p g_{p,p+1}
,\qquad
c_0=-\frac{W_{\text{total}}}{2}
$$

$$
c_{p+1}=c_p+W_p+g_{p,p+1}
$$

部件世界坐标：

$$
X_j=c_p+\left(x_j-\min_{k\in p}x_k\right)
,\qquad
Y_j=y_j
$$

整排以原点居中。

---

## 12. 焦点交互时的二次清理（运行时，非生成）

- 焦点盒单独抽出，转到正视姿态。
- 焦点所在是 pile 时，其余部件按 $Y$ 升序做重力落位：每个部件从 $Y=0$ 开始，若与已落位部件水平区间重叠且垂直区间相交，则抬升到支撑者顶面，迭代至稳定。

$$
\text{bottom}_j\leftarrow\max_{k\in\text{supports}(j)}\left(\text{top}_k\right)
,\qquad
y_j\leftarrow\text{bottom}_j+h_j^{A}
$$

- 焦点所在是倚靠簇时，其余部件保持原姿态刚性平移（不落位）；焦点盒按与其原位置的左右关系放到残簇一侧。
- 剩余部件重新组成实体，与焦点实体重新打包，焦点相邻间距使用 $g_{\text{focus}}$。
- 相机按“静止姿态 → 焦点姿态”的 slerp 采样 17 个姿态，取最大顶部与最大半深度计算正交相机视野。

---

## 13. 参数表（当前 token 值）

| Token | 值 | 含义 |
|---|---:|---|
| `--project-shelf-randomness` | .32 | 尺寸随机强度 |
| `--project-shelf-lean-base-book` | .18 | Book 基础倚靠概率 |
| `--project-shelf-lean-base-cd` | .12 | CD 基础倚靠概率 |
| `--project-shelf-lean-base-dvd` | .14 | DVD 基础倚靠概率 |
| `--project-shelf-lean-base-cartridge` | .1 | Cartridge 基础倚靠概率 |
| `--project-shelf-lean-trait-offset` | .35 | 高厚比特征最大加成 |
| `--project-shelf-lean-direction-offset` | .5 | 遍历起点方向偏置 |
| `--project-shelf-lean-direction-half-life` | 1.5 | 方向偏置衰减半衰期（盒） |
| `--project-shelf-lean-direction-floor` | .02 | 方向偏置下限 |
| `--project-shelf-lean-chain-offset` | .2 | 连续倚靠加成 |
| `--project-shelf-lean-run-penalty` | .12 | 连续倚靠惩罚基数 |
| `--project-shelf-lean-run-growth` | 2 | 惩罚指数增长因子 |
| `--project-shelf-lean-vertical-penalty` | .12 | 连续竖直后倚靠惩罚基数 |
| `--project-shelf-lean-vertical-growth` | 2 | 竖直惩罚指数增长因子 |
| `--project-shelf-lean-angle-min-deg` | 3 | 最小倾角 |
| `--project-shelf-lean-angle-max-deg` | 14 | 最大倾角 |
| `--project-shelf-lean-fall-threshold` | .82 | 端部基础倒下阈值 $f$ |
| `--project-shelf-lean-max-ratio` | .4 | 非倒盒中允许倚靠的最大比例 |
| `--project-shelf-pile-max-boxes` | 4 | 单 pile 最大盒数 |
| `--project-shelf-pile-split-exponent` | 3 | 切分概率指数 |
| `--project-shelf-pile-offset` | .15 | 堆叠水平偏移幅度 |
| `--project-shelf-pile-yaw-deg` | 8 | pile 层随机偏航上限 |
| `--project-shelf-pile-tilt-deg` | .5 | pile 层随机微倾上限 |
| `--project-shelf-item-gap` | .008 | 实体间距 |
| `--project-shelf-focus-gap` | .08 | 焦点附加间距 |
| `--project-shelf-box-book-ratio-list` | 0.8:10, 1.3:1 | Book 比例目标与权重 |
| `--project-shelf-box-book-ratio-tau` | .5 | 目标选择高斯带宽 |
| `--project-shelf-box-book-ratio-spread` | .1 | 对数比例抖动 |
| Book 高/宽/厚 | 1–1.4 / .5–1.7 / .1–.4 | 尺寸上下限 |

---

## 14. 关键不变量

- 每遍遍历中，`runCount` 只累计“倚靠且未倒”的连续盒；倒下盒立即断链。
- 最外侧盒向外倾必定倒下；中部盒的随机倒下概率随 $e_i/m$ 线性降至 0。
- 端部归并后，每个存活堆必触及左端或右端；端部之间不再有堆。切分产生的子堆全部位于该端部区域。
- 归并后再切分，单个 pile 盒数 $\le P_{\max}$。
- pile 底层支撑面积最大；同面积时按厚度降序。
- 平躺层偏航 $\le 8^\circ$、微倾 $\le 0.5^\circ$；AABB 随姿态重算。
- 倒下盒（含被链式并入者）全部有 pile 归属，不单独悬浮。
- 非倒下倚靠盒数量 $\le \lfloor N^0\lambda_{\max}\rfloor$。
- 每个非 flat 盒底边贴地，$y_i=a_i\sin\theta_i+b_i\cos\theta_i$，不因贴合而上移。
- tent 对中更靠近货架中心者（并列取左）竖直；每簇方向序列为 $+1^*\,0\,(-1)^*$。
- 同向倚靠链的外侧角 $\ge$ 内侧角；原外侧角更小时被修正为与内侧相同，两接触面共面。
- 簇内相邻倚靠盒精确接触（$\varepsilon$ 微缝）且无穿透；不同实体间距为 `item-gap`。
