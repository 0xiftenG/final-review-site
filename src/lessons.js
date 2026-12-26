// Seeded exercises must reproduce the same steps when a backup is restored.
function buildLessons(seed) {
  function rand(lo, hi) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return lo + Math.floor((seed / 4294967296) * (hi - lo + 1))
  }
  const ipv4 = (n) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')
  const address = (a, b, c, d) => ((a * 256 + b) * 256 + c) * 256 + d
  const mask = (p) => ipv4(2 ** 32 - 2 ** (32 - p))
  const block = (ip, p) => {
    const size = 2 ** (32 - p)
    const first = Math.floor(ip / size) * size
    return { first, last: first + size - 1, size, p }
  }
  const needPrefix = (hosts) => 32 - Math.ceil(Math.log2(hosts + 2))
  const step = (label, answer, hint, why, options = []) => ({
    label,
    answer: String(answer),
    hint,
    why,
    options,
  })
  const chooseStep = (label, answer, options, hint, why) => step(label, answer, hint, why, options)
  const endings = (net) => [
    step(
      '网络地址',
      ipv4(net.first),
      '把主机位全部清零。也可以先找出包含该 IP 的步长倍数。',
      '本子网从 ' + ipv4(net.first) + ' 开始。',
    ),
    step(
      '广播地址',
      ipv4(net.last),
      '先确认网络地址。广播地址是下一子网起点前一个地址。',
      '该地址块的末尾是 ' + ipv4(net.last) + '。',
    ),
    step(
      '第一个可用地址',
      ipv4(net.first + 1),
      '从网络地址向后移 1。',
      '第一个可用地址是网络地址加 1。',
    ),
    step(
      '最后一个可用地址',
      ipv4(net.last - 1),
      '从广播地址向前移 1。',
      '最后一个可用地址是广播地址减 1。',
    ),
  ]
  function subnet(prefix, ip) {
    const net = block(ip, prefix),
      octet = prefix < 24 ? '第三段' : '第四段'
    const span = prefix < 24 ? net.size / 256 : net.size
    const value = prefix < 24 ? (ip >>> 8) & 255 : ip & 255
    const low = Math.floor(value / span) * span
    const high = low + span - 1
    const rangeSteps = endings(net)
    rangeSteps[0].hint =
      octet +
      '的值为 ' +
      value +
      '。用 ' +
      value +
      ' 除以 ' +
      span +
      '，舍去余数，再乘回 ' +
      span +
      '。' +
      (prefix < 24 ? '第四段填 0。' : '')
    rangeSteps[0].why =
      Math.floor(value / span) + ' × ' + span + ' = ' + low + '，网络地址为 ' + ipv4(net.first) + '。'
    rangeSteps[1].hint =
      '从起点 ' +
      low +
      ' 加步长 ' +
      span +
      ' 再减 1。' +
      (prefix < 24 ? '第三段算完后把第四段填成 255。' : '')
    rangeSteps[1].why = low + ' + ' + span + ' − 1 = ' + high + '，广播地址为 ' + ipv4(net.last) + '。'
    return {
      range: { value, low, high, octet, span, prefix },
      prompt: '给定 ' + ipv4(ip) + '/' + prefix + '，请找出包含这个地址的子网。',
      steps: [
        step(
          '子网掩码',
          mask(prefix),
          '前 ' +
            prefix +
            ' 位是 1，其余是 0。' +
            octet +
            '取前 ' +
            (prefix % 8) +
            ' 个权值相加，权值依次为 128、64、32、16、8、4、2、1。',
          '对应的点分掩码为 ' + mask(prefix) + '。',
        ),
        step(
          octet + '的步长',
          span,
          '用 256 减去掩码中该段的数字。',
          '用 256 − ' +
            (256 - span) +
            ' = ' +
            span +
            '。' +
            octet +
            '从 0 开始，每隔 ' +
            span +
            ' 划一段。',
        ),
        ...rangeSteps,
        chooseStep(
          '题给的 ' + ipv4(ip) + ' 能分配给普通主机吗？',
          ip === net.first || ip === net.last ? '不能' : '能',
          ['能', '不能'],
          '比对题给地址和你算出的两个边界。',
          '网络地址和广播地址保留，两者之间的地址可分配。',
        ),
        step(
          '这个子网可容纳多少台主机？',
          net.size - 2,
          '主机位共有 ' + (32 - prefix) + ' 位。算地址总数，再扣除两端。',
          '主机位有 ' +
            (32 - prefix) +
            ' 位，2 的 ' +
            (32 - prefix) +
            ' 次方减 2，得到 ' +
            (net.size - 2) +
            ' 个可用地址。',
        ),
      ],
    }
  }
  function allocation(variable, variant = 0) {
    const third = rand(2, 240)
    const base = address(192, 168, third, variable ? 0 : 128)
    const counts = variable
      ? variant % 2 === 0
        ? [rand(70, 116), ...Array(4).fill(rand(18, 28))]
        : [rand(70, 116), rand(35, 56), rand(18, 28)]
      : [rand(20, 48), rand(49, 61)]
    const prefixes = counts.map((n) => needPrefix(variable ? n : Math.max(...counts)))
    let offset = 0
    const steps = counts.flatMap((n, i) => {
      const net = block(base + offset, prefixes[i])
      offset += net.size
      const label = '部门 ' + (i + 1) + ' · '
      return [
        step(
          label + '前缀长度（例如 /24）',
          '/' + net.p,
          '找最小的主机位数 h，使 2 的 h 次方减 2 足够容纳 ' +
            (variable ? n : Math.max(...counts)) +
            ' 台。',
          '/' + net.p + ' 每段可用 ' + (net.size - 2) + ' 个地址。',
        ),
        step(
          label + '点分十进制掩码',
          mask(net.p),
          '将前 ' + net.p + ' 位写成 1，其余写成 0。',
          '/' + net.p + ' 对应 ' + mask(net.p) + '。',
        ),
        ...endings(net).map((s, j) => ({
          ...s,
          label: label + s.label,
          hint: j === 0 ? (i ? '上一个部门的广播地址加 1。' : '从题给网段的起点开始。') : s.hint,
        })),
      ]
    })
    return {
      prompt:
        ipv4(base) +
        '/' +
        (variable ? 24 : 25) +
        ' 内按题给顺序为 ' +
        counts.join('、') +
        ' 台主机分配子网。' +
        (variable ? '从起点连续分配，每个部门用最小的地址块。' : '所有子网的大小相同。'),
      steps,
    }
  }
  function forwarding(variant) {
    const local = variant % 2 === 1,
      c = variant === 0 ? 1 : rand(2, 240)
    const pre = '192.168.' + c + '.'
    const from = variant === 0 ? 62 : rand(3, 62),
      to = variant === 0 ? 65 : local ? from - 1 : rand(65, 126)
    const second = local ? 0 : 64,
      gateway = pre + '1'
    return {
      prompt:
        'PC1 为 ' +
        pre +
        from +
        '/26，PC2 为 ' +
        pre +
        to +
        '/26，两台电脑接同一台交换机。交换机也连接了可在这两个子网间转发的路由器。',
      diagram: {
        nodes: local ? ['PC1', '交换机', 'PC2'] : ['PC1', '交换机', '网关', '交换机', 'PC2'],
        messages: local
          ? [
              'PC1 用掩码判断目标在同一网段，ARP 查询 PC2 的 MAC。',
              '交换机用目的 MAC 查表，转发到 PC2 所在端口。',
              'PC2 收到帧，检查目标 IP。',
            ]
          : [
              'PC1 用掩码判断目标在另一网段，ARP 查询默认网关的 MAC。',
              '交换机把以网关 MAC 为目的的帧交给路由器。',
              '网关按目标 IP 查路由表，在目标网段重新封装帧。',
              '交换机按目标 MAC 转发新帧。',
              'PC2 收到数据，回包经网关返回。',
            ],
      },
      steps: [
        step('PC1 所在网络地址', pre + '0', '/26 每 64 个地址一块。', 'PC1 落在末段 0～63。'),
        step(
          'PC2 所在网络地址',
          pre + second,
          '找出 PC2 所在区间的第一个地址。',
          'PC2 的地址块从 ' + pre + second + ' 开始。',
        ),
        chooseStep(
          '两台电脑是否在同一网段？',
          local ? '同一网段' : '不同网段',
          ['同一网段', '不同网段'],
          '对比刚算出的两个网络地址。',
          local ? '两个网络地址相同。' : '两个网络地址不同。',
        ),
        chooseStep(
          '要完成这次 IP 通信，是否需要三层转发？',
          local ? '无需三层转发' : '需要三层转发',
          ['需要三层转发', '无需三层转发'],
          '先根据掩码判断两台电脑的网段。',
          local
            ? '目标在本地网段，交换机直接转发帧。'
            : '跨子网需要路由器或三层交换机转发，即便两台电脑接在同一台交换机上。',
        ),
        chooseStep(
          'PC1 先解析谁的 MAC 地址？',
          local ? 'PC2' : '默认网关',
          ['PC2', '默认网关'],
          '同网段先找目的主机，跨网段先找网关 ' + gateway + '。',
          local ? '本地目标可以用 ARP 直接解析。' : 'PC1 用网关 MAC 封装第一跳的帧，IP 目的仍是 PC2。',
        ),
      ],
    }
  }
  function gateways() {
    const c = rand(2, 240),
      pre = '192.168.' + c + '.',
      first = rand(0, 14) * 8
    const last = first + 8,
      engineering = pre + (first + 6),
      market = pre + (last + 6)
    return {
      prompt:
        '工程部使用 ' +
        pre +
        first +
        '/29，市场部使用 ' +
        pre +
        last +
        '/29。每部各有 3 台电脑，按顺序用前三个可用地址，两部的 R1 接口均用各自最后一个可用地址。',
      steps: [
        step(
          '两部门的子网掩码',
          '255.255.255.248',
          '/29 留 3 位主机位。',
          '每段 8 个地址，掩码末段为 248。',
        ),
        step(
          '工程部第 1 台电脑的 IP',
          pre + (first + 1),
          '网络地址之后第一个才可分配。',
          '网络地址加 1。',
        ),
        step(
          '工程部电脑的默认网关',
          engineering,
          '先找广播地址，然后减 1。',
          '默认网关是 R1 在工程部子网内的接口 IP。',
        ),
        step(
          '市场部第 3 台电脑的 IP',
          pre + (last + 3),
          '三台电脑分别用网络地址加 1、2、3。',
          '第三台用市场部网络地址加 3。',
        ),
        step(
          '市场部 R1 接口的 IP',
          market,
          '最后一个可用地址在广播地址前面。',
          '这个接口 IP 同时也是市场部电脑填的网关。',
        ),
        chooseStep(
          'R1 接口的表格里，默认网关栏应填什么？',
          '无',
          ['无', engineering, market],
          '原题的这个表格给终端填默认网关，R1 接口这一格写占位符。',
          '本题按官方写法填「无」。',
        ),
      ],
    }
  }
  function staticRoute(variant) {
    const lan = '192.168.' + rand(20, 89) + '.',
      transit = '10.0.' + rand(10, 99) + '.'
    const other = '10.1.' + rand(10, 99) + '.'
    const reverse = '172.16.' + rand(10, 99) + '.'
    const viaSwitch = variant % 2 === 1
    const nodes = viaSwitch
      ? ['左侧 PC', '交换机', 'R1', 'R2', 'R3', '右侧 PC']
      : ['左侧 PC', 'R1', 'R2', 'R3', '右侧 PC']
    return {
      prompt:
        '左侧 PC 在 ' +
        reverse +
        '0/24，右侧 PC 在 ' +
        lan +
        '0/24。R1 的 ' +
        transit +
        '1 连接 R2 的 ' +
        transit +
        '2。R2 的 ' +
        other +
        '2 再连接 R3 的 ' +
        other +
        '3，两段均为 /24。请在 R1 写去程，在 R3 写回程。',
      diagram: {
        nodes,
        messages: [
          '左侧 PC 将帧发往默认网关 R1。',
          ...(viaSwitch ? ['交换机将帧发往 R1 的接口。'] : []),
          'R1 将报文交给直连的 R2。',
          'R2 查自己的路由表，转发给 R3。',
          'R3 有右侧网段的直连路由。',
          '目标收到报文，回包需要反向路由。',
        ],
      },
      steps: [
        chooseStep(
          'VRP 中从 <Huawei> 进入系统视图用什么？',
          'system-view',
          ['system-view', 'display this', 'quit'],
          '提示符尖括号表示用户视图。',
          '进入系统视图后，提示符变成方括号。',
        ),
        step(
          'R1 的静态路由目的网络',
          lan + '0',
          '找右侧 PC 所在的整个网段。',
          '目的网络取右侧 /24 的网络地址。',
        ),
        step('R1 命令中的目的网络掩码', '255.255.255.0', '掩码对应目标网段的 /24。', '前 24 位都是 1。'),
        step(
          'R1 的下一跳 IP',
          transit + '2',
          '沿去程走一步，找 R2 接在 R1 旁边的接口 IP。',
          'R1 可以经直连链路把报文交给 ' + transit + '2。',
        ),
        step(
          'R1 的完整静态路由命令',
          'ip route-static ' + lan + '0 255.255.255.0 ' + transit + '2',
          '语法是 ip route-static 目的网络 点分掩码 下一跳。',
          '命令中的三个参数分别是目的网络、掩码和邻居接口 IP。',
        ),
        step(
          'R3 写回程路由时的下一跳 IP',
          other + '2',
          '站在 R3 往左看，选 R2 连向 R3 的那一侧。',
          'R2 对 R3 可直达的地址是 ' + other + '2。',
        ),
        step(
          'R3 的完整回程静态路由命令',
          'ip route-static ' + reverse + '0 255.255.255.0 ' + other + '2',
          '把左侧网络作为目的，下一跳填 R2 连接 R3 的接口。',
          '回包经 R2 前往左侧 PC 所在的 /24。',
        ),
      ],
    }
  }
  function ospf() {
    const p = rand(24, 27),
      third = rand(10, 80),
      start = address(172, 16, third, 0)
    const ip = ipv4(start + 2),
      net = ipv4(start),
      wildcard = ipv4(2 ** (32 - p) - 1)
    return {
      prompt:
        '华为 R2 的某个接口为 ' +
        ip +
        '/' +
        p +
        '，要求它参与 OSPF 进程 1 的区域 0。用该接口的子网范围编写 network 语句。',
      steps: [
        step('在系统视图进入 OSPF 进程的命令', 'ospf 1', '使用题目给的进程号。', '进入 OSPF 进程 1。'),
        step('进入区域的命令', 'area 0', '题目给的是区域 0。', 'area 0 进入骨干区域。'),
        step(
          '接口所在网络地址',
          net,
          '将该接口地址的主机位清零。',
          '该接口属于从 ' + net + ' 起的子网。',
        ),
        step(
          '通配掩码',
          wildcard,
          '用 255 分别减去子网掩码 ' + mask(p) + ' 的每一段。',
          '得到 ' + wildcard + '。',
        ),
        step(
          '完整的 network 语句',
          'network ' + net + ' ' + wildcard,
          '语法是 network 网络地址 通配掩码。',
          '该地址范围匹配此接口，使它参与该区域的 OSPF。',
        ),
      ],
    }
  }
  function vlan() {
    const v = 10 * rand(1, 8),
      other = v + 10,
      a = '192.168.' + v + '.254'
    return {
      prompt:
        'PC1 接交换机 E0/0/1，属于 VLAN ' +
        v +
        '。PC2 属于 VLAN ' +
        other +
        '。交换机到路由器 G0/0/1 的链路承载两个 VLAN，PC1 网关为 ' +
        a +
        '/24。按题设使用与 VLAN ID 相同的子接口编号。',
      diagram: {
        nodes: ['PC1', '交换机', '路由器', '交换机', 'PC2'],
        messages: [
          'PC1 发出无标签帧，进入交换机的 Access 口。',
          '交换机归类到 VLAN ' + v + '，经 Trunk 携带对应标签。',
          '路由器用 VLAN ' + v + ' 的子接口接收，在 VLAN ' + other + ' 上路由转发。',
          '交换机从 PC2 的 Access 口发出无标签帧。',
          'PC2 收到跨 VLAN 的报文。',
        ],
      },
      steps: [
        chooseStep(
          '连接 PC1 的口应设为什么？',
          'access',
          ['access', 'trunk'],
          'PC1 所在端口只归属一个 VLAN。',
          '该端口使用 Access。',
        ),
        step(
          '将 PC1 接入口划入 VLAN 的完整命令',
          'port default vlan ' + v,
          '在 Access 端口视图中填写 port default vlan 加 VLAN ID。',
          'PC1 的无标签流量归入 VLAN ' + v + '。',
        ),
        chooseStep(
          '交换机与路由器间用哪种端口？',
          'trunk',
          ['access', 'trunk'],
          '两种 VLAN 标签都需要经过这条链路。',
          'Trunk 可以传送多个 VLAN。',
        ),
        step(
          '让两个 VLAN 通过 Trunk 的命令',
          'port trunk allow-pass vlan ' + v + ' ' + other,
          '末尾用空格列出题中的两个 ID，按从小到大填写。',
          '显式放行 VLAN ' + v + ' 和 ' + other + '。',
        ),
        step(
          '进入 PC1 网关子接口的完整命令',
          'interface g0/0/1.' + v,
          '在物理端口名后加点号和题设子接口号。',
          '网关配置位于对应的逻辑子接口。',
        ),
        step(
          '用 /24 前缀配置网关 IP 的命令',
          'ip address ' + a + ' 24',
          '语法是 ip address 地址 前缀长度，在命令里直接写 24。',
          '该接口是 PC1 所在 VLAN 的三层网关。',
        ),
        step(
          '绑定 802.1Q 标签的命令',
          'dot1q termination vid ' + v,
          '语法是 dot1q termination vid 加 VLAN ID。',
          '子接口按 VLAN ' + v + ' 处理标签。',
        ),
      ],
    }
  }
  const lessons = [
    {
      name: '子网边界与跨字节计算',
      ids: [257, 269],
      note: '用掩码找划分发生在哪一段。确定 IP 落在哪个地址块，再找块的两端。',
      make: (i) => {
        if (i === 0) return subnet(27, address(192, 168, 10, 173))
        if (i === 1) return subnet(21, address(172, 16, 37, 200))
        if (i === 2) return subnet(27, address(192, 168, 10, 192))
        const p = [21, 22, 25, 26, 27, 28, 29, 30][rand(0, 7)]
        return subnet(p, address(172, 16, rand(10, 99), rand(0, 255)))
      },
    },
    {
      name: '同网段通信与默认网关',
      ids: [291],
      note: '主机根据自己的掩码判断目标是否在本地子网，再用 ARP 查目标主机或网关的 MAC。',
      make: forwarding,
    },
    {
      name: '等长子网划分',
      ids: [290],
      note: '用最大部门的主机数确定统一前缀，再按相同的地址块大小往后排。',
      make: () => allocation(false),
    },
    {
      name: '给终端和网关分配地址',
      ids: [291],
      note: '网关是路由器接入该子网的接口地址。原题指定网关用最后一个可用地址。',
      make: gateways,
    },
    {
      name: '变长子网划分',
      ids: [295],
      note: '每个部门各算一次最小地址块。先放最大的块，下一块从满足对齐要求的地址开始。',
      make: (i) => allocation(true, i),
    },
    {
      name: 'VRP 命令与静态路由',
      ids: [293],
      note: '先看最终目的网段，再从当前路由器沿正确方向走一步，取相邻路由器的接口 IP。回程也要有路由。',
      make: staticRoute,
    },
    {
      name: '单区域 OSPF',
      ids: [292],
      note: '先进入进程和区域，再用 network 匹配接口。通配掩码可用 255.255.255.255 逐段减子网掩码求出。',
      make: ospf,
    },
    {
      name: 'VLAN 与单臂路由',
      ids: [294],
      note: '终端接 Access 口，交换机和路由器之间用 Trunk。路由器为每个 VLAN 配一个子接口接收标签并充当网关。',
      make: vlan,
    },
  ]

  return lessons
}
export const lessons = buildLessons(1).map(({ name, note, ids }) => ({ name, note, ids }))
export function exercise(index, record) {
  return buildLessons(record.seed)[index].make(record.version)
}
export const examples = [
  [
    '从 /26 到 /20，在哪一段切开？',
    'IPv4 有 4 段，每段 8 位，取值 0～255。斜杠后的数表示从左数多少位属于网络，其余位用来编号主机。掩码把网络位写成 1，主机位写成 0。',
    '以 192.168.3.90/26 为例。26 = 8 + 8 + 8 + 2。前三段全是 1，各为 255。末段 11000000 等于 128 + 64 = 192，所以掩码是 255.255.255.192。',
    '步长是 256 − 192 = 64。从 0 起分为 0～63、64～127、128～191、192～255。90 落在第二块，所以网络地址是 192.168.3.64，广播地址是 192.168.3.127。去掉两端，剩下 .65～.126，共 62 个可用地址。',
    '再看 172.16.19.80/20。20 = 8 + 8 + 4，第三段 11110000 是 240，第四段全为 0。掩码为 255.255.240.0，第三段步长 16。19 在 16～31 内，第四段可以取遍 0～255。',
    '因此网络地址是 172.16.16.0，广播地址是 172.16.31.255。16 组 × 256 − 2 = 4094 个可用地址。只扣整个子网的头尾。',
  ],
  [
    '同一台交换机上的两台电脑怎么通信？',
    'IP 表示最终去哪里，MAC 用来在本地链路上交付。ARP 是凭本地 IP 查对应 MAC 的协议。假设两台电脑在同一 VLAN，暂时都没有缓存。',
    '192.168.2.10/26 发给 .40，二者都在 0～63 里。先查 .40 的 MAC，交换机按这个 MAC 把帧交给对方。',
    '改发给 .80，它在 64～127 里。要先查本地网关（如 .1）的 MAC，交给路由器转发。第一跳的目标 IP 仍是 .80。',
  ],
  [
    '用一个 /25 容纳 28 台和 40 台',
    '要求等长时，先按 40 台算。5 位主机位只有 32 − 2 = 30 个可用地址，6 位有 64 − 2 = 62 个，够了。两组都用 /26，掩码为 255.255.255.192。',
    '从 192.168.8.0/25 的起点分成两块。第一块 .0～.63，可用 .1～.62。第二块 .64～.127，可用 .65～.126。',
  ],
  [
    '怎么区分电脑地址、网关和广播？',
    '192.168.9.16/29 留了 3 位主机位，一块有 8 个地址，从 .16 到 .23。两端保留，电脑可从 .17、.18、.19 顺着填。',
    '若题目指定网关取最后一个可用地址，路由器接口就用 .22。电脑的默认网关也填 .22。广播地址 .23 不能分给接口。',
  ],
  [
    '大块先放，小块如何接上？',
    '在一个 /24 内给 90、40、12 台分配。各加 2 后为 92、42、14，分别向上取到能容纳它们的最小 2 的幂，即 128、64、16。',
    '块大小 = 2 的主机位数次方。128 = 2 的 7 次方，前缀是 32 − 7 = 25。同理得到 /26 和 /28。',
    '依次排成 .0～.127、.128～.191、.192～.207。每个起点都是自身块大小的倍数。可用范围各去掉首尾，.208～.255 暂时留空。',
  ],
  [
    '看懂命令提示符，再找下一跳',
    '从 <Huawei> 输入 system-view 进入系统视图，用 sysname R1 修改名字。用 interface g0/0/0 进入接口视图，ip address 10.0.0.1 24 配置接口，quit 退回上一层。',
    '假设 R1 接口 10.0.0.1 直连 R2 的 10.0.0.2，去 192.168.9.0/24 要经过 R2。站在 R1 上，下一跳填邻居 10.0.0.2。',
    '在系统视图写 ip route-static 192.168.9.0 255.255.255.0 10.0.0.2。回程时重新确定目标和邻居，中间路由器也要有对应路由。',
  ],
  [
    '把接口地址变成 network 语句',
    'OSPF 让路由器交换路由信息。在系统视图用 ospf 1 进入进程，再用 area 0 进入区域。',
    '接口 10.0.0.70/26 属于 10.0.0.64/26。子网掩码为 255.255.255.192，逐段用 255 去减得到通配掩码 0.0.0.63。',
    '写 network 10.0.0.64 0.0.0.63。通配掩码中为 0 的位必须匹配，为 1 的位可以不同，因此能匹配 .64～.127 这个范围内的接口。',
  ],
  [
    '一根线怎么承载两个 VLAN？',
    '交换机用 VLAN 隔开二层网络。假设已创建 VLAN 10 和 20。在接电脑的端口用 port link-type access 和 port default vlan 10，把电脑划入 VLAN 10。',
    '在上联端口用 port link-type trunk 和 port trunk allow-pass vlan 10 20，允许两种带标签的流量通过。',
    '路由器用 interface g0/0/0.10 进入子接口，dot1q termination vid 10 指定处理标签 10，ip address 192.168.10.254 24 配置网关。按题库配置 arp broadcast enable 使能 ARP 广播。另一个 VLAN 用另一个子接口及网段。',
  ],
]
function normalize(v) {
  return v
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^\/(\d+)$/, '$1')
}
export function checkStep(practice, phase, value) {
  const s = practice.steps[phase]
  const same = normalize(value) === normalize(s.answer)
  const maskAlias =
    s.answer.startsWith('ip address ') && normalize(value) === s.answer.replace(/ 24$/, ' 255.255.255.0')
  const routeAlias =
    s.answer.startsWith('ip route-static ') &&
    normalize(value) === s.answer.replace(' 255.255.255.0 ', ' 24 ')
  if (same || maskAlias || routeAlias) return { type: 'correct', message: '答对了。' + s.why }
  let hint = s.hint
  if (
    practice.range &&
    s.label.includes('多少台') &&
    Number(value) === 254 &&
    practice.range.prefix < 24
  ) {
    hint =
      '254 对应 /24。这里有 ' +
      practice.range.span +
      ' 组，每组 256 个地址。整个子网只扣两端各 1 个地址。'
  }
  if (s.label === '通配掩码' && value.startsWith('255.')) hint = '你填的更像子网掩码。' + hint
  if (s.label.includes('下一跳') && value.trim().endsWith('.0'))
    hint = '下一跳要填邻居接口的主机地址。' + hint
  if (
    /^\d+(?:\.\d+){3}$/.test(s.answer) &&
    /^\d+(?:\.\d+){3}$/.test(value.trim()) &&
    value
      .trim()
      .split('.')
      .some((x) => Number(x) > 255)
  ) {
    hint = 'IPv4 每一段只能是 0～255。' + hint
  } else if (
    s.label.includes('网络地址') &&
    /^\d+(?:\.\d+){3}$/.test(value.trim()) &&
    practice.prompt.includes(value.trim() + '/')
  ) {
    if (value.trim()) hint = '你填的是题给的接口地址。' + hint
  }
  return { type: 'incorrect', message: '再试一次。' + hint }
}
