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
    <node TEXT="手选只调用一次原生 range + set，没有任何额外判断限制"/>
  </node>
  <node TEXT="三、所选档位当前视频没有怎么办">
    <node TEXT="已内置到固定档，不需要再开开关"/>
    <node TEXT="优先选低于目标档的最高可用档">
      <node TEXT="例：选 2K 但视频只有 1080P/720P → 选 1080P"/>
    </node>
    <node TEXT="如果没有更低档，才选高于目标档的最低可用档"/>
    <node TEXT="选「最高清晰度」→ 直接取当前视频的最高可用档"/>
  </node>
  <node TEXT="四、高级选项已全部移除">
    <node TEXT="不再有高级选项区；全局规则只剩：自动或固定一个档位"/>
    <node TEXT="删掉：已是高清就保持（以及它的存储字段和首帧判断）"/>
    <node TEXT="删掉：仅更改画面质量一次"/>
    <node TEXT="删掉：允许播放器提升到更高画质"/>
    <node TEXT="删掉：首选不可用回落的开关（改为固定档内置能力）"/>
    <node TEXT="删掉：Kissly 自定义 ABR 阶梯、20 秒重试、冷却和反复拉回状态机"/>
    <node TEXT="删掉：直接解析 YouTube 私有 localStorage 键 yt-player-quality"/>
    <node TEXT="删掉：隐藏且没起作用的 allowHighFps 字段"/>
  </node>
  <node TEXT="五、加载与缓冲转圈：全程只保留 1 个">
    <node TEXT="YouTube 自带转圈 .ytp-spinner：隐藏"/>
    <node TEXT="Kissly 首次加载层：只保留封面图 + 很淡的遮罩（rgba(5,3,9,0.08)），不再显示主题色小圈"/>
    <node TEXT="唯一白色转圈：首次加载时直接显示在视频中央，加载完成后无缝接替中途缓冲状态"/>
    <node TEXT="海报与淡遮罩会一直保留到首次播放真正出帧；出帧后永久关闭，后续切画质、卡顿、拖动缓冲都不再出现海报遮罩"/>
    <node TEXT="中途缓冲：同一个白色转圈显示在中央；横屏同理，控制栏显示时在播放键位置，控制栏隐藏时显示居中缓冲圈"/>
    <node TEXT="缓冲状态不再做 120ms/250ms 防抖，跟随真实播放事件立即显示/消失"/>
    <node TEXT="首次加载与缓冲共用同一个显示条件，切换时不会闪现第二个转圈"/>
    <node TEXT="进度条扩大触控热区并捕获起手事件，拖动与松手提交更稳"/>
    <node TEXT="拖动进度条 / 双击快进快退 / 字幕跳转统一调用桌面播放器原生 player.seekTo(target, true)，不能直接改 video.currentTime（桌面版 YouTube 使用 SABR 分段，直接改元素时间不会请求新分段，会一直转圈）"/>
    <node TEXT="原生跳转后约 2.4 秒仍停在 seeking/缓冲时，通知 RN 用带 &amp;t=&lt;目标秒数&gt;s 的观看页重载重新建立流会话；同一目标最多自动恢复 2 次，暂停状态保持暂停"/>
    <node TEXT="日常播放页只加载轻量的 youtube.com/embed/&lt;视频ID&gt; 官方嵌入播放器，不拉取完整观看页的推荐、评论等数据；画质档位、字幕和自定义控制仍复用原有桥接"/>
    <node TEXT="恢复重载期间保留海报遮罩，隐藏 WebView 重建流会话的黑屏闪烁；恢复后由观看页 t= 参数直接定位，桥接跳过起点直写"/>
  </node>
  <node TEXT="六、状态心跳与角标同步">
    <node TEXT="report() 约 900ms 只是向 RN 同步播放时间、缓冲、实际画质等状态"/>
    <node TEXT="画质选档不再放在心跳里；改为绑定、播放器就绪事件和选档未成功时的有限重试"/>
    <node TEXT="可用画质档位不再每秒查询；进入视频、播放器就绪、选档和打开画质弹层时按需刷新"/>
    <node TEXT="播放页手选/设置切换后短暂观察实际画质，变化时立即强制上报，角标直接同步（约 0.1～0.3 秒）"/>
    <node TEXT="自动 ABR 状态角标仍保留防抖（700ms）避免升降档时文字抖动"/>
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