<map version="1.0.1">
<node TEXT="Kissly 播放画质切换（新版：一次原生选档）">
  <node TEXT="一句话总结">
    <node TEXT="自动：发一次原生 Auto，之后全听 YouTube ABR"/>
    <node TEXT="固定档：进视频时帮你在原生菜单点一次目标档"/>
    <node TEXT="播放页手选：只对当前视频再点一次原生档位"/>
  </node>
  <node TEXT="一、全局设置有两条路">
    <node TEXT="自动（默认）">
      <node TEXT="打开视频时调用一次原生 range('auto','auto')，等同于点 YouTube 原生菜单的 Auto"/>
      <node TEXT="为什么必须发这一次：YouTube 会用 localStorage 记住上次的固定档，不发 Auto 会继续沿用旧档"/>
      <node TEXT="不需要 Kissly 手动清 localStorage；原生 Auto 会把记忆改成 quality=0"/>
      <node TEXT="发完这一次后完全不管：不锁档、不定时升档、不降档、不重试"/>
      <node TEXT="之后由 YouTube 原生 ABR 根据网速、缓冲、窗口大小自动升降"/>
    </node>
    <node TEXT="固定档（4K / 2K / 1080P / 720P / 480P / 360P…）">
      <node TEXT="打开视频时，Kissly 自动替你在原生菜单点一次所选档位"/>
      <node TEXT="具体只做一次原生调用：range(目标档, 目标档) + set 目标档"/>
      <node TEXT="执行一次后就结束，不轮询、不重试、不把被降的画质反复拉回"/>
      <node TEXT="之后怎么加载、会不会降档，全由 YouTube 原生播放器决定"/>
    </node>
  </node>
  <node TEXT="二、播放页画质弹层是什么">
    <node TEXT="相当于 YouTube 原生菜单的档位列表，但去掉了 Auto"/>
    <node TEXT="Auto 统一放在「我的 → 播放设置」里"/>
    <node TEXT="在播放页选 1080P/720P/480P…：只影响当前这个视频的本次播放"/>
    <node TEXT="不会改全局设置；下一个视频仍按全局设置来"/>
    <node TEXT="全局是自动时，也允许在播放页临时手选任意档位"/>
    <node TEXT="手选只调用一次原生 range + set，不进入固定档的“已是高清就保持”限制"/>
  </node>
  <node TEXT="三、所选档位当前视频没有怎么办">
    <node TEXT="已内置到固定档，不需要再开开关"/>
    <node TEXT="优先选低于目标档的最高可用档">
      <node TEXT="例：选 2K 但视频只有 1080P/720P → 选 1080P"/>
    </node>
    <node TEXT="如果没有更低档，才选高于目标档的最低可用档"/>
    <node TEXT="选「最高清晰度」→ 直接取当前视频的最高可用档"/>
  </node>
  <node TEXT="四、高级选项只剩 1 个：已是高清就保持">
    <node TEXT="只对全局固定档生效；播放页手选不受限制"/>
    <node TEXT="门槛从 1080P 才算高清（720P 已移到标准质量，不算）"/>
    <node TEXT="触发条件：当前 ≥1080P 且目标 ≥1080P 且当前 ≥ 目标"/>
    <node TEXT="结果：保持当前画质，不降档"/>
    <node TEXT="例：当前 1440P，固定档选 1080P → 保持 1440P"/>
    <node TEXT="例：当前 720P，固定档选 4K → 正常升级到 4K"/>
    <node TEXT="例：当前 1080P，固定档选 4K → 正常升级到 4K"/>
    <node TEXT="例：当前 1080P，固定档选 720P → 目标低于 1080P，该选项不生效，正常切到 720P"/>
    <node TEXT="开启后会等视频第一帧出现、拿到真实当前画质再判断"/>
  </node>
  <node TEXT="五、已经删掉的旧功能">
    <node TEXT="删掉：仅更改画面质量一次"/>
    <node TEXT="删掉：允许播放器提升到更高画质"/>
    <node TEXT="删掉：首选不可用回落的开关（改为固定档内置能力）"/>
    <node TEXT="删掉：Kissly 自定义 ABR 阶梯、20 秒重试、冷却和反复拉回状态机"/>
    <node TEXT="删掉：直接解析 YouTube 私有 localStorage 键 yt-player-quality"/>
    <node TEXT="删掉：隐藏且没起作用的 allowHighFps 字段"/>
  </node>
  <node TEXT="六、加载转圈现在有哪几种">
    <node TEXT="Kissly 首次加载层：封面图 + 黑色遮罩 + 主题色小圈"/>
    <node TEXT="Kissly 缓冲提示：中心播放键变成白色大圈；横屏有居中白色缓冲圈"/>
    <node TEXT="YouTube 自带转圈：已隐藏"/>
  </node>
  <node TEXT="七、常见疑问">
    <node TEXT="为什么自动档刚进视频是 720P 不是 360P？">
      <node TEXT="桌面版 YouTube 原生 ABR 起播更高；之后由网络情况决定升不升"/>
    </node>
    <node TEXT="为什么手选了 1080P 后下一个视频又变回自动？">
      <node TEXT="播放页手选是本次播放的临时覆盖；全局默认在播放设置里"/>
    </node>
    <node TEXT="为什么固定档选了 4K 有时还是 720P？">
      <node TEXT="Kissly 只点一次原生档位，YouTube 觉得带宽或缓冲不够时仍会按自己的策略处理"/>
    </node>
    <node TEXT="为什么播放页角标不会先显示目标档？">
      <node TEXT="角标只显示 YouTube 当前实际播放画质，切过去后自然更新"/>
    </node>
  </node>
</node>
</map>