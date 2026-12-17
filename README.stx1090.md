# ImmortalWrt for Smawave STX1090 (CUIoT-5GCPE-6)

基于 ImmortalWrt `openwrt-24.10` 的 STX1090 移植：

| 项目 | 内容 |
| --- | --- |
| 设备 | Smawave STX1090，运营商型号 CUIoT-5GCPE-6，设备名 `smawave,stx1090` |
| SoC / 目标 | MT7621，`ramips/mt7621`，内核 6.6 |
| 闪存 | NAND，A/B 双槽 |
| 无线 | MT7603E（2.4 GHz）+ MT7663E（5 GHz） |
| 5G 模组 | Fibocom FM650-CN（USB，`2cb7:0a05`） |
| 网口 | 5 × LAN，没有以太网 WAN（WAN 走 5G） |
| 指示灯 / 模组复位 | I2C AW9523（0x5b），不是 SoC GPIO |

> **状态**：已在一台设备上跑通（启动、LAN、Wi-Fi、FM650、LED、QModem Next、ttyd）。`stx1090-slot` 与 LuCI A/B 页面的**真实写入 zone 未在硬件上验证**，下面逐项标注。

本仓库是完整的 ImmortalWrt 源码树加 STX1090 改动。上游的 `README.md` 保持不动。

---

## 铁律（刷机安全）

1. 槽位：**A = ImmortalWrt**（`linux0` / `rootfs0`，闪存分区 `kernel0` / `ubi0`）；**B = 原厂**（`linux1` / `rootfs1`，`kernel1` / `ubi1`，恢复用）。
2. ImmortalWrt 的构建与刷机**只写 A 槽**。除非用户明确要求，不要写 `linux1` / `rootfs1`。
3. 不要擦 NAND（U-Boot 的 `nand erase` / `erase`，Linux 里的 `flash_erase`、`ubiformat` 等）。
4. 不要碰 Bootloader、Factory（Wi-Fi 校准和 MAC）、inventory、customer。U-Boot 菜单里的 “Load Boot Loader code” 会改写 U-Boot，**不要选**。
5. `sysupgrade` 在 `platform.sh` 里被拒绝。两个 `.bin` 不是 sysupgrade 包，只能通过 U-Boot TFTP 写入。
6. 在原厂 B 槽里点 Web 升级 / FOTA 会写**另一个槽**，也就是覆盖 A 槽的 ImmortalWrt。

---

## 仓库里 STX1090 的内容

| 路径 | 作用 |
| --- | --- |
| `target/linux/ramips/dts/mt7621_smawave_stx1090.dts` | 设备树：分区表、LAN 交换机、USB 3.0、`leds`、AW9523（I2C 0x5b）、`zone` 可写。cmdline 写死 `ubi.mtd=ubi0` |
| `target/linux/ramips/image/mt7621.mk` | `Device/smawave_stx1090`：生成 `kernel.bin`（5 MiB）和 `rootfs.bin`（36 MiB UBI），`append-stx1090-ubi` 处理 UBI 对齐和补齐 |
| `target/linux/ramips/patches-6.6/805-*` | AW9523 pinctrl 驱动。`805-13`、`805-14` 是本项目的补丁：没有 reset GPIO 时可用，复位失败时容忍 |
| `target/linux/ramips/mt7621/base-files/etc/board.d/` | 网络（5 口 LAN、LAN MAC = Factory 偏移 0x4 的 MAC − 5）、无线（国家码 CN，SSID `ImmortalWrt-2.4G` / `ImmortalWrt-5G`） |
| `.../base-files/lib/upgrade/platform.sh` | 拒绝 `sysupgrade` |
| `.../base-files/etc/init.d/stx1090-aw9523` | 内核驱动没有绑定时，经 `i2c-dev` 做 AW9523 回退初始化 |
| `.../base-files/etc/init.d/stx1090-leds`、`usr/sbin/stx1090-leds` | LED 守护进程 |
| `.../base-files/etc/hotplug.d/{iface,net}/99-stx1090-leds` | 网络状态变化时通知 LED 守护进程 |
| `.../base-files/etc/hotplug.d/usb/05-stx1090-fm650-hs` | FM650 在 SuperSpeed 下 xHCI 会死，枚举后关掉 SS 口，强制高速 |
| `.../base-files/usr/sbin/stx1090-modem-reset` | 脉冲 AW9523 p0_7 复位 FM650 |
| `.../base-files/usr/sbin/stx1090-modem-diag` | 只读的模组 / GPIO 诊断 |
| `.../base-files/usr/lib/stx1090/aw9523.sh` | AW9523 的 `i2c-dev` 访问库 |
| `.../base-files/usr/sbin/stx1090-slot`、`etc/init.d/stx1090-slot` | A/B 槽 CLI 与开机自动确认（默认关） |
| `.../base-files/usr/share/{rpcd,luci}/...`、`www/luci-static/resources/view/stx1090/slot.js` | LuCI「系统 → A/B 槽位切换」 |
| `.../base-files/etc/uci-defaults/99-smawave-stx1090` | 只在本机型上选 Argon 主题 |
| `.../base-files/etc/uci-defaults/99-zz-stx1090-qmodem` | QModem 的探测延迟 / 重试参数（FM650 枚举慢） |
| `stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch` | 对 `feeds/qmodem` 的 `modem_dial.sh` 补丁（feed 不在本仓库，构建前需手动 `git apply`），见下文「QModem 拨号修复」 |
| `feeds.conf.default` | 增加 `qmodem` feed：`https://github.com/FUjr/QModem.git;main`（未固定提交） |
| `stx1090/stx1090.diffconfig` | 当前使用的最小 `.config`（`make defconfig` 展开） |

