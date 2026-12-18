# STX1090 technical reference / 技术细节

Bilingual deep dive for board files, features, and limitations.
For a short overview and build steps, see [README.md](README.md) / [README.zh-CN.md](README.zh-CN.md).

中英对照的板级说明。编译与功能概览见 [README.md](README.md) / [README.zh-CN.md](README.zh-CN.md)。

---

## English

### Device

| Item | Detail |
| --- | --- |
| Device | Smawave STX1090, carrier model CUIoT-5GCPE-6, board name `smawave,stx1090` |
| SoC / target | MT7621, `ramips/mt7621`, kernel 6.6 |
| Flash | NAND, A/B dual slot |
| Wi-Fi | MT7603E (2.4 GHz) + MT7663E (5 GHz) |
| 5G modem | Fibocom FM650-CN (USB `2cb7:0a05`) |
| Ethernet | 5× LAN; no Ethernet WAN (WAN via 5G) |
| LEDs / modem reset | I2C AW9523 (`0x5b`), not SoC GPIO |

Verified on one unit: boot, LAN, Wi-Fi, FM650, LEDs, QModem Next, ttyd. Real `zone` writes from `stx1090-slot` / LuCI are **not** hardware-validated yet.

### Safety (slot policy)

1. Slot **A** = ImmortalWrt (`linux0` / `rootfs0`, partitions `kernel0` / `ubi0`); slot **B** = stock (`linux1` / `rootfs1`, `kernel1` / `ubi1`) for recovery.
2. Builds and updates for this port target **slot A only**. Do not write `linux1` / `rootfs1` unless you explicitly intend to.
3. Do not erase NAND bootloader, Factory (Wi-Fi calibration / MAC), inventory, or customer partitions.
4. `sysupgrade` is rejected in `platform.sh`. Images are not OpenWrt sysupgrade packages.
5. Upgrading from stock firmware in slot B can overwrite slot A.

Flashing and recovery procedures are intentionally omitted from this public documentation.

### Tree layout (STX1090)

| Path | Role |
| --- | --- |
| `target/linux/ramips/dts/mt7621_smawave_stx1090.dts` | DTS: partitions, LAN switch, USB 3.0, LEDs, AW9523, writable `zone`; cmdline `ubi.mtd=ubi0` |
| `target/linux/ramips/image/mt7621.mk` | `Device/smawave_stx1090`: `kernel.bin` (5 MiB) + `rootfs.bin` (36 MiB UBI), `append-stx1090-ubi` |
| `target/linux/ramips/patches-6.6/805-*` | AW9523 pinctrl; `805-13` / `805-14` allow missing reset GPIO |
| `.../base-files/etc/board.d/` | Network (5 LAN, LAN MAC = Factory MAC@0x4 − 5) and wireless (CN, band SSIDs) |
| `.../base-files/lib/upgrade/platform.sh` | Rejects `sysupgrade` |
| `.../base-files/etc/init.d/stx1090-aw9523` | AW9523 `i2c-dev` fallback when kernel driver is unbound |
| `.../base-files/etc/init.d/stx1090-leds`, `usr/sbin/stx1090-leds` | LED daemon |
| `.../base-files/etc/hotplug.d/{iface,net}/99-stx1090-leds` | Notify LED daemon on net events |
| `.../base-files/etc/hotplug.d/usb/05-stx1090-fm650-hs` | Force HS after FM650 SuperSpeed enumeration |
| `.../base-files/usr/sbin/stx1090-modem-reset` | Pulse AW9523 `p0_7` to reset FM650 |
| `.../base-files/usr/sbin/stx1090-modem-diag` | Read-only modem / GPIO diagnostics |
| `.../base-files/usr/lib/stx1090/aw9523.sh` | AW9523 `i2c-dev` helpers |
| `.../base-files/usr/sbin/stx1090-slot`, `etc/init.d/stx1090-slot` | A/B slot CLI + optional boot autoconfirm (off by default) |
| `.../usr/share/{rpcd,luci}/...`, `www/.../stx1090/slot.js` | LuCI System → A/B Slot Switch |
| `.../etc/uci-defaults/99-smawave-stx1090` | Argon theme on this board only |
| `.../etc/uci-defaults/99-zz-stx1090-qmodem` | QModem probe delay / retry for slow FM650 enum |
| `stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch` | Apply to `feeds/qmodem` before build |
| `feeds.conf.default` | Adds `qmodem` feed (`FUjr/QModem`, `main`, unpinned) |
| `stx1090/stx1090.diffconfig` | Minimal `.config` seed for `make defconfig` |

