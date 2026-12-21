<map version="1.0.1">
<node TEXT="Kissly 播放画质切换（桌面版 www.youtube.com）">
  <node TEXT="一句话总结">
    <node TEXT="自动档：全听 YouTube 原生 ABR"/>
    <node TEXT="固定档：Kissly 先点一次菜，YouTube 上菜；失败最多再催一次"/>
  </node>
  <node TEXT="一、打开视频时发生什么">
    <node TEXT="播放页加载桌面版 www.youtube.com（双端桌面 UA）"/>
    <node TEXT="读取全局画质设置（默认：自动）"/>
    <node TEXT="读取 4 个高级选项（只作用于固定档）"/>
    <node TEXT="把设置交给网页内画质桥接"/>
    <node TEXT="加载提示：Kissly 封面加载圈 → Kissly 缓冲白圈；YouTube 自带转圈已隐藏"/>
  </node>
  <node TEXT="二、画质偏好只有两条路">
    <node TEXT="自动（设置 → 播放设置里选）">
      <node TEXT="谁控制：YouTube 桌面版原生 ABR"/>
      <node TEXT="Kissly 做什么：只清一次旧固定档记忆"/>
      <node TEXT="之后完全不管：不锁档、不定时升档、不强制降档"/>
      <node TEXT="效果：YouTube 根据网速、缓冲和窗口大小自动升降"/>
    </node>
    <node TEXT="固定档（4K / 2K / 1080P / 720P / 480P / 360P…）">
      <node TEXT="谁控制：Kissly 请求固定档，YouTube 执行"/>
      <node TEXT="在“设置 → 播放设置”里选：以后每次打开视频都按它来"/>
      <node TEXT="在播放页弹层里选：只影响当前这个视频的本次播放，不改全局设置"/>
      <node TEXT="播放页弹层不显示“自动”：自动统一在设置里控制"/>
    </node>
  </node>
  <node TEXT="三、固定档大白话流程">
    <node TEXT="① 看当前视频支持哪些档位"/>
    <node TEXT="② 定目标档位">
      <node TEXT="选具体档位且可用 → 就去这一档"/>
      <node TEXT="选“最高清晰度” → 取当前视频最高可用档"/>
      <node TEXT="所选档位视频没有">
        <node TEXT="开了“首选不可用选下一个最高” → 优先找最接近的更低档；没有更低才找更高档"/>
        <node TEXT="没开 → 放弃，保持 YouTube 当前画质"/>
      </node>
    </node>
    <node TEXT="③ 看现在是否已经满足">
      <node TEXT="没开“允许更高画质”：必须正好等于目标档"/>
      <node TEXT="开了“允许更高画质”：当前不低于目标档就算满足"/>
    </node>
    <node TEXT="④ 先精确锁档">
      <node TEXT="把画质范围锁到“目标档～目标档”，再请求目标档"/>
      <node TEXT="原因：桌面版只有精确锁档才会立刻切过去"/>
    </node>
    <node TEXT="⑤ 切档成功后">
      <node TEXT="开了“允许更高画质” → 再放开上限到最高，允许 YouTube 自己升得更高"/>
      <node TEXT="没开 → 保持固定在目标档"/>
    </node>
    <node TEXT="⑥ 没切成功怎么办">
      <node TEXT="等 20 秒再试一次"/>
      <node TEXT="默认最多 2 次机会（第一次 + 重试一次）"/>
      <node TEXT="开了“仅更改画面质量一次” → 最多 1 次，失败就接受当前画质"/>
      <node TEXT="放弃后不再反复拉回，避免卡顿和来回跳"/>
    </node>
  </node>
  <node TEXT="四、达到后又被 YouTube 降档">
    <node TEXT="先等满 20 秒"/>
    <node TEXT="还有机会 → 再拉回目标档一次"/>
    <node TEXT="次数用完或开了“仅更改一次” → 接受现实，不再干预"/>
  </node>
  <node TEXT="五、4 个高级选项到底管什么">
    <node TEXT="只影响固定档；自动档完全不受影响"/>
    <node TEXT="已是高清就保持">
      <node TEXT="当前已是 720P 及以上，且目标不高于当前 → 不降档"/>
      <node TEXT="例：正在 1080P，却选了 720P → 保持 1080P"/>
      <node TEXT="正在 720P，选 1080P 或 4K → 仍会升级"/>
    </node>
    <node TEXT="仅更改画面质量一次">
      <node TEXT="每个视频最多下发一次选档；失败不重试"/>
    </node>
    <node TEXT="允许播放器提升到更高画质">
      <node TEXT="先精确切到目标档，到达后再放开上限"/>
      <node TEXT="例：选 1080P → 先到 1080P → 网速允许时 YouTube 可继续升 2K/4K"/>
    </node>
    <node TEXT="首选不可用，选下一个最高">
      <node TEXT="例：视频没有 2K，你选 2K → 优先找最接近的更低档（1080P）"/>
      <node TEXT="如果连更低的都没有，才找更高档"/>
      <node TEXT="关闭时：视频没有该档 → 放弃，保持当前画质"/>
    </node>
    <node TEXT="提醒：这台小米15 Pro 上 4 个选项目前实际全是开启的"/>
  </node>
  <node TEXT="六、常见现象为什么">
    <node TEXT="为什么刚进视频是 720P 而不是 360P？">
      <node TEXT="桌面版 YouTube 原生 ABR 起播更高；旧移动版常从 360P 开始"/>
    </node>
    <node TEXT="为什么自动档能一路升到 4K？">
      <node TEXT="自动档 Kissly 不插手，完全交给 YouTube 原生 ABR"/>
    </node>
    <node TEXT="为什么固定档选完还会被降？">
      <node TEXT="YouTube 觉得网速或缓冲撑不住会降；Kissly 只在 20 秒后按次数拉回，之后接受现实"/>
    </node>
    <node TEXT="为什么切档时会卡一下或转圈？">
      <node TEXT="桌面版换清晰度需要重新取一段视频流，是 YouTube 切流，不是 Kissly 多次乱切"/>
    </node>
    <node TEXT="为什么播放页没有“自动”？">
      <node TEXT="自动统一在“设置 → 播放设置”里控制；播放页只做当前视频的固定档覆盖"/>
    </node>
  </node>
  <node TEXT="七、加载转圈有哪几种（已处理）">
    <node TEXT="Kissly 首次加载层：封面图 + 黑色遮罩 + 主题色小圈"/>
    <node TEXT="Kissly 缓冲提示：中心播放键变成白色大圈；横屏有居中白色缓冲圈"/>
    <node TEXT="YouTube 自带转圈：已隐藏，不再和 Kissly 的提示叠在一起"/>
  </node>
</node>
</map>