---

## 已实现的功能

### AW9523 LED 与 GPIO
- 5 个机壳灯在 AW9523 上，低电平点亮：`sim-green` p0_0、`sim-red` p0_1、`sim-blue` p0_2、`wifi` p1_2、`tel` p1_4。
- **模组复位 `modem-reset` = p0_7**（`GPIO_ACTIVE_HIGH`）：**高 = 模组关，低 = 模组开**（已在硬件上确认）。端口 0 默认开漏，所以 DTS 里设了 `drive-push-pull`。
- 电源灯引脚未找到，不驱动。
- AW9523 的 reset GPIO 未知，驱动通过 I2C 软复位（补丁 805-13/14）。

### FM650 USB
- `/etc/hotplug.d/usb/05-stx1090-fm650-hs`：FM650 在 SuperSpeed 下，QModem 探测时 xHCI 在 20–28 秒后会死（`HC died`）。枚举后关掉 SS 口，让它在高速根口上重新枚举。
- FM650 枚举要 20–60 秒，QModem 默认加了 30 秒的 hotplug 延迟。
- xHCI 死掉以后用 `reboot -f`（约 40 秒），普通 `reboot` 可能要约 10 分钟。
- 手动复位模组：`stx1090-modem-reset [秒数]`（默认 2，范围 1–10）。

### `stx1090-leds`（procd 守护进程）
- `wifi`：任一 mac80211 接口 up 时亮。
- `tel`（5G/4G）：已注册常亮；搜网每 0.25 秒闪；没有 SIM、PIN/PUK 锁、拨号关闭或没有模组时灭。
- `sim-*`（RGB 信号灯）：红 = 弱，蓝 = 好，绿 = 强，灭 = 无信号。**NR 使用 `AT+CESQ` 第 8 字段**，LTE 走标准 3GPP 查询，所以 Fibocom 和 Quectel 通用。
- 内核 AW9523 驱动没有绑定时，自动走 `i2c-dev` 回退。
- SIG 灯的 NR 修复只做过离线测试，还没有在 CPE 上看过效果。

### A/B 槽：`stx1090-slot` 与 LuCI 页面（**实验**）
启动槽标志在 `zone` 分区（RunStatus、BootStatus：0 = A、1 = B，带校验和）。DTS 把 `zone` 设为可写，其余 8 个只读分区不变。工具只改 zone 的第一个擦除块，先备份到 `/root` 和 `/tmp`，写后回读比对，魔数或校验和不对就拒绝。**从不打开 kernel0/kernel1/ubi0/ubi1。**

```sh
stx1090-slot                         # 状态，只读
stx1090-slot switch B --dry-run      # 只显示将要写的值
stx1090-slot switch B                # 切到 B（原厂），之后 reboot -f
stx1090-slot switch A
stx1090-slot switch B --trial        # RunStatus=1，同原厂 fw_verify ... testing
stx1090-slot confirm                 # RunStatus 2 -> 0
stx1090-slot autoconfirm on|off      # 开机自动 confirm（默认关）
stx1090-slot restore /root/zone-backup-YYYYmmdd-HHMMSS.bin
```

LuCI：**系统 → A/B 槽位切换**（`/cgi-bin/luci/admin/system/stx1090-slot`），先 `--dry-run` 预览，中文警告确认后以 `--yes` 调用；不提供 `--trial` / `--force`。