### Features

#### AW9523 LEDs and GPIO

- Active-low chassis LEDs: `sim-green` p0_0, `sim-red` p0_1, `sim-blue` p0_2, `wifi` p1_2, `tel` p1_4.
- Modem reset `modem-reset` = p0_7 (`GPIO_ACTIVE_HIGH`): **high = modem off, low = modem on** (hardware-confirmed). Port 0 uses `drive-push-pull` in DTS.
- Power LED pin unknown; not driven.
- AW9523 hardware reset GPIO unknown; driver uses I2C soft reset (patches 805-13/14).

#### FM650 USB

- Hotplug script disables the SuperSpeed port after enum so the modem reappears on High-Speed (avoids xHCI `HC died` during QModem probe).
- FM650 enum may take 20–60 s; QModem defaults include a 30 s hotplug delay.
- After an xHCI death, prefer `reboot -f`.
- Manual reset: `stx1090-modem-reset [seconds]` (default 2, range 1–10).

#### `stx1090-leds`

- `wifi`: on when any mac80211 interface is up.
- `tel`: solid when registered; blink while searching; off without SIM / PIN-PUK / dial / modem.
- `sim-*` RGB signal: red weak / blue good / green strong / off none. NR uses `AT+CESQ` field 8; LTE uses standard 3GPP queries.
- Falls back to `i2c-dev` if the kernel AW9523 driver is unbound.

#### A/B slot tool (experimental)

Boot flags live in the `zone` partition (`RunStatus` / `BootStatus`: 0 = A, 1 = B, with checksum). The tool only touches the first erase block of `zone`, keeps backups, verifies after write, and never opens `kernel0`/`kernel1`/`ubi0`/`ubi1`.

```sh
stx1090-slot                         # status (read-only)
stx1090-slot switch B --dry-run
stx1090-slot switch B                # then reboot -f
stx1090-slot switch A
stx1090-slot switch B --trial
stx1090-slot confirm
stx1090-slot autoconfirm on|off
stx1090-slot restore /path/to/zone-backup.bin
```

LuCI: **System → A/B Slot Switch** — dry-run preview, Chinese confirm, then `--yes`. No `--trial` / `--force` in the UI.

#### Other

- ttyd on 7681; QModem Next; Argon theme on this board.
- Reset button: GPIO0 18, active-low (short = reboot; hold ≥ 5 s = `jffs2reset` overlay only). Not pressed on hardware during bring-up.

### QModem dialfix (GTRNDIS)

`feeds/qmodem` is not vendored. Patch `stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch` (against feed commit `cf4185d`) adds `ensure_fibocom_gtrndis`, waits for `usb0` carrier after GTRNDIS, and avoids a tight loop when IPv6 fails under `ipv4v6`.

```sh
cd feeds/qmodem
git apply ../../stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch
```

Do **not** set FM650 to RNDIS modes 40/41.

### Defaults (change before production)

- LAN `192.168.1.1/24`, LuCI `http://192.168.1.1/`, SSH `root@192.168.1.1`, ttyd `:7681`
- Empty root password; open Wi-Fi SSIDs `ImmortalWrt-2.4G` / `ImmortalWrt-5G` (CN)
- This repository does not contain passwords, private keys, stock dumps, or flashing kits

### Known limitations

- `zone` writes and U-Boot trial/fallback paths not hardware-validated
- No in-system upgrade path yet (would need a custom A-slot-only `nand_do_upgrade`)
- NAND offsets inferred; 5 GHz EEPROM `0x8000` not read back; LAN MAC (Wi-Fi MAC − 5) checked on one unit
- RJ45 ↔ switch port mapping unknown
- Power LED pin unknown; unmapped AW9523 channels may change after boot
- Reset button untested on device
- `qmodem` feed unpinned; LED daemon and QModem may contend on `ttyUSB0`
- Single-device validation only

---

## 中文

### 设备

| 项目 | 内容 |
| --- | --- |
| 设备 | Smawave STX1090，运营商型号 CUIoT-5GCPE-6，设备名 `smawave,stx1090` |
| SoC / 目标 | MT7621，`ramips/mt7621`，内核 6.6 |
| 闪存 | NAND，A/B 双槽 |
| 无线 | MT7603E（2.4 GHz）+ MT7663E（5 GHz） |
| 5G 模组 | Fibocom FM650-CN（USB，`2cb7:0a05`） |
| 网口 | 5 × LAN，无以太网 WAN（WAN 走 5G） |
| 指示灯 / 模组复位 | I2C AW9523（`0x5b`），不是 SoC GPIO |