zone 格式和 U-Boot 的用法来自反汇编与转储，**真实写入没有在硬件上做过**。可靠的后备永远是串口 U-Boot：`image active A` 或 `image active B`，然后 `reset`。

### 其他
- ttyd（端口 7681，`luci-app-ttyd`，LuCI 里也有入口）。
- QModem Next（`luci-app-qmodem-next` + `qmodem` feed）。
- LuCI 主题 Argon，只在本机型上默认选中。
- 复位键：`gpio0` 18，低电平有效，标准 OpenWrt 脚本（短按重启，按住 ≥ 5 秒 `jffs2reset`，只清 overlay）。**没有人在设备上按过键。**

---

## 编译

需要 Linux 构建机（本项目用 Ubuntu 虚拟机，`op-virtual-machine`）。

```sh
git clone git@gitee.com:apollorobot/cuiot5g-immwrt.git
cd cuiot5g-immwrt
./scripts/feeds update -a
./scripts/feeds install -a
cp stx1090/stx1090.diffconfig .config
make defconfig
make -j"$(nproc)"
```

产物在 `bin/targets/ramips/mt7621/`：

| 文件 | 用途 | 限制 |
| --- | --- | --- |
| `*-squashfs-kernel.bin` | 内核，U-Boot `linux0` | 5 MiB（legacy uImage） |
| `*-squashfs-rootfs.bin` | UBI，U-Boot `rootfs0` | 36 MiB |

注意：
- 内核和 rootfs **必须成对**刷（内核 DTS 写死 `ubi.mtd=ubi0`，并让 `zone` 可写）。
- `qmodem` feed 跟随 `main` 分支，没有固定提交，复现构建前先记下 `feeds/qmodem` 的提交号。
- 构建产物、`.config`、`feeds/`、`key-build*` 都被 `.gitignore` 排除，**不要手动提交固件和密钥**。

### 构建机上的现成镜像（不在 git 里）

目录：`/home/op/cuiot5g/images/qmodem/`，校验值在同目录 `sha256sums*`。

| U-Boot 名 | 构建机文件 | 大小（字节） | SHA-256 |
| --- | --- | ---: | --- |
| `linux0.bin` | `immortalwrt-ramips-mt7621-smawave_stx1090-squashfs-kernel-slot.bin` | 3297727 | `e1f03da7bb666f019e021ad21912f8bb2119a14a0be52815932aae3319465e85` |
| `rootfs0.bin` | `immortalwrt-ramips-mt7621-smawave_stx1090-squashfs-rootfs-leds-sig-ttyd-next-aw9523fix-slot-luci3.bin` | 11010048 | `87ec7313cf3d4199c38b4db845dd135178da284906126b6072ab654e8bd712af` |

这对镜像包含 `stx1090-slot`、LuCI A/B 页面和 SIG 灯修复，**尚未刷到设备上测试**。更早的几版（aw9523、aw9523fix、modemrst、slot、luci、luci2）也在该目录里，文件名和大小可对照 `sha256sums*`。

最新 rootfs（含 QModem 拨号修复，内核仍用上面的 `linux0.bin`）：

| U-Boot 名 | 构建机文件 | 大小（字节） | SHA-256 |
| --- | --- | ---: | --- |
| `rootfs0.bin` | `immortalwrt-ramips-mt7621-smawave_stx1090-squashfs-rootfs-leds-sig-ttyd-next-aw9523fix-slot-luci3-dialfix.bin` | 11010048 | `ab070ab76e1078a4b1329ac9b5f2a08216138c58bdcd86286048707df0815cea` |

校验值文件：`sha256sums.slot-luci3-dialfix`。该镜像同样**尚未在设备上验证**。

### QModem 拨号修复（dialfix）

`feeds/qmodem` 不在本仓库里。修改的是 `application/qmodem/files/usr/share/qmodem/modem_dial.sh`，补丁保存为 `stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch`（基于 feed 提交 `cf4185d`）：

- 新增 `ensure_fibocom_gtrndis`：Fibocom 的 NCM/ECM/RNDIS 模式下，PDP 有地址但 `AT+GTRNDIS?` 变成 0，或 `usb0` 没有 carrier 时，重新拨号；carrier 正常但接口没起来时执行 `ifup`。
- `at_dial` 在发出 GTRNDIS 后等 3 秒，等 `usb0` carrier 出现。
- `ipv4v6` 时 IPv6 一直起不来，监控循环不再空转（改为 `sleep 15`）。

复现构建：`cd feeds/qmodem && git apply ../../stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch`。

---