已在一台设备上验证：启动、LAN、Wi-Fi、FM650、LED、QModem Next、ttyd。`stx1090-slot` / LuCI 对 `zone` 的真实写入**尚未**在硬件上验证。

### 安全原则（槽位策略）

1. **A 槽** = ImmortalWrt（`linux0` / `rootfs0`，分区 `kernel0` / `ubi0`）；**B 槽** = 原厂（`linux1` / `rootfs1`，`kernel1` / `ubi1`），用于恢复。
2. 本移植的构建与更新**只针对 A 槽**。除非明确需要，不要写 `linux1` / `rootfs1`。
3. 不要擦除 Bootloader、Factory（Wi-Fi 校准与 MAC）、inventory、customer。
4. `platform.sh` 拒绝 `sysupgrade`；产物不是 OpenWrt sysupgrade 包。
5. 在原厂 B 槽执行 Web 升级 / FOTA 可能覆盖 A 槽。

公开文档**故意不包含**刷机与恢复步骤。

### 仓库中的 STX1090 内容

见上文英文「Tree layout」表格（路径与作用相同）。

### 已实现功能

#### AW9523 LED 与 GPIO

- 低电平点亮：`sim-green` p0_0、`sim-red` p0_1、`sim-blue` p0_2、`wifi` p1_2、`tel` p1_4。
- 模组复位 `modem-reset` = p0_7（`GPIO_ACTIVE_HIGH`）：**高 = 关模组，低 = 开模组**（已硬件确认）。端口 0 在 DTS 中设为 `drive-push-pull`。
- 电源灯引脚未找到；AW9523 硬件复位脚未知，驱动走 I2C 软复位（805-13/14）。

#### FM650 USB

- hotplug：SuperSpeed 枚举后关掉 SS 口，强制高速重新枚举，避免 QModem 探测时 xHCI 挂死。
- 模组枚举可能需 20–60 秒；QModem 默认含约 30 秒 hotplug 延迟。
- xHCI 死后优先 `reboot -f`。
- 手动复位：`stx1090-modem-reset [秒数]`（默认 2，范围 1–10）。

#### `stx1090-leds`

- `wifi`：任一 mac80211 接口 up 时亮。
- `tel`：已注册常亮；搜网闪烁；无 SIM / PIN-PUK / 拨号 / 模组时灭。
- `sim-*` 信号灯：红弱 / 蓝好 / 绿强 / 灭无信号。NR 用 `AT+CESQ` 第 8 字段。
- 内核驱动未绑定时自动走 `i2c-dev` 回退。

#### A/B 槽工具（实验）

启动标志在 `zone` 分区。工具只改 zone 第一个擦除块，写前备份、写后回读，从不打开 kernel/ubi 分区。命令见上文英文示例。LuCI：**系统 → A/B 槽位切换**。

#### 其他

- ttyd（7681）、QModem Next、本机型默认 Argon。
- 复位键：`gpio0` 18，低有效（短按重启，长按 ≥ 5 秒清 overlay）。实机未按过。

### QModem 拨号修复（GTRNDIS）

`feeds/qmodem` 不在本仓库。构建前对 feed 应用 `stx1090/patches/qmodem-modem_dial-fibocom-gtrndis-dialfix.patch`（基于 `cf4185d`）。**不要**把 FM650 设成 RNDIS（40/41）。

### 默认访问（上线前必改）

- LAN `192.168.1.1/24`，LuCI / SSH / ttyd 见 README
- root 密码默认为空，Wi-Fi 默认开放
- 本仓库不含密码、私钥、原厂转储或刷机工具包

### 已知限制

- zone 真实写入与 U-Boot trial/回落未硬件验证
- 尚无系统内升级（需自定义只写 A 槽的 `nand_do_upgrade`）
- 分区偏移为推断；5 GHz EEPROM `0x8000` 未回读；LAN MAC 仅一台设备核对
- RJ45 与交换口对应关系未知；电源灯未知
- 复位键未实机验证；`qmodem` feed 未钉死；LED 与 QModem 可能争用 `ttyUSB0`
- 仅单台设备验证

### 与上游的关系

- `origin` 可指向上游 `immortalwrt/immortalwrt`（`openwrt-24.10`）
- 本项目 GitHub：`https://github.com/yeye10050113/cuiot5g-immwrt`
- 合并上游时重点留意 `mt7621.mk`、`02_network`、`04_wireless`、`platform.sh` 与 `805-*` 补丁编号