## 刷机（UART + TFTP，只写 A 槽）

详细手册（包含分区对照、校验、恢复到 B 槽、zone 结构、原厂 A/B 切换分析）：`stx1090-flash-ab.md`，在项目文档库里，不在本仓库。下面是摘要。

准备：
- UART：**57600 8N1**，3.3 V TTL（板上焊盘位置未记录）。
- PC 网口直连 CPE LAN 口，静态 IP **192.168.1.3/24**，TFTP 服务（如 Tftpd64）根目录放好 `linux0.bin`、`rootfs0.bin`，**刷前核对 SHA-256**。
- 设备默认 `ipaddr=192.168.1.123`，`serverip=192.168.1.3`。
- 原厂全量备份（15 个分区）要先存好。

步骤：
1. 断电，打开串口，上电，在 `bootdelay` 内按键进 U-Boot 菜单，选**命令行**（**绝不要选写 Bootloader 的两项**）。
2. 执行：

```text
image write linux0
image write rootfs0
image active A
reset
```

提示里填：设备 IP `192.168.1.123`，服务器 IP `192.168.1.3`，文件名 `linux0.bin` / `rootfs0.bin`。提示顺序没有在串口上完整确认，以实际提示为准，不确定就停下。

**不要运行**：`image write linux1`、`image write rootfs1`、`nand erase`、`erase`、`nand write`、任何 Bootloader 写入项。

刷后（只读）核对：

```sh
cat /proc/cmdline        # 含 ubi.mtd=ubi0
cat /proc/mtd            # 按名字确认编号，不要照抄编号
ls /sys/class/leds       # modem-reset sim-red sim-green sim-blue wifi tel
stx1090-slot             # 只读状态
```

`rootfs0.bin` 不能靠整块 `/dev/mtdNro` 哈希核对（UBI 会改写擦除计数、创建 overlay），只能刷前在 PC 上核对 SHA-256。

### 回到原厂 B 槽
- U-Boot：`image active B`，然后 `reset`。`image active` 只写 `zone`。
- 没有串口：`stx1090-slot switch B`，然后 `reboot -f`（实验）。

### B 槽 rootfs 恢复
原厂 B 槽 rootfs 的串口刷写包见项目文档库 `stx1090-uart-b-rootfs.md`。只有用户明确要求才写 B 槽。

---

## 默认访问与上线前必改

- LAN：`192.168.1.1/24`，LuCI `http://192.168.1.1/`，SSH `root@192.168.1.1`，ttyd `http://192.168.1.1:7681/`。
- **root 密码默认为空，Wi-Fi 默认是开放网络**（SSID `ImmortalWrt-2.4G` / `ImmortalWrt-5G`，国家码 CN），ttyd 对 LAN 开放。上线前必须设置管理密码和 Wi-Fi 密码。本文档与仓库**不包含**任何真实密码、密钥或设备私有数据。

---

## 已知限制 / TODO

- `stx1090-slot` 的真实 zone 写入、U-Boot 的 `RunStatus 1→2` 与 `Trying next image` 回落，均未在硬件验证。
- 没有系统内升级。要做 A 槽 `sysupgrade` 需要自定义 `nand_do_upgrade`，只写 `kernel0` / `ubi0`，目前没有。
- NAND 分区起始偏移是推断的；5 GHz EEPROM 偏移 `0x8000` 没有回读；LAN MAC（无线 MAC − 5）只在一台设备上对过。
- 哪个 RJ45 对应哪个交换口未知，五个口都当 LAN。
- 电源灯引脚未知；AW9523 未映射的通道启动后可能变化。
- 复位键没有实机按过。
- `qmodem` feed 没有固定提交；QModem 的 GTUSBMODE 默认值没有在树里强制。**不要把 FM650 设成 RNDIS（40/41）。**
- LED 守护进程可能与 QModem 对 `ttyUSB0` 的 AT 并发交错，LED 侧最多容忍 5 次未响应，没有串行化。
- Wi-Fi、LAN 口顺序等是在一台设备上验证的，没有做多台设备验证。

---

## 和上游的关系

- `origin` 指向 `https://github.com/immortalwrt/immortalwrt.git`（上游，`openwrt-24.10`）。
- `gitee` 指向 `git@gitee.com:apollorobot/cuiot5g-immwrt.git`（本项目私有仓库）。
- STX1090 的改动集中在 `target/linux/ramips/` 下（见上表），合并上游时重点留意 `mt7621.mk`、`02_network`、`04_wireless`、`platform.sh` 和 `805-*` 补丁编号。